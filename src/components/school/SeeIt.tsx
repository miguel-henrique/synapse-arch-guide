import { Callout, Files, Pill, Section, Steps, type Step } from '../kit/Kit';
import './school.css';

// PubSub course module: "See it in Synapse". What every PubSub Admin tab shows (labels read from
// apps/synapse-v3/src/pages/PubSubAdmin.tsx and components/admin/pubsub/*.tsx on
// origin/stage), plus a local checklist for lead -> Converted. SQL table and column
// names come from the Prisma schema (libs/prisma/src/schema/...), not from memory:
//   leads (snake_case via @map), "ServiceAgreement" (camelCase, no @map),
//   "Organization", list_items / "List", "PubSubEvent", "PubSubDelivery", audit_events.
// Nothing here writes to a database for you. SQL is read-only; writes are UI actions
// the learner chooses to do on a LOCAL database.

const LOCAL = 'http://localhost:8001';
const STAGE = 'https://synapse.stg.ciwebgroup.com';

const f = (sql: string) => '```sql\n' + sql.trim() + '\n```';

const SQL_SAFE = `
-- run this first in every psql session: any write now fails
SET default_transaction_read_only = on;
\\set org_ci 496
`;

const SQL_SEEDED = `
-- 1. the RULE: the agreement stages that advance a lead / the organization
SELECT li.key AS stage,
       li.metadata->>'advancesLeadTo'         AS advances_lead_to,
       li.metadata->>'advancesOrganizationTo' AS advances_org_to
FROM list_items li JOIN "List" l ON l.id = li."listId"
WHERE l.key = 'serviceAgreementStage' AND li.key IN ('signed', 'active');
-- expect: signed | converted | customer   and   active | converted | customer

-- 2. the TOPICS exist (one per declared move into signed)
SELECT li.id, li.label
FROM list_items li JOIN "List" l ON l.id = li."listId"
WHERE l.key = 'pubsubTopic'
  AND li.label LIKE 'agreements:service-agreement:%:stage-changed:signed';
-- expect a row for ...:opportunity:stage-changed:signed and ...:proposal:stage-changed:signed

-- 3. the SUBSCRIBER rows (CODE, bound to a pattern)
SELECT li.id, li.label, li."isActive",
       li.metadata->>'type'                              AS type,
       li.metadata->>'topicPattern'                      AS pattern,
       li.metadata->'config'->'code'->>'handler'         AS handler
FROM list_items li JOIN "List" l ON l.id = li."listId"
WHERE l.key = 'pubsubSubscriber'
  AND li.metadata->'config'->'code'->>'handler' IN ('lead.lifecycle.advance', 'organization.lifecycle.advance');
-- expect two rows, type CODE, isActive true, pattern agreements:service-agreement:*:stage-changed:*
`;

const SQL_FIND = `
-- put your own ids on the next three lines (a comment must not share a line with \\set)
\\set org 0
\\set lead 0
\\set agreement 0
\\set domain 'pubsubtest1217.example'
\\set signer 'signer@pubsubtest1217.example'

-- the customer, as the handler sees it
SELECT id, name, email, "currentWebsiteUrl" FROM "Organization" WHERE id = :org;
SELECT id, "agreementNumber", "organizationId", "stageSlug", "contactEmail", "signerEmail", website, "signedAt"
FROM "ServiceAgreement" WHERE id = :agreement;

-- the leads the handler would consider: CI Web Group's pipeline only (organization 496)
SELECT id, status, business_name, email, website, lead_origin
FROM leads
WHERE organization_id = :org_ci
  AND (lower(email) = lower(:'signer')
       OR email   ILIKE '%@' || :'domain'
       OR website ILIKE '%' || :'domain' || '%')
ORDER BY id DESC;
`;

const SQL_AFTER = `
-- note the highest event id BEFORE you move the agreement, then set it here
\\set first_event 0
SELECT max(id) AS max_event_id FROM "PubSubEvent";

-- A. the lead
SELECT id, status, updated_at FROM leads WHERE id = :lead;

-- B. the events the move produced (the agreement's, then the lead's)
SELECT ev.id, t.label AS topic, ev."createdAt", ev."enqueuedAt",
       ev.payload->>'resource' AS resource, ev.payload->>'id' AS record_id,
       ev.payload->>'from' AS from_stage, ev.payload->>'to' AS to_stage, ev.payload->>'actor' AS actor
FROM "PubSubEvent" ev JOIN list_items t ON t.id = ev."topicId"
WHERE ev.id > :first_event
ORDER BY ev.id;

-- C. one delivery per matching subscriber (the Admin grid shows subscriber ids only; this names them)
SELECT d."eventId", s.label AS subscriber, d.status, d.attempts, d."lastError", d."updatedAt"
FROM "PubSubDelivery" d JOIN list_items s ON s.id = d."subscriberId"
WHERE d."eventId" > :first_event
ORDER BY d."eventId", s.label;

-- D. the history line the handler wrote
SELECT at, action, entity_kind, entity_id, title, meta, dedupe_key
FROM audit_events
WHERE action = 'lead.lifecycle.advanced' AND entity_id = :'lead'
ORDER BY at DESC;
`;

const STEPS: Step[] = [
  {
    where: 'cli',
    title: 'Before you start: what must be running',
    body: [
      `Local consolidated environment: app \`${LOCAL}\`, API \`:3000\`, Postgres in Docker on \`:5433\` (database \`ci_consolidated\`), login \`dev@ciwebgroup.com\`.`,
      '',
      '- **Redpanda/Kafka must be up.** Without it the relay cannot send: the event stays `pending` in Admin → Events and nothing is delivered.',
      '- Your checkout must contain the lead lifecycle code (PR #2114). It is on `stage`, **not in production**, so a branch cut from `main` will not have it.',
      '- psql: use the connection string in `apps/web-services/.env` (the DATABASE_URL), host `localhost`, port `5433`.',
      '- Paste this first in every psql session so a typo cannot write:',
      f(SQL_SAFE),
    ].join('\n'),
  },
  {
    where: 'db',
    title: 'Check the seeders have run (the rows the code reads)',
    body: [
      'No deploy and no `pnpm dev` runs seeders for you. If any of these three queries is empty or wrong, the feature is silently dead. Run them read-only:',
      f(SQL_SEEDED),
      'If something is missing, the seeders are (see `docs/devops/post-deploy-web-services-stage.md`):',
      '- the List metadata `advancesLeadTo`: `cd libs/prisma && pnpm exec env-cmd -f ../../apps/web-services/.env pnpm seed:modules --only agreements`',
      '- the topics and the subscriber rows: `seedPubSubTopics` then `seedLifecycleSubscribers` (both are in `libs/prisma/src/seeders`; the doc runs them with a short `tsx -e` block, and the full `pnpm seed` in `libs/prisma` runs them too, in that order).',
      '',
      'Those are writes to your **local** database, run by you. Re-run the three queries afterwards.',
    ].join('\n'),
  },
  {
    where: 'decide',
    title: 'Use a fake customer, not a real one',
    body: [
      'A local database is usually a copy of production, so real customers and real leads are in it. Moving a *real* agreement to Signed locally would convert real leads in your copy and send mail through the non-production redirect. Make a customer that cannot match anything real:',
      '',
      '- Organization name: **PubSub Test Co 1217**',
      '- Website: **pubsubtest1217.example**',
      '- Signer / contact email: **signer@pubsubtest1217.example**',
      '',
      'The handler matches a lead to the customer by website domain (or, if the lead has no website, by email). It also compares **business names**: a lead whose business name has different distinctive words never moves. So give the lead the same business name as the organization.',
    ].join('\n'),
  },
  {
    where: 'ui',
    title: 'Create the test organization',
    body: `In Synapse (\`${LOCAL}\`) create the organization above with its website. Write its id down: that is \`:org\` in the SQL. It does not need to be a customer yet; the signing will make it one.`,
  },
  {
    where: 'ui',
    title: 'Create the CI Web Group lead (and one decoy)',
    body: [
      'Sales → Leads → new lead. It must belong to **CI Web Group** (organization 496), the sales pipeline. Fill in:',
      '- Business name **PubSub Test Co 1217**, email **signer@pubsubtest1217.example** (or the website instead of the email), status **New**.',
      '- Do not set an Ambassador referral origin: those are skipped on purpose.',
      '',
      'Then a **decoy** that must NOT move, to prove the guards: same email domain, but business name **Totally Different Roofing**, status New.',
      '',
      'Write the ids down (`:lead` for the real one).',
    ].join('\n'),
  },
  {
    where: 'ui',
    title: 'Create the service agreement, leave it at Opportunity',
    body: [
      'Sales → Service Agreements (or Agreements, the board). New agreement for the test organization with contact email and signer email **signer@pubsubtest1217.example** and website **pubsubtest1217.example**. Keep the first stage, **Opportunity**. Write the id down (`:agreement`).',
      '',
      '**Why Opportunity and not Proposal?** Moving to Proposal fires a different subscriber that emails the proposal to the agreement contact. From Opportunity the List also declares a direct move to Signed, so you skip that email.',
    ].join('\n'),
  },
  {
    where: 'db',
    title: 'Look at the "before" state',
    body: [
      'Put your ids into `\\set` lines and run. Check the real lead is in the list, the decoy is in it too (same domain), and both are `new`:',
      f(SQL_FIND),
      'Then note the highest event id, so you can find only your own events afterwards:',
      f('SELECT max(id) AS max_event_id FROM "PubSubEvent";'),
    ].join('\n'),
  },
  {
    where: 'ui',
    title: 'Look at the wiring in PubSub Admin',
    body: [
      `Open \`${LOCAL}/admin/pubsub\` (the tabs are described above).`,
      '',
      '- **Subscribers** tab: find **Lead lifecycle — service agreement moved (code)**. Type `CODE`, Active `Yes`. Its **Topic** cell shows `—`: that is normal, it is bound to a *pattern*, which this screen does not display.',
      '- **Topics** tab: type `stage-changed:signed` in the search box. You should see `agreements:service-agreement:opportunity:stage-changed:signed`.',
    ].join('\n'),
  },
  {
    where: 'ui',
    title: 'Move the agreement to Signed',
    body: [
      'Drag the agreement to **Signed** on the agreements board (or use the stage control on the record). This is the only action that starts the flow.',
      '',
      '**Do not** "publish" the topic by hand from Admin to speed this up. Anything published through Emit, `/pubsub/v1` or `?publish=` is stamped `_emittedBy`, and a CODE handler that does not opt in to external events (this one does not) is recorded as `SKIPPED` with "Externally published event … refused". (That is a good experiment later.)',
    ].join('\n'),
  },
  {
    where: 'verify',
    title: 'Events tab: the event rows',
    body: [
      'Wait about 5 seconds (the relay sleeps 5 s when idle), open **Events**, press **Refresh**. You should see two new rows near the top:',
      '- `agreements:service-agreement:opportunity:stage-changed:signed`',
      '- `crm:lead:new:stage-changed:converted`, created a moment later by the handler',
      '',
      'Status goes `pending` → `enqueued`. Click a row for its payload: compare it with the payload in the “One signing, animated” module.',
    ].join('\n'),
  },
  {
    where: 'verify',
    title: 'Deliveries tab: the receipts',
    body: [
      'Open **Deliveries**, **Refresh**. Find the Event ids from the previous step. Each matching subscriber has one row: Status `DELIVERED`, Attempts `1`, Error `—`. The **Subscriber** column is an id, not a name; the SQL below names them.',
      '',
      'If a row is `RETRYING`, wait: the handler is failing and backing off (2 s, then 4 s). If it ends `FAILED`, read the Error column; there will be no Resend for a CODE subscriber.',
    ].join('\n'),
  },
  {
    where: 'db',
    title: 'Confirm in SQL, read-only',
    body: [
      'Set `first_event` to the max id you noted, then run A to D. Expected: (A) the real lead is `converted` and the decoy is still `new`; (B) two events, the second one with actor `lead.lifecycle.advance`; (C) deliveries named *Lead lifecycle…* and *Organization lifecycle…*, both `DELIVERED`; (D) one audit row whose title says the customer signed the agreement.',
      f(SQL_AFTER),
    ].join('\n'),
  },
  {
    where: 'ui',
    title: 'See it on the lead and the organization',
    body: 'Open the lead page (the route is `/sales/leads/<id>` in the backoffice): the STATUS chip reads **Converted** and the timeline has "Moved to Converted: the customer signed agreement …". Open the organization: it is now a **Customer**. Two independent subscribers did two independent jobs from one event.',
  },
  {
    where: 'verify',
    title: 'Prove it is idempotent',
    body: [
      'Move the same agreement from Signed to **Active** (a declared move). That announces a **new** event, and Active also carries `advancesLeadTo`, so the lead handler runs again. Re-run query B, C and D:',
      '- a new event and new delivery rows, both `DELIVERED`;',
      '- the lead is unchanged and there is **still only one** audit row (the lead is already terminal, and the audit row has a dedupe key).',
      '',
      'Notice what you cannot see: the second delivery says DELIVERED just like the first, though it did nothing. The handler\'s `skipped: no-open-leads` is returned but never stored.',
    ].join('\n'),
  },
  {
    where: 'decide',
    title: 'Optional experiments (each teaches one failure mode)',
    body: [
      '- **Switch the lead subscriber off** (Subscribers → Edit → Active), move a second test agreement to Signed: no delivery row for that subscriber, lead stays New. Switch it back on.',
      '- **Stop Redpanda**, move an agreement: the event sits `pending`. Start it again: it is delivered.',
      '- **Publish the signed topic by hand** from Admin: the lead handler\'s delivery is `SKIPPED` with an "Externally published event" error, the lead does not move.',
      '- **Clear `advancesLeadTo`** on a copy of the stage (or run this on an environment where `seed:modules --only agreements` never ran): every signing is DELIVERED and nothing moves.',
    ].join('\n'),
  },
];

const TABS: { name: string; head: string; what: React.ReactNode; cols?: string[]; tip?: React.ReactNode }[] = [
  {
    name: 'Topics', head: 'Topics — "Named channels. Subscribers attach to a topic; events publish to one."',
    what: <>A search box (<em>Search N topics…</em>), a <strong>New Topic</strong> button and a grid. The topic form has the name (placeholder <code>entity.action e.g. msa.signed</code>) and switches <em>Trigger on create</em>, <em>Trigger on update</em>, <em>Trigger on delete</em>, <em>Synchronous execution</em>, <em>Requires auth</em>, <em>Custom API key</em>.</>,
    cols: ['Name', 'Type (registered / dynamic)', 'Triggers', 'Sync', 'Actions'],
    tip: <>Search <code>stage-changed:signed</code> to find the lifecycle topics. These are seeded, "registered", and you should not hand-edit them.</>,
  },
  {
    name: 'Subscribers', head: 'Subscribers — the richest screen',
    what: <>Create and edit subscriber rows with a form that changes by type (EMAIL / TEXT / API / CODE), a merge-tag picker, a condition builder and the sub-topics editor. Row buttons: <strong>Analytics</strong>, <strong>Test</strong>, <strong>Edit</strong>.</>,
    cols: ['Name', 'Topic', 'Type', 'Active', 'Actions'],
    tip: <>Quirk: a subscriber bound to a <em>pattern</em> (all the lifecycle ones) shows <code>—</code> in Topic, and the screen has no pattern column and no id column. The code of synapse-v3 has no mention of <code>topicPattern</code> at all. Also, <em>Test</em> works for EMAIL / TEXT / API, not CODE.</>,
  },
  {
    name: 'Email Layouts', head: 'Email Layouts — the chrome around every email',
    what: <>A layout is the header band and footer an email renders inside; a subscriber row owns what an email <em>says</em>, the layout owns how it <em>looks</em>. <code>{'{{ body }}'}</code> is where the message lands and the form refuses to save without it. A save can take up to 30 s to show (per-instance cache).</>,
  },
  {
    name: 'Merge Tags', head: 'Merge Tags — the library of {{ … }} fields',
    what: <>A reference list of the merge tags you can put in subscriber templates (<code>{'{{ event.path }}'}</code>, <code>{'{{ record.path }}'}</code>).</>,
  },
  {
    name: 'Events', head: 'Events — "Most recent published events (the durable queue)."',
    what: <>The <code>PubSubEvent</code> rows, newest set only (it asks for the last 100), with a <strong>Refresh</strong> button.</>,
    cols: ['ID', 'Topic', 'Status', 'Created', 'Payload'],
    tip: <>Status is <code>pending</code> (not yet sent to Kafka) or <code>enqueued</code>. The tab also has a <code>processed</code> state, but the <code>PubSubEvent</code> table has no processed column on stage, so do not wait for it. Use the column filter on <em>Topic</em>; the page has no search box here.</>,
  },
  {
    name: 'Deliveries', head: 'Deliveries — "Per-subscriber outcomes (idempotent on event + subscriber)."',
    what: <>The <code>PubSubDelivery</code> rows. A <strong>Resend</strong> button appears on a <code>FAILED</code> row (it says <em>Resending…</em> while it works).</>,
    cols: ['Event', 'Subscriber', 'Status', 'Attempts', 'Error', 'When'],
    tip: <>Subscriber is an id only. Resend is shown for every FAILED row, but the server only resends EMAIL, TEXT and API subscribers: for CODE it answers that those "cannot be resent". Statuses: PENDING, ENQUEUED, RETRYING, DELIVERED, FAILED, SKIPPED.</>,
  },
  {
    name: 'Analytics', head: 'Analytics — system-wide overview',
    what: <>Headline cards <em>Events</em>, <em>Deliveries</em>, <em>Success rate</em>, <em>Failed</em>, <em>Topics</em>, <em>Subscribers</em>, then charts <em>Delivery volume (all subscribers)</em>, <em>Event volume (all topics)</em>, and lists <em>Most active topics</em> and <em>Failing subscribers</em>. Start here when "something is off" and you do not know where.</>,
  },
  {
    name: 'Remediation', head: 'Remediation — "Promotion Gate Remediation"',
    what: <>Unrelated to lifecycle: an audit of projects that violate "Signed MSA + Paid" with a reversible quarantine. You can ignore it for this course.</>,
  },
];

export default function SeeIt() {
  return (
    <>
      <Section
        label="Hands on"
        title="See it in Synapse"
        intro={
          <p>
            Reading is not enough. This module sends you to the real screen, tells you exactly what each tab shows, and walks
            you through making a lead become Converted on your own machine, with test records, so you can watch every hop from
            the “One signing, animated” module happen. <strong>Production does not have the lead feature yet</strong>, so the lead flow only works locally
            and on stage.
          </p>
        }
      >
        <div className="sc-links">
          <a className="sc-link" href={`${LOCAL}/admin/pubsub`} target="_blank" rel="noreferrer">
            <b>Local consolidated env <Pill color="var(--green)">dev</Pill></b>
            <code>{LOCAL}/admin/pubsub</code>
            <span>Login dev@ciwebgroup.com. Needs the app on :8001, the API on :3000 and Redpanda running.</span>
          </a>
          <a className="sc-link" href={`${STAGE}/admin/pubsub`} target="_blank" rel="noreferrer">
            <b>Stage <Pill color="var(--orange-l)">stage</Pill></b>
            <code>{STAGE}/admin/pubsub</code>
            <span>The lead → Converted feature is here. Look, but do not test with real customers' agreements.</span>
          </a>
          <a className="sc-link" href={`${LOCAL}/admin/pubsub/subscribers`} target="_blank" rel="noreferrer">
            <b>Open straight on a tab</b>
            <code>…/admin/pubsub/topics</code>
            <span>and <code>…/admin/pubsub/subscribers</code> open the console on that tab. The docs also quote a <code>/backoffice/admin/pubsub/events</code> form: if one 404s on your environment, try the other.</span>
          </a>
        </div>

        <h3>What each tab shows</h3>
        <p className="kit-prose">The console is <strong>PubSub Admin</strong>: "Topics, subscribers, automated email, merge tags, and delivery observability". Eight tabs, in this order:</p>
        <div className="sc-tabs">
          {TABS.map(t => (
            <div className="sc-tabcard" key={t.name}>
              <div className="sc-tabcard__name">{t.name}<small>{t.head.split(' — ')[1] ?? ''}</small></div>
              <div className="sc-tabcard__body">
                {t.what}
                {t.cols && <div className="sc-tabcard__cols">Columns: {t.cols.map(c => <code key={c}>{c}</code>)}</div>}
                {t.tip && <div className="sc-tabcard__tip">{t.tip}</div>}
              </div>
            </div>
          ))}
        </div>

        <Callout kind="real" title="Four honest gaps in the screens">
          Subscribers bound to a pattern show no topic; Deliveries show subscriber ids, not names; the handler's <em>skipped</em>
          reason is not stored anywhere you can see; the Resend button is offered for rows the server will refuse. The SQL in
          the checklist exists because of these gaps.
        </Callout>
      </Section>

      <Section
        label="Test it yourself"
        title="Checklist: make a lead become Converted, locally"
        intro={
          <>
            <p>
              Tick each step as you go (click the number). You will create a fake customer, a matching CI Web Group lead and a
              service agreement, move the agreement to Signed, and then confirm every hop in Admin and in read-only SQL. The
              UI steps write to your <strong>local</strong> database; the SQL never does.
            </p>
            <p>
              Seeders that must have run first: <code>seed:modules --only agreements</code> (the <code>advancesLeadTo</code> metadata),
              <code> seedPubSubTopics</code> and <code>seedLifecycleSubscribers</code> (topics and the subscriber rows). Step 2 checks them.
            </p>
          </>
        }
      >
        <Steps steps={STEPS} />
        <Files items={[
          { path: 'apps/synapse-v3/src/pages/PubSubAdmin.tsx', note: 'the tab list and routes (/admin/pubsub, /topics, /subscribers)' },
          { path: 'apps/synapse-v3/src/components/admin/pubsub/', note: 'TopicsTab, SubscribersTab, EventsTab, DeliveriesTab, AnalyticsTab, …' },
          { path: 'libs/prisma/src/schema/pubsub/PubSubEvent.prisma', note: 'PubSubEvent / PubSubDelivery columns used in the SQL' },
          { path: 'libs/prisma/src/schema/organization/Lead.prisma', note: 'table leads (snake_case columns)' },
          { path: 'libs/prisma/src/schema/organization/ServiceAgreement.prisma', note: 'table "ServiceAgreement" (camelCase columns)' },
          { path: 'libs/prisma/src/schema/lifecycle/AuditEvent.prisma', note: 'table audit_events' },
          { path: 'docs/devops/post-deploy-web-services-stage.md', note: 'the seeders and how they are run' },
        ]} />
      </Section>
    </>
  );
}
