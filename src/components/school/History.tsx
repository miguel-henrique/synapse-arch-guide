import { Callout, Section } from '../kit/Kit';
import './school.css';

// PubSub course module: where pub/sub came from. General, well-known facts only, no dates:
// the point is the chain "a problem appeared, this was invented to fix it, and
// it brought a new problem". The last rung is Synapse's own answer.

interface Rung {
  n: string;
  color: string;
  tag: string;
  title: string;
  draw: string[];
  before: string;
  arose: string;
  solved: string;
  cost: string;
  now: string;
}

const RUNGS: Rung[] = [
  {
    n: '📞', color: 'var(--text-dim)', tag: 'Where everyone starts',
    title: 'Direct calls: the caller knows the callee',
    draw: ['Agreements code', '→ call →', 'Leads code', '→ call →', 'Email code'],
    before: 'One program, one function calls the next. Later, programs call each other over a network (remote procedure calls, HTTP APIs). It is simple and you get an answer back immediately.',
    arose: 'Nothing arose; this is the default. The caller imports, or knows the address of, everything it needs to trigger.',
    solved: 'Simplicity. The caller can use the result and handle an error right there.',
    cost: 'Tight coupling. To add "also convert the lead" you edit the agreement code. If the callee is down or slow, the caller fails or waits. Every new reaction grows the caller, and the caller must be redeployed.',
    now: 'This is what Synapse doctrine §8 forbids for automation: no business code calls a mail, SMS or webhook provider, and the agreement code does not know leads exist.',
  },
  {
    n: '📬', color: 'var(--blue)', tag: 'Mailboxes and queues',
    title: 'Message queues: leave it in a mailbox',
    draw: ['Producer', '→ put →', '[ queue ]', '→ take →', 'Consumer'],
    before: 'Systems needed to hand work to each other without both being up at the same moment, and without the sender waiting for the slow part.',
    arose: 'Message-oriented middleware: a broker that stores messages durably until a consumer takes them. Commercial products (IBM MQ is the classic example) came first, each with its own API and wire format. Then AMQP (Advanced Message Queuing Protocol) was defined as an open protocol so clients and brokers from different vendors could interoperate; RabbitMQ is a well-known broker built around it, with exchanges, queues and bindings.',
    solved: 'Decoupling in time (the consumer can be down) and load smoothing (a burst waits in the queue). Delivery guarantees and acknowledgements: a message is removed only after the consumer says it handled it.',
    cost: 'A queue is point to point: each message is taken by ONE consumer. To tell three systems about one thing, the producer must put three messages in three queues, so it again knows who cares.',
    now: 'Synapse keeps this property: the event is stored in Postgres and then Kafka before any handler runs, so handlers can be slow or down. Retries with backoff are the same "do not remove it until it worked" idea.',
  },
  {
    n: '📻', color: 'var(--teal)', tag: 'Publish / subscribe and brokers',
    title: 'Pub/sub: announce to a topic, anyone may listen',
    draw: ['Publisher', '→ topic →', '[ broker ]', '→ copy →', 'Subscriber A', '→ copy →', 'Subscriber B'],
    before: 'The one-message-to-one-consumer limit of queues. Producers still had to know every consumer.',
    arose: 'Topic-based publish/subscribe. The Java Message Service (JMS) API offered both queues (one receiver) and topics (every subscriber gets a copy). AMQP brokers added topic exchanges where subscribers bind with wildcard patterns, and MQTT (a lightweight protocol common with devices) uses topic filters the same way. Apache Kafka made the topic a distributed, append-only log that keeps messages for a configured time; each consumer group tracks its own position, so a new subscriber can even read history. Google Cloud Pub/Sub is a managed service with topics and subscriptions and at-least-once delivery.',
    solved: 'The producer depends only on a topic name; consumers depend only on a topic name. A new reaction is a new subscription, with no change to the producer. Fan-out comes free.',
    cost: 'You lose the direct answer ("did it work?") and the call stack ("who reacts to this?"). Brokers usually deliver at-least-once, so the same message can arrive twice and consumers must be idempotent. Flows become the sum of subscriptions, which is harder to see.',
    now: 'Synapse has exactly this: topics, subscribers with wildcard patterns, at-least-once delivery from Kafka, and a unique delivery row to absorb duplicates. The Admin screens exist because "who reacts to this?" must be answerable.',
  },
  {
    n: '🪝', color: 'var(--orange-l)', tag: 'Across companies',
    title: 'Webhooks: pub/sub over plain HTTP',
    draw: ['Service', '→ POST to your URL →', 'Your server'],
    before: 'Brokers are great inside one company. Between companies you cannot share a Kafka cluster, but everyone has HTTP.',
    arose: 'A subscriber gives the publisher a URL. When something happens, the publisher POSTs the event there. Payment providers, git hosts and chat platforms all work this way.',
    solved: 'Event notification between organisations with no shared infrastructure and no polling ("has anything changed yet?" every minute).',
    cost: 'You must rebuild what a broker gave you: retries when the endpoint is down, signatures so you can trust the sender, and handling of duplicate or out-of-order deliveries.',
    now: 'Synapse speaks both directions. An API subscriber is an outgoing webhook; POST /pubsub/v1/publish/{topic} is the incoming door (per-topic auth, never creates a topic).',
  },
  {
    n: '⚡', color: 'var(--purple-l)', tag: 'A way of designing',
    title: 'Event-driven design: events are facts',
    draw: ['"Agreement signed"', '(a fact, past tense)', '→ many reactions'],
    before: 'Having the pieces (queues, topics, webhooks) did not tell teams what to put in them. Messages were often commands in disguise ("send the welcome email").',
    arose: 'Name events for what happened, not for what someone should do. Two styles: an event can be a thin notification ("agreement 7 changed, go look") or carry the state. Reactions can be choreographed (each service reacts to the last event, no conductor) or orchestrated (a central workflow tells each step what to do). The transactional outbox pattern appeared to keep "write to the database" and "announce it" from drifting apart: write the event in the same database first, relay it later.',
    solved: 'Systems that can grow reactions without editing the thing that changed, and a record of what happened.',
    cost: 'Choreography has no single place that shows the whole flow. Naming discipline matters, because a topic name becomes a permanent API.',
    now: 'Synapse doctrine §8 and §9: topics are event-shaped (domain:resource:action), the event is written to Postgres before Kafka (outbox), and lifecycle reactions are choreographed.',
  },
  {
    n: '🧬', color: 'var(--green)', tag: 'Synapse\'s own twist',
    title: 'Topics derived from List rows',
    draw: ['STAGE List item', '→ transitions →', 'seedPubSubTopics', '→ one topic per move →', 'pubsubTopic rows'],
    before: 'In most systems a developer invents topic names by hand and nobody is sure the list is complete or spelled the same twice.',
    arose: 'In Synapse a lifecycle (agreement stages, lead statuses, organization status) is already a List: each item declares which moves are allowed in its metadata (transitions). The topic seeder turns every declared move into a registered topic with a five-slot name: {scope}:{resource}:{from}:stage-changed:{to}. The stage engine announces on that name after every real move. Subscribers are rows too, so what reacts is data as well; only the handler is code. Even the rule ("a signed agreement converts the lead") is List metadata: advancesLeadTo on the stage item.',
    solved: 'The vocabulary has one source. A move that the List does not declare cannot happen and has no topic; a move that does happen is always announced. New stages produce new topics by running a seeder, with no hand-typed names.',
    cost: 'Rows the code reads do not exist until a seeder creates them, and no deploy runs seeders. That is why "seed:modules" and "seedLifecycleSubscribers" show up in deploy checklists.',
    now: 'You will watch this happen in the “One signing, animated” module: one drag of an agreement to Signed, and a lead moves to Converted with neither module calling the other.',
  },
];

export default function History() {
  return (
    <>
      <Section
        label="Start here"
        title="Where pub/sub came from"
        intro={
          <p>
            Pub/sub was not invented to be clever. Each step below is a fix for a pain the step before it caused. Read the
            cards as a chain: <em>problem → invention → what it solved → the new problem it brought</em>. The last card is why
            Synapse looks the way it does. (Facts here are general and well known; there are no dates on purpose, because the
            order matters more than the year.)
          </p>
        }
      >
        <div className="sc-ladder">
          {RUNGS.map(r => (
            <div className="sc-rung" key={r.title} style={{ '--c': r.color } as React.CSSProperties}>
              <div className="sc-rung__n">{r.n}</div>
              <div className="sc-rung__body">
                <div className="sc-rung__tag">{r.tag}</div>
                <div className="sc-rung__h">{r.title}</div>
                <div className="sc-rung__draw">
                  {r.draw.map((d, i) => (d.startsWith('→') ? <span key={i} className="sc-arrow">{d}</span> : <span key={i} className="sc-box">{d}</span>))}
                </div>
                <div className="sc-rung__grid">
                  <div className="sc-rung__cell"><b>The pain</b>{r.before}</div>
                  <div className="sc-rung__cell"><b>What arose</b>{r.arose}</div>
                  <div className="sc-rung__cell"><b>What it solved</b>{r.solved}</div>
                </div>
                <div className="sc-rung__grid" style={{ gridTemplateColumns: '1fr' }}>
                  <div className="sc-rung__cell" style={{ borderLeft: '3px solid var(--pink)' }}><b>…and the new problem</b>{r.cost}</div>
                </div>
                <div className="sc-rung__now">▸ In Synapse: {r.now}</div>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section label="Side by side" title="The same news, five ways">
        <div className="kit-table-wrap">
          <table className="sc-map">
            <thead>
              <tr><th>Style</th><th>Who knows whom</th><th>How many receivers</th><th>Receiver down?</th><th>Typical duplicate risk</th></tr>
            </thead>
            <tbody>
              <tr><td>Direct call</td><td>Caller knows callee</td><td>The ones it calls</td><td>Caller fails or waits</td><td>Low (one call)</td></tr>
              <tr><td>Queue</td><td>Producer knows the queue</td><td>One consumer per message</td><td>Message waits</td><td>Retries can repeat</td></tr>
              <tr><td>Pub/sub topic</td><td>Only the topic name</td><td>Every subscriber, own copy</td><td>Each subscriber retried alone</td><td>At-least-once: expect repeats</td></tr>
              <tr><td>Webhook</td><td>Publisher knows each URL</td><td>Each URL registered</td><td>Retry logic is yours</td><td>Yes, plus out of order</td></tr>
              <tr><td>Synapse topic from a List row</td><td>Only the name, derived from the List</td><td>Every matching subscriber row</td><td>Retried (3 attempts), then a FAILED row</td><td>Unique delivery row + safe handler</td></tr>
            </tbody>
          </table>
        </div>
        <Callout kind="info" title="Synapse is a hybrid, on purpose">
          It uses Postgres as the durable outbox, Kafka (Redpanda) as the relay, and in-process functions as the consumers.
          That is why you will hear three words for the same thing: <em>event</em> (the row), <em>message</em> (what travels
          on Kafka) and <em>delivery</em> (one subscriber's turn). In this course they always mean the row, the Kafka record
          carrying it, and the PubSubDelivery row.
        </Callout>
      </Section>
    </>
  );
}
