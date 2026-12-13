import { useMemo, useState } from 'react'
import { CalendarDays, Check, Clock3, Search, X } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError } from '../../data/repositories/contracts'
import type { LeaveStatus } from '../../types'
import { Avatar, PageHeader, PersonCell, StatusBadge, TablePagination } from '../../components/common/Common'
import { readableDate } from '../../components/common/utils'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'

const pageSize = 8
type Tab = 'All requests' | 'Pending' | 'Approved' | 'Rejected' | 'Leave balances'

export function LeavePage() {
  const { data, repositories } = useDemoStore()
  const [tab, setTab] = useState<Tab>('All requests')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState('')
  const [open, setOpen] = useState(false)
  const selected = data.leaves.find((leave) => leave.id === selectedId)
  const pending = data.leaves.filter((leave) => leave.status === 'Pending').length
  const approved = data.leaves.filter((leave) => leave.status === 'Approved').length
  const filtered = useMemo(() => data.leaves.filter((leave) => {
    const employee = data.employees.find((person) => person.id === leave.employeeId)
    return (['All requests', 'Leave balances'].includes(tab) || leave.status === tab)
      && `${employee?.name ?? ''} ${employee?.employeeId ?? ''} ${leave.type}`.toLowerCase().includes(query.toLowerCase())
  }), [data.leaves, data.employees, tab, query])
  const rows = filtered.slice((page - 1) * pageSize, page * pageSize)

  async function decide(id: string, nextStatus: LeaveStatus) {
    const leave = data.leaves.find((item) => item.id === id)
    if (!leave) return
    try {
      await requireRepositorySuccess(repositories.leaves.updateStatus(id, nextStatus, {
        uid: 'demo-admin',
        displayName: data.settings.adminName,
      }))
      setOpen(false)
    } catch (error) {
      showRepositoryError(error)
    }
  }

  return (
    <>
      <PageHeader title="Leave management" description="Review requests and explore your team's demo leave balances." actions={<span className="demo-pill">LOCAL DEMO ACTIONS</span>} />
      <div className="grid three-col leave-summary">
        <Summary icon={<CalendarDays />} label="Total requests" value={data.leaves.length} color="blue" />
        <Summary icon={<Clock3 />} label="Awaiting review" value={pending} color="amber" />
        <Summary icon={<Check />} label="Approved this month" value={approved} color="green" />
      </div>
      <Card>
        <CardHeader title="Leave requests" subtitle="Review requests, explore details and update demo status." action={<div className="tabs">{(['All requests', 'Pending', 'Approved', 'Rejected', 'Leave balances'] as Tab[]).map((item) => <button key={item} className={`tab${tab === item ? ' active' : ''}`} onClick={() => { setTab(item); setPage(1) }}>{item}</button>)}</div>} />
        <div className="toolbar">
          <label className="search-field"><Search /><input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1) }} placeholder="Search employee or leave type..." aria-label="Search leave requests" /></label>
          <span className="muted small">{tab === 'Leave balances' ? 'Sample balances · local demo' : `${filtered.length} requests`}</span>
        </div>
        {tab === 'Leave balances'
          ? <LeaveBalances />
          : <>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Employee</th><th>Leave type</th><th>Dates</th><th>Duration</th><th>Reason</th><th>Applied</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>{rows.map((leave) => {
                  const employee = data.employees.find((item) => item.id === leave.employeeId)
                  if (!employee) return null
                  return <tr key={leave.id}>
                    <td><PersonCell employee={employee} /></td>
                    <td>{leave.type}</td><td>{readableDate(leave.startDate)}<div className="person-meta">to {readableDate(leave.endDate)}</div></td><td>{leave.days} {leave.days === 1 ? 'day' : 'days'}</td>
                    <td><span className="reason-cell">{leave.reason}</span></td><td>{leave.applied}</td><td><StatusBadge status={leave.status} /></td>
                    <td><div className="action-group">
                      <Button size="small" variant="ghost" onClick={() => { setSelectedId(leave.id); setOpen(true) }}>View</Button>
                      {leave.status === 'Pending' && <><Button size="icon" variant="ghost" title="Approve" aria-label="Approve request" onClick={() => decide(leave.id, 'Approved')}><Check size={14} color="#16a36a" /></Button><Button size="icon" variant="ghost" title="Reject" aria-label="Reject request" onClick={() => decide(leave.id, 'Rejected')}><X size={14} color="#d94848" /></Button></>}
                    </div></td>
                  </tr>
                })}{rows.length === 0 && <tr><td colSpan={8}><div className="empty-state">No leave requests match your search.</div></td></tr>}</tbody>
              </table>
            </div>
            <TablePagination current={page} total={filtered.length} pageSize={pageSize} onChange={setPage} />
          </>}
      </Card>
      <div className="demo-footnote">Leave approvals and balances are browser-local demo state. Supporting document upload is not available.</div>
      <Modal open={open} onOpenChange={setOpen} title="Leave request details" description="Review the request details before updating its status.">
        {selected && (() => {
          const employee = data.employees.find((item) => item.id === selected.employeeId)
          if (!employee) return <div className="empty-state">Employee details unavailable.</div>
          return <div className="leave-detail">
            <div className="profile-hero"><Avatar name={employee.name} /><div><h3>{employee.name}</h3><span>{employee.employeeId} · {employee.department}</span></div><StatusBadge status={selected.status} /></div>
            <div className="profile-details">
              <div><label>Leave type</label><strong>{selected.type}</strong></div><div><label>Duration</label><strong>{selected.days} {selected.days === 1 ? 'day' : 'days'}</strong></div>
              <div><label>Start date</label><strong>{readableDate(selected.startDate)}</strong></div><div><label>End date</label><strong>{readableDate(selected.endDate)}</strong></div>
              <div className="detail-full"><label>Reason</label><strong>{selected.reason}</strong></div><div><label>Applied</label><strong>{selected.applied}</strong></div>
            </div>
            {selected.status === 'Pending' && <div className="form-actions"><Button variant="outline" onClick={() => decide(selected.id, 'Rejected')}><X size={13} /> Reject</Button><Button onClick={() => decide(selected.id, 'Approved')}><Check size={13} /> Approve request</Button></div>}
          </div>
        })()}
      </Modal>
    </>
  )
}

function Summary({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: number; color: string }) {
  return <section className="card leave-kpi"><span className={`summary-icon ${color}`}>{icon}</span><div><span>{label}</span><strong>{value}</strong></div></section>
}

function LeaveBalances() {
  const { data } = useDemoStore()
  const items = data.employees.filter((employee) => employee.status !== 'Inactive').slice(0, 12)
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>Employee</th><th>Department</th><th>Annual</th><th>Sick</th><th>Casual</th><th>Total remaining</th></tr></thead>
    <tbody>{items.map((employee, index) => {
      const annual = Math.max(0, 15 - ((index * 2) % 12))
      const sick = Math.max(0, 10 - (index % 7))
      const casual = Math.max(0, 12 - ((index * 3) % 10))
      return <tr key={employee.id}><td><PersonCell employee={employee} /></td><td>{employee.department}</td><td>{annual} / 15 days</td><td>{sick} / 10 days</td><td>{casual} / 12 days</td><td><strong className="text-strong">{annual + sick + casual} days</strong></td></tr>
    })}</tbody>
  </table></div>
}
