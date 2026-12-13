import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { getAuthErrorMessage } from '../../auth/errors'
import { useAdminAuth } from '../../auth/useAdminAuth'
import { Button } from '../../components/ui/Button'
import { AuthFrame } from './AuthFrame'

type ResetStatus = 'checking' | 'ready' | 'invalid' | 'complete'

export function ResetPasswordPage() {
  const { verifyResetCode, completePasswordReset } = useAdminAuth()
  const [searchParams] = useSearchParams()
  const code = searchParams.get('oobCode') ?? ''
  const mode = searchParams.get('mode')
  const [status, setStatus] = useState<ResetStatus>(!code || (mode && mode !== 'resetPassword') ? 'invalid' : 'checking')
  const [accountEmail, setAccountEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (!code || (mode && mode !== 'resetPassword')) {
      return () => { active = false }
    }
    void verifyResetCode(code).then((email) => {
      if (active) {
        setAccountEmail(email)
        setStatus('ready')
      }
    }).catch(() => {
      if (active) setStatus('invalid')
    })
    return () => { active = false }
  }, [code, mode, verifyResetCode])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await completePasswordReset(code, password)
      setStatus('complete')
    } catch (resetError) {
      setError(getAuthErrorMessage(resetError))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame title="Choose a new password" description={accountEmail ? `Resetting password for ${accountEmail}.` : 'Complete the secure password reset.'}>
      {status === 'checking' && <div className="page-loading"><span className="loading-spinner" /> Verifying reset link…</div>}
      {status === 'invalid' && <div className="auth-alert" role="alert">This reset link is invalid or expired. Request a new one to continue.</div>}
      {status === 'complete' && <div className="auth-success" role="status">Your password has been reset. You can now sign in.</div>}
      {status === 'ready' && (
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {error && <div className="auth-alert" role="alert">{error}</div>}
          <label htmlFor="new-password">New password</label>
          <input id="new-password" type="password" autoComplete="new-password" minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} />
          <label htmlFor="confirm-password">Confirm new password</label>
          <input id="confirm-password" type="password" autoComplete="new-password" minLength={6} required value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
          <Button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</Button>
        </form>
      )}
      <Link className="auth-back-link" to="/login">Back to sign in</Link>
    </AuthFrame>
  )
}
