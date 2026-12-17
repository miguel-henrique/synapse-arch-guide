// Shared page identifiers. The active page is mirrored into the URL hash
// (#/modules, #/tutorials …) so every page is linkable and survives reloads.
export type Page =
  | 'home'
  | 'howitfits'
  | 'erp'
  | 'deepdives'
  | 'pubsub'
  | 'modules'
  | 'showcase'
  | 'tutorials'
  | 'course'
  | 'questions'
  | 'docs'
  | 'glossary';

export const PAGES: { page: Page; label: string }[] = [
  { page: 'home', label: 'Architecture' },
  { page: 'howitfits', label: 'How it fits' },
  { page: 'erp', label: 'ERP Manifest' },
  { page: 'deepdives', label: 'Deep Dives' },
  { page: 'pubsub', label: 'PubSub course' },
  { page: 'modules', label: 'Modules' },
  { page: 'showcase', label: 'Showcase' },
  { page: 'tutorials', label: 'Tutorials' },
  { page: 'course', label: 'Course' },
  { page: 'questions', label: 'Questions' },
  { page: 'docs', label: 'Docs' },
  { page: 'glossary', label: 'Glossary' },
];

export function pageFromHash(hash: string): Page {
  const parts = hash.replace(/^#\/?/, '').split('/');
  // The Deep Dives → PubSub tab moved into the PubSub course; keep old links alive.
  if (parts[0] === 'deepdives' && parts[1] === 'pubsub') return 'pubsub';
  const id = parts[0] as Page;
  return PAGES.some(p => p.page === id) ? id : 'home';
}
