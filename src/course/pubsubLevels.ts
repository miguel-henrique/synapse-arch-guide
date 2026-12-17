// PubSub levels (12–14): the event machine, a worked case study, then the school.
// Level 12 teaches the pieces; level 13 follows one real feature end to end:
// "a lead moves to Converted when its customer signs" (ci-connect PR #2114).
// Sources: docs/pubsub/README.md, docs/architecture/DOCTRINE.md §8, and the
// code on origin/stage (leadLifecycleAdvance.ts, seed-LifecycleSubscribers.ts,
// modules/agreements/module.json). Deep Dives → PubSub has the full pipeline.
import type { Level } from '../pages/CoursePage';
import { PIPELINE_ACTIVITY } from './games/PipelineGame';

export const PUBSUB_LEVELS: Level[] = [
  // ── LEVEL 12 ─────────────────────────────────────────────────────────────
  {
    id: 12,
    title: 'PubSub: Announce, Don\'t Call',
    subtitle: 'Topics, events, subscribers, deliveries, and the five-slot address',
    icon: '📣',
    color: 'var(--pink)',
    intro: {
      headline: 'The code that changes something never knows who cares.',
      body: [
        'Think of a notice board in an office. When a deal is signed, someone pins a card: "Agreement 7 moved from proposal to signed." They do not walk to Sales, Billing and Support to tell each person. Anyone who cares about that kind of card has already put their name on the board. That is PubSub: the code that makes a change announces it, and other code reacts. Neither side calls the other.',
        'The payoff is in the word "adding". To add a reaction ("when a deal is signed, also do X") you add a subscriber. You never edit the code that signs the deal. Doctrine §8 says it flatly: all automation goes through pubsub. No business code calls a mail, SMS or webhook provider directly.',
        'There are five pieces. A TOPIC is a named kind of event. An EVENT is one occurrence on a topic, with a JSON payload. A SUBSCRIBER says "when this topic (or any topic matching this pattern) happens, do this". A DELIVERY is one event handed to one subscriber, with a status. A HANDLER is the function a CODE subscriber runs, registered by name.',
        'Which of those are code? Only the handler. Topics and subscribers are rows (items of the Lists pubsubTopic and pubsubSubscriber), so you can see and switch them in Admin → PubSub. Events and deliveries are real tables because they are history, not vocabulary.',
        'Topic names are addresses with five slots: scope:resource:resourceContext:event:eventContext. For a stage move the stage engine fills them as agreements:service-agreement:proposal:stage-changed:signed: the module, the thing, the stage it left, the word stage-changed, the stage it reached. An empty slot is legal and means "not stated here".',
        'A subscriber binds to one topic or to a PATTERN. In a pattern, * means any value in that slot (including empty) and {a,b} means one of those values. So agreements:service-agreement:*:stage-changed:* hears every stage move of an agreement, and one row covers every edge of the machine. That is also why topic names are API: patterns, recipes and outside callers all hold the name.',
        'Where do stage topics come from? Every STAGE List declares its moves in item metadata (transitions). The topic seeder turns each declared move into a topic. New moves mean new topics, and a seeder must run to create them.',
      ],
      highlight: 'Announce what happened (an event), never what someone should do about it. Reactions are rows that listen by pattern.',
    },
    concepts: [
      {
        icon: '📌',
        discipline: 'Design Patterns',
        term: 'Observer / Publish–Subscribe',
        body: 'The Observer pattern lets an object notify dependents without knowing them. Pub/sub adds a named channel between the two so they do not even share a reference. The producer depends on a topic name, the consumer depends on a topic name, and nothing depends on the other side.',
      },
      {
        icon: '🧭',
        discipline: 'Messaging',
        term: 'Topic exchange with wildcards',
        body: 'The five-slot address with * and {a,b} is the same idea as an AMQP/RabbitMQ topic exchange or MQTT topic filters: routing keys split into slots, subscribers bind with wildcards. The name is structured data, so putting the id and outcome into it lets one subscriber listen to a whole family.',
      },
      {
        icon: '📮',
        discipline: 'Distributed Systems',
        term: 'Transactional outbox',
        body: 'The event is written to Postgres first, as a durable row. A relay loop then claims pending rows (FOR UPDATE SKIP LOCKED) and produces them to Kafka. The write and the announcement are decoupled, and any number of worker replicas can run the loop without sending an event twice.',
      },
      {
        icon: '🔁',
        discipline: 'Distributed Systems',
        term: 'At-least-once delivery + idempotent consumer',
        body: 'Kafka may redeliver. So the delivery row is unique per (event, subscriber), and handlers are written so that running twice changes nothing. "Effectively once" is built from at-least-once plus idempotency, not from a promise the network cannot keep.',
      },
    ],
    docRefs: [
      { file: 'docs/pubsub/README.md', note: 'The pipeline, topic and subscriber model. Also in the Docs tab and Deep Dives → PubSub.' },
      { file: 'docs/architecture/DOCTRINE.md', note: '§8 — all automation through pubsub; §9 nomenclature is API.' },
      { file: 'libs/types/src/lib/erp/topic.ts', note: 'The five-slot grammar, the pattern matcher and generateTopics.' },
    ],
    activity: {
      kind: 'topicmatch',
      prompt: 'Each round shows a subscriber\'s pattern. Tick every emitted topic it would receive, then reveal. Slot order is scope · resource · resourceContext · event · eventContext, and ∅ marks an empty slot.',
      topics: [
        'agreements:service-agreement:proposal:stage-changed:signed',
        'agreements:service-agreement:signed:stage-changed:active',
        'agreements:service-agreement:opportunity:stage-changed:proposal',
        'agreements:service-agreement:proposal:stage-changed:lost',
        'agreements:service-agreement::created:',
        'crm:lead:new:stage-changed:converted',
        'crm:lead:follow-up:stage-changed:converted',
        'crm:lead:new:stage-changed:contacted',
        'crm:lead::created:',
      ],
      rounds: [
        { pattern: 'agreements:service-agreement:proposal:stage-changed:signed', plain: 'an exact topic, no wildcards', lesson: 'One topic, one edge of the agreement machine. Exact binding is how a subscriber says "only this move", like the proposal email that fires only on opportunity → proposal.' },
        { pattern: 'agreements:service-agreement:*:stage-changed:*', plain: 'any stage move of an agreement', lesson: 'Four moves match, the creation does not (its event is "created", not "stage-changed"). This is the pattern the organization and lead lifecycle subscribers use: one row hears every declared edge, and the handler decides from List metadata whether to act.' },
        { pattern: 'agreements:service-agreement:*:stage-changed:{signed,active}', plain: 'any move that lands on signed or active', lesson: '{a,b} means "one of". Careful with this trick though: the real subscriber listens to every move and reads advancesLeadTo from the List, so the list of winning stages stays data you can edit, not a pattern you must redeploy.' },
        { pattern: 'crm:lead:*:stage-changed:converted', plain: 'a lead became Converted, from any stage', lesson: 'Anything that wants to react to "a lead was won" subscribes here. The lead handler announces each move on this very topic, so chains form without anyone calling anybody.' },
        { pattern: 'crm:lead:*:*:*', plain: 'everything about leads', lesson: '* also matches an EMPTY slot, which is why the creation topic (empty resourceContext and eventContext) matches too. An empty slot in a pattern, by contrast, matches only empty, so crm:lead::created: is not the same as crm:lead:*:created:*.' },
      ],
    },
    questions: [
      {
        q: 'Which of the five PubSub pieces is actually code?',
        options: [
          'Topics',
          'Subscribers',
          'Handlers (the function a CODE subscriber runs)',
          'Deliveries',
        ],
        correct: 2,
        explanation: 'Topics and subscribers are List items (rows), events and deliveries are tables. Only the handler is a function, registered by name in code and referenced from the subscriber\'s config.',
      },
      {
        q: 'Why does a subscriber on agreements:service-agreement:*:stage-changed:* need no list of every stage edge?',
        options: [
          'The * wildcard matches any value in that slot, so one row hears every declared move',
          'Subscribers are created automatically for every topic',
          'Kafka forwards all events to all subscribers',
          'The stage engine calls each subscriber by name',
        ],
        correct: 0,
        explanation: 'Patterns match slot by slot, and * accepts anything in its slot. The subscriber then reads the rule from the List metadata of the stage that was reached.',
      },
      {
        q: 'A PubSubEvent is written to Postgres before it reaches Kafka. Why?',
        options: [
          'Kafka cannot store JSON',
          'It makes the event durable and inspectable first; a relay loop moves pending rows to Kafka',
          'To avoid needing topics',
          'Postgres is faster than Kafka',
        ],
        correct: 1,
        explanation: 'This is the outbox pattern. The row survives crashes and can be seen in Admin → PubSub → Events, and the relay claims pending rows with SKIP LOCKED so replicas never double-send.',
      },
      {
        q: 'Which topic name follows the "event-shaped, not delivery-shaped" rule?',
        options: [
          'send-welcome-email',
          'notify-sales-team',
          'crm:lead:new:stage-changed:converted',
          'email-the-customer-now',
        ],
        correct: 2,
        explanation: 'A topic says what happened. What to do about it belongs in subscriber rows, so recipients and wording can change without a deploy and a second reaction needs no change to the emitter.',
      },
    ],
  },

  // ── LEVEL 13 ─────────────────────────────────────────────────────────────
  {
    id: 13,
    title: 'Case Study: Lead → Converted',
    subtitle: 'One signing, followed through every layer (PR #2114)',
    icon: '🎯',
    color: 'var(--teal-l)',
    intro: {
      headline: 'When the customer signs, the lead should close itself.',
      body: [
        'The business problem. Sales keeps a lead open until someone remembers to close it by hand. After the customer signs the deal, the lead stays at New or Follow up. Pipeline counts are inflated, reps are told to chase customers who already pay, and reports cannot say which campaign produced a customer.',
        'The design. Moving an agreement to Signed or Active already announces a topic. So the feature adds no new topic and no new table. It adds one subscriber row and one handler, and it keeps the RULE in a List: the serviceAgreementStage items "signed" and "active" carry metadata advancesLeadTo = "converted". Same shape as the existing advancesOrganizationTo, which moves the organization to Customer.',
        'The walk, in order. (1) Staff drag the agreement to Signed, or the customer signs the deck, and the code calls the stage engine. (2) The engine loads the machine from the List, refuses a move the List does not declare, and writes the row with a compare-and-set. (3) After the write it announces agreements:service-agreement:proposal:stage-changed:signed. (4) The worker delivers the event to every active subscriber whose pattern matches, one PubSubDelivery each. (5) The CODE subscriber runs handler lead.lifecycle.advance, retrying a failure three times. (6) The handler reads advancesLeadTo from the List, finds the right leads, and moves each one through the same stage engine. (7) Each lead move announces crm:lead:<from>:stage-changed:converted, and the handler writes an audit line naming the agreement.',
        'Which leads? This was the hard part. Our own sales pipeline lives on CI Web Group\'s organization (id 496). The leads on a customer\'s organization are its website\'s form submissions: homeowners asking for quotes and job applicants. Moving every lead of the organization would have marked 32 homeowner inquiries as Converted and left the real sales lead open. So the handler reads only CI Web Group\'s leads and matches them to the customer by website domain or signer email.',
        'Guards added in review: a lead that names another business never moves, even on the same email (an agency contact sat on five leads for other clients); ambassador referrals are left to the referral flow, which also records the referrer\'s reward; a lead a rep closed while the handler ran stays closed, because the move passes the stage it was read at; terminal leads (converted, not interested, spam) are never revived.',
        'Four rules every subscriber follows. Idempotent: running twice changes nothing. Rules live in Lists, not code, so changing which stages convert leads is a metadata edit plus a seeder. Moves go through the engine, so the lead machine\'s declared moves are enforced and each move is announced. For "nothing to do", return success with a skipped reason instead of throwing, otherwise the delivery is retried for nothing.',
        'Deploy reality. Rows the code reads do not exist until a seeder creates them, and nothing runs seeders for you. New List metadata (advancesLeadTo) needs seed:modules --only agreements. New stage moves (new topics) need seedPubSubTopics. A new CODE subscriber row needs seedLifecycleSubscribers.',
      ],
      highlight: 'The agreement code does not know leads exist. A pattern-bound subscriber reads a rule from a List and moves leads through the stage engine, which announces again.',
    },
    concepts: [
      {
        icon: '🧱',
        discipline: 'Software Architecture',
        term: 'Open/closed principle',
        body: 'The agreement module is closed for modification and open for extension. "Also convert the lead" was added without touching the code that signs agreements. The extension point is the topic, and the new behaviour is a row plus a handler.',
      },
      {
        icon: '⚖️',
        discipline: 'Databases',
        term: 'Compare-and-set (optimistic concurrency)',
        body: 'The handler reads a lead at stage "new" and asks the engine to move it from "new". If a rep closed it in between, the update matches no row and the engine refuses. No lock is held while reading, and a stale decision cannot overwrite a newer one.',
      },
      {
        icon: '⛓️',
        discipline: 'Event-driven design',
        term: 'Choreography over orchestration',
        body: 'No central workflow tells agreements, organizations and leads what to do. Each reacts to the previous announcement, and a lead move announces itself so that something else can react to it. The cost is that the flow exists only as the sum of subscribers, which is why Admin → PubSub → Logs is the place to look.',
      },
      {
        icon: '🧪',
        discipline: 'Reliability',
        term: 'Return, don\'t throw, for "nothing to do"',
        body: 'A handler distinguishes failure (retry) from a legitimate no-op (record and finish). Returning success with detail.skipped = "no-open-leads" is recorded as DELIVERED and never retried. Throwing would burn retries on a situation that cannot improve.',
      },
    ],
    docRefs: [
      { file: 'apps/web-services/src/modules/lifecycle/leadLifecycleAdvance.ts', note: 'The handler: its header comment explains which leads move and why. Pure helpers (openLeadsToMove, leadMatchesCustomer) are unit-tested.' },
      { file: 'libs/prisma/src/seeders/seed-LifecycleSubscribers.ts', note: 'The subscriber row, bound to the pattern, with retries: 3 and a 2 s back-off. Idempotent by name; never re-activates a row an operator switched off.' },
      { file: 'modules/agreements/module.json', note: 'serviceAgreementStage items signed / active → metadata.advancesLeadTo and advancesOrganizationTo.' },
      { file: 'apps/web-services/src/modules/lifecycle/lifecyclePubsubHandlers.ts', note: 'The existing organization.lifecycle.advance handler: the pattern this feature copied.' },
    ],
    activity: {
      kind: 'signingcase',
      prompt: 'You are the stage engine\'s caller. Fire agreement moves and watch every subscriber decide. Then work out, lead by lead, why some moved and others did not.',
    },
    questions: [
      {
        q: 'The event arrives, the delivery shows DELIVERED, but no lead moved. Where do you look next?',
        options: [
          'Re-run the seeder',
          'The handler\'s skip reasons (no-open-leads, internal-organization, stage-advances-no-lead…), which you must re-check yourself because they are not stored on the delivery',
          'Restart Kafka',
          'The agreement code, which must have failed to call the lead',
        ],
        correct: 1,
        explanation: 'Returning success with a skipped reason is a normal outcome and shows as DELIVERED. The reason (the stage had no advancesLeadTo, the agreement was internal, no open lead matched) is only in the handler\'s return value: PubSubDelivery stores status, attempts and lastError, not detail. So you re-check each guard: the List rule, the customer identity, and the leads on CI Web Group\'s pipeline. PubSub school → See it in Synapse has the SQL.',
      },
      {
        q: 'Why does a second delivery of the same event not convert anything twice?',
        options: [
          'Kafka never redelivers',
          'The delivery row is unique per (event, subscriber), and the handler is itself safe: leads are already terminal so openLeadsToMove returns nothing',
          'The subscriber deletes itself after the first run',
          'Leads can only be converted once per day',
        ],
        correct: 1,
        explanation: 'Two independent guards. The unique PubSubDelivery stops the rerun, and even if it ran, converted is terminal so no lead is eligible and the audit event has a dedupeKey.',
      },
      {
        q: 'You want "agreement cancelled → lead back to Follow up". What does it really take?',
        options: [
          'Only a new subscriber row',
          'advancesLeadTo metadata on the cancelled stage item, the lead machine declaring the move, and a handler change, because it only moves leads that are NOT at a terminal stage and Converted is terminal',
          'Nothing, the handler already does it',
          'A new Prisma enum',
        ],
        correct: 1,
        explanation: 'The rule half is data (metadata plus seed:modules). But openLeadsToMove skips terminal leads on purpose so a signing never revives a closed lead, and Converted is terminal. Reversing a conversion is a behaviour change, so it needs code. The Knowledge page\'s short answer misses this.',
      },
      {
        q: 'Why does the handler skip leads whose origin is an ambassador referral?',
        options: [
          'Referral leads are always spam',
          'The referral flow records the close and pays the referrer; converting here would skip that and could pay $0',
          'They sit on the customer\'s organization',
          'They have no email',
        ],
        correct: 1,
        explanation: 'A close has side effects owned by AmbassadorAttributionService.handleContractSigned. Two paths closing the same lead would let the cheaper one win, so referrals are left to their own flow.',
      },
      {
        q: 'After deploying, "signed" agreements still convert nothing. The code is live. What is the most likely missing step?',
        options: [
          'A database migration',
          'seed:modules --only agreements (to write advancesLeadTo into the List) and seedLifecycleSubscribers (to create the subscriber row)',
          'Clearing the browser cache',
          'Renaming the topic',
        ],
        correct: 1,
        explanation: 'Rows the code reads do not exist until a seeder creates them, and no deploy runs seeders. Without the metadata the handler finds no advancesLeadTo; without the subscriber row nothing listens.',
      },
    ],
  },
  // ── LEVEL 14 ─────────────────────────────────────────────────────────────
  {
    id: 14,
    title: 'PubSub School: Failure, History, Planning',
    subtitle: 'The noticeboard, the history, the failure modes and a design still on paper',
    icon: '🏫',
    color: 'var(--green)',
    intro: {
      headline: 'You understand pub/sub when you can say what happens when it breaks.',
      body: [
        'This level checks the PubSub school (top menu → PubSub school). The sessions are: the noticeboard analogy, where pub/sub came from, one signing animated hop by hop, the planned bulk email as a case study, the build-the-pipeline game, and the checklist for seeing it in Synapse.',
        'The analogy in one breath: the baker (publisher) pins a card (event) on the noticeboard (topic). Villagers (subscribers) signed up for kinds of cards; a courier (the relay) brings each a copy; a receipt book (the delivery row) ticks each (card, villager) once. A villager who keeps failing ends in the lost-and-found (a FAILED delivery).',
        'The history in one breath: direct calls couple the caller to everything it triggers; queues decouple in time but give each message to one consumer; pub/sub fans one message out to many by topic; webhooks do it over HTTP between companies; event-driven design says name events for what happened. Synapse adds one twist: topics are derived from the moves each List declares, and even the rule is List data.',
        'The failure modes that matter, all from the code: announcing is best-effort after the commit, so a failed emit means a Signed agreement and no event; Kafka down means events wait as pending, not lost; a CODE handler gets 3 attempts (2 s, 4 s apart) and then a FAILED row that has no Resend; a duplicate is absorbed by the unique delivery row and by handlers that are safe to run twice; a handler\'s skip reason is not stored.',
        'The planned bulk email shows how to review a design: what is reused (templates, sendTemplatedEmail, the comms subscriber, advanceStageIfAllowed), what is new (approval, send run, batch tick, unsubscribe, after-send subscriber), and where the failure isolation goes (the thing that must not repeat is separate from the things that may).',
      ],
      highlight: 'Pub/sub is a chain of small, durable hand-offs. Each hand-off has a story for "twice" and a story for "fails". Know both.',
    },
    concepts: [
      {
        icon: '🧺',
        discipline: 'Messaging',
        term: 'Dead-letter handling',
        body: 'A dead letter is a message that could not be processed after its retries. Many brokers have a separate dead-letter queue. Synapse has no separate queue: the dead letter is a PubSubDelivery row in status FAILED with lastError, an alert text, and no automatic redelivery. For EMAIL, TEXT and API subscribers an admin can Resend it; for CODE subscribers a new event is the way back.',
      },
      {
        icon: '🧾',
        discipline: 'Distributed Systems',
        term: 'The dual-write gap',
        body: 'Changing a row and announcing it are two writes. The outbox pattern makes the event a row so it is durable, but unless the event is inserted in the same transaction as the change, a crash between them loses the event. Stage moves announce after commit on purpose (never announce a rolled-back change) and accept that gap.',
      },
      {
        icon: '🎚️',
        discipline: 'Reliability',
        term: 'Failure isolation',
        body: 'Put the step you cannot safely repeat (sending an email) in a different consumer from the steps you can make idempotent (status, note, follow-up). A failure in the second then never re-triggers the first.',
      },
    ],
    docRefs: [
      { file: 'apps/web-services/src/services/subscriberChannelDelivery.ts', note: 'withDeliveryRetries and deliverCode: attempts, backoff, retryable:false.' },
      { file: 'apps/web-services/src/services/subscriberExecutionService.ts', note: 'The terminal-delivery idempotency check; RESENDABLE_TYPES (EMAIL, TEXT, API).' },
      { file: 'apps/web-services/src/services/stageTransitionService.ts', note: 'announce: best-effort, after the commit.' },
    ],
    activity: PIPELINE_ACTIVITY,
    questions: [
      {
        q: 'In the noticeboard story, which Synapse object is the "receipt book" that stops the courier from handing the same card to the same villager twice?',
        options: [
          'The PubSubEvent row',
          'The PubSubDelivery row, unique on (eventId, subscriberId)',
          'The Kafka consumer group',
          'The subscriber\'s config',
        ],
        correct: 1,
        explanation: 'The executor looks for an existing delivery for (event, subscriber). If it is already DELIVERED, SKIPPED or FAILED it returns without running anything. The event is the card; the subscriber row is the sign-up sheet.',
      },
      {
        q: 'What problem did a message QUEUE solve that direct calls had, and what did it still not solve?',
        options: [
          'It solved coupling in time (the consumer can be down), but each message goes to one consumer, so telling three systems still means knowing three queues',
          'It solved duplicate delivery completely',
          'It let the sender get an immediate answer from the receiver',
          'It removed the need for any naming convention',
        ],
        correct: 0,
        explanation: 'Queues decouple in time and smooth load. Publish/subscribe (topics) was the next step: one announcement, a copy for every subscriber, so the publisher no longer knows who cares.',
      },
      {
        q: 'Why do Synapse topic names look like agreements:service-agreement:proposal:stage-changed:signed, and who writes them?',
        options: [
          'A developer types each one into the Topics tab',
          'The topic seeder derives one per declared move from the transitions in each STAGE List item, so the vocabulary has one source',
          'Kafka generates them',
          'They are generated at runtime when the first event is emitted',
        ],
        correct: 1,
        explanation: 'Each List item declares which moves are allowed. seedPubSubTopics turns every declared move into a registered topic and the stage engine announces on it. A move the List does not declare cannot happen and has no topic. New moves need the seeder run.',
      },
      {
        q: 'The agreement is moved to Signed, the row commits, and the emit then throws. What is true?',
        options: [
          'The agreement rolls back to Proposal',
          'Kafka will redeliver the event later',
          'The agreement stays Signed, nothing was announced, and no lead moves; the error is only in the logs',
          'The lead handler runs anyway because it polls agreements',
        ],
        correct: 2,
        explanation: 'announce wraps the emit in try/catch and logs it as non-fatal: the engine never un-moves a row for a failed announcement. There is no event row, so there is nothing to redeliver. Moving the agreement on (for example to Active, which also has advancesLeadTo) announces again.',
      },
      {
        q: 'The lead handler throws on all attempts. The delivery shows FAILED. What can an admin do?',
        options: [
          'Press Resend in Deliveries and it runs again',
          'Nothing in the UI: the server refuses to resend CODE subscribers, and a FAILED row is terminal, so a fresh announcement is needed',
          'Wait; it retries every hour forever',
          'Delete the PubSubEvent row',
        ],
        correct: 1,
        explanation: 'The Resend button appears on any FAILED row, but only EMAIL, TEXT and API deliveries can be resent. A CODE handler\'s side effects are its own business to make safe. The handler did 3 attempts (2 s then 4 s apart) before ending FAILED.',
      },
      {
        q: 'You publish the "signed" topic by hand from PubSub Admin to test. What does the lead subscriber record?',
        options: [
          'DELIVERED and the lead converts',
          'SKIPPED: an externally published event is refused by a CODE handler that has not opted in',
          'FAILED with a shape error',
          'Nothing',
        ],
        correct: 1,
        explanation: 'Every HTTP publish path stamps _emittedBy. CODE handlers are assumed to act on their payload, so they are refused marked events unless registered ignoresExternalEvents or acceptsExternalEvents. Test by moving a real test agreement through the stage engine.',
      },
      {
        q: 'In the planned bulk email, why is "apply status, note and follow-up" a separate subscriber from the one that sends?',
        options: [
          'Because one subscriber cannot do two things',
          'Because a failure after the email went out would otherwise retry the send and email the lead twice',
          'Because notes need a different Kafka topic',
          'Because comms.email.deliver forbids extra work',
        ],
        correct: 1,
        explanation: 'Failure isolation. The send is the step you must not repeat; the status move, the note and the follow-up can all be made idempotent. Separate subscribers have separate deliveries and retries.',
      },
      {
        q: 'Which pieces of the bulk email plan already exist on stage?',
        options: [
          'Template approval, the send run and the unsubscribe page',
          'sendTemplatedEmail, the comms:email:requested topic with the comms.email.deliver subscriber, the emailTemplate List, advanceStageIfAllowed and campaignMember edges',
          'The batch tick and the after-send subscriber',
          'Everything; only the screens are missing',
        ],
        correct: 1,
        explanation: 'Approval metadata, the send run, the batch tick, lead unsubscribe and the after-send subscriber are the new work. And one thing even the "reused" side needs checking: a signal that an email was sent, which comms.email.deliver does not emit today.',
      },
      {
        q: 'The Deliveries tab shows DELIVERED for the lead subscriber but the lead is still New. Which statement is correct?',
        options: [
          'DELIVERED means the lead moved, so the database must be wrong',
          'The handler may have returned success with a skipped reason; the reason is not stored on the delivery, so you check the rule, the customer identity and the leads yourself',
          'The Resend button will fix it',
          'Kafka lost the payload',
        ],
        correct: 1,
        explanation: 'DELIVERED means the handler returned success. Skips (no advancesLeadTo because a seeder did not run, internal organization, no customer identity, no matching open lead) are all success. Business name mismatches also keep a lead from matching.',
      },
    ],
  },
];
