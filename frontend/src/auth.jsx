import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from './api.js';
import { applyPref, getPref } from './theme.jsx';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  // Lire maintenance depuis localStorage pour bloquer dès le premier rendu
  const initMaintenance = typeof localStorage !== 'undefined' && localStorage.getItem('ujam_maintenance') === '1';
  const [s, setS] = useState({ loading: true, user: null, roles: [], permissions: [], territory: null, passkeys: 0, maintenance: initMaintenance, mandates: [], signatoryTitle: null });

  const refresh = useCallback(async () => {
    try {
      const d = await api.get('/me/session');
      if (!d.user) throw new Error('anonyme');
      localStorage.removeItem('ujam_maintenance');
      setS({ loading: false, user: d.user, roles: d.roles, permissions: d.permissions, territory: d.territory, passkeys: d.passkeys, maintenance: false, mandates: d.mandates ?? [], signatoryTitle: d.signatoryTitle ?? null });
      if (d.user.theme && d.user.theme !== 'auto' && getPref() === 'auto') applyPref(d.user.theme);
    } catch (e) {
      if (e.status === 503 || e.code === 'MAINTENANCE') {
        localStorage.setItem('ujam_maintenance', '1');
        setS({ loading: false, user: null, roles: [], permissions: [], territory: null, passkeys: 0, maintenance: true, mandates: [], signatoryTitle: null });
      } else {
        localStorage.removeItem('ujam_maintenance');
        setS({ loading: false, user: null, roles: [], permissions: [], territory: null, passkeys: 0, maintenance: false, mandates: [], signatoryTitle: null });
      }
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const logout = async () => { await api.post('/auth/logout').catch(() => {}); localStorage.removeItem('ujam_maintenance'); setS({ loading: false, user: null, roles: [], permissions: [], territory: null, passkeys: 0, maintenance: false, mandates: [], signatoryTitle: null }); };
  const can = (p) => !!s.user && (s.user.is_root || s.permissions.includes(p));
  const isAdmin = !!s.user && (s.user.is_root || s.permissions.length > 0);
  return <Ctx.Provider value={{ ...s, refresh, logout, can, isAdmin }}>{children}</Ctx.Provider>;
}
