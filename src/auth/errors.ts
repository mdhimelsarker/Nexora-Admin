export class MembershipAccessError extends Error {}

export function getAuthErrorMessage(error: unknown): string {
  if (error instanceof MembershipAccessError) return error.message

  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : ''

  if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
    return 'The email or password is incorrect.'
  }
  if (code === 'auth/user-disabled') return 'This account has been disabled. Contact your workspace owner.'
  if (code === 'auth/too-many-requests') return 'Too many attempts. Wait a little and try again.'
  if (code === 'auth/network-request-failed') return 'A network error occurred. Check your connection and try again.'
  if (code === 'auth/operation-not-allowed') return 'Email and password sign-in is not enabled for this Firebase project.'
  if (code === 'auth/invalid-email') return 'Enter a valid email address.'
  if (code === 'auth/weak-password') return 'Choose a stronger password and try again.'
  if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') return 'This password reset link is invalid or expired. Request a new one.'
  return error instanceof Error ? error.message : 'The authentication request could not be completed.'
}

export function getPasswordResetErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : ''
  if (code === 'auth/user-not-found' || code === 'auth/invalid-email') {
    return 'Unable to send a reset email. Check the address and try again.'
  }
  return getAuthErrorMessage(error)
}
