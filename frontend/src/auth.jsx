import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from './api.js';
import { applyPref, getPref } from './theme.jsx';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [s, setS] = useState({ loading: true, user: null, roles: [], permissions: [], territory: null, passkeys: 0 });
  const refresh = useCallback(async () => {
    try {
      const d = await api.get('/me/session');
      if (!d.user) throw new Error('anonyme');
      setS({ loading: false, user: d.user, roles: d.roles, permissions: d.permissions, territory: d.territory, passkeys: d.passkeys });
      if (d.user.theme && d.user.theme !== 'auto' && getPref() === 'auto') applyPref(d.user.theme);
    } catch { setS({ loading: false, user: null, roles: [], permissions: [], territory: null, passkeys: 0 }); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const logout = async () => { await api.post('/auth/logout').catch(() => {}); setS({ loading: false, user: null, roles: [], permissions: [], territory: null, passkeys: 0 }); };
  const can = (p) => !!s.user && (s.user.is_root || s.permissions.includes(p));
  const isAdmin = !!s.user && (s.user.is_root || s.permissions.length > 0);
  return <Ctx.Provider value={{ ...s, refresh, logout, can, isAdmin }}>{children}</Ctx.Provider>;
}
