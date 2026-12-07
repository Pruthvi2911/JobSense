import { useEffect, useRef, useState } from 'react';
import { validatePdf } from '../files.js';

export const TAGS_DEBOUNCE_MS = 500;

/**
 * Resume name and actions, plus the filters and sort. Tags re-match after a short pause in
 * typing (each match can call the LLM); the Posted filter re-matches at once.
 */
export default function ResultsBar({ resume, filters, sort, onFilters, onSort, onReplace, onReplaceError, onStartOver }) {
  const [showText, setShowText] = useState(false);
  const [tags, setTags] = useState(filters.tags);
  const fileInput = useRef(null);

  useEffect(() => {
    if (tags === filters.tags) return undefined;
    const id = setTimeout(() => onFilters({ tags }), TAGS_DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [tags, filters.tags, onFilters]);

  return (
    <div className="resultbar">
      <div className="who">
        <span className="mono mute">Resume</span>
        <br />
        {resume.filename}
        <div className="links mono">
          <button type="button" aria-expanded={showText} aria-controls="resume-text" onClick={() => setShowText((v) => !v)}>
            {showText ? 'Hide text' : 'View text'}
          </button>
          <button type="button" onClick={() => fileInput.current.click()}>
            Replace
          </button>
          <button type="button" onClick={onStartOver}>
            Start over
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          data-testid="replace-input"
          onChange={(e) => {
            const file = e.target.files[0];
            e.target.value = '';
            const problem = validatePdf(file);
            if (problem) onReplaceError(problem);
            else onReplace(file);
          }}
        />
      </div>
      <label>
        <span className="mono mute">Tags</span>
        <input value={tags} placeholder="python, react" onChange={(e) => setTags(e.target.value)} />
      </label>
      <label>
        <span className="mono mute">Posted</span>
        <select value={filters.postedWithin} onChange={(e) => onFilters({ postedWithin: Number(e.target.value) })}>
          <option value={0}>Any time</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </label>
      <label>
        <span className="mono mute">Sort</span>
        <select value={sort} onChange={(e) => onSort(e.target.value)}>
          <option value="match">Best match</option>
          <option value="new">Newest</option>
        </select>
      </label>
      {showText && (
        <p className="resume-text" id="resume-text">
          {resume.text}
        </p>
      )}
    </div>
  );
}
