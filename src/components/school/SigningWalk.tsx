import { Callout, Files, Section } from '../kit/Kit';
import Walkthrough, { type Actor, type WalkStep } from './Walkthrough';
import './school.css';

// PubSub course module: "One signing, animated". Lead -> Converted when an agreement is signed
// (ci-connect PR #2114, on origin/stage, NOT yet in production as of Dec 17 2026).
// Every file and function name below was read on origin/stage. Payload values are
// illustrative (org 42, agreement 7, lead 1001); the field NAMES are the real ones
// from stageAnnouncement() in stageTransitionService.ts.

const WS = 'apps/web-services/src';
const TOPIC = 'agreements:service-agreement:proposal:stage-changed:signed';

const ACTORS: Actor[] = [
  { id: 'caller', label: 'Caller', sub: 'board drag / deck signing' },
  { id: 'engine', label: 'Stage engine', sub: 'transitionStage' },
  { id: 'announce', label: 'Announce', sub: 'emitTopicEvent' },
  { id: 'outbox', label: 'PubSubEvent', sub: 'Postgres row' },
  { id: 'relay', label: 'Relay + Kafka', sub: 'pubsubWorker' },
  { id: 'exec', label: 'Delivery', sub: 'executeEventSubscribers' },
  { id: 'handler', label: 'Handler', sub: 'lead.lifecycle.advance' },
  { id: 'lead', label: 'Lead', sub: 'leads + audit_events' },
];

const announcement = {
  event: TOPIC,
  resource: 'service_agreements',
  id: 7,
  recordId: 7,
  organizationId: 42,
  listKey: 'serviceAgreementStage',
  from: 'proposal',
  to: 'signed',
  fromGroup: 'pipeline',
  toGroup: 'pipeline',
  isTerminal: false,
  flags: { signable: true },
  actor: 123,
  reason: null,
};

const STEPS: WalkStep[] = [
  {
    title: 'Someone asks for the move',
    from: 'caller', to: 'engine', tag: 'existing',
    says: (
      <>
        <p>Staff drag agreement 7 to <strong>Signed</strong> on the agreements board, or the customer signs the deck. Either way the server code calls the stage engine's wrapper, never writes the column itself.</p>
        <p>The call carries only what is needed: which resource, which row, which stage, and who asked.</p>
      </>
    ),
    where: [`${WS}/services/stageTransitionService.ts : transitionAndAnnounce / advanceAndAnnounce`, 'libs/prisma/src/utils/stageResources.ts : SERVICE_AGREEMENT_STAGES (list serviceAgreementStage, column stageSlug)'],
    payload: { label: 'Input to transitionAndAnnounce(input, context)', value: { input: { resource: 'service_agreements', id: 7, to: 'signed' }, context: { actor: 123, reason: null, detail: {} } } },
    twice: <>A double click sends it twice. The second call finds the row already at <code>signed</code>: <code>transitionStage</code> returns <code>changed: false</code> and nothing is announced (see step 2).</>,
    fails: <>Nothing has been written yet, so a failure here (permissions, validation) is just an error to the caller. No event exists and no lead is touched.</>,
  },
  {
    title: 'The engine checks the move, then writes it',
    from: 'engine', tag: 'existing',
    says: (
      <>
        <p><code>transitionStage</code> loads the stage machine from the List, reads the row, and calls <code>assertTransition</code>: if the List does not declare <code>proposal → signed</code> the move is refused. Then one guarded write: <code>UPDATE … WHERE id = 7 AND "stageSlug" = 'proposal'</code> (compare-and-set), plus the projection that stamps <code>signedAt</code>.</p>
        <p>It returns <code>{'{ from, to, changed }'}</code>. The stage engine has <em>no pubsub dependency</em>; announcing is the wrapper's job.</p>
      </>
    ),
    where: ['libs/prisma/src/utils/stageTransition.ts : transitionStage, assertTransition', 'table "ServiceAgreement": stageSlug, signedAt'],
    payload: { label: 'TransitionResult (what the wrapper gets back)', value: { resource: 'service_agreements', id: 7, from: 'proposal', to: 'signed', changed: true } },
    rows: <>ServiceAgreement id 7: <code>stageSlug</code> proposal → <strong>signed</strong>, <code>signedAt</code> = now.</>,
    twice: <>Same stage again: <code>from === input.to</code> returns <code>changed: false</code>. Two writers racing: only one update matches <code>stageSlug = from</code>; the loser re-reads, and if the row is already at the target it is a success with <code>changed: false</code>, otherwise <code>StageTransitionConflict</code>.</>,
    fails: <>The List does not declare the move: <code>assertTransition</code> throws, nothing is written, nothing announced. Row not found or a conflict also throw. In every case the database is unchanged, which is why a failed move can never produce an event.</>,
  },
  {
    title: 'The wrapper builds the announcement and the topic name',
    from: 'engine', to: 'announce', tag: 'existing',
    says: (
      <>
        <p>Only when <code>changed</code> is true, <code>announce</code> builds the payload with <code>stageAnnouncement</code> and the five-slot topic with <code>lifecycleStageTopic</code>: <code>{'{scope}:{resource}:{from}:stage-changed:{to}'}</code>.</p>
        <p>Notice what the payload does <strong>not</strong> carry: no customer email, no agreement number, no lead. Subscribers read what they need themselves. It also never carries recipients (DOCTRINE §8).</p>
      </>
    ),
    where: [`${WS}/services/stageTransitionService.ts : stageAnnouncement, announce`, 'libs/prisma/src/utils/stageTransition.ts : lifecycleStageTopic'],
    payload: { label: `emitTopicEvent("${TOPIC}", payload)`, value: announcement },
    twice: <>Not reached on a repeat: no change means no announcement. That is the first idempotency layer, before pub/sub is even involved.</>,
    fails: (
      <>
        <strong>The important one.</strong> The emit is wrapped in try/catch and only logged ("emitting stage transition failed (non-fatal)"). The agreement <em>stays Signed</em> and no event exists, so nothing reacts: no lead moves, no error anywhere the user sees. The engine never un-moves a row for a failed announcement. Moving it again to <code>active</code> would announce again (that stage also has <code>advancesLeadTo</code>).
      </>
    ),
  },
  {
    title: 'The event is written to Postgres first',
    from: 'announce', to: 'outbox', tag: 'existing',
    says: (
      <>
        <p><code>emitTopicEvent</code> finds the topic row (an item of the List <code>pubsubTopic</code>, seeded from the stage list) and inserts a <strong>PubSubEvent</strong> with <code>enqueuedAt = NULL</code>. Nothing has been sent anywhere yet. This is the durable outbox row: it exists, it can be inspected, it survives a crash.</p>
        <p>The announcement is emitted <em>after</em> the move commits, on purpose: never announce a change that rolled back.</p>
      </>
    ),
    where: [`${WS}/services/pubsubService.ts : emitTopicEvent`, 'libs/prisma/src/schema/pubsub/PubSubEvent.prisma'],
    payload: { label: 'PubSubEvent row', value: { id: 101, topicId: '<list_items.id of the topic row>', payload: '{ …the announcement above… }', enqueuedAt: null, createdAt: 'now' } },
    rows: <>New row in <code>"PubSubEvent"</code>. Admin → PubSub → Events shows it as status <code>pending</code>.</>,
    twice: <>Events are not de-duplicated on write: two emits make two rows, two eventIds, and each gets its own deliveries. The protection is downstream (steps 6 and 10).</>,
    fails: <>The insert throws; <code>announce</code> catches and logs it (step 3 consequences). If the topic row does not exist (seeder never ran) the same applies: silence, not an error.</>,
  },
  {
    title: 'The relay moves it to Kafka',
    from: 'outbox', to: 'relay', tag: 'existing',
    says: (
      <>
        <p>The enqueue loop claims up to 100 rows with <code>enqueuedAt IS NULL</code> using <code>FOR UPDATE SKIP LOCKED</code>, produces each to the single Kafka (Redpanda) topic <code>pubsub-events</code>, sets <code>enqueuedAt</code> and commits. With nothing to do it sleeps 5 s, so expect up to a few seconds of delay.</p>
        <p>The Kafka record is only <code>{'{ id, topicId, payload }'}</code>. Kafka does not know Synapse topics; resolving the name is the next step's job.</p>
      </>
    ),
    where: [`${WS}/workers/pubsubWorker.ts : enqueue loop`, 'docs/pubsub/README.md : Architecture'],
    payload: { label: 'Kafka record on "pubsub-events"', value: { id: 101, topicId: '<topic item id>', payload: '{ …announcement… }' } },
    rows: <>PubSubEvent 101: <code>enqueuedAt</code> NULL → now. Admin → Events: <code>pending</code> → <code>enqueued</code>.</>,
    twice: <>Delivery is at-least-once: a commit that fails <em>after</em> the send re-produces the batch, so the same event can reach the consumer twice. Step 6 is built for that.</>,
    fails: <>Kafka unreachable: the send throws, <code>enqueuedAt</code> is never set, and the same rows are selected on the next pass. The event simply waits in Postgres as <code>pending</code> and goes out when Kafka returns. Nothing is lost, only delayed.</>,
  },
  {
    title: 'The consumer finds every subscriber that matches',
    from: 'relay', to: 'exec', tag: 'existing',
    says: (
      <>
        <p><code>deliverLoop</code> (consumer group <code>pubsub-deliver</code>) reads the record and calls <code>executeEventSubscribers</code>. It loads the topic's exact subscribers <em>plus every pattern subscriber whose pattern matches the name</em>.</p>
        <p>Here that means the seeded CODE subscribers bound to <code>agreements:service-agreement:*:stage-changed:*</code>: <em>"Organization lifecycle — service agreement moved (code)"</em> and <em>"Lead lifecycle — service agreement moved (code)"</em>, plus any others (billing listens to <code>…:signed</code>). Each runs in its own pipeline and gets its own <code>PubSubDelivery</code> row. (On Dec 8 in the test environment the signing produced 4 deliveries, all DELIVERED.)</p>
        <p>Per subscriber, in order: idempotency check, payload shape, delivery conditions, CREAM-PIE recipe gate, then deliver.</p>
      </>
    ),
    where: [`${WS}/workers/pubsubWorker.ts : deliverLoop`, `${WS}/services/subscriberExecutionService.ts : executeEventSubscribers, executeSubscriber`, 'libs/prisma/src/seeders/seed-LifecycleSubscribers.ts'],
    payload: { label: 'PubSubDelivery rows created (one per matching subscriber)', value: [{ eventId: 101, subscriberId: '<Lead lifecycle item id>', status: 'PENDING → …', attempts: 0 }, { eventId: 101, subscriberId: '<Organization lifecycle item id>', status: 'PENDING → …', attempts: 0 }] },
    rows: <><code>"PubSubDelivery"</code> is unique on <code>(eventId, subscriberId)</code>.</>,
    twice: <>If a row for <code>(event 101, this subscriber)</code> is already DELIVERED, SKIPPED or FAILED, the executor logs "delivery already terminal (idempotency)" and returns without running anything. This is what makes a Kafka redelivery harmless.</>,
    fails: <>A gate that says no records <code>SKIPPED</code> (shape missing, conditions not met, recipe veto) with the reason in <code>lastError</code>. A gate that <em>errors</em> fails closed (SKIPPED) and emits a durable <code>system:fulfillment:failure</code> event. An inactive subscriber is never selected.</>,
  },
  {
    title: 'The CODE subscriber runs the handler, with retries',
    from: 'exec', to: 'handler', tag: 'existing',
    says: (
      <>
        <p><code>deliverCode</code> reads <code>config.code.handler</code> = <code>lead.lifecycle.advance</code>, checks that name is registered, and runs it inside <code>withDeliveryRetries</code>: up to <code>retries</code> attempts (the seeder sets 3) with backoff <code>retryBackoffMs × 2^(attempt−1)</code>, so 2 s then 4 s. Between attempts the delivery row is <code>RETRYING</code>.</p>
        <p>The name is registered at boot by <code>registerLifecycleHandlers()</code>. The handler is the only code in the whole chain that knows leads exist.</p>
      </>
    ),
    where: [`${WS}/services/subscriberChannelDelivery.ts : deliverCode, withDeliveryRetries`, `${WS}/modules/lifecycle/lifecyclePubsubHandlers.ts : registerLifecycleHandlers`, `${WS}/services/pubsubCodeHandlers.ts`],
    payload: { label: 'What the handler is called with', value: { handler: 'lead.lifecycle.advance', payload: '{ …announcement… }', meta: { eventId: 101, subscriberId: '<id>', attempt: 1, maxAttempts: 3, topicName: TOPIC } } },
    twice: <>Same terminal-row rule as step 6. And if a retry re-runs the handler after a partial success, the handler's own safety (steps 8 to 11) makes the second run harmless.</>,
    fails: (
      <>
        Handler returns <code>success: false</code> or throws: retry, up to 3 attempts. Return <code>{'{ success: false, retryable: false }'}</code> to stop at once. After the last attempt the row is <strong>FAILED</strong> with <code>lastError</code> and an alert text goes to the alert contacts. A name with no registered handler fails immediately (retrying cannot fix it). Note: a FAILED CODE delivery <em>cannot be Resent</em> from Admin: only EMAIL, TEXT and API are resendable.
      </>
    ),
  },
  {
    title: 'The handler reads the RULE from the List, and checks guards',
    from: 'handler', tag: 'existing',
    says: (
      <>
        <p><code>handleLeadLifecycleAdvance</code> first decides whether this event is its business, in this order:</p>
        <ol className="kit-prose" style={{ fontSize: '0.88rem' }}>
          <li>organizationId in the payload is a positive integer, else skip <code>no-organization-in-payload</code>.</li>
          <li><code>targetLeadStage</code>: load the <code>service_agreements</code> machine, read <code>items.get("signed").metadata.advancesLeadTo</code>. No value: skip <code>stage-advances-no-lead</code>. The rule is <em>data</em>, from <code>modules/agreements/module.json</code> (signed and active).</li>
          <li>Organization is CI Web Group itself (496): skip <code>internal-organization</code>.</li>
          <li><code>loadCustomer</code> + <code>customerIdentity</code>: the agreement's contact and signer email, website, the organization's email and website, reduced to emails, domains and a distinctive name. None at all: skip <code>no-customer-identity</code>.</li>
        </ol>
      </>
    ),
    where: [`${WS}/modules/lifecycle/leadLifecycleAdvance.ts : handleLeadLifecycleAdvance, targetLeadStage, customerIdentity`, 'modules/agreements/module.json : serviceAgreementStage → signed.metadata.advancesLeadTo'],
    payload: { label: 'What the handler works out', value: { target: 'converted', customerOrganizationId: 42, identity: { emails: ['signer@acme-test.example'], domains: ['acme-test.example'], name: '<distinctive words of the org name>' } } },
    twice: <>Pure reads: the same input gives the same answer.</>,
    fails: <>A database read that throws makes the handler throw, and the retry loop tries again. This is the <em>good</em> failure: nothing has been written yet. A skip is not a failure: it returns <code>{'{ success: true, detail: { skipped } }'}</code>, so the delivery is DELIVERED and never retried. If <code>seed:modules --only agreements</code> was never run, the List has no <code>advancesLeadTo</code> and every signing quietly ends here.</>,
  },
  {
    title: 'It finds the leads that belong to this customer',
    from: 'handler', to: 'lead', tag: 'existing',
    says: (
      <>
        <p>Only <strong>CI Web Group's own pipeline</strong> is read: <code>lead.findMany</code> with <code>organizationId = 496</code> and an <code>OR</code> of email-in-list, email ending <code>@domain</code>, website containing the domain. A customer's own website leads (homeowner forms, job applicants) are never read.</p>
        <p>The query narrows by substring; <code>leadMatchesCustomer</code> decides exactly (a lead naming another business never matches). Ambassador referral leads are dropped (the referral flow pays the referrer). <code>openLeadsToMove</code> keeps only leads at a non-terminal stage from which the lead machine declares <code>→ converted</code>.</p>
      </>
    ),
    where: [`${WS}/modules/lifecycle/leadLifecycleAdvance.ts : leadMatchesCustomer, openLeadsToMove`, 'table leads: organization_id, email, website, business_name, status, lead_origin'],
    payload: { label: 'Candidates → ids to move', value: { candidates: [{ id: 1001, status: 'new', email: 'signer@acme-test.example' }], afterMatching: [1001], idsToMove: [1001], seenAt: { 1001: 'new' } } },
    twice: <>On a rerun the lead is already <code>converted</code>, a terminal stage, so <code>openLeadsToMove</code> returns nothing and the handler returns <code>skipped: no-open-leads</code>.</>,
    fails: <>Query error: throw and retry. No matching lead at all: skip <code>no-open-leads</code>, which is normal and common (the plan's prod check found 82 of 139 recent agreements find a lead).</>,
  },
  {
    title: 'Each lead moves through the same stage engine',
    from: 'handler', to: 'lead', tag: 'existing',
    says: (
      <>
        <p>For each id the handler calls <code>advanceAndAnnounce({'{ resource: "leads", id, to: "converted", from: seenAt }'})</code>. It never writes <code>leads.status</code> itself. <code>advanceStageIfAllowed</code> checks the lead machine declares the move, then <code>transitionStage</code> does the compare-and-set <em>from the stage the handler read</em>.</p>
        <p>That <code>from</code> matters: if a rep marked the lead Spam in the meantime, the update matches no row, <code>StageTransitionConflict</code> is thrown inside <code>advanceStageIfAllowed</code> and turned into <code>null</code>: the lead stays closed.</p>
      </>
    ),
    where: [`${WS}/services/stageTransitionService.ts : advanceAndAnnounce`, 'libs/prisma/src/utils/stageTransition.ts : advanceStageIfAllowed, transitionStage', 'libs/prisma/src/utils/stageResources.ts : LEAD_STAGES (listKey leadStatus, column status)'],
    payload: { label: 'Call', value: { input: { resource: 'leads', id: 1001, to: 'converted', from: 'new' }, context: { actor: 'lead.lifecycle.advance', reason: TOPIC, detail: { serviceAgreementId: 7 } } } },
    rows: <>leads id 1001: <code>status</code> new → <strong>converted</strong>.</>,
    twice: <>Lead already <code>converted</code>: <code>advanceStageIfAllowed</code> returns <code>null</code> (same stage), the handler's <code>!result?.changed</code> check skips it.</>,
    fails: <>Conflict (closed meanwhile) → <code>null</code>, lead untouched, by design. Any other error throws out of the handler; the retry runs again, and leads already moved are now terminal so only the remaining ones move. Partial progress is safe.</>,
  },
  {
    title: 'The lead announces too, and the move is written to history',
    from: 'lead', to: 'outbox', tag: 'existing',
    says: (
      <>
        <p>Because the move went through <code>advanceAndAnnounce</code>, it emits its own event: <code>crm:lead:new:stage-changed:converted</code>. That is the same pipeline starting again at step 4, with this handler's <code>actor</code> in the payload. Anything subscribed to "a lead was won" reacts. Events chain; nobody calls anybody.</p>
        <p>Then <code>recordLeadMove</code> writes an <code>audit_events</code> row (action <code>lead.lifecycle.advanced</code>) naming the agreement, shown on the lead's timeline.</p>
      </>
    ),
    where: [`${WS}/modules/lifecycle/leadLifecycleAdvance.ts : recordLeadMove`, 'libs/prisma/src/schema/lifecycle/AuditEvent.prisma (table audit_events)'],
    payload: { label: 'New event, plus the audit row', value: { event: { topic: 'crm:lead:new:stage-changed:converted', payload: { resource: 'leads', id: 1001, organizationId: 496, from: 'new', to: 'converted', actor: 'lead.lifecycle.advance', serviceAgreementId: 7 } }, audit_events: { kind: 'activity', action: 'lead.lifecycle.advanced', entity_kind: 'Lead', entity_id: '1001', title: 'Moved to Converted: the customer signed agreement <number>', dedupe_key: 'lead.lifecycle.advanced:1001:7:converted' } } },
    rows: <>New <code>PubSubEvent</code> (the lead's) and one <code>audit_events</code> row.</>,
    twice: <>The audit row has a <code>dedupeKey</code> of lead, agreement and target, so a second copy is refused; that refusal is caught and logged. Idempotent by construction.</>,
    fails: <>The audit write is wrapped in try/catch: a failure is logged and <em>not thrown</em>, because the move is already committed and a retry would move nothing. Cost: the lead is Converted but its timeline line may be missing. If the lead's own emit fails it is logged and the lead stays Converted.</>,
  },
  {
    title: 'The delivery closes as DELIVERED',
    from: 'handler', to: 'exec', tag: 'existing',
    says: (
      <>
        <p>The handler returns <code>{'{ success: true, detail: { organizationId: 42, target: "converted", moved: [1001] } }'}</code>. The executor upserts the delivery row as <strong>DELIVERED</strong> with <code>attempts = 1</code> and no error, and the Organization subscriber (an independent delivery of the same event) moves organization 42 to Customer.</p>
        <p>Worth knowing: <code>detail</code> is <em>not stored</em>. <code>PubSubDelivery</code> has only status, attempts and lastError, so after the fact "DELIVERED" does not say whether a lead moved or a skip happened.</p>
      </>
    ),
    where: [`${WS}/services/subscriberExecutionService.ts : deliverToSubscriber → recordDelivery`, `${WS}/services/subscriberChannelDelivery.ts : recordDelivery`],
    payload: { label: 'PubSubDelivery after the run', value: { eventId: 101, subscriberId: '<Lead lifecycle item id>', status: 'DELIVERED', attempts: 1, lastError: null } },
    rows: <>Check it in Admin → PubSub → Deliveries, then confirm the lead's <code>status</code> and the <code>audit_events</code> row in SQL (see the checklist in the “See it in Synapse” module).</>,
    twice: <>The row is terminal now, so any redelivery of event 101 to this subscriber is skipped at step 6.</>,
    fails: <>If the process dies before this write, the row is still PENDING/RETRYING. A RETRYING row older than an hour counts as dead for resends, but CODE is not resendable, so such a case is fixed by a new event, not by a button.</>,
  },
];

export default function SigningWalk() {
  return (
    <>
      <Section
        label="Real case"
        title="One signing, animated"
        intro={
          <>
            <p>
              A customer signs. Twelve steps later their lead says <strong>Converted</strong>, and neither the agreement code nor the
              lead code ever called the other. Press play, or step with the arrow keys. Every box names the real file and
              function; the right-hand panel shows the message at that hop; the two cards underneath answer the questions that
              make pub/sub feel scary: <em>what if it runs twice, what if it fails?</em>
            </p>
            <p>
              Feature status: merged to <code>stage</code> (PR #2114), <strong>not yet in production</strong>. Example values (org 42,
              agreement 7, lead 1001) are illustrative; field names and code are real.
            </p>
          </>
        }
      >
        <Walkthrough actors={ACTORS} steps={STEPS} />
        <Callout kind="tip" title="The one-sentence version">
          A <em>stage move</em> becomes an <em>event row</em>, the row becomes a <em>delivery per subscriber</em>, one subscriber's
          handler reads a <em>rule from a List</em> and moves leads <em>through the same stage engine</em>, which announces again.
        </Callout>
        <Callout kind="warn" title="Three things the docs do not say loudly">
          <strong>1.</strong> Announcing is best-effort and happens after the commit: if the emit fails, the agreement is Signed and
          no lead ever moves, silently. <strong>2.</strong> The handler's <code>detail.skipped</code> reason is returned but never
          stored, so "DELIVERED but nothing moved" has to be diagnosed by re-checking each guard (the SQL in the “See it in Synapse” module does
          that). <strong>3.</strong> A FAILED CODE delivery has no Resend: the Resend button appears on any FAILED row, but the
          server refuses CODE and JOB subscribers.
        </Callout>
        <Files items={[
          { path: `${WS}/modules/lifecycle/leadLifecycleAdvance.ts`, note: 'the handler and its pure helpers (unit-tested)' },
          { path: `${WS}/modules/lifecycle/lifecyclePubsubHandlers.ts`, note: 'the sibling organization handler + registerLifecycleHandlers' },
          { path: 'libs/prisma/src/seeders/seed-LifecycleSubscribers.ts', note: 'the subscriber rows (pattern, retries: 3, retryBackoffMs: 2000)' },
          { path: 'modules/agreements/module.json', note: 'advancesLeadTo / advancesOrganizationTo on the stage items' },
          { path: `${WS}/services/stageTransitionService.ts`, note: 'advanceAndAnnounce, announce, stageAnnouncement' },
          { path: 'libs/prisma/src/utils/stageTransition.ts', note: 'transitionStage, advanceStageIfAllowed, lifecycleStageTopic' },
        ]} />
      </Section>
    </>
  );
}
