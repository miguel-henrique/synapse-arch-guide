import { useCallback, useEffect, useState } from 'react';

// Progress for the PubSub course. Kept in localStorage (not sessionStorage) because
// the point of the course is to come back, find the modules that were hard and redo them.
const KEY = 'sag_pubsub_course_v1';

export interface PubSubProgress {
  done: string[];     // modules the learner finished (or passed the quiz of)
  review: string[];   // modules flagged "I need another pass"
  visited: string[];  // modules opened at least once
  last: string | null;
}

const EMPTY: PubSubProgress = { done: [], review: [], visited: [], last: null };

function load(): PubSubProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as Partial<PubSubProgress>) };
  } catch { /* corrupted or blocked storage: start fresh */ }
  return EMPTY;
}

const without = (list: string[], id: string) => list.filter(x => x !== id);
const withId = (list: string[], id: string) => (list.includes(id) ? list : [...list, id]);

export type ModuleStatus = 'done' | 'review' | 'visited' | 'new';

export function usePubSubProgress() {
  const [p, setP] = useState<PubSubProgress>(load);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* ignore */ }
  }, [p]);

  const visit = useCallback((id: string) => {
    setP(o => (o.last === id && o.visited.includes(id) ? o : { ...o, last: id, visited: withId(o.visited, id) }));
  }, []);
  const markDone = useCallback((id: string) => {
    setP(o => ({ ...o, done: withId(o.done, id), review: without(o.review, id) }));
  }, []);
  const markReview = useCallback((id: string) => {
    setP(o => ({ ...o, review: withId(o.review, id), done: without(o.done, id) }));
  }, []);
  const clear = useCallback((id: string) => {
    setP(o => ({ ...o, review: without(o.review, id), done: without(o.done, id) }));
  }, []);
  const reset = useCallback(() => setP(EMPTY), []);

  const status = (id: string): ModuleStatus =>
    p.done.includes(id) ? 'done' : p.review.includes(id) ? 'review' : p.visited.includes(id) ? 'visited' : 'new';

  return { p, visit, markDone, markReview, clear, reset, status };
}
