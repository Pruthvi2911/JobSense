import { EMPTY } from './storage.js';
import { snapshot } from './jobs.js';

/**
 * All app state in one reducer.
 * phase: 'home' (no resume yet) | 'working' (full-screen progress) | 'results'
 * step:  which progress step is lit (0 read, 1 rank, 2 explain)
 * matching: a re-match after a filter change (results stay on screen)
 * error: { message, retry: 'upload' | 'match' | null } or null
 */
export function initialState(stored) {
  return {
    ...stored,
    view: 'matches',
    phase: stored.resume ? 'results' : 'home',
    step: 0,
    workingName: '',
    matching: false,
    error: null,
    sort: 'match',
  };
}

export function reducer(state, action) {
  switch (action.type) {
    case 'nav':
      return { ...state, view: action.view };
    case 'work':
      return { ...state, phase: 'working', view: 'matches', step: action.step, workingName: action.name, error: null };
    case 'step':
      return state.phase === 'working' ? { ...state, step: action.step } : state;
    case 'uploaded':
      return { ...state, resume: action.resume, results: [], llmStatus: null };
    case 'matching':
      return { ...state, matching: true, error: null };
    case 'matched':
      return {
        ...state,
        phase: 'results',
        matching: false,
        resume: action.resume,
        results: action.results,
        llmStatus: action.llmStatus,
      };
    case 'failed':
      return {
        ...state,
        phase: state.resume ? 'results' : 'home',
        matching: false,
        error: { message: action.message, retry: action.retry || null },
      };
    case 'dismiss':
      return { ...state, error: null };
    case 'filters':
      return { ...state, filters: action.filters };
    case 'sort':
      return { ...state, sort: action.sort };
    case 'toggleSave': {
      const has = state.saved.some((j) => j.job_id === action.job.job_id);
      return {
        ...state,
        saved: has ? state.saved.filter((j) => j.job_id !== action.job.job_id) : [...state.saved, snapshot(action.job)],
      };
    }
    case 'startOver':
      // Saved jobs are kept on purpose: they're the user's, not part of this search.
      return { ...initialState({ ...EMPTY, saved: state.saved }) };
    default:
      return state;
  }
}
