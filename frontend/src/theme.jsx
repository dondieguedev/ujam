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

// Contexte React pour le thème — évite tout problème de double instance React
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
    icon: pref === 'light' ? '☀' : pref === 'dark' ? '☾' : '◐',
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
