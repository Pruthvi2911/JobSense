// Real, indexed job titles scrolling under the hero. Decorative (aria-hidden, out of the tab order),
// but each title still links to the posting for mouse users.
export default function Ticker({ jobs }) {
  if (!jobs || jobs.length === 0) return null;
  const items = jobs.map((j, i) => (
    <span key={i}>
      <a href={j.url} target="_blank" rel="noopener noreferrer" tabIndex={-1}>
        {j.title} <b>{j.company} ↗</b>
      </a>
    </span>
  ));
  return (
    <div className="ticker" aria-hidden="true" data-testid="ticker">
      {/* Two copies so the -50% scroll loops without a gap. */}
      <div className="ticker-track">
        {items}
        {items}
      </div>
    </div>
  );
}
