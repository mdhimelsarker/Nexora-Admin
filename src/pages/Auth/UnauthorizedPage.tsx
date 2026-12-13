import { Link } from 'react-router-dom'
import { useAdminAuth } from '../../auth/useAdminAuth'
import { AuthFrame } from './AuthFrame'

export function UnauthorizedPage() {
  const { error, clearError } = useAdminAuth()
  return (
    <AuthFrame title="Access not authorized" description="This account cannot access the NEXORA admin workspace.">
      <div className="auth-alert" role="alert">{error ?? 'An active workspace membership with a supported admin role is required.'}</div>
      <Link className="auth-back-link" to="/login" onClick={clearError}>Return to sign in</Link>
    </AuthFrame>
  )
}
