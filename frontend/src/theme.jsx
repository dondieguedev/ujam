import React from 'react';

const KEY = 'ujam_theme';
const resolve = (p) =>
  p === 'dark' || (p === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches)
    ? 'dark'
    : 'light';

export const getPref = () => {
  try { return localStorage.getItem(KEY) || 'auto'; } catch { return 'auto'; }
};

export function applyPref(p) {
  try { localStorage.setItem(KEY, p); } catch {}
  document.documentElement.dataset.theme = resolve(p);
}

// Contexte React pour le thème - évite tout problème de double instance React
const ThemeCtx = React.createContext(null);

export function ThemeProvider({ children }) {
  const [pref, setPref] = React.useState(getPref);

  React.useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const on = () => {
      if (getPref() === 'auto') document.documentElement.dataset.theme = resolve('auto');
    };
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);

  const cycle = () => {
    const n = pref === 'light' ? 'dark' : pref === 'dark' ? 'auto' : 'light';
    applyPref(n);
    setPref(n);
  };
  const set = (p) => { applyPref(p); setPref(p); };

  const value = {
    pref,
    cycle,
    set,
    icon: pref === 'light'
      ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
      : pref === 'dark'
      ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
      : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a10 10 0 0 1 0 20"/></svg>,
    label: { light: 'Thème clair', dark: 'Thème sombre', auto: 'Thème automatique' }[pref],
  };

  return React.createElement(ThemeCtx.Provider, { value }, children);
}

export function useTheme() {
  const ctx = React.useContext(ThemeCtx);
  // Fallback si appelé hors Provider (ne devrait pas arriver)
  if (!ctx) throw new Error('useTheme doit être utilisé dans un ThemeProvider');
  return ctx;
}
