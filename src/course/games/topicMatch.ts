// The five-slot topic grammar used by PubSub:
//   {scope}:{resource}:{resourceContext}:{event}:{eventContext}
// Mirrors Erp.topicMatches (libs/types/src/lib/erp/topic.ts): each slot of a
// pattern is a literal, `*` (any value, including an empty one) or `{a,b}`
// (one of). A pattern with the wrong number of slots matches nothing.

export const TOPIC_SLOTS = ['scope', 'resource', 'resourceContext', 'event', 'eventContext'] as const;

export function topicMatches(pattern: string, topic: string): boolean {
  const p = pattern.split(':');
  const t = topic.split(':');
  if (p.length !== TOPIC_SLOTS.length || t.length !== TOPIC_SLOTS.length) return false;
  return p.every((slot, i) => {
    const value = t[i] ?? '';
    if (slot === '*') return true;
    const options = /^\{(.*)\}$/.exec(slot);
    return options ? (options[1] ?? '').split(',').map(s => s.trim()).includes(value) : slot === value;
  });
}
