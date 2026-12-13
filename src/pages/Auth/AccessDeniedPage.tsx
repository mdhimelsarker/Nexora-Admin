import { ShieldX } from 'lucide-react'
import { Link } from 'react-router-dom'

export function AccessDeniedPage() {
  return (
    <section className="card card-pad access-denied-page" role="alert">
      <span className="access-denied-icon"><ShieldX size={23} /></span>
      <h2>Access denied</h2>
      <p>Your current Admin role does not have permission to view this page.</p>
      <Link className="button button-outline" to="/">Return to overview</Link>
    </section>
  )
}
