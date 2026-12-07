import { useEffect, useState } from 'react';
import { formatCount, pad2, timeAgo } from '../format.js';

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  return <span>{`${pad2(now.getHours())}:${pad2(now.getMinutes())} Local`}</span>;
}

export default function Header({ view, savedCount, stats, onNav }) {
  const ready = stats && stats.totalJobs > 0;
  return (
    <header>
      <nav className="brand" aria-label="Main">
        <span>JobSense</span>
        <button type="button" aria-current={view === 'matches'} onClick={() => onNav('matches')}>
          Matches
        </button>
        <button type="button" aria-current={view === 'saved'} onClick={() => onNav('saved')}>
          Saved<sup aria-label={`${savedCount} saved`}>{savedCount}</sup>
        </button>
      </nav>
      <div className="meta mono">
        <span>{ready ? `${formatCount(stats.totalJobs)} jobs indexed` : 'Loading jobs…'}</span>
        <span>
          Source:{' '}
          <a href="https://remoteok.com" target="_blank" rel="noopener noreferrer">
            Remote OK
          </a>
        </span>
        {ready && stats.lastUpdated && <span>Updated {timeAgo(stats.lastUpdated)}</span>}
        <Clock />
      </div>
    </header>
  );
}
