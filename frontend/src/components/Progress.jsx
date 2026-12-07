import { formatCount } from '../format.js';

const STEPS = [
  ['(01) Read', 'Reading the PDF'],
  ['(02) Rank', 'Finding the best jobs'],
  ['(03) Explain', 'Writing explanations'],
];

export default function Progress({ step, name, totalJobs }) {
  const sentences = [
    'Reading your resume',
    totalJobs ? `Searching ${formatCount(totalJobs)} jobs` : 'Searching jobs',
    'Writing explanations',
  ];
  return (
    <section className="progress" aria-label="Working">
      <p className="mono mute">Working on {name}</p>
      <p className="progress-now" aria-live="polite">
        {sentences[step]}
        <span className="dot">.</span>
      </p>
      <div className="progress-list">
        {STEPS.map(([label, text], i) => (
          <div key={label} className={i < step ? 'done' : i === step ? 'on' : ''}>
            <p className="mono">{label}</p>
            <p>{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
