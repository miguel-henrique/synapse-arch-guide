import { useCallback, useEffect, useState } from 'react';
import { Accordion, PageHeader } from '../components/kit/Kit';
import ModuleQuiz from '../components/pubsubcourse/ModuleQuiz';
import { MODULES, PARTS, resolveModuleId, type ModuleDef } from '../course/pubsub/modules';
import { usePubSubProgress, type ModuleStatus } from '../course/pubsub/progress';
import { COURSE_FAQ } from '../course/faq';
import type { Page } from '../types';
import './DeepDivesPage.css';
import './CoursePage.css';
import './PubSubCoursePage.css';

// The PubSub course. One place, one sequence: intuition → pieces → machine → real
// cases → practice. Pick any module from the list; progress is remembered so you can
// flag the ones that were hard and come back. Linkable as #/pubsub/<module-id>.

const STATUS_ICON: Record<ModuleStatus, string> = { done: '✓', review: '🔁', visited: '●', new: '○' };
const STATUS_LABEL: Record<ModuleStatus, string> = { done: 'Done', review: 'Needs another pass', visited: 'Opened', new: 'Not started' };

function moduleFromHash(): string | null {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/');
  // #/pubsub/<id>, or the old #/deepdives/pubsub (resolveModuleId maps that one)
  return resolveModuleId(parts[1]);
}

export default function PubSubCoursePage({ setPage }: { setPage: (p: Page) => void }) {
  const progress = usePubSubProgress();
  const { p, status } = progress;
  const [active, setActive] = useState<string | null>(moduleFromHash);
  const [navOpen, setNavOpen] = useState(false);
  const [focus, setFocus] = useState(() => localStorage.getItem('psc-focus') === '1');
  const SIZES = [100, 115, 130, 150, 175];
  const [size, setSize] = useState(() => { const v = Number(localStorage.getItem('psc-size')); return SIZES.includes(v) ? v : 100; });
  const bump = (d: number) => setSize(cur => {
    const next = SIZES[Math.min(SIZES.length - 1, Math.max(0, SIZES.indexOf(cur) + d))]!;
    localStorage.setItem('psc-size', String(next));
    return next;
  });
  const toggleFocus = () => setFocus(f => { localStorage.setItem('psc-focus', f ? '0' : '1'); return !f; });

  useEffect(() => {
    const onHash = () => { if (window.location.hash.startsWith('#/pubsub') || window.location.hash.startsWith('#/deepdives/pubsub')) setActive(moduleFromHash()); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = useCallback((id: string | null) => {
    setActive(id);
    setNavOpen(false);
    const next = id ? `#/pubsub/${id}` : '#/pubsub';
    if (window.location.hash !== next) history.replaceState(null, '', next);
    window.scrollTo({ top: 0 });
  }, []);

  const { visit } = progress;
  useEffect(() => { if (active) visit(active); }, [active, visit]);

  const doneCount = p.done.length;
  const pct = Math.round((doneCount / MODULES.length) * 100);
  const index = active ? MODULES.findIndex(m => m.id === active) : -1;
  const mod: ModuleDef | null = index >= 0 ? MODULES[index]! : null;
  const resume = p.last && MODULES.some(m => m.id === p.last) ? p.last : null;
  const firstUnfinished = MODULES.find(m => status(m.id) !== 'done')?.id ?? MODULES[0]!.id;

  const bar = (
    <div className="psc-progress" aria-label={`${doneCount} of ${MODULES.length} modules done`}>
      <div className="psc-progress__track"><div className="psc-progress__fill" style={{ width: `${pct}%` }} /></div>
      <span>{doneCount}/{MODULES.length} done{p.review.length > 0 && ` · ${p.review.length} to revisit`}</span>
    </div>
  );

  // ── landing ────────────────────────────────────────────────────────────
  if (!mod) {
    return (
      <div className="kit-page psc">
        <PageHeader
          label="PubSub course"
          title="Pub/sub, from zero to the real code"
          desc={
            <>
              {MODULES.length} short modules in one order: a picture you could explain to a child, the history, the pieces, the
              machine, a real feature and a planned one, then a game where you break it and a checklist to see it in the app.
              Each module builds only on the ones before it. Take them in order the first time. Later, jump straight to the one you need
              and flag the ones that were hard, so they are easy to find again.
            </>
          }
        >
          <div className="psc-actions">
            <button className="psc-btn psc-btn--primary" onClick={() => go(resume && p.visited.length ? resume : MODULES[0]!.id)}>
              {p.visited.length ? 'Continue where I left off →' : 'Start with module 1 →'}
            </button>
            {p.visited.length > 0 && firstUnfinished !== resume && (
              <button className="psc-btn" onClick={() => go(firstUnfinished)}>Next unfinished module</button>
            )}
            <button className="kit-link-btn" onClick={() => setPage('questions')}>Open questions →</button>
          </div>
          {bar}
        </PageHeader>

        {p.review.length > 0 && (
          <div className="psc-review">
            <strong>🔁 Flagged for another pass:</strong>
            {p.review.map(id => {
              const m = MODULES.find(x => x.id === id);
              return m && <button key={id} className="psc-chip" onClick={() => go(id)}>{m.icon} {m.title}</button>;
            })}
          </div>
        )}

        {PARTS.map((part, pi) => (
          <section key={part.id} className="psc-part">
            <div className="psc-part__head">
              <span className="psc-part__num">Part {pi + 1}</span>
              <h2>{part.title}</h2>
              <p>{part.blurb}</p>
            </div>
            <div className="psc-cards">
              {MODULES.filter(m => m.part === part.id).map(m => {
                const st = status(m.id);
                return (
                  <button key={m.id} className={`psc-card psc-card--${st}`} onClick={() => go(m.id)}>
                    <span className="psc-card__top">
                      <span className="psc-card__icon">{m.icon}</span>
                      <span className="psc-card__n">Module {MODULES.indexOf(m) + 1}</span>
                      <span className={`psc-status psc-status--${st}`} title={STATUS_LABEL[st]}>{STATUS_ICON[st]} {STATUS_LABEL[st]}</span>
                    </span>
                    <span className="psc-card__title">{m.title}</span>
                    <span className="psc-card__blurb">{m.blurb}</span>
                    <span className="psc-card__meta">~{m.minutes} min{m.quiz ? ' · 📝 quiz' : ''}{m.id === 'pieces' || m.id === 'case' || m.id === 'failure' ? ' · 🎮 game' : ''}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        <div className="psc-foot">
          <p>
            This course replaces the old PubSub school tab, Course levels 12 to 14 and the Deep Dives → PubSub page: the same
            content, now in one sequence. For the reference doc itself, see <button className="kit-link-btn" onClick={() => setPage('docs')}>Docs → Pub/Sub System</button>.
            Terms: <button className="kit-link-btn" onClick={() => setPage('glossary')}>Glossary</button>.
          </p>
          {doneCount > 0 && <button className="psc-reset" onClick={() => { if (confirm('Clear your PubSub course progress?')) progress.reset(); }}>Reset progress</button>}
        </div>
      </div>
    );
  }

  // ── module view ────────────────────────────────────────────────────────
  const st = status(mod.id);
  const prev = index > 0 ? MODULES[index - 1]! : null;
  const next = index < MODULES.length - 1 ? MODULES[index + 1]! : null;
  const part = PARTS.find(x => x.id === mod.part)!;
  const faq = mod.faq ? COURSE_FAQ[mod.faq] : undefined;

  return (
    <div className="kit-page psc">
      <div className={`psc-layout ${focus ? 'psc-layout--focus' : ''}`}>
        {focus && (
          <button className="psc-focus-btn psc-focus-btn--show" onClick={toggleFocus} title="Exit full screen and show the module list">☰ Exit full screen</button>
        )}
        <aside className={`psc-side ${navOpen ? 'psc-side--open' : ''}`}>
          <button className="psc-side__toggle" onClick={() => setNavOpen(o => !o)} aria-expanded={navOpen}>
            ☰ Modules <span>{mod.icon} {index + 1}/{MODULES.length}</span>
          </button>
          <div className="psc-side__body">
            <button className="psc-focus-btn" onClick={toggleFocus} title="Hide the module list to focus on the content">« Full screen</button>
            <button className="psc-side__home" onClick={() => go(null)}>← Course map</button>
            {bar}
            {PARTS.map((pt, pi) => (
              <div key={pt.id} className="psc-side__part">
                <div className="psc-side__parttitle">{pi + 1} · {pt.title}</div>
                {MODULES.filter(m => m.part === pt.id).map(m => {
                  const s = status(m.id);
                  return (
                    <button key={m.id} className={`psc-side__item ${m.id === mod.id ? 'psc-side__item--on' : ''}`} onClick={() => go(m.id)}>
                      <span className={`psc-dot psc-dot--${s}`} title={STATUS_LABEL[s]}>{STATUS_ICON[s]}</span>
                      <span>{MODULES.indexOf(m) + 1}. {m.title}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>

        <article className="psc-main" key={mod.id}>
          <div className="psc-fontctl" role="group" aria-label="Text size">
            <button className="psc-focus-btn" onClick={() => bump(-1)} disabled={size === SIZES[0]} title="Smaller text">A−</button>
            <span>{size}%</span>
            <button className="psc-focus-btn" onClick={() => bump(1)} disabled={size === SIZES[SIZES.length - 1]} title="Larger text">A+</button>
            {size !== 100 && <button className="psc-focus-btn" onClick={() => { localStorage.setItem('psc-size', '100'); setSize(100); }}>Reset</button>}
          </div>
          <div className="psc-zoom" style={{ zoom: size / 100 }}>
          <header className="psc-mhead">
            <div className="section__label">{part.title} · Module {index + 1} of {MODULES.length} · ~{mod.minutes} min</div>
            <h1 className="section__title">{mod.icon} {mod.title}</h1>
            <p className="section__desc">{mod.blurb}</p>
          </header>

          {mod.content}

          {mod.quiz && <ModuleQuiz questions={mod.quiz.questions} color={mod.quiz.color} onPass={() => progress.markDone(mod.id)} />}

          {faq && (
            <section className="course__faq">
              <div className="course__faq-head"><h3>❔ FAQ</h3><span>Questions people ask when this module clicks (or doesn't)</span></div>
              <Accordion items={faq} />
            </section>
          )}

          <footer className="psc-footer">
            <div className="psc-footer__status">
              This module: <strong className={`psc-status psc-status--${st}`}>{STATUS_ICON[st]} {STATUS_LABEL[st]}</strong>
            </div>
            <div className="psc-actions">
              <button className="psc-btn" disabled={!prev} onClick={() => prev && go(prev.id)}>← {prev ? prev.title : 'Start'}</button>
              <button
                className={`psc-btn psc-btn--review ${st === 'review' ? 'psc-btn--on' : ''}`}
                onClick={() => (st === 'review' ? progress.clear(mod.id) : progress.markReview(mod.id))}
                title="Marks this module so you can find it again on the course map"
              >
                🔁 {st === 'review' ? 'Flagged: clear flag' : 'I need another pass'}
              </button>
              <button
                className={`psc-btn psc-btn--done ${st === 'done' ? 'psc-btn--on' : ''}`}
                onClick={() => (st === 'done' ? progress.clear(mod.id) : progress.markDone(mod.id))}
              >
                ✓ {st === 'done' ? 'Done: undo' : 'Mark done'}
              </button>
              {next
                ? <button className="psc-btn psc-btn--primary" onClick={() => go(next.id)}>{next.title} →</button>
                : <button className="psc-btn psc-btn--primary" onClick={() => go(null)}>Finish: course map 🎓</button>}
            </div>
          </footer>
          </div>
        </article>
      </div>
    </div>
  );
}
