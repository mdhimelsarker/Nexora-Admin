import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { getAuthErrorMessage } from '../../auth/errors'
import { useAdminAuth } from '../../auth/useAdminAuth'
import { Button } from '../../components/ui/Button'
import { AuthFrame } from './AuthFrame'

function getIntendedPath(value: unknown): string {
  if (typeof value !== 'object' || value === null || !('pathname' in value)) return '/'
  const route = value as { pathname?: unknown; search?: unknown; hash?: unknown }
  if (typeof route.pathname !== 'string' || !route.pathname.startsWith('/') || route.pathname.startsWith('//')) return '/'
  const search = typeof route.search === 'string' ? route.search : ''
  const hash = typeof route.hash === 'string' ? route.hash : ''
  return `${route.pathname}${search}${hash}`
}

export function LoginPage() {
  const { status, membership, signIn, error: providerError, clearError } = useAdminAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const intendedPath = useMemo(() => getIntendedPath(location.state && 'from' in location.state ? location.state.from : null), [location.state])

  useEffect(() => {
    if (status === 'denied') navigate('/unauthorized', { replace: true })
    if (status === 'authenticated' && membership) {
      navigate(intendedPath, { replace: true })
    }
  }, [status, membership, intendedPath, navigate])

  if (status === 'loading') {
    return <div className="page-loading auth-loading"><span className="loading-spinner" /> Restoring secure session…</div>
  }
  if (status === 'error') {
    return (
      <AuthFrame title="Admin sign-in unavailable" description="Firebase is not ready for this environment.">
        <div className="auth-alert" role="alert">{providerError}</div>
        <p className="auth-footnote">Demo mode remains available by setting <code>VITE_APP_MODE=demo</code>.</p>
      </AuthFrame>
    )
  }
  if (status === 'authenticated') return <div className="page-loading auth-loading"><span className="loading-spinner" /> Opening workspace…</div>

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setFormError(null)
    clearError()
    try {
      await signIn(email, password)
      navigate(intendedPath, { replace: true })
    } catch (error) {
      setFormError(getAuthErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthFrame title="Admin sign in" description="Sign in with your provisioned NEXORA administrator account.">
      <form className="auth-form" onSubmit={(event) => void submit(event)}>
        {(formError || providerError) && <div className="auth-alert" role="alert">{formError ?? providerError}</div>}
        <label htmlFor="admin-email">Email address</label>
        <input id="admin-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="admin-password">Password</label>
        <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        <div className="auth-form-meta"><Link to="/forgot-password">Forgot password?</Link></div>
        <Button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        <p className="auth-footnote">Admin access is provisioned by an authorized workspace administrator. Public registration is disabled.</p>
      </form>
    </AuthFrame>
  )
}
