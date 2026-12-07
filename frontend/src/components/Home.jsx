import { useRef, useState } from 'react';
import { validatePdf } from '../files.js';

const STEPS = [
  ['(01) Read', 'We pull the text out of your PDF.'],
  ['(02) Rank', 'Meaning + keyword search across every live job.'],
  ['(03) Explain', "Why each one fits, and what skills you're missing."],
];

export default function Home({ onFile, onSample }) {
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState(null);

  const take = (file) => {
    const problem = validatePdf(file);
    setError(problem);
    if (!problem) onFile(file);
  };

  const onKeyDown = (e) => {
    if (e.target !== e.currentTarget) return; // let the sample button handle its own keys
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      input.current.click();
    }
  };

  return (
    <section className="hero" aria-label="Upload your resume">
      <div className="hero-left">
        <h1>
          Find the remote jobs your resume is <em>actually</em> good for.
        </h1>
        <div className="how">
          {STEPS.map(([label, text]) => (
            <div key={label}>
              <p className="mono mute">{label}</p>
              <p>{text}</p>
            </div>
          ))}
        </div>
      </div>

      <div
        className={`hero-right${over ? ' over' : ''}`}
        role="button"
        tabIndex={0}
        aria-label="Upload your resume PDF"
        aria-describedby="drop-privacy"
        onClick={() => input.current.click()}
        onKeyDown={onKeyDown}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          take(e.dataTransfer.files[0]);
        }}
      >
        <div className="top mono">
          <span>Upload</span>
          <span>PDF · max 5 MB</span>
        </div>
        <div>
          <div className="drop-word" aria-hidden="true">
            Drop.
          </div>
          <p className="drop-sub">Your resume here, or click anywhere to browse.</p>
          {error && (
            <p className="drop-error mono" role="alert">
              {error}
            </p>
          )}
        </div>
        <div className="bottom">
          <p className="mono privacy" id="drop-privacy">
            Your resume is stored for 30 days to run matches, then deleted. Saved jobs stay in this browser.
          </p>
          <button
            type="button"
            className="pill"
            onClick={(e) => {
              e.stopPropagation();
              onSample();
            }}
          >
            Try a sample resume →
          </button>
        </div>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          data-testid="file-input"
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            take(e.target.files[0]);
            e.target.value = ''; // picking the same file again should still fire
          }}
        />
      </div>
    </section>
  );
}
