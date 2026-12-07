import { useState } from 'react';
import { pad2 } from '../format.js';
import JobRow from './JobRow.jsx';

/** The big heading plus the table of rows. Which rows are open is local UI state. */
export default function JobList({ title, jobs, savedIds, onSave, saveLabel, empty }) {
  const [openIds, setOpenIds] = useState(() => new Set());
  const toggle = (id) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <div className="listhead">
        <h2>
          {title}
          <sup>{pad2(jobs.length)}</sup>
        </h2>
        <span className="mono mute">Location</span>
        <span className="mono mute">Posted</span>
        <span className="mono mute">Match</span>
        <span />
      </div>
      <ol className="list">
        {jobs.length === 0 && empty && <li className="empty">{empty}</li>}
        {jobs.map((job, i) => (
          <JobRow
            key={job.job_id}
            job={job}
            index={i}
            open={openIds.has(job.job_id)}
            saved={savedIds.has(job.job_id)}
            saveLabel={saveLabel}
            onToggle={() => toggle(job.job_id)}
            onSave={() => onSave(job)}
          />
        ))}
      </ol>
    </>
  );
}
