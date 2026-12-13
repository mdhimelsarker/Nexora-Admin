import {
  browserLocalPersistence,
  confirmPasswordReset,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth'
import { doc, getDocFromServer, onSnapshot, Timestamp, type Unsubscribe } from 'firebase/firestore'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { hasValidDepartmentScope, isAdminRole } from './roles'
import { getFirebaseServices } from './firebaseClient'
import type { AdminAuthState, AdminMembership } from './types'
import { WORKSPACE_ID } from './workspace'
import { AuthContext, type AuthContextValue } from './context'
import { getAuthErrorMessage, MembershipAccessError } from './errors'

const initialState: AdminAuthState = {
  status: 'loading',
  user: null,
  membership: null,
  error: null,
}

function optionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function toIsoTimestamp(value: unknown): string | null {
  if (value instanceof Timestamp) return value.toDate().toISOString()
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString()
  if (typeof value === 'string' && !Number.isNaN(Date.parse(value))) return new Date(value).toISOString()
  return null
}

function membershipFromDocument(uid: string, raw: Record<string, unknown>, user: User): AdminMembership {
  if (raw.uid !== uid) throw new MembershipAccessError('The admin membership does not match this account.')

  if (raw.workspaceId !== WORKSPACE_ID) {
    throw new MembershipAccessError('This account is not a member of the NEXORA workspace.')
  }

  if (raw.status !== 'active') {
    throw new MembershipAccessError('This admin account is disabled or inactive.')
  }

  if (!isAdminRole(raw.role)) {
    throw new MembershipAccessError('This account does not have a supported admin role.')
  }

  const rawDepartmentIds = raw.departmentIds
  if (!hasValidDepartmentScope(raw.role, rawDepartmentIds)) {
    throw new MembershipAccessError('This membership has an invalid or missing department scope.')
  }
  const departmentIds = rawDepartmentIds?.map((id) => id.trim())

  const createdAt = toIsoTimestamp(raw.createdAt)
  const updatedAt = toIsoTimestamp(raw.updatedAt)
  if (!createdAt || !updatedAt) {
    throw new MembershipAccessError('The admin membership is missing valid creation or update timestamps.')
  }

  return {
    uid,
    email: optionalString(raw.email) ?? user.email ?? '',
    displayName: optionalString(raw.displayName) ?? user.displayName ?? '',
    role: raw.role,
    workspaceId: WORKSPACE_ID,
    departmentIds,
    status: 'active',
    createdAt,
    updatedAt,
    photoURL: optionalString(raw.photoURL) ?? user.photoURL,
  }
}

function validateActiveWorkspace(raw: Record<string, unknown>): void {
  if (raw.workspaceId !== WORKSPACE_ID) {
    throw new MembershipAccessError('The workspace registry record does not match this membership.')
  }
  if (!optionalString(raw.name)) {
    throw new MembershipAccessError('The workspace registry record is missing a valid name.')
  }
  if (raw.status !== 'active') {
    throw new MembershipAccessError('This workspace is disabled or inactive.')
  }
  if (!toIsoTimestamp(raw.createdAt) || !toIsoTimestamp(raw.updatedAt)) {
    throw new MembershipAccessError('The workspace registry record is missing valid timestamps.')
  }
}

async function validateWorkspaceExists(firestore: ReturnType<typeof getFirebaseServices>['firestore']): Promise<void> {
  const workspaceDocument = await getDocFromServer(doc(firestore, 'workspaces', WORKSPACE_ID))
  if (!workspaceDocument.exists()) {
    throw new MembershipAccessError('This admin account references a workspace that does not exist.')
  }
  validateActiveWorkspace(workspaceDocument.data())
}

async function loadMembership(user: User): Promise<AdminMembership> {
  const { firestore } = getFirebaseServices()
  let membershipDocument
  try {
    membershipDocument = await getDocFromServer(doc(firestore, 'admin_memberships', user.uid))
  } catch {
    throw new MembershipAccessError('Unable to verify admin membership. Check the connection or contact your workspace owner.')
  }

  if (!membershipDocument.exists()) {
    throw new MembershipAccessError('No admin membership is provisioned for this account.')
  }

  const membership = membershipFromDocument(user.uid, membershipDocument.data(), user)
  try {
    await validateWorkspaceExists(firestore)
  } catch (error) {
    if (error instanceof MembershipAccessError) throw error
    throw new MembershipAccessError('Unable to verify the workspace registry. Check the connection or contact your workspace owner.')
  }
  return membership
}

export function FirebaseAuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AdminAuthState>(initialState)
  const verificationId = useRef(0)

  useEffect(() => {
    let active = true
    let stopListening: (() => void) | undefined
    let stopMembershipListening: Unsubscribe | undefined
    let stopWorkspaceListening: Unsubscribe | undefined

    async function initializeAuth() {
      try {
        const { auth, firestore } = getFirebaseServices()
        await setPersistence(auth, browserLocalPersistence)
        if (!active) return

        stopListening = onAuthStateChanged(auth, (user) => {
          const currentVerification = ++verificationId.current
          stopMembershipListening?.()
          stopMembershipListening = undefined
          stopWorkspaceListening?.()
          stopWorkspaceListening = undefined
          if (!user) {
            setState((current) => ({
              status: current.status === 'denied' ? 'denied' : 'signedOut',
              user: null,
              membership: null,
              error: current.status === 'denied' ? current.error : null,
            }))
            return
          }

          setState((current) => ({ ...current, status: 'loading', user: null, membership: null, error: null }))
          const membershipRef = doc(firestore, 'admin_memberships', user.uid)
          stopMembershipListening = onSnapshot(membershipRef, { includeMetadataChanges: true }, (membershipDocument) => {
            if (!active || currentVerification !== verificationId.current) return
            if (membershipDocument.metadata.fromCache) return
            try {
              if (!membershipDocument.exists()) {
                throw new MembershipAccessError('No admin membership is provisioned for this account.')
              }
              const membership = membershipFromDocument(user.uid, membershipDocument.data(), user)
              setState((current) => ({ ...current, status: 'loading', user: null, membership: null, error: null }))
              stopWorkspaceListening?.()
              stopWorkspaceListening = onSnapshot(
                doc(firestore, 'workspaces', WORKSPACE_ID),
                { includeMetadataChanges: true },
                (workspaceDocument) => {
                  if (!active || currentVerification !== verificationId.current || workspaceDocument.metadata.fromCache) return
                  try {
                    if (!workspaceDocument.exists()) {
                      throw new MembershipAccessError('This admin account references a workspace that does not exist.')
                    }
                    validateActiveWorkspace(workspaceDocument.data())
                    setState({ status: 'authenticated', user, membership, error: null })
                  } catch (error) {
                    denyMembership(user, error, currentVerification, auth)
                  }
                },
                (error) => {
                  denyMembership(
                    user,
                    new MembershipAccessError(error.code === 'permission-denied'
                      ? 'Unable to verify the workspace registry. Contact your workspace owner.'
                      : 'Unable to verify the workspace registry. Check the connection or contact your workspace owner.'),
                    currentVerification,
                    auth,
                  )
                },
              )
            } catch (error) {
              denyMembership(user, error, currentVerification, auth)
            }
          }, (error) => {
            denyMembership(
              user,
              new MembershipAccessError(error.code === 'permission-denied'
                ? 'Unable to verify admin membership. Contact your workspace owner.'
                : 'Unable to verify admin membership. Check the connection or contact your workspace owner.'),
              currentVerification,
              auth,
            )
          })

          function denyMembership(candidate: User, error: unknown, verification: number, currentAuth: typeof auth) {
            if (!active || verification !== verificationId.current || currentAuth.currentUser?.uid !== candidate.uid) return
            setState({ status: 'denied', user: null, membership: null, error: getAuthErrorMessage(error) })
            void signOut(currentAuth).catch(() => {
              if (active && verification === verificationId.current) {
                setState({
                  status: 'error',
                  user: null,
                  membership: null,
                  error: 'Access was denied, but the Firebase session could not be closed. Reload the page and contact support.',
                })
              }
            })
          }
        })
      } catch (error) {
        if (active) setState({ status: 'error', user: null, membership: null, error: getAuthErrorMessage(error) })
      }
    }

    void initializeAuth()
    return () => {
      active = false
      stopListening?.()
      stopMembershipListening?.()
      stopWorkspaceListening?.()
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    setState((current) => ({ ...current, status: 'loading', error: null }))
    try {
      const { auth } = getFirebaseServices()
      const credential = await signInWithEmailAndPassword(auth, email.trim(), password)
      const membership = await loadMembership(credential.user)
      setState({ status: 'authenticated', user: credential.user, membership, error: null })
    } catch (error) {
      const message = getAuthErrorMessage(error)
      if (error instanceof MembershipAccessError) {
        setState({ status: 'denied', user: null, membership: null, error: message })
        try {
          const { auth } = getFirebaseServices()
          if (auth.currentUser) await signOut(auth)
        } catch {
          setState({
            status: 'error',
            user: null,
            membership: null,
            error: 'Access was denied, but the Firebase session could not be closed. Reload the page and contact support.',
          })
        }
      } else {
        setState({ status: 'signedOut', user: null, membership: null, error: message })
      }
      throw error
    }
  }, [])

  const signOutAdmin = useCallback(async () => {
    try {
      const { auth } = getFirebaseServices()
      await signOut(auth)
      setState({ status: 'signedOut', user: null, membership: null, error: null })
    } catch (error) {
      const message = `Unable to sign out: ${getAuthErrorMessage(error)}`
      setState((current) => ({ ...current, error: message }))
      throw new Error(message)
    }
  }, [])

  const sendPasswordReset = useCallback(async (email: string) => {
    const { auth } = getFirebaseServices()
    await sendPasswordResetEmail(auth, email.trim())
  }, [])

  const verifyResetCode = useCallback(async (code: string) => {
    const { auth } = getFirebaseServices()
    return verifyPasswordResetCode(auth, code)
  }, [])

  const completePasswordReset = useCallback(async (code: string, password: string) => {
    const { auth } = getFirebaseServices()
    await confirmPasswordReset(auth, code, password)
  }, [])

  const clearError = useCallback(() => {
    setState((current) => current.status === 'denied'
      ? { status: 'signedOut', user: null, membership: null, error: null }
      : { ...current, error: null })
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    ...state,
    signIn,
    signOutAdmin,
    sendPasswordReset,
    verifyResetCode,
    completePasswordReset,
    clearError,
  }), [state, signIn, signOutAdmin, sendPasswordReset, verifyResetCode, completePasswordReset, clearError])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
