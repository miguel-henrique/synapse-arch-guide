import { useState } from 'react';
import './games.css';
import { topicMatches } from './topicMatch';

// The worked case: "leads that move to Converted when the customer signs".
// A faithful miniature of the real path, so the learner can fire a signing,
// watch each subscriber decide, and see which leads move and why the others
// stay. Rules mirror apps/web-services/src/modules/lifecycle/leadLifecycleAdvance.ts
// (PR #2114), the seeded subscribers and serviceAgreementStage metadata.

export interface SigningCaseActivity {
  kind: 'signingcase';
  prompt: string;
}

type Tone = 'ok' | 'skip' | 'stop' | 'side' | 'fail';
interface Step { title: string; text: string; tone: Tone }

interface Lead {
  id: string;
  name: string;
  /** Which organization the row sits on: our pipeline, or the customer's own website leads. */
  org: 'ciweb' | 'customer';
  status: string;
  email?: string;
  website?: string;
  business?: string;
  referral?: boolean;
}

const TERMINAL = ['converted', 'not_interested', 'spam'];
const CUSTOMER = { name: 'Climate Tamers', domain: 'climatetamers.com', signer: 'jo@climatetamers.com' };

const START_LEADS: Lead[] = [
  { id: 'L1', name: 'Climate Tamers (deck lead)', org: 'ciweb', status: 'new', website: 'climatetamers.com', business: 'Climate Tamers' },
  { id: 'L2', name: 'Jo, the signer (follow-up)', org: 'ciweb', status: 'follow_up', email: 'jo@climatetamers.com', business: 'Climate Tamers' },
  { id: 'L3', name: 'Climate Tamers (already won)', org: 'ciweb', status: 'converted', website: 'climatetamers.com', business: 'Climate Tamers' },
  { id: 'L4', name: 'Climate Tamers (rep closed it)', org: 'ciweb', status: 'not_interested', website: 'climatetamers.com', business: 'Climate Tamers' },
  { id: 'L5', name: 'Rooter Express (same agency contact)', org: 'ciweb', status: 'new', email: 'jo@climatetamers.com', business: 'Rooter Express' },
  { id: 'L6', name: 'Referral from an ambassador', org: 'ciweb', status: 'new', website: 'climatetamers.com', business: 'Climate Tamers', referral: true },
  { id: 'L7', name: '"Quote for my AC" (homeowner)', org: 'customer', status: 'new', email: 'homeowner@gmail.com' },
];

interface Move { from: string; to: string }
const MOVES: Move[] = [
  { from: 'opportunity', to: 'proposal' },
  { from: 'proposal', to: 'signed' },
  { from: 'signed', to: 'active' },
  { from: 'proposal', to: 'lost' },
];
// serviceAgreementStage item metadata (modules/agreements/module.json).
const RULES: Record<string, { org?: string; lead?: string }> = {
  proposal: { org: 'opportunity' },
  signed: { org: 'customer', lead: 'converted' },
  active: { org: 'customer', lead: 'converted' },
  lost: {},
};

const SUBSCRIBERS = [
  { name: 'Organization lifecycle — service agreement moved', pattern: 'agreements:service-agreement:*:stage-changed:*' },
  { name: 'Lead lifecycle — service agreement moved', pattern: 'agreements:service-agreement:*:stage-changed:*' },
  { name: 'Agreements — proposal sent email', pattern: 'agreements:service-agreement:opportunity:stage-changed:proposal' },
];

const slug = (s: string) => s.replace(/_/g, '-');
const domainOf = (email?: string) => (email ? email.slice(email.lastIndexOf('@') + 1).toLowerCase() : '');
const norm = (s?: string) => (s ?? '').toLowerCase().trim();

/** leadMatchesCustomer: a lead naming another business is not ours; then website decides; else email. */
function matches(lead: Lead): { ok: boolean; why: string } {
  if (lead.business && norm(lead.business) !== norm(CUSTOMER.name)) {
    return { ok: false, why: `names another business (${lead.business}), even though its email matches` };
  }
  if (lead.website) {
    return norm(lead.website) === CUSTOMER.domain
      ? { ok: true, why: 'website is the customer\'s domain' }
      : { ok: false, why: 'names another website' };
  }
  if (lead.email) {
    if (norm(lead.email) === CUSTOMER.signer) return { ok: true, why: 'email is the signer\'s' };
    if (domainOf(lead.email) === CUSTOMER.domain) return { ok: true, why: 'email is on the customer\'s domain' };
  }
  return { ok: false, why: 'matches neither the signer\'s email nor the customer\'s website' };
}

interface Outcome { moves: boolean; why: string }

function judge(lead: Lead, target: string): Outcome {
  if (lead.org === 'customer') return { moves: false, why: 'never read: it sits on the customer\'s own organization (their website form), not on our pipeline' };
  if (lead.referral) return { moves: false, why: 'ambassador referral: closed by the referral flow, which also pays the referrer' };
  const m = matches(lead);
  if (!m.ok) return { moves: false, why: m.why };
  if (lead.status === target) return { moves: false, why: 'already there' };
  if (TERMINAL.includes(lead.status)) return { moves: false, why: `terminal (${lead.status}): a signing never revives a closed lead` };
  return { moves: true, why: m.why };
}

interface Run {
  steps: Step[];
  outcomes: Record<string, Outcome & { refused?: boolean }>;
  announced: string[];
}

function runHandler(move: Move, leads: Lead[], internal: boolean, race: boolean, heading: string): { run: Run; next: Lead[] } {
  const steps: Step[] = [];
  const outcomes: Run['outcomes'] = {};
  const announced: string[] = [];
  const target = RULES[move.to]?.lead;

  steps.push(target
    ? { title: `${heading}a · Rule from the List`, text: `serviceAgreementStage item "${move.to}" carries metadata.advancesLeadTo = "${target}".`, tone: 'ok' }
    : { title: `${heading}a · Rule from the List`, text: `Item "${move.to}" has no advancesLeadTo. Returns { success: true, skipped: "stage-advances-no-lead" } and the delivery is DELIVERED. Nothing else runs.`, tone: 'stop' });
  if (!target) return { run: { steps, outcomes, announced }, next: leads };

  if (internal) {
    steps.push({ title: `${heading}b · Whose agreement?`, text: 'CI Web Group signing its own agreement is not a customer won. skipped: "internal-organization".', tone: 'stop' });
    return { run: { steps, outcomes, announced }, next: leads };
  }
  steps.push({ title: `${heading}b · Whose agreement?`, text: `A customer (${CUSTOMER.name}). Identity from the agreement: signer ${CUSTOMER.signer}, website ${CUSTOMER.domain}.`, tone: 'ok' });

  let next = leads;
  let movedCount = 0;
  for (const lead of leads) outcomes[lead.id] = judge(lead, target);
  if (race) {
    const victim = leads.find(l => outcomes[l.id]?.moves && l.id === 'L1');
    if (victim) {
      outcomes[victim.id] = { moves: false, refused: true, why: `compare-and-set refused: read at "${victim.status}", but a rep closed it to "not_interested" meanwhile. It stays closed.` };
      next = next.map(l => (l.id === victim.id ? { ...l, status: 'not_interested' } : l));
    }
  }
  const movers = leads.filter(l => outcomes[l.id]?.moves);
  steps.push({ title: `${heading}c · Which leads`, text: 'Only leads on CI Web Group\'s organization are read, minus referrals, then matched to the customer, then kept only if open. The table below says why each lead did or did not move.', tone: 'ok' });
  if (movers.length === 0 && !Object.values(outcomes).some(o => o.refused)) {
    steps.push({ title: `${heading}d · Move`, text: 'Nothing to move. skipped: "no-open-leads". Returns success, so the delivery is DELIVERED and never retried.', tone: 'stop' });
    return { run: { steps, outcomes, announced }, next };
  }
  for (const l of movers) {
    movedCount += 1;
    next = next.map(x => (x.id === l.id ? { ...x, status: target } : x));
    announced.push(`crm:lead:${slug(l.status)}:stage-changed:${target}`);
  }
  steps.push({
    title: `${heading}d · Move through the stage engine`,
    text: movedCount
      ? `advanceAndAnnounce for ${movedCount} lead${movedCount > 1 ? 's' : ''}. The engine checks the lead machine declares the move, then each lead announces its own topic, and an audit line "Moved to Converted: the customer signed agreement …" lands on its timeline.`
      : 'Every candidate was refused by the engine. Nothing changed.',
    tone: movedCount ? 'side' : 'skip',
  });
  return { run: { steps, outcomes, announced }, next };
}

const TONE: Record<Tone, string> = {
  ok: 'var(--green)', skip: 'var(--yellow)', stop: 'var(--text-dim)', fail: 'var(--pink)', side: 'var(--teal-l)',
};

export default function SigningCaseGame({ activity, onComplete }: { activity: SigningCaseActivity; onComplete: () => void }) {
  const [leads, setLeads] = useState<Lead[]>(START_LEADS);
  const [internal, setInternal] = useState(false);
  const [race, setRace] = useState(false);
  const [last, setLast] = useState<Move | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [did, setDid] = useState({ signed: false, redelivered: false, nonConverting: false });

  function fire(move: Move) {
    const topic = `agreements:service-agreement:${move.from}:stage-changed:${move.to}`;
    const out: Step[] = [
      { title: '1 · Stage engine', text: `Agreement ${move.from} → ${move.to}. The engine loads the machine from the List, refuses a move it does not declare, writes the row (compare-and-set).`, tone: 'ok' },
      { title: '2 · Announce', text: `After the write: a PubSubEvent row for ${topic}. The code that moved the agreement now stops caring.`, tone: 'ok' },
    ];
    const hit = SUBSCRIBERS.map(s => topicMatches(s.pattern, topic));
    out.push({
      title: '3 · Deliveries',
      text: SUBSCRIBERS.map((s, i) => `${hit[i] ? '● receives' : '○ does not hear'}: ${s.name}`).join('\n'),
      tone: 'side',
    });
    const rule = RULES[move.to];
    out.push({
      title: '3a · Organization subscriber',
      text: rule?.org
        ? `Same trick, different rule: advancesOrganizationTo = "${rule.org}" on item "${move.to}", so the organization moves to ${rule.org}.`
        : `Item "${move.to}" has no advancesOrganizationTo, so the organization stays.`,
      tone: 'ok',
    });
    const h = runHandler(move, leads, internal, race, '4');
    setSteps([...out, ...h.run.steps]);
    setRun(h.run);
    setLeads(h.next);
    setLog(l => [...l, topic, ...h.run.announced]);
    setLast(move);
    setDid(d => ({
      ...d,
      signed: d.signed || (move.to === 'signed' && !internal),
      nonConverting: d.nonConverting || !RULES[move.to]?.lead,
    }));
  }

  function redeliver() {
    if (!last) return;
    const topic = `agreements:service-agreement:${last.from}:stage-changed:${last.to}`;
    const out: Step[] = [
      { title: '1 · Kafka redelivers', text: `The same event (${topic}) arrives again. At-least-once delivery makes this normal, not a bug.`, tone: 'side' },
      { title: '2 · Unique delivery row', text: 'PubSubDelivery is unique per (event, subscriber) and already DELIVERED, so the subscriber is not run again. This is the first guard.', tone: 'stop' },
    ];
    const h = runHandler(last, leads, internal, false, '3');
    setSteps([...out, { title: '3 · Second guard', text: 'Suppose the delivery row were missing. The handler is itself safe to run twice:', tone: 'side' }, ...h.run.steps]);
    setRun(h.run);
    setLeads(h.next);
    setDid(d => ({ ...d, redelivered: true }));
  }

  function reset() {
    setLeads(START_LEADS);
    setRun(null);
    setSteps([]);
    setLog([]);
    setLast(null);
  }

  const all = did.signed && did.redelivered && did.nonConverting;
  const check = (ok: boolean, text: string) => <li className={ok ? 'scg__todo scg__todo--ok' : 'scg__todo'}>{ok ? '✓' : '○'} {text}</li>;

  return (
    <div className="activity game scg">
      <p className="activity__prompt">{activity.prompt}</p>

      <div className="scg__ctl">
        <div>
          <div className="game__label">Who signs</div>
          <button className={`ps-chip ${!internal ? 'ps-chip--on' : ''}`} onClick={() => setInternal(false)}>Climate Tamers (customer)</button>
          <button className={`ps-chip ${internal ? 'ps-chip--on' : ''}`} onClick={() => setInternal(true)}>CI Web Group (us)</button>
        </div>
        <div>
          <div className="game__label">Twist</div>
          <button className={`ps-chip ${race ? 'ps-chip--on' : ''}`} onClick={() => setRace(r => !r)} aria-pressed={race}>
            {race ? '✓ ' : ''}A rep closes L1 while the handler runs
          </button>
        </div>
      </div>

      <div className="game__label">Move the agreement (this is the only thing you do; everything after is subscribers)</div>
      <div className="scg__moves">
        {MOVES.map(m => (
          <button key={m.from + m.to} className="scg__move" onClick={() => fire(m)}>
            {m.from} → <strong>{m.to}</strong>
          </button>
        ))}
        <button className="scg__move scg__move--alt" onClick={redeliver} disabled={!last}>⟳ Kafka redelivers the last event</button>
        <button className="scg__move scg__move--alt" onClick={reset}>Reset leads</button>
      </div>

      <div className="scg__cols">
        <div>
          <div className="game__label">What happened, step by step</div>
          {steps.length === 0 && <p className="activity__hint">Fire a move to start. Try proposal → signed first.</p>}
          <ol className="ps-steps">
            {steps.map((s, i) => (
              <li key={i} style={{ '--tone': TONE[s.tone] } as React.CSSProperties}>
                <b>{s.title}</b>
                <span style={{ whiteSpace: 'pre-line' }}>{s.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <div className="game__label">The leads table (L1 to L7)</div>
          <div className="tmg__list">
            {leads.map(l => {
              const o = run?.outcomes[l.id];
              return (
                <div key={l.id} className={`scg__lead ${o?.moves ? 'scg__lead--moved' : ''}`}>
                  <div className="scg__lead-top">
                    <span>{l.id} · {l.name}</span>
                    <span className={`scg__status scg__status--${TERMINAL.includes(l.status) ? 'closed' : 'open'}`}>{l.status}</span>
                  </div>
                  <div className="scg__lead-meta">
                    {l.org === 'customer' ? 'on the customer\'s org' : 'on CI Web Group\'s pipeline'}
                    {l.website ? ` · ${l.website}` : ''}{l.email ? ` · ${l.email}` : ''}{l.business ? ` · "${l.business}"` : ''}
                  </div>
                  {o && <div className="scg__lead-why">{o.moves ? '→ moved: ' : '· stays: '}{o.why}</div>}
                </div>
              );
            })}
          </div>
          <div className="game__label">Topics announced so far</div>
          <pre className="ps-code">{log.length ? log.join('\n') : '(none yet)'}</pre>
        </div>
      </div>

      <ul className="scg__todos">
        {check(did.signed, 'Fire proposal → signed for the customer and find out why only two leads moved')}
        {check(did.nonConverting, 'Fire a move that does not convert (opportunity → proposal or proposal → lost) and read where it stops')}
        {check(did.redelivered, 'Redeliver the event and see the two guards')}
      </ul>

      {all ? (
        <div className="activity__result">
          <p className="activity__result-text">
            One write, one announcement, three independent subscribers. The rule that decides which agreement stages convert
            leads is a row (<code>advancesLeadTo</code>), the work is a handler registered by name, and every move goes through the same
            stage engine so it announces itself too.
          </p>
          <button className="activity__next-btn" onClick={onComplete}>Continue to quiz →</button>
        </div>
      ) : (
        <p className="activity__hint">Finish the three checks to continue.</p>
      )}
    </div>
  );
}
