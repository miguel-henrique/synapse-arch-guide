import { useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light';
const KEY = 'sag_theme';
const listeners = new Set<() => void>();

function systemTheme(): Theme {
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function read(): Theme {
  const saved = localStorage.getItem(KEY);
  return saved === 'light' || saved === 'dark' ? saved : systemTheme();
}

function apply(t: Theme) {
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', t === 'light' ? '#f5f5fb' : '#0a0a0f');
}

let current: Theme = read();
apply(current);

function setTheme(t: Theme) {
  if (t === current) return;
  const root = document.documentElement;
  root.classList.add('theme-anim');
  current = t;
  localStorage.setItem(KEY, t);
  apply(t);
  listeners.forEach(l => l());
  window.setTimeout(() => root.classList.remove('theme-anim'), 350);
}

// follow the OS only until the user picks explicitly
window.matchMedia?.('(prefers-color-scheme: light)').addEventListener('change', () => {
  if (!localStorage.getItem(KEY)) {
    current = systemTheme();
    apply(current);
    listeners.forEach(l => l());
  }
});

export function useTheme() {
  const theme = useSyncExternalStore(
    cb => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => current,
  );
  return { theme, toggle: () => setTheme(current === 'dark' ? 'light' : 'dark') };
}
