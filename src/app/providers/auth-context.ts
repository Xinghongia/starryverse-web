import { createContext, useContext } from 'react';
import type { Session } from '../../lib/myuko/api/session';

export interface AuthContextValue {
  session: Session | null;
  loggedIn: boolean;
  login: (account: string, password: string) => Promise<Session>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth 必须在 AuthProvider 内使用');
  return value;
}
