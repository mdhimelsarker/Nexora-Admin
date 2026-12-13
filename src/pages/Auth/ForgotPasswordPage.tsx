import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { getPasswordResetErrorMessage } from '../../auth/errors'
import { useAdminAuth } from '../../auth/useAdminAuth'
import { Button } from '../../components/ui/Button'
import { AuthFrame } from './AuthFrame'

export function ForgotPasswordPage() {
  const { sendPasswordReset, status } = useAdminAuth()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await sendPasswordReset(email)
      setSent(true)
    } catch (requestError) {
      setError(getPasswordResetErrorMessage(requestError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame title="Reset your password" description="Request a secure password reset link for your admin account.">
      {status === 'error' && <div className="auth-alert" role="alert">Firebase is not configured for this environment.</div>}
      {sent
        ? <div className="auth-success" role="status">If an admin account matches that email, a password reset link has been sent.</div>
        : (
          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            {error && <div className="auth-alert" role="alert">{error}</div>}
            <label htmlFor="reset-email">Email address</label>
            <input id="reset-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
            <Button type="submit" className="auth-submit" disabled={busy || status === 'error'}>{busy ? 'Sending…' : 'Send reset link'}</Button>
          </form>
        )}
      <Link className="auth-back-link" to="/login">Back to sign in</Link>
    </AuthFrame>
  )
}
