import { createContext } from 'react'
import type { AdminAuthState } from './types'

export interface AuthContextValue extends AdminAuthState {
  signIn: (email: string, password: string) => Promise<void>
  signOutAdmin: () => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  verifyResetCode: (code: string) => Promise<string>
  completePasswordReset: (code: string, password: string) => Promise<void>
  clearError: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
