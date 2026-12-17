import { useState } from 'react';
import './games.css';

// "Build the pipeline": put the pieces of a real Synapse flow in order (and leave
// the decoys out), then answer "what happens if..." failure scenarios. Used by
// Course level 14 and by the PubSub school. Facts are from origin/stage code
// (stageTransitionService.ts, pubsubWorker.ts, subscriberChannelDelivery.ts,
// subscriberExecutionService.ts, commsPubsubHandler.ts).

export interface PipelinePiece { id: string; label: string; real: string; why: string; decoy?: boolean }
export interface PipelineBuild { id: string; title: string; intro: string; pieces: PipelinePiece[]; order: string[] }
export interface WhatIf { scenario: string; options: string[]; correct: number; explanation: string }
export interface PipelineActivity { kind: 'pipeline'; prompt: string; builds: PipelineBuild[]; whatifs: WhatIf[] }

export const PIPELINE_ACTIVITY: PipelineActivity = {
  kind: 'pipeline',
  prompt: 'Two rounds. First build two pipelines by clicking the pieces in the order they happen (click a placed piece to take it back) and leave the decoys out. Then survive five "what happens if" scenarios.',
  builds: [
    {
      id: 'signing',
      title: 'A customer signs: the lead becomes Converted',
      intro: 'Order the real flow from the moment an agreement is moved to Signed. Three of the nine pieces are traps.',
      pieces: [
        { id: 'move', label: 'The handler moves each matching lead through advanceAndAnnounce, which announces crm:lead:…:stage-changed:converted', real: 'leadLifecycleAdvance.ts', why: 'Last real step. Going through the engine enforces the lead machine\'s declared moves, does a compare-and-set from the stage it read, and announces again.' },
        { id: 'sql', label: 'The handler runs UPDATE leads SET status = \'converted\'', real: 'decoy', decoy: true, why: 'Handlers never write a status column directly (doctrine §8 and the lead handler\'s own rule): it would skip the declared-move check, the compare-and-set and the announcement.' },
        { id: 'emit', label: 'announce emits agreements:service-agreement:proposal:stage-changed:signed and a PubSubEvent row is written', real: 'stageTransitionService.ts : announce', why: 'After the commit, so a rolled-back change is never announced. Best-effort: a failed emit is logged, not thrown.' },
        { id: 'direct', label: 'The agreement code calls the lead module to set the lead to converted', real: 'decoy', decoy: true, why: 'The agreement code does not know leads exist. Coupling the two is exactly what announce-and-subscribe avoids: adding a reaction must never mean editing the thing that changed.' },
        { id: 'ask', label: 'The caller asks the stage engine to move agreement 7 to Signed', real: 'transitionAndAnnounce / advanceAndAnnounce', why: 'The start: board drag or deck signing, through the one wrapper.' },
        { id: 'handler', label: 'Handler lead.lifecycle.advance reads advancesLeadTo from the List and finds CI Web Group leads that match the customer', real: 'handleLeadLifecycleAdvance', why: 'The rule is List metadata on the stage item; the handler reads it, applies its guards, and finds only the customer\'s own pipeline leads.' },
        { id: 'write', label: 'transitionStage checks the move is declared and writes the stage with a compare-and-set', real: 'libs/prisma/src/utils/stageTransition.ts', why: 'Nothing is announced unless this write changed the row.' },
        { id: 'kafka', label: 'The handler waits for Kafka to redeliver the event if it fails', real: 'decoy', decoy: true, why: 'Not how failure works here: CODE handlers are retried in-process by withDeliveryRetries (3 attempts, 2 s then 4 s) and the consumer does not re-read the message on a handler error.' },
        { id: 'deliver', label: 'The relay sends the row to Kafka; the consumer matches the pattern subscriber and creates a PubSubDelivery', real: 'pubsubWorker.ts, subscriberExecutionService.ts', why: 'Postgres row first, then Kafka, then one delivery row per matching subscriber, unique on (event, subscriber).' },
      ],
      order: ['ask', 'write', 'emit', 'deliver', 'handler', 'move'],
    },
    {
      id: 'bulk',
      title: 'PLANNED: bulk email to a campaign\'s leads',
      intro: 'Order the planned flow for one batch. Again three decoys. (This feature is a plan, not built; the pieces follow the scope document.)',
      pieces: [
        { id: 'after', label: 'A separate after-send subscriber applies the status move, the note and the follow-up date', real: 'NEW subscriber', why: 'Separate on purpose: if writing the note fails, the email must not be sent again. Two subscribers, two deliveries, separate retries.' },
        { id: 'smtp', label: 'The tick calls the email provider directly, to be faster', real: 'decoy', decoy: true, why: 'Doctrine §8: no business code calls a mail provider. You would lose the retry loop, the delivery row, the EmailMessage audit and the non-prod redirect.' },
        { id: 'send', label: 'For each lead, sendTemplatedEmail renders the email and emits comms:email:requested', real: 'comms.service.ts : sendTemplatedEmail', why: 'Reused as is. One event per lead, each already rendered, so the email can be personal.' },
        { id: 'inline', label: 'The same handler that sends the email also writes the note and the follow-up', real: 'decoy', decoy: true, why: 'If the note write threw after the email went out, the retry would send the email again. Keep what must not repeat apart from what may.' },
        { id: 'run', label: 'Send creates a send run and queues each recipient (never twice for one lead)', real: 'NEW record', why: 'The memory of the send: audit, pause, resume, and the guard against a second email to the same lead.' },
        { id: 'tick', label: 'A scheduled tick takes the next batch inside the send window and the daily cap', real: 'NEW tick (pattern: outreachSchedule.ts)', why: 'Emails go out in batches, not 4,000 at once.' },
        { id: 'pick', label: 'Sales picks an approved template and the audience, and previews the count', real: 'NEW dialog + approval flag', why: 'Only approved, active templates are offered; the preview shows who is skipped.' },
        { id: 'all', label: 'Emit one comms:email:requested event with all 4,000 recipients', real: 'decoy', decoy: true, why: 'The handler returns success once its loop completes even if some recipients failed, and a loop-level throw retries the whole list: people already emailed could be emailed again. Also no per-lead personalization.' },
        { id: 'deliver', label: 'comms.email.deliver (CODE) sends the email and writes the EmailMessage audit row', real: 'commsPubsubHandler.ts', why: 'Reused as is: provider send plus an audit row linked to the template and the lead.' },
      ],
      order: ['pick', 'run', 'tick', 'send', 'deliver', 'after'],
    },
  ],
  whatifs: [
    {
      scenario: 'Staff move an agreement to Signed. The row is written, then the web-services process crashes before the announcement is emitted. What is the state afterwards?',
      options: [
        'Kafka redelivers the event after restart and the lead converts',
        'The move is rolled back, so the agreement is back at Proposal',
        'The agreement stays Signed, no event exists, and no lead moves; nothing tells anyone',
        'The handler retries three times and then FAILS',
      ],
      correct: 2,
      explanation: 'The write is committed, and announcing happens afterwards, best-effort (a failed emit is only logged). No event row means nothing for Kafka to redeliver and nothing for any handler to retry. It is the one gap in the outbox: the stage move and its event are not one transaction. Moving the agreement on to Active announces again, and Active also carries advancesLeadTo.',
    },
    {
      scenario: 'Kafka is down for an hour while agreements are being signed. What happens to the events?',
      options: [
        'They are lost, because Kafka was the only copy',
        'They wait in Postgres with enqueuedAt empty (status pending) and are sent when Kafka is back',
        'The handlers run anyway, directly from Postgres',
        'They are marked FAILED after three attempts',
      ],
      correct: 1,
      explanation: 'That is why the event is written to Postgres first. The enqueue loop selects rows with enqueuedAt IS NULL on every pass; a send that throws leaves them unmarked, so the same rows are picked up again later. Late, not lost.',
    },
    {
      scenario: 'The lead handler throws on every attempt (say the database is unreachable for a minute). Where does the delivery end up, and what can an admin do?',
      options: [
        'DELIVERED, because the event was received',
        'RETRYING forever until it works',
        'FAILED after 3 attempts (2 s then 4 s apart), with lastError and an alert text; the Resend button will not work for a CODE subscriber, so a new event is needed',
        'SKIPPED, with the error in detail.skipped',
      ],
      correct: 2,
      explanation: 'withDeliveryRetries makes up to the configured attempts (3 here), waiting backoff x 2^(attempt-1). Then FAILED, which is terminal: redelivery skips terminal rows. Resend only works for EMAIL, TEXT and API subscribers. For this flow the practical fix is a new announcement, such as moving the agreement on to Active.',
    },
    {
      scenario: 'A teammate wants to test the lead flow quickly, so they publish agreements:service-agreement:opportunity:stage-changed:signed by hand from the PubSub Admin. What does the lead subscriber do?',
      options: [
        'Converts the matching lead, same as a real signing',
        'Records SKIPPED: the event is marked as externally published and this CODE handler does not accept those',
        'Fails with a payload shape error',
        'Nothing is recorded at all',
      ],
      correct: 1,
      explanation: 'Every HTTP-driven publish stamps _emittedBy, and a CODE handler that has not opted in (ignoresExternalEvents / acceptsExternalEvents) is refused marked events: the delivery is SKIPPED with an "Externally published event … refused" error. Real signings must go through the stage engine. It also means the manual event could not have carried a real agreement id anyway.',
    },
    {
      scenario: 'In the planned bulk send, lead 1001\'s email goes out, but the after-send subscriber then fails to write the note. What should happen?',
      options: [
        'The email is sent again together with the retry',
        'Only the after-send subscriber is retried; the email is not sent again, and a permanent failure leaves a visible "sent, no note" state',
        'The whole send run is cancelled',
        'Nothing; the lead is simply never updated and nobody can tell',
      ],
      correct: 1,
      explanation: 'That is why status, note and follow-up are a separate subscriber from the send. Each has its own delivery row and retries. The email is already out and recorded in EmailMessage; the missing note must be a visible state rather than a silent one.',
    },
  ],
};

function Build({ build, onDone }: { build: PipelineBuild; onDone: () => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [tries, setTries] = useState(0);
  const byId = Object.fromEntries(build.pieces.map(p => [p.id, p]));
  // pieces are stored pre-shuffled, so the game looks the same on every visit
  const pool = build.pieces.filter(p => !chosen.includes(p.id));
  const exact = chosen.length === build.order.length && chosen.every((c, i) => c === build.order[i]);
  const [showAnswer, setShowAnswer] = useState(false);

  function add(id: string) { setChecked(false); setChosen(c => [...c, id]); }
  function remove(id: string) { setChecked(false); setChosen(c => c.filter(x => x !== id)); }
  function move(i: number, d: -1 | 1) {
    setChecked(false);
    setChosen(c => { const n = [...c]; const j = i + d; if (j < 0 || j >= n.length) return n; [n[i], n[j]] = [n[j]!, n[i]!]; return n; });
  }
  function check() { setChecked(true); setTries(t => t + 1); }

  return (
    <div className="plg">
      <h3 className="plg__title">{build.title}</h3>
      <p className="game__story">{build.intro}</p>

      <div className="game__label">Your pipeline ({chosen.length} / {build.order.length} real steps expected)</div>
      <ol className="plg__chosen">
        {chosen.length === 0 && <li className="plg__empty">Click pieces below to place them here, in order.</li>}
        {chosen.map((id, i) => {
          const p = byId[id]!;
          const ok = checked && build.order[i] === id;
          const bad = checked && build.order[i] !== id;
          return (
            <li key={id} className={`plg__piece ${ok ? 'plg__piece--ok' : ''} ${bad ? 'plg__piece--no' : ''}`}>
              <span className="plg__n">{i + 1}</span>
              <span className="plg__txt">
                {p.label}
                <small>{p.real}</small>
                {checked && (bad || p.decoy) && <em>{p.decoy ? 'Decoy: ' : 'Wrong place. '}{p.decoy ? p.why : ''}</em>}
              </span>
              <span className="plg__btns">
                <button onClick={() => move(i, -1)} aria-label="move up" disabled={i === 0}>↑</button>
                <button onClick={() => move(i, 1)} aria-label="move down" disabled={i === chosen.length - 1}>↓</button>
                <button onClick={() => remove(id)} aria-label="remove">✕</button>
              </span>
            </li>
          );
        })}
      </ol>

      <div className="game__label">Pieces</div>
      <div className="plg__pool">
        {pool.map(p => (
          <button key={p.id} className="plg__card" onClick={() => add(p.id)}>
            {p.label}
            <small>{p.real === 'decoy' ? '?' : p.real}</small>
          </button>
        ))}
        {pool.length === 0 && <span className="plg__empty">No pieces left.</span>}
      </div>

      {!exact || !checked ? (
        <div className="plg__row">
          <button className="activity__check-btn activity__check-btn--ready" onClick={check} disabled={chosen.length === 0}>Check my pipeline</button>
          {checked && !exact && (
            <div className="plg__fb">
              {chosen.some(id => byId[id]!.decoy) && <p>At least one decoy is still in. Read the notes on the red rows.</p>}
              {chosen.length < build.order.length && <p>Steps are missing ({build.order.length - chosen.filter(id => !byId[id]!.decoy).length} real ones still to place).</p>}
              {chosen.length >= build.order.length && !chosen.some(id => byId[id]!.decoy) && <p>All real steps are in, but not in this order. Think: what has to exist before the next step can run?</p>}
              {tries >= 2 && <button className="game__hint" onClick={() => setShowAnswer(true)}>Show the answer</button>}
            </div>
          )}
        </div>
      ) : (
        <div className="activity__result">
          <div className="activity__result-score">✓ That is the real order{tries === 1 ? ', first try' : ''}</div>
          <ol className="plg__why">
            {build.order.map(id => <li key={id}><strong>{byId[id]!.label}</strong><br />{byId[id]!.why}</li>)}
          </ol>
          <p className="activity__result-text"><strong>Decoys and why they are wrong</strong></p>
          <ul className="plg__why">
            {build.pieces.filter(p => p.decoy).map(p => <li key={p.id}><strong>{p.label}</strong><br />{p.why}</li>)}
          </ul>
          <button className="activity__next-btn" onClick={onDone}>Next →</button>
        </div>
      )}
      {showAnswer && !exact && (
        <ol className="plg__why">
          {build.order.map(id => <li key={id}><strong>{byId[id]!.label}</strong></li>)}
        </ol>
      )}
    </div>
  );
}

function WhatIfRound({ items, onComplete, completeLabel }: { items: WhatIf[]; onComplete: () => void; completeLabel: string }) {
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const q = items[i]!;
  const done = pick !== null;
  const last = i === items.length - 1;
  function choose(n: number) {
    if (done) return;
    setPick(n);
    if (n === q.correct) setScore(s => s + 1);
  }
  return (
    <div className="plg">
      <div className="game__progress">What if… {i + 1} / {items.length} · score {score}</div>
      <div className="vg__card">
        <p className="vg__scenario">{q.scenario}</p>
        <div className="vg__options">
          {q.options.map((o, n) => (
            <button
              key={n}
              className={`vg__opt ${done ? (n === q.correct ? 'vg__opt--ok' : n === pick ? 'vg__opt--no' : 'vg__opt--dim') : ''}`}
              onClick={() => choose(n)}
            >{o}</button>
          ))}
        </div>
        {done && <div className={`vg__why ${pick === q.correct ? 'vg__why--ok' : ''}`}>{q.explanation}</div>}
      </div>
      {done && (
        last
          ? <button className="activity__next-btn" onClick={onComplete}>{completeLabel} ({score}/{items.length})</button>
          : <button className="activity__next-btn" onClick={() => { setI(x => x + 1); setPick(null); }}>Next scenario →</button>
      )}
    </div>
  );
}

export default function PipelineGame({ activity, onComplete, completeLabel = 'Continue to quiz →' }: { activity: PipelineActivity; onComplete: () => void; completeLabel?: string }) {
  const [stage, setStage] = useState(0); // 0..builds-1 builds, then what-ifs
  const buildCount = activity.builds.length;
  return (
    <div className="activity game">
      <p className="activity__prompt">{activity.prompt}</p>
      <div className="game__progress">
        {stage < buildCount ? `Round 1 · pipeline ${stage + 1} / ${buildCount}` : 'Round 2 · what happens if…'}
      </div>
      {stage < buildCount
        ? <Build key={stage} build={activity.builds[stage]!} onDone={() => setStage(s => s + 1)} />
        : <WhatIfRound items={activity.whatifs} onComplete={onComplete} completeLabel={completeLabel} />}
    </div>
  );
}
