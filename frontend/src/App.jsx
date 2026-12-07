import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { getRecent, getStats, matchJobs, uploadResume } from './api.js';
import { load, save } from './storage.js';
import { initialState, reducer } from './state.js';
import { matchInput, sortJobs } from './jobs.js';
import { SCANNED_PDF, friendlyError } from './errors.js';
import { SAMPLE_NAME, SAMPLE_RESUME } from './sample-resume.js';
import Header from './components/Header.jsx';
import Home from './components/Home.jsx';
import Ticker from './components/Ticker.jsx';
import Progress from './components/Progress.jsx';
import ResultsBar from './components/ResultsBar.jsx';
import JobList from './components/JobList.jsx';

// Retrieval takes well under a second; the LLM takes several. Light "Explain" after this long.
export const EXPLAIN_STEP_MS = 1500;

function Notice({ error, onRetry, onDismiss }) {
  return (
    <div className="notice error" role="alert">
      <span>{error.message}</span>
      <span style={{ display: 'flex', gap: 10 }}>
        {error.retry && (
          <button type="button" className="pill" onClick={onRetry}>
            Retry
          </button>
        )}
        <button type="button" className="pill" onClick={onDismiss}>
          Dismiss
        </button>
      </span>
    </div>
  );
}

const llmNote = (status) =>
  status === 'partial'
    ? 'Some explanations could not be written right now. Every job is still ranked by how close it is to your resume.'
    : 'Explanations are unavailable right now. Jobs are still ranked by how close they are to your resume.';

export default function App() {
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState(load()));
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState([]);
  const latest = useRef(0); // id of the newest request; older replies are ignored
  const lastFile = useRef(null);
  // Latest state for the async handlers below, so they don't act on a stale render's copy.
  const stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    getStats().then(setStats).catch(() => {});
    getRecent(20).then(setRecent).catch(() => {});
  }, []);

  const { resume, filters, results, llmStatus, saved } = state;
  useEffect(() => {
    save({ resume, filters, results, llmStatus, saved });
  }, [resume, filters, results, llmStatus, saved]);

  const runMatch = useCallback(async (resumeToMatch, filtersToUse, { full }) => {
    const id = ++latest.current;
    let timer;
    if (full) {
      dispatch({ type: 'work', step: 1, name: resumeToMatch.filename });
      timer = setTimeout(() => dispatch({ type: 'step', step: 2 }), EXPLAIN_STEP_MS);
    } else {
      dispatch({ type: 'matching' });
    }
    try {
      let used = resumeToMatch;
      let out;
      try {
        out = await matchJobs(matchInput(used, filtersToUse));
      } catch (err) {
        // Stored resumes expire after 30 days, but the text is still in this browser: match with that.
        if (err.status !== 404 || !used.resumeId) throw err;
        used = { ...used, resumeId: null };
        out = await matchJobs(matchInput(used, filtersToUse));
      }
      if (id !== latest.current) return;
      dispatch({ type: 'matched', resume: used, results: out.results, llmStatus: out.llmStatus });
    } catch (err) {
      if (id !== latest.current) return;
      dispatch({ type: 'failed', message: friendlyError(err), retry: 'match' });
    } finally {
      clearTimeout(timer);
    }
  }, []);

  const startUpload = useCallback(
    async (file) => {
      lastFile.current = file;
      const id = ++latest.current;
      dispatch({ type: 'work', step: 0, name: file.name });
      let data;
      try {
        data = await uploadResume(file);
      } catch (err) {
        if (id === latest.current) dispatch({ type: 'failed', message: friendlyError(err), retry: 'upload' });
        return;
      }
      if (id !== latest.current) return;
      if (!data.resumeId) {
        dispatch({ type: 'failed', message: SCANNED_PDF });
        return;
      }
      const uploaded = { resumeId: data.resumeId, filename: data.originalFilename, text: data.parsedText };
      dispatch({ type: 'uploaded', resume: uploaded });
      runMatch(uploaded, stateRef.current.filters, { full: true });
    },
    [runMatch]
  );

  const startSample = () => {
    const sample = { resumeId: null, filename: SAMPLE_NAME, text: SAMPLE_RESUME, sample: true };
    dispatch({ type: 'uploaded', resume: sample });
    runMatch(sample, state.filters, { full: true });
  };

  const changeFilters = useCallback(
    (partial) => {
      const next = { ...stateRef.current.filters, ...partial };
      dispatch({ type: 'filters', filters: next });
      runMatch(stateRef.current.resume, next, { full: false });
    },
    [runMatch]
  );

  const retry = () => {
    const { error } = state;
    dispatch({ type: 'dismiss' });
    if (error.retry === 'upload' && lastFile.current) startUpload(lastFile.current);
    if (error.retry === 'match' && state.resume) runMatch(state.resume, state.filters, { full: state.results.length === 0 });
  };

  const savedIds = useMemo(() => new Set(saved.map((j) => j.job_id)), [saved]);
  const toggleSave = (job) => dispatch({ type: 'toggleSave', job });
  const hasFilters = Boolean(filters.tags.trim() || filters.postedWithin);

  let body;
  if (state.view === 'saved') {
    body = (
      <JobList
        title="Saved"
        jobs={[...saved].reverse()}
        savedIds={savedIds}
        onSave={toggleSave}
        saveLabel="Remove"
        empty="Nothing saved yet. Save a match to keep it here."
      />
    );
  } else if (state.phase === 'working') {
    body = <Progress step={state.step} name={state.workingName} totalJobs={stats && stats.totalJobs} />;
  } else if (state.phase === 'results' && resume) {
    body = (
      <>
        <ResultsBar
          resume={resume}
          filters={filters}
          sort={state.sort}
          onFilters={changeFilters}
          onSort={(sort) => dispatch({ type: 'sort', sort })}
          onReplace={startUpload}
          onReplaceError={(message) => dispatch({ type: 'failed', message })}
          onStartOver={() => dispatch({ type: 'startOver' })}
        />
        {state.matching && (
          <p className="loading-line mono" aria-live="polite">
            Updating matches…
          </p>
        )}
        {results.length > 0 && llmStatus && llmStatus !== 'ok' && <p className="notice mono">{llmNote(llmStatus)}</p>}
        <JobList
          title="Matches"
          jobs={sortJobs(results, state.sort)}
          savedIds={savedIds}
          onSave={toggleSave}
          empty={
            state.error || state.matching
              ? null
              : hasFilters
                ? 'No matches. Loosen a filter.'
                : 'No matches yet. Try again once more jobs are indexed.'
          }
        />
      </>
    );
  } else {
    body = (
      <>
        <Home onFile={startUpload} onSample={startSample} />
        <Ticker jobs={recent} />
      </>
    );
  }

  return (
    <>
      <Header view={state.view} savedCount={saved.length} stats={stats} onNav={(view) => dispatch({ type: 'nav', view })} />
      <main>
        {state.error && <Notice error={state.error} onRetry={retry} onDismiss={() => dispatch({ type: 'dismiss' })} />}
        {body}
      </main>
      {(state.view === 'saved' || state.phase === 'results') && (
        <footer className="mono mute">
          <p>
            Jobs from{' '}
            <a href="https://remoteok.com" target="_blank" rel="noopener noreferrer">
              Remote OK
            </a>
            . Match % = how close the job text is to your resume, not a hiring prediction.
          </p>
          <p>JobSense · RAG job matcher</p>
        </footer>
      )}
    </>
  );
}
