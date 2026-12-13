import { useMemo, useState } from 'react'
import { BadgeCheck, CircleAlert, ScanFace, Search, ShieldCheck, UserRoundCheck, UserRoundX } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError } from '../../data/repositories/contracts'
import { KpiCard, PageHeader, PersonCell, StatusBadge } from '../../components/common/Common'
import { Button } from '../../components/ui/Button'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'

export function FaceVerificationPage() {
  const { data, repositories } = useDemoStore()
  const [query, setQuery] = useState('')
  const registered = data.employees.filter((employee) => employee.faceRegistered).length
  const failed = data.faceLogs.filter((log) => log.result === 'Failed').length
  const success = data.faceLogs.filter((log) => log.result === 'Success').length
  const filtered = useMemo(() => data.faceLogs.filter((log) => {
    const employee = data.employees.find((item) => item.id === log.employeeId)
    return `${employee?.name ?? ''} ${employee?.employeeId ?? ''} ${log.mode}`.toLowerCase().includes(query.toLowerCase())
  }), [data.faceLogs, data.employees, query])
  const unregistered = data.employees.filter((employee) => !employee.faceRegistered)

  async function toggleRegistration(id: string) {
    const employee = data.employees.find((item) => item.id === id)
    if (!employee) return
    try {
      await requireRepositorySuccess(repositories.faceVerification.setRegistration(id, !employee.faceRegistered))
    } catch (error) {
      showRepositoryError(error)
    }
  }

  return (
    <>
      <PageHeader title="Face verification" description="Monitor simulated registration status and verification events." actions={<span className="demo-pill">NO BIOMETRIC TEMPLATES</span>} />
      <div className="grid four-col">
        <KpiCard label="Registered" value={registered} icon={<UserRoundCheck />} color="#16a36a" note="employee profiles" />
        <KpiCard label="Not registered" value={data.employees.length - registered} icon={<UserRoundX />} color="#f2a93b" note="require attention" />
        <KpiCard label="Successful today" value={success} icon={<BadgeCheck />} color="#2878d0" note="demo verifications" />
        <KpiCard label="Failed attempts" value={failed} icon={<CircleAlert />} color="#d94848" note="simulated events" />
      </div>
      <div className="grid two-col section-spacer">
        <Card>
          <CardHeader title="Verification history" subtitle="Recent simulated registration and verification events" action={<span className="muted small">{filtered.length} events</span>} />
          <div className="toolbar"><label className="search-field"><Search /><input aria-label="Search face verification" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search employee..." /></label></div>
          <div className="table-wrap"><table className="data-table">
            <thead><tr><th>Employee</th><th>Mode</th><th>Timestamp</th><th>Similarity</th><th>Result</th></tr></thead>
            <tbody>{filtered.map((log) => {
              const employee = data.employees.find((item) => item.id === log.employeeId)
              if (!employee) return null
              return <tr key={log.id}><td><PersonCell employee={employee} /></td><td>{log.mode}</td><td>{log.time}</td><td><div className="similarity-cell"><strong>{log.similarity}%</strong><span className="progress-track"><span className={`progress-fill${log.similarity > 80 ? ' green' : ' amber'}`} style={{ width: `${log.similarity}%` }} /></span></div></td><td><StatusBadge status={log.result} /></td></tr>
            })}</tbody>
          </table></div>
        </Card>
        <Card>
          <CardHeader title="Registration status" subtitle="Face registration status by employee" action={<span className="face-shield"><ShieldCheck size={14} /> Private by design</span>} />
          <CardContent>
            <div className="registration-overview"><div className="registration-progress"><strong>{Math.round((registered / Math.max(data.employees.length, 1)) * 100)}%</strong><span>registered</span></div><div className="registration-bar"><div style={{ width: `${(registered / Math.max(data.employees.length, 1)) * 100}%` }} /></div><div className="registration-caption">{registered} registered · {data.employees.length - registered} not registered</div></div>
            <h4 className="section-mini-title">Employees not yet registered</h4>
            <div className="registration-list">
              {unregistered.map((employee) => <div className="registration-row" key={employee.id}><PersonCell employee={employee} secondary={employee.department} /><Button size="small" variant="outline" onClick={() => toggleRegistration(employee.id)}><ScanFace size={12} /> Mark registered</Button></div>)}
              {unregistered.length === 0 && <div className="empty-state">All demo employees have registration status recorded.</div>}
            </div>
          </CardContent>
        </Card>
      </div>
      <div className="privacy-note"><ShieldCheck size={15} /><span><strong>Privacy notice</strong> This demo displays only simulated registration status, timestamps and match scores. It does not store or expose biometric templates or face feature vectors.</span></div>
    </>
  )
}
