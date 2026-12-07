import { displayLocation, firstSentence, pad2, percent, postedLabel, safeUrl } from '../format.js';

const Skills = ({ skills }) =>
  skills.map((s) => (
    <span className="tag" key={s}>
      − {s}
    </span>
  ));

/**
 * One job in the table. The whole row toggles the detail on click; the title is the
 * real button (keyboard and screen readers), and Save is a separate button.
 * All job text is rendered as text by React, so HTML in scraped data can't inject markup.
 */
export default function JobRow({ job, index, open, saved, onToggle, onSave, saveLabel }) {
  const pct = percent(job.similarity);
  const missing = job.missing_skills || [];
  const url = safeUrl(job.url);
  const detailId = `job-detail-${job.job_id}`;

  return (
    <li className={`row${open ? ' open' : ''}`}>
      <div className="row-main" onClick={onToggle}>
        <span className="mono">({pad2(index + 1)})</span>
        <div>
          <button
            type="button"
            className="t"
            aria-expanded={open}
            aria-controls={detailId}
            onClick={(e) => {
              e.stopPropagation();
              onToggle();
            }}
          >
            {job.title}
          </button>
          <div className="mute" style={{ fontSize: 15, marginTop: 2 }}>
            {job.company}
          </div>
          {job.fit_explanation && <div className="why">{firstSentence(job.fit_explanation)}</div>}
          {missing.length > 0 && (
            <div className="miss" aria-label="Missing skills">
              <Skills skills={missing.slice(0, 4)} />
            </div>
          )}
        </div>
        <span className="cell">{displayLocation(job.location)}</span>
        <span className="cell mono" style={{ paddingTop: 10 }}>
          {postedLabel(job.posted_date)}
        </span>
        <div className="cell score" aria-label={`${pct}% match`}>
          <div className="pct">{pct}%</div>
          <div className="bar">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>
        <button
          type="button"
          className="save"
          aria-pressed={saveLabel ? undefined : saved}
          aria-label={`${saveLabel || (saved ? 'Saved' : 'Save')}: ${job.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onSave();
          }}
        >
          {saveLabel || (saved ? 'Saved' : 'Save')}
        </button>
      </div>

      {open && (
        <div className="detail" id={detailId}>
          <span />
          <p className="body">
            {job.fit_explanation ||
              "No explanation right now. The match % shows how close this job's text is to your resume."}
          </p>
          <div className="side">
            {job.tags && job.tags.length > 0 && (
              <div>
                <span className="mono mute">Tags</span>
                <div className="tags">
                  {job.tags.map((t) => (
                    <span className="tag" key={t}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {missing.length > 0 && (
              <div>
                <span className="mono mute">Missing skills</span>
                <div className="tags">
                  <Skills skills={missing} />
                </div>
              </div>
            )}
            {url && (
              <a className="apply" href={url} target="_blank" rel="noopener noreferrer">
                Apply on Remote OK ↗
              </a>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
