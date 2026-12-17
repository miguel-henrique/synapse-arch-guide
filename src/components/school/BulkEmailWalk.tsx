import { Callout, Files, Section } from '../kit/Kit';
import Walkthrough, { type Actor, type WalkStep } from './Walkthrough';
import './school.css';

// PubSub course module: case study, PLANNED and not built. Source: the scope doc
// "Bulk emails to a campaign's event leads" (updated 2026-12-14, waiting on answers
// from Kathy/Jazmin) checked against origin/stage for the pieces it says exist.
// "reused" = verified present on origin/stage. "new" = named in the plan as missing.

const WS = 'apps/web-services/src';

const ACTORS: Actor[] = [
  { id: 'ui', label: 'Send dialog', sub: 'Leads bulk action / campaign page', reuse: 'new' },
  { id: 'run', label: 'Send run', sub: 'one record per send', reuse: 'new' },
  { id: 'tick', label: 'Batch tick', sub: 'window + daily cap', reuse: 'new' },
  { id: 'send', label: 'sendTemplatedEmail', sub: 'comms.service.ts', reuse: 'reused' },
  { id: 'event', label: 'comms:email:requested', sub: 'PubSubEvent per lead', reuse: 'reused' },
  { id: 'comms', label: 'comms.email.deliver', sub: 'CODE subscriber', reuse: 'reused' },
  { id: 'after', label: 'After-send subscriber', sub: 'status, note, follow-up', reuse: 'new' },
  { id: 'lead', label: 'Lead', sub: 'status · note · nextFollowUpDate', reuse: 'reused' },
];

const STEPS: WalkStep[] = [
  {
    title: 'Sales picks an approved template and who gets it',
    from: 'ui', tag: 'new',
    says: (
      <>
        <p>On an event campaign, sales chooses one <strong>approved</strong> email template (Strategy Session invite, website analysis offer…) and an audience: all leads on the campaign, or those selected in Leads.</p>
        <p><span className="sc-tag sc-tag--reused">reused</span> the <code>emailTemplate</code> platform List, the <code>campaignMember</code> edges (who is on a campaign), and the bulk-action pattern (<code>bulkSelectActions</code> + action-surface adapter, as MergeLeads and BulkAddLeadNote do). <span className="sc-tag sc-tag--new">new</span> the <code>approved</code> flag (plus approver and date) in the template item's metadata, and the dialog itself.</p>
      </>
    ),
    where: ['emailTemplate List (platform): subject, html/text, variables, version history, isActive', 'bulkSelectActions + action-surface adapter (pattern: MergeLeads, BulkAddLeadNote)', 'NEW: metadata.approved / approver / approvedAt; cleared when an approved template is edited'],
    payload: { label: 'What the dialog collects (proposed)', value: { campaignId: '<project id>', templateKey: 'strategy-session-invite', templateVersion: '<current>', audience: 'campaign', leadIds: 'all members, or the selection' } },
    twice: <>Nothing is written yet; opening the dialog twice is harmless.</>,
    fails: <>If the template is not approved or not active it is simply not offered. That check belongs on the server as well, not only in the picker.</>,
  },
  {
    title: 'Preview: one real email, the count, and who is skipped',
    from: 'ui', to: 'run', tag: 'new',
    says: (
      <>
        <p>The preview renders the email for one real lead and shows the recipient count and the skipped lists: <strong>no email address</strong>, <strong>unsubscribed</strong>, <strong>already sent this template</strong>.</p>
        <p>"Unsubscribed" and "already sent" need things that do not exist yet: a lead-facing unsubscribe link and page (CAN-SPAM), and the send-run history. That is why the plan makes the unsubscribe step part of the build, not an extra.</p>
      </>
    ),
    where: ['NEW: unsubscribe link in the email footer + public page + suppression for leads', 'NEW: "already sent" read from send runs'],
    payload: { label: 'Preview result (proposed)', value: { willSend: 3820, skipped: { noEmail: 140, unsubscribed: 12, alreadySentThisTemplate: 0 }, sample: { leadId: 1001, subject: '<rendered>' } } },
    twice: <>Read-only. Safe.</>,
    fails: <>A preview that is wrong is the dangerous failure: it tells sales a number that the real send will not match. Build the preview and the send from the same function.</>,
  },
  {
    title: 'Send creates a send run, the audit record',
    from: 'run', tag: 'new',
    says: (
      <>
        <p>Pressing Send writes <strong>one record per send</strong>: campaign, template version, sender, recipients, counts, status. This is the thing that lets a send be audited, paused, resumed, and <em>never sent twice to the same lead</em>.</p>
        <p>Nothing is emailed in this step. Emails go out in batches inside a send window and a daily cap, not all 4,000 at once.</p>
      </>
    ),
    where: ['NEW: send-run record (+ one row per recipient with its own state)', 'campaign page lists each run: when, which template, who sent it, sent / skipped / failed'],
    payload: { label: 'Send run (proposed shape)', value: { id: 5, campaignId: '<id>', templateKey: 'strategy-session-invite', templateVersion: 3, sentByUserId: 123, status: 'running', recipients: [{ leadId: 1001, state: 'queued' }, '…'], counts: { queued: 3820, sent: 0, skipped: 152, failed: 0 } } },
    twice: <>A double click on Send must not create two runs. Guard it with a uniqueness rule such as (campaign, template version, lead) so a lead can be queued only once per template, which also answers the open question about the same template on two campaigns.</>,
    fails: <>If the run exists but no tick ever picks it up, it sits as <code>running</code> with zero sent. A paused / resumable status and a visible age make that findable.</>,
  },
  {
    title: 'A scheduled tick takes the next batch',
    from: 'tick', tag: 'new',
    says: (
      <>
        <p>A scheduled tick sends the next batch within the <strong>send window and daily cap</strong>. The plan names the Ambassador outreach scheduler as the pattern to copy: <code>outreachSchedule.ts</code> already has dailyCap, send hours and a time zone. The existing 50-recipient cap on staff outreach stays; this is a separate path.</p>
        <p>For each queued lead in the batch it renders that lead's email (personalised), using the template and the shared email layout (<code>comms/lib/emailLayout.ts</code>).</p>
      </>
    ),
    where: ['pattern: outreachSchedule.ts (Ambassador outreach): dailyCap, send hours, time zone', `${WS}/modules/comms/lib/emailLayout.ts (email chrome, reused)`, 'NEW: the tick job'],
    payload: { label: 'One tick (proposed)', value: { runId: 5, window: '09:00-17:00 America/Chicago', dailyCap: 300, sentToday: 120, batch: [1001, 1002, 1003] } },
    twice: <>Two ticks overlapping must not both take the same leads. Claim rows the way the relay does (<code>FOR UPDATE SKIP LOCKED</code>) and mark each recipient <code>queued → sending</code> <em>before</em> emitting.</>,
    fails: <>Outside the window or past the cap the tick simply does nothing and tries later. A crash mid-batch leaves recipients in <code>sending</code>; the next tick must not blindly resend them (see step 5).</>,
  },
  {
    title: 'Per lead: sendTemplatedEmail renders, then announces',
    from: 'send', to: 'event', tag: 'reused',
    says: (
      <>
        <p><code>sendTemplatedEmail</code> is a <strong>pub/sub producer</strong>. It validates (unknown template or no recipient throws right here, synchronously), then emits <em>one</em> <code>comms:email:requested</code> event with the already-rendered subject and body. It takes a pre-rendered body, which is why each lead's email is rendered before it is emitted.</p>
        <p>The return value <code>sent: true</code> only means "accepted by pubsub". It does not mean the email left.</p>
      </>
    ),
    where: [`${WS}/modules/comms/comms.service.ts : sendTemplatedEmail`, `${WS}/services/pubsubTopics.ts : COMMS_EMAIL_REQUESTED_TOPIC`],
    payload: { label: 'Payload emitted on comms:email:requested', value: { event: 'comms:email:requested', id: 'comms-<templateKey>-<to>-<timestamp>', templateKey: 'strategy-session-invite', to: ['lead@example.com'], rendered: { subject: '<subject>', html: '<html>' }, from: '<inbox>', entityType: 'Lead', entityId: 1001, sentByUserId: 123 } },
    rows: <>New <code>PubSubEvent</code>. From here the pipeline is the one from the “One signing, animated” module: Postgres, relay, Kafka, executor.</>,
    twice: <><strong>Nothing de-duplicates two emits.</strong> Calling it twice for lead 1001 is two events and two emails. The protection has to live in the send run (step 3): mark the recipient before emitting, and never emit for one that is not <code>queued</code>.</>,
    fails: <>Unknown template, no recipient: a <code>CommsError</code> thrown synchronously to the tick, which marks that recipient <code>failed</code> and moves on. An emit failure after the mark leaves it <code>sending</code>: decide explicitly whether the tick may retry those.</>,
  },
  {
    title: 'The comms subscriber delivers the email',
    from: 'event', to: 'comms', tag: 'reused',
    says: (
      <>
        <p>The seeded CODE subscriber <code>comms.email.deliver</code> runs <code>deliverTemplatedEmailNow</code>: the provider send, and an <code>EmailMessage</code> audit row (sourceModule <code>comms</code>) linked to the template and the entity (the lead). The plan describes a suppression check here too.</p>
        <p>Retry is the standard CODE retry loop from the “One signing, animated” module. <strong>One event per lead matters:</strong> the handler returns success once its loop completes, even if individual recipients failed, and only a loop-level throw retries. With one recipient per event, a retry can only ever repeat that one lead.</p>
      </>
    ),
    where: [`${WS}/modules/comms/commsPubsubHandler.ts : comms.email.deliver`, `${WS}/modules/comms/comms.service.ts : deliverTemplatedEmailNow`],
    payload: { label: 'Handler result (not stored on the delivery row)', value: { success: true, detail: { sent: true, suppressed: [], logIds: [9001] } } },
    rows: <><code>EmailMessage</code> row with status <code>sent</code> or <code>failed</code>, the real record of whether the email left.</>,
    twice: <>The delivery row for (event, comms subscriber) is terminal after the first run, so a redelivery is skipped. A <em>retry</em> after a provider timeout that actually delivered is different: a non-confidential failure is retried and can send a second copy. Worth deciding before sending to thousands.</>,
    fails: <>A provider failure for a single recipient throws, is retried up to the configured attempts, and each failed attempt writes a <code>failed</code> EmailMessage row. At the end the delivery is FAILED. Watch the distinction: <strong>DELIVERED on the delivery row does not prove the email left</strong> when the handler swallowed a per-recipient failure, so the send run should read EmailMessage, not just the delivery.</>,
  },
  {
    title: 'An after-send subscriber applies status, note and follow-up',
    from: 'comms', to: 'after', tag: 'new',
    says: (
      <>
        <p>After each lead's email goes out, a <strong>separate</strong> subscriber moves the lead's status (only if the status rules allow it), adds a note "Sent &lt;template&gt; for &lt;campaign&gt; on &lt;date&gt;", and sets the next follow-up to 3 business days later. It is idempotent per lead and send run.</p>
        <p>Why separate? Failure isolation. If writing the note fails, the email must <em>not</em> be sent again. Two subscribers means two deliveries with separate retries.</p>
        <p className="sc-note"><strong>Open design question:</strong> today <code>comms.email.deliver</code> emits nothing when it finishes, and its result is not stored on the delivery row. A subscriber "on the send result" needs a result event to exist (to be designed), or the send run can update the recipient from the <code>EmailMessage</code> row.</p>
      </>
    ),
    where: ['NEW: the subscriber + the topic it listens to (name to be decided)', `reuse: advanceStageIfAllowed (libs/prisma/src/utils/stageTransition.ts)`, 'reuse: note Messages filed on the lead (as Bulk add note)', 'reuse: Lead.nextFollowUpDate + addBusinessDays (libs/utils/src/lib/goLive.ts)'],
    payload: { label: 'What it would need (proposed)', value: { runId: 5, leadId: 1001, outcome: 'sent', emailMessageId: 9001, templateKey: 'strategy-session-invite', campaignId: '<id>' } },
    twice: <>Use the same tricks as the lead handler: the status move is a declared move through <code>advanceStageIfAllowed</code> (a lead already further along is a no-op), and the note and follow-up carry a dedupe key built from run and lead, like <code>lead.lifecycle.advanced:&lt;lead&gt;:&lt;agreement&gt;:&lt;stage&gt;</code>.</>,
    fails: <>Retried like any CODE subscriber. A permanent failure leaves a sent email with no note: the campaign counts must show "sent" from the EmailMessage, and the missing note should be a visible state, not a silent one.</>,
  },
  {
    title: 'The campaign shows every send',
    from: 'after', to: 'lead', tag: 'new',
    says: (
      <>
        <p>The campaign page lists each send: when, which template, who sent it, and counts for sent, skipped and failed. The lead now reads Contacted (or whatever sales chose), carries the note, and has a follow-up date three business days out, so "My Followups" lists it.</p>
        <p>Not in scope: open and click tracking, reply detection, drip sequences, A/B tests.</p>
      </>
    ),
    where: ['NEW: campaign page section; send dialog; template Approve button', 'reuse: Leads, filterable by event'],
    payload: { label: 'Lead after (proposed)', value: { id: 1001, status: 'contacted', nextFollowUpDate: '<+3 business days>', note: 'Sent Strategy Session invite for <campaign> on <date>' } },
    twice: <>A rerun of the whole run must skip leads already <code>sent</code>: the send run is the memory.</>,
    fails: <>Counts that disagree with EmailMessage are a bug worth an alert. Prefer deriving "sent" from EmailMessage over trusting a counter.</>,
  },
];

const REUSED: [string, string][] = [
  ['Templates', 'emailTemplate List with version history and isActive'],
  ['Sending', 'sendTemplatedEmail → comms:email:requested → comms.email.deliver → EmailMessage audit'],
  ['Email chrome', 'comms/lib/emailLayout.ts'],
  ['Who is on a campaign', 'campaignMember edges'],
  ['Bulk action UI', 'bulkSelectActions + action-surface adapter'],
  ['Status move', 'advanceStageIfAllowed (compare-and-set)'],
  ['Note, follow-up', 'note Messages on the lead; Lead.nextFollowUpDate; addBusinessDays'],
  ['Batching pattern', 'Ambassador outreachSchedule.ts (dailyCap, hours, time zone)'],
];
const NEW: [string, string][] = [
  ['Template approval', 'approved flag + approver + date in item metadata'],
  ['Send run', 'a record per send; recipients with state; never twice to one lead'],
  ['Batched delivery', 'a scheduled tick, one event per lead'],
  ['Unsubscribe for leads', 'footer link, public page, suppression'],
  ['After-send step', 'subscriber (+ a result to listen to), idempotent per lead and run'],
  ['Screens', 'send dialog, campaign section, Approve button'],
];

export default function BulkEmailWalk() {
  return (
    <>
      <Section
        label="Real case (planned)"
        title="Case study: bulk emails to a campaign's leads"
        intro={
          <>
            <div className="sc-planned">Planned, not built</div>
            <p>
              Sales asked: "send an approved email to the leads of an event campaign, and update each lead afterwards". The scope is
              written; it is waiting on answers from sales (who approves, which inbox, daily cap, which status after). This module
              runs the <em>same animation</em> as the “One signing, animated” module on a design that does not exist yet, so you can practise what a
              pub/sub design review looks like: which parts are reused, which are new, and where the failure modes live.
            </p>
            <p>
              Dashed orange boxes are new work; teal boxes already exist on <code>stage</code>. Shapes marked "proposed" are
              <strong> suggestions made for this lesson</strong>, not the plan's decisions.
            </p>
          </>
        }
      >
        <Walkthrough actors={ACTORS} steps={STEPS} />
        <div className="kit-compare" style={{ marginTop: '1rem' }}>
          <div className="kit-compare__col" style={{ '--cmp-color': 'var(--teal)' } as React.CSSProperties}>
            <div className="kit-compare__title">Reused (exists today)</div>
            <div className="kit-compare__body">
              <ul style={{ paddingLeft: '1.1rem' }}>{REUSED.map(([a, b]) => <li key={a}><strong>{a}:</strong> {b}</li>)}</ul>
            </div>
          </div>
          <div className="kit-compare__col" style={{ '--cmp-color': 'var(--orange-l)' } as React.CSSProperties}>
            <div className="kit-compare__title">New (to build)</div>
            <div className="kit-compare__body">
              <ul style={{ paddingLeft: '1.1rem' }}>{NEW.map(([a, b]) => <li key={a}><strong>{a}:</strong> {b}</li>)}</ul>
            </div>
          </div>
        </div>
        <Callout kind="warn" title="Two things to check before this is built">
          <strong>1. Suppression.</strong> The plan (and comments in <code>comms.service.ts</code>) say the comms subscriber checks
          suppression. In <code>deliverTemplatedEmailNow</code> on stage the <code>suppressed</code> list is declared and returned but
          never filled, and I found no suppression table. Confirm where it really lives before relying on it for unsubscribes.
          <br /><strong>2. A result to listen to.</strong> The after-send step needs a signal that an email was sent. Nothing emits one today.
        </Callout>
        <Callout kind="tip" title="Design lesson: split what must not repeat from what may">
          Sending an email is the step you cannot safely run twice. Everything after it (status, note, follow-up) can be made
          idempotent. Putting them in different subscribers means a failure in the second never re-triggers the first.
        </Callout>
        <Files items={[
          { path: '~/.workstation/plans/plan-leads-campaign-bulk-email.md', note: 'the scope this module animates (Knowledge → Plans)' },
          { path: `${WS}/modules/comms/comms.service.ts`, note: 'sendTemplatedEmail (producer) and deliverTemplatedEmailNow (delivery)' },
          { path: `${WS}/modules/comms/commsPubsubHandler.ts`, note: 'the comms.email.deliver CODE handler' },
          { path: `${WS}/modules/agreements/proposalEmailHandler.ts`, note: 'a working example of a subscriber that sends through comms' },
        ]} />
      </Section>
    </>
  );
}
