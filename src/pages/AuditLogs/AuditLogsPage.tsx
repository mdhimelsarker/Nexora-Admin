import { useMemo, useState } from 'react'
import { Download, Search, ShieldCheck } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { PageHeader, StatusBadge } from '../../components/common/Common'
import { exportCSV } from '../../components/common/utils'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'

export function AuditLogsPage() {
  const { data } = useDemoStore()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('All statuses')
  const [action, setAction] = useState('All actions')
  const actions = [...new Set(data.audit.map((entry) => entry.action))]
  const filtered = useMemo(() => data.audit.filter((entry) => {
    return (status === 'All statuses' || entry.status === status)
      && (action === 'All actions' || entry.action === action)
      && `${entry.actor} ${entry.target} ${entry.action}`.toLowerCase().includes(query.toLowerCase())
  }), [data.audit, status, action, query])

  return (
    <>
      <PageHeader title="Audit logs" description="Review a transparent history of actions taken in this demo workspace." actions={<Button variant="outline" onClick={() => exportCSV('nexora-audit-log.csv', [['Timestamp', 'Actor', 'Action', 'Target', 'Status'], ...filtered.map((entry) => [entry.time, entry.actor, entry.action, entry.target, entry.status])])}><Download size={14} /> Export CSV</Button>} />
      <div className="audit-notice"><ShieldCheck size={16} /><span><strong>Simulated audit trail</strong> These records are sample UI data and are not immutable or server-verified.</span></div>
      <div className="audit-stats">
        <div className="card audit-stat"><span>Total activity</span><strong>{data.audit.length}</strong></div>
        <div className="card audit-stat"><span>Completed</span><strong>{data.audit.filter((item) => item.status === 'Completed').length}</strong></div>
        <div className="card audit-stat"><span>Reviewed</span><strong>{data.audit.filter((item) => item.status === 'Reviewed').length}</strong></div>
        <div className="card audit-stat"><span>Unique actors</span><strong>{new Set(data.audit.map((item) => item.actor)).size}</strong></div>
      </div>
      <Card>
        <CardHeader title="Activity log" subtitle="Recent admin and workspace events." action={<span className="demo-pill">DEMO RECORDS</span>} />
        <div className="toolbar">
          <div className="toolbar-left">
            <label className="search-field"><Search /><input aria-label="Search audit records" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search user, target or action..." /></label>
            <select className="select-field" aria-label="Filter audit action" value={action} onChange={(event) => setAction(event.target.value)}><option>All actions</option>{actions.map((item) => <option key={item}>{item}</option>)}</select>
            <select className="select-field" aria-label="Filter audit status" value={status} onChange={(event) => setStatus(event.target.value)}><option>All statuses</option><option>Completed</option><option>Reviewed</option><option>Pending</option></select>
          </div>
          <span className="muted small">{filtered.length} events</span>
        </div>
        <div className="table-wrap"><table className="data-table audit-table">
          <thead><tr><th>Actor</th><th>Action</th><th>Target record</th><th>Timestamp</th><th>Result</th></tr></thead>
          <tbody>{filtered.map((entry) => <tr key={entry.id}>
            <td><div className="audit-actor"><span className="audit-avatar">{entry.actor.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><strong>{entry.actor}</strong></div></td>
            <td><span className="text-strong">{entry.action}</span></td><td>{entry.target}</td><td>{entry.time}</td><td><StatusBadge status={entry.status} /></td>
          </tr>)}
          {filtered.length === 0 && <tr><td colSpan={5}><div className="empty-state">No audit activity matches these filters.</div></td></tr>}
          </tbody>
        </table></div>
      </Card>
    </>
  )
}
