import { useEffect, useMemo, useState } from 'react';
import { Callout, Files, Section } from '../kit/Kit';
import './school.css';

// PubSub course module: "Pub/sub like I'm 5". A town noticeboard, mapped piece by piece to
// the real Synapse names. Every real name below was checked against the code on
// origin/stage (Dec 2026): pubsubService.ts, pubsubWorker.ts,
// subscriberExecutionService.ts, subscriberChannelDelivery.ts.

type Who = 'idle' | 'on' | 'skip' | 'sleep';
interface Frame {
  log: string;
  card: { left: string; top: string; opacity: number };
  pinned: boolean;
  shop: Who;
  teacher: Who;
  neighbour: Who;
  lost: boolean;
}

const BAKER = { left: '6%', top: '38%' };
const BOARD = { left: '41%', top: '34%' };
const SHOP = { left: '78%', top: '10%' };
const NEIGH = { left: '78%', top: '62%' };

function buildFrames(sleepy: boolean, twice: boolean): Frame[] {
  const base: Frame = { log: '', card: { ...BAKER, opacity: 0 }, pinned: false, shop: 'idle', teacher: 'idle', neighbour: 'idle', lost: false };
  const f: Frame[] = [];
  const add = (p: Partial<Frame>) => f.push({ ...(f[f.length - 1] ?? base), ...p });
  add({ log: 'The baker finishes the loaves and writes a card: "bread is ready".', card: { ...BAKER, opacity: 1 } });
  add({ log: 'The card goes on the board. In Synapse: a PubSubEvent row is written to Postgres, topic = the board.', card: { ...BOARD, opacity: 1 }, pinned: true });
  add({ log: 'The courier checks every sign-up sheet. Shopkeeper and Neighbour asked for bread cards; the Teacher did not.', card: { ...BOARD, opacity: 0 }, teacher: 'skip' });
  add({ log: 'A copy goes to the Shopkeeper. He does his chore. Receipt book: ✓ DELIVERED (1 attempt).', card: { ...SHOP, opacity: 1 }, shop: 'on' });
  if (!sleepy) {
    add({ log: 'A copy goes to the Neighbour. She does her chore. Receipt book: ✓ DELIVERED.', card: { ...NEIGH, opacity: 1 }, shop: 'idle', neighbour: 'on' });
  } else {
    add({ log: 'The Neighbour is asleep. Attempt 1 fails. Wait 2 seconds.', card: { ...NEIGH, opacity: 1 }, shop: 'idle', neighbour: 'sleep' });
    add({ log: 'Attempt 2 fails. Wait 4 seconds (the wait doubles each time).' });
    add({ log: 'Attempt 3 fails. No more tries. Receipt book: ✗ FAILED, error saved, and an alert text goes out to the alert contacts.', card: { ...NEIGH, opacity: 0 }, lost: true });
  }
  if (twice) {
    add({ log: 'The courier trips and brings the same card to the Shopkeeper again.', card: { ...SHOP, opacity: 1 }, shop: 'on' });
    add({ log: 'Receipt book already has ✓ for (this card, Shopkeeper). Nothing happens. That is idempotency.', card: { ...SHOP, opacity: 0 }, shop: 'idle' });
  }
  add({ log: 'Done. One card, two deliveries, no villager was ever called by the baker.', shop: 'idle', neighbour: sleepy ? 'sleep' : 'idle' });
  return f;
}

function Scene() {
  const [sleepy, setSleepy] = useState(false);
  const [twice, setTwice] = useState(false);
  const frames = useMemo(() => buildFrames(sleepy, twice), [sleepy, twice]);
  const [i, setI] = useState(-1);
  const [run, setRun] = useState(0);

  useEffect(() => { setI(-1); }, [sleepy, twice]);
  useEffect(() => {
    if (i < 0 || i >= frames.length - 1) return;
    const t = setTimeout(() => setI(x => x + 1), 1900);
    return () => clearTimeout(t);
  }, [i, frames.length, run]);

  const fr = i >= 0 ? frames[i]! : null;
  const cls = (w: Who | undefined) => (w === 'on' ? 'sc-actor--on' : w === 'sleep' ? 'sc-actor--sleep' : w === 'skip' ? 'sc-actor--skip' : '');
  const finished = i >= frames.length - 1;

  return (
    <>
      <div className="sc-btns">
        <button className="ps-chip ps-chip--on" onClick={() => { setI(0); setRun(r => r + 1); }}>
          {i < 0 ? '▶ Play the story' : finished ? '↻ Play again' : '↻ Restart'}
        </button>
        <button className={`ps-chip ${sleepy ? 'ps-chip--on' : ''}`} onClick={() => setSleepy(s => !s)} aria-pressed={sleepy}>
          {sleepy ? '✓ ' : ''}The Neighbour is asleep (handler keeps failing)
        </button>
        <button className={`ps-chip ${twice ? 'ps-chip--on' : ''}`} onClick={() => setTwice(s => !s)} aria-pressed={twice}>
          {twice ? '✓ ' : ''}The courier delivers a card twice
        </button>
      </div>
      <div className="sc-scene" aria-live="polite">
        <div className="sc-col">
          <div className="sc-col__t">Publisher</div>
          <div className={`sc-actor ${i === 0 ? 'sc-actor--on' : ''}`}>
            <span className="sc-actor__em">🧑‍🍳</span>
            <b>The baker</b>
            <span className="sc-actor__real">advanceAndAnnounce → emitTopicEvent</span>
          </div>
          <span className="sc-note">Writes a card. Never knows who reads it.</span>
        </div>

        <div className="sc-col">
          <div className="sc-col__t">Topic</div>
          <div className="sc-board">
            <div className="sc-board__t">TOWN NOTICEBOARD</div>
            <div className="sc-board__real">topic: bakery:bread:*:ready:*</div>
            {fr?.pinned && <div className="sc-pinned" key={run}>bread is ready<small>PubSubEvent #1</small></div>}
          </div>
          <span className="sc-note">A named place, not a person. In Synapse a row of the List <code>pubsubTopic</code>.</span>
        </div>

        <div className="sc-col">
          <div className="sc-col__t">Subscribers</div>
          <div className={`sc-actor ${cls(fr?.shop)}`}>
            <span className="sc-actor__em">🧑‍💼</span>
            <b>Shopkeeper</b>
            <span className="sc-actor__real">wants: bread cards</span>
          </div>
          <div className={`sc-actor ${cls(fr?.teacher)}`}>
            <span className="sc-actor__em">🧑‍🏫</span>
            <b>Teacher</b>
            <span className="sc-actor__real">wants: school cards</span>
          </div>
          <div className={`sc-actor ${cls(fr?.neighbour)}`}>
            <span className="sc-actor__em">{fr?.neighbour === 'sleep' ? '😴' : '🧑‍🌾'}</span>
            <b>Neighbour</b>
            <span className="sc-actor__real">wants: bread cards</span>
          </div>
        </div>

        {fr && <div className="sc-card" style={{ left: fr.card.left, top: fr.card.top, opacity: fr.card.opacity }}>bread is ready</div>}
        <div className={fr?.lost ? 'sc-lost' : 'sc-lost sc-lost--empty'}>
          {fr?.lost ? '🧺 Lost-and-found: FAILED delivery row (the dead letter)' : '🧺 Lost-and-found (empty)'}
        </div>
      </div>
      <p className="sc-note" style={{ minHeight: '2.6em' }}>
        {fr ? fr.log : 'Press play. Watch which pieces move, and which ones never talk to each other.'}
      </p>
    </>
  );
}

const MAP: { em: string; town: string; real: string; where: string }[] = [
  { em: '📋', town: 'The noticeboard (one place for one kind of news)', real: 'Topic', where: 'A row of the List pubsubTopic. Name = permanent address, e.g. agreements:service-agreement:proposal:stage-changed:signed. See it: PubSub Admin → Topics.' },
  { em: '🧑‍🍳', town: 'The baker who pins a card', real: 'Publisher', where: 'Any code that announces: emitTopicEvent / emitExplicitTopics (services/pubsubService.ts). For a stage move, advanceAndAnnounce does it for you.' },
  { em: '📝', town: 'One card on the board', real: 'Event', where: 'A PubSubEvent row: topicId + payload (JSON). Written to Postgres first. See it: PubSub Admin → Events.' },
  { em: '✍️', town: 'A villager\'s sign-up sheet ("tell me about bread cards")', real: 'Subscriber row', where: 'A row of the List pubsubSubscriber, bound to one topic or to a pattern with * wildcards. Rows, not code: an operator can switch one off.' },
  { em: '🧹', town: 'The chore the villager does when told', real: 'Handler', where: 'A function registered by name (registerPubSubCodeHandler). The subscriber row\'s config.code.handler names it, e.g. lead.lifecycle.advance. The only part that is code.' },
  { em: '🛵', town: 'The courier who carries cards from the baker\'s desk to the board and out', real: 'Enqueue loop + Kafka (Redpanda)', where: 'workers/pubsubWorker.ts claims unsent events, produces them to the Kafka topic "pubsub-events", and the deliver loop reads them back.' },
  { em: '📒', town: 'The receipt book: one tick per (card, villager)', real: 'Delivery', where: 'A PubSubDelivery row, unique on (eventId, subscriberId). Status PENDING, ENQUEUED, RETRYING, DELIVERED, FAILED or SKIPPED, plus attempts and lastError.' },
  { em: '🔁', town: 'Villager tries again, waiting longer each time', real: 'Retry', where: 'CODE and EMAIL subscribers: up to config.code.retries attempts (default 3, max 10), wait = backoff x 2^(attempt-1). The lifecycle seeder sets 3 and 2000 ms, so waits of 2 s then 4 s.' },
  { em: '🧺', town: 'Lost-and-found tray for cards that could not be handled', real: 'Dead letter = a FAILED delivery row', where: 'Synapse has no separate dead-letter queue. After the last attempt the delivery is FAILED with lastError, an alert text goes out, and redelivery skips it (a FAILED row is terminal).' },
  { em: '✅', town: '"Already ticked? Then do nothing."', real: 'Idempotency', where: 'Two layers: the unique delivery row stops a second run of the same (event, subscriber), and the handler itself must be safe to run twice.' },
  { em: '🌟', town: '"Any card about bread, from any shelf"', real: 'Topic pattern', where: 'agreements:service-agreement:*:stage-changed:* : * matches any value in a slot. One subscriber row hears every move.' },
];

export default function Kid() {
  return (
    <>
      <Section
        label="Start here"
        title="Pub/sub like I'm 5"
        intro={
          <>
            <p>
              A town has a <strong>noticeboard</strong>. When the baker finishes the bread, she does not run to every house. She
              pins a card and goes back to baking. Anyone who cares has already written their name on a sign-up sheet for "bread
              cards". A courier checks the sheets and brings each person a copy. If the Teacher never signed up for bread cards,
              the Teacher never hears about bread. (A radio station works the same way: the station does not know who has a
              radio on, and a topic is the frequency.)
            </p>
            <p>
              That is the whole idea. The baker and the villagers never talk to each other. Add a new villager tomorrow and the
              baker's job does not change. Now play it, and then read the table that gives each piece its real Synapse name.
            </p>
          </>
        }
      >
        <Scene />
        <Callout kind="tip" title="Try this in the scene">
          Turn on <em>the Neighbour is asleep</em>. Watch the Shopkeeper still get his card: one villager failing never blocks
          another, because each (card, villager) pair has its own receipt. Then turn on <em>delivers a card twice</em> and watch
          the receipt book stop the repeat.
        </Callout>
      </Section>

      <Section
        label="The dictionary"
        title="Every piece of the story, with its real Synapse name"
        intro={<p>Keep this table open when you read code. If a word in the docs confuses you, find its row here.</p>}
      >
        <div className="kit-table-wrap">
          <table className="sc-map">
            <thead><tr><th>In the town</th><th>In Synapse</th><th>Where it is, exactly</th></tr></thead>
            <tbody>
              {MAP.map(r => (
                <tr key={r.real}>
                  <td><span className="em">{r.em}</span>{r.town}</td>
                  <td><strong>{r.real}</strong></td>
                  <td>{r.where}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Callout kind="info" title="Two things the town story hides">
          <strong>1.</strong> Synapse topics are not Kafka topics. There is one Kafka topic ("pubsub-events") for everything; a
          Synapse topic is a name inside the payload, resolved to a List row. <strong>2.</strong> The baker's announcement and
          the villagers' chores happen at different times, in different processes. The card sits in Postgres first (the
          "outbox"), so a crash between the two does not lose an event that was already written.
        </Callout>
        <Files items={[
          { path: 'apps/web-services/src/services/pubsubService.ts', note: 'emitPubSubEvent / emitExplicitTopics / emitTopicEvent: the baker pins a card' },
          { path: 'apps/web-services/src/workers/pubsubWorker.ts', note: 'the courier: enqueue loop and deliverLoop' },
          { path: 'apps/web-services/src/services/subscriberExecutionService.ts', note: 'the receipt book: idempotency check, upsert of the delivery row' },
          { path: 'apps/web-services/src/services/subscriberChannelDelivery.ts', note: 'withDeliveryRetries and deliverCode: the retries and the chore' },
        ]} />
      </Section>
    </>
  );
}
