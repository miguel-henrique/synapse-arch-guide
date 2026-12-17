import { useEffect, useRef, useState, type ReactNode } from 'react';
import './school.css';

// A reusable animated step-through: a lane of actors, a token that travels
// between them, and per-step panels (what happens, where in the code, the
// payload at that hop, what if it runs twice, what if it fails).
// Controls: play / pause, step, back, reset, click a dot to jump,
// left / right arrow keys when the walkthrough has focus.

export type Reuse = 'reused' | 'new' | 'existing';

export interface Actor {
  id: string;
  label: string;
  sub?: string;
  /** Only used by the planned case study: is this part built, or to be built? */
  reuse?: Exclude<Reuse, 'existing'>;
}

export interface WalkStep {
  title: string;
  from: string;      // actor id where the token starts
  to?: string;       // actor id where it ends (defaults to `from`)
  tag?: Reuse;
  says: ReactNode;
  where: string[];   // file / function citations
  payload?: { label: string; value: unknown };
  rows?: ReactNode;  // what changes in the database
  twice: ReactNode;
  fails: ReactNode;
}

export default function Walkthrough({ actors, steps, autoMs = 5200 }: { actors: Actor[]; steps: WalkStep[]; autoMs?: number }) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const step = steps[i]!;
  const idx = (id: string) => Math.max(0, actors.findIndex(a => a.id === id));
  const pos = (id: string) => `${((idx(id) + 0.5) / actors.length) * 100}%`;
  const seen = new Set(steps.slice(0, i + 1).flatMap(s => [s.from, s.to ?? s.from]));

  useEffect(() => {
    if (!playing) return;
    if (i >= steps.length - 1) { setPlaying(false); return; }
    const t = setTimeout(() => setI(x => x + 1), autoMs);
    return () => clearTimeout(t);
  }, [playing, i, steps.length, autoMs]);

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowRight') { setPlaying(false); setI(x => Math.min(steps.length - 1, x + 1)); }
    if (e.key === 'ArrowLeft') { setPlaying(false); setI(x => Math.max(0, x - 1)); }
    if (e.key === ' ') { e.preventDefault(); setPlaying(p => !p); }
  }

  // token sits at the destination of the current step; it slides there from the previous one
  const tokenAt = pos(step.to ?? step.from);

  return (
    <div className="sc-walk" tabIndex={0} ref={rootRef} onKeyDown={onKey} aria-label="Animated walkthrough. Left and right arrows step, space plays.">
      <div className="sc-lane">
        <div className="sc-lane__track" />
        <div className="sc-lane__token" style={{ left: tokenAt }} />
        {actors.map(a => {
          const on = a.id === (step.to ?? step.from) || a.id === step.from;
          return (
            <div
              key={a.id}
              className={`sc-node ${on ? 'sc-node--on' : seen.has(a.id) ? 'sc-node--seen' : ''} ${a.reuse ? `sc-node--${a.reuse}` : ''}`}
            >
              {a.reuse && <span className={`sc-node__badge ${a.reuse === 'reused' ? 'sc-node__badge--reused' : ''}`}>{a.reuse === 'reused' ? 'reused' : 'new'}</span>}
              <b>{a.label}</b>
              {a.sub && <span>{a.sub}</span>}
            </div>
          );
        })}
      </div>

      <div className="sc-ctl">
        <button onClick={() => { setPlaying(false); setI(0); }} disabled={i === 0} title="Back to the start">⏮ Start</button>
        <button onClick={() => { setPlaying(false); setI(x => Math.max(0, x - 1)); }} disabled={i === 0}>◀ Back</button>
        <button className="sc-play" onClick={() => { if (i >= steps.length - 1) setI(0); setPlaying(p => !p); }}>
          {playing ? '⏸ Pause' : i >= steps.length - 1 ? '↻ Replay' : '▶ Play'}
        </button>
        <button onClick={() => { setPlaying(false); setI(x => Math.min(steps.length - 1, x + 1)); }} disabled={i >= steps.length - 1}>Step ▶</button>
        <span className="sc-ctl__pos">step {i + 1} / {steps.length}</span>
      </div>
      <div className="sc-dots">
        {steps.map((s, n) => (
          <button
            key={n}
            className={`sc-dot ${n === i ? 'sc-dot--on' : n < i ? 'sc-dot--done' : ''}`}
            onClick={() => { setPlaying(false); setI(n); }}
            title={`${n + 1}. ${s.title}`}
            aria-label={`Go to step ${n + 1}: ${s.title}`}
          />
        ))}
      </div>

      <div className="sc-stage" key={i}>
        <div className="sc-panel">
          {step.tag && <span className={`sc-tag sc-tag--${step.tag}`}>{step.tag === 'reused' ? 'reused: already exists' : step.tag === 'new' ? 'new: to be built' : 'exists today'}</span>}
          <h4>{i + 1}. {step.title}</h4>
          {typeof step.says === 'string' ? <p>{step.says}</p> : step.says}
          <div className="sc-where">
            {step.where.map(w => <code key={w}>{w}</code>)}
          </div>
          {step.rows && <div className="sc-rows">{step.rows}</div>}
        </div>
        <div className="sc-panel">
          {step.payload ? (
            <>
              <div className="sc-h" style={{ marginTop: 0 }}>{step.payload.label}</div>
              <pre className="sc-json">{typeof step.payload.value === 'string' ? step.payload.value : JSON.stringify(step.payload.value, null, 2)}</pre>
            </>
          ) : (
            <p className="sc-note">No new message at this hop: the previous payload is what the code is working from.</p>
          )}
        </div>
      </div>

      <div className="sc-what" key={`w${i}`}>
        <div style={{ '--c': 'var(--yellow)' } as React.CSSProperties}><b>🔁 If this step runs twice</b>{step.twice}</div>
        <div style={{ '--c': 'var(--pink)' } as React.CSSProperties}><b>💥 If this step fails</b>{step.fails}</div>
      </div>
    </div>
  );
}
