import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { get, post, setCsrf } from './api';

export interface User { id: string; username: string; role: 'player' | 'admin'; kycStatus: string }

interface Session {
  user: User | null;
  ready: boolean;
  balance: bigint;
  setBalance: (b: bigint | string) => void;
  refreshBalance: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  register: (data: { username: string; password: string; email?: string; over18: boolean; acceptTerms: boolean }) => Promise<void>;
  logout: () => Promise<void>;
  modal: ModalName | null;
  openModal: (m: ModalName | null) => void;
  toast: (msg: string, kind?: 'ok' | 'err') => void;
  toasts: { id: number; msg: string; kind: 'ok' | 'err' }[];
}

export type ModalName = 'login' | 'register' | 'wallet';

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [balance, setBal] = useState(0n);
  const [modal, openModal] = useState<ModalName | null>(null);
  const [toasts, setToasts] = useState<Session['toasts']>([]);

  const setBalance = useCallback((b: bigint | string) => setBal(BigInt(b)), []);
  const refreshBalance = useCallback(async () => {
    const w = await get('/wallet');
    setBal(BigInt(w.balances[0]?.balance ?? 0));
  }, []);

  useEffect(() => {
    get('/auth/me')
      .then(async (r) => {
        setCsrf(r.csrfToken);
        setUser(r.user);
        if (r.user) await refreshBalance();
      })
      .finally(() => setReady(true));
  }, [refreshBalance]);

  const accept = useCallback(
    async (r: { user: User; csrfToken: string }) => {
      setCsrf(r.csrfToken);
      setUser(r.user);
      openModal(null);
      await refreshBalance();
    },
    [refreshBalance],
  );

  const toast = useCallback((msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000);
  }, []);

  const value = useMemo<Session>(
    () => ({
      user, ready, balance, setBalance, refreshBalance, modal, openModal, toast, toasts,
      login: async (username, password) => accept(await post('/auth/login', { username, password })),
      register: async (data) => accept(await post('/auth/register', data)),
      logout: async () => {
        await post('/auth/logout');
        setCsrf(null);
        setUser(null);
        setBal(0n);
      },
    }),
    [user, ready, balance, setBalance, refreshBalance, modal, toast, toasts, accept],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside provider');
  return s;
}
