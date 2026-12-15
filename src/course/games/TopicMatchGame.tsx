import { useState } from 'react';
import './games.css';
import { TOPIC_SLOTS, topicMatches } from './topicMatch';

// "Who hears it?": a subscriber is bound to a topic PATTERN. For each pattern,
// tick the topics it would receive, then reveal. The answers are computed by
// the same matching rules the platform uses, so they cannot drift from them.
// A free-play box at the end lets the learner type any pattern.

export interface TopicMatchActivity {
  kind: 'topicmatch';
  prompt: string;
  topics: string[];
  rounds: { pattern: string; plain: string; lesson: string }[];
}

function Slots({ value }: { value: string }) {
  const parts = value.split(':');
  return (
    <span className="tmg__slots">
      {parts.map((p, i) => (
        <span key={i} className="tmg__slot" title={TOPIC_SLOTS[i]}>{p === '' ? '∅' : p}</span>
      ))}
    </span>
  );
}

export default function TopicMatchGame({ activity, onComplete }: { activity: TopicMatchActivity; onComplete: () => void }) {
  const [round, setRound] = useState(0);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [revealed, setRevealed] = useState(false);
  const [score, setScore] = useState(0);
  const [free, setFree] = useState('agreements:service-agreement:*:stage-changed:{signed,active}');
  const r = activity.rounds[round]!;
  const answer = activity.topics.filter(t => topicMatches(r.pattern, t));
  const exact = activity.topics.every(t => picked.has(t) === answer.includes(t));
  const done = round >= activity.rounds.length - 1 && revealed;

  function toggle(t: string) {
    if (revealed) return;
    setPicked(p => { const n = new Set(p); if (n.has(t)) n.delete(t); else n.add(t); return n; });
  }
  function reveal() {
    if (exact) setScore(s => s + 1);
    setRevealed(true);
  }
  function next() {
    setRound(x => x + 1);
    setPicked(new Set());
    setRevealed(false);
  }

  return (
    <div className="activity game">
      <p className="activity__prompt">{activity.prompt}</p>
      <div className="game__progress">Round {round + 1} / {activity.rounds.length} · score {score}</div>

      <div className="tmg__legend">
        {TOPIC_SLOTS.map((s, i) => <span key={s}>{i + 1}·{s}</span>)}
      </div>

      <div className="game__query">
        <code>{r.pattern}</code>
        <span>{r.plain}</span>
      </div>

      <div className="tmg__list">
        <div className="sjg__th">topics that were emitted — tick the ones this subscriber receives</div>
        {activity.topics.map(t => {
          const isAns = answer.includes(t);
          const cls = revealed
            ? picked.has(t) === isAns ? (isAns ? 'sjg__row--hit' : '') : 'sjg__row--wrong'
            : picked.has(t) ? 'sjg__row--picked' : '';
          return (
            <button key={t} className={`tmg__row ${cls}`} onClick={() => toggle(t)}>
              <span className="sjg__box">{picked.has(t) ? '☑' : '☐'}</span>
              <Slots value={t} />
              {revealed && <span className="sjg__ans">{isAns ? 'received' : '—'}</span>}
            </button>
          );
        })}
      </div>

      {!revealed ? (
        <button className="activity__check-btn activity__check-btn--ready" onClick={reveal}>Reveal</button>
      ) : (
        <div className="activity__result">
          <div className="activity__result-score" style={exact ? undefined : { color: 'var(--pink)' }}>{exact ? '✓ Exactly right' : '✗ Not quite'}</div>
          <p className="activity__result-text">{r.lesson}</p>
          {!done ? (
            <button className="activity__next-btn" onClick={next}>Next pattern →</button>
          ) : (
            <>
              <p className="activity__result-text"><strong>{score}/{activity.rounds.length}</strong> rounds exact. Now play: type any pattern and see which topics it hears.</p>
              <div className="tmg__free">
                <input value={free} onChange={e => setFree(e.target.value)} spellCheck={false} aria-label="your pattern" />
                <div className="tmg__free-out">
                  {free.split(':').length !== 5 && <span className="tmg__warn">A pattern needs exactly 5 slots (4 colons). Empty slots count.</span>}
                  {activity.topics.map(t => (
                    <div key={t} className={topicMatches(free, t) ? 'tmg__hit' : 'tmg__miss'}>
                      {topicMatches(free, t) ? '● ' : '○ '}{t}
                    </div>
                  ))}
                </div>
              </div>
              <button className="activity__next-btn" onClick={onComplete}>Continue to quiz →</button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
