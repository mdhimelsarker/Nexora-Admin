import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
} from 'lucide-react'
import type { ReactNode } from 'react'
import type { Employee } from '../../types'
import { Badge, type BadgeTone } from '../ui/Badge'
import { Button } from '../ui/Button'

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string
  description: string
  actions?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
      {actions && <div className="heading-actions">{actions}</div>}
    </div>
  )
}

export function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  const initials = name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()
  return <span className={`avatar${small ? ' avatar-sm' : ''}`}>{initials}</span>
}

export function PersonCell({ employee, secondary }: { employee: Employee; secondary?: string }) {
  return (
    <div className="person-cell">
      <Avatar name={employee.name} small />
      <div>
        <div className="person-name">{employee.name}</div>
        <div className="person-meta">{secondary ?? employee.employeeId}</div>
      </div>
    </div>
  )
}

const toneMap: Record<string, BadgeTone> = {
  Active: 'success',
  Present: 'success',
  Approved: 'success',
  Completed: 'success',
  'On leave': 'warning',
  Late: 'warning',
  Pending: 'warning',
  Scheduled: 'info',
  Rejected: 'danger',
  Absent: 'danger',
  Inactive: 'neutral',
  'Half-day': 'purple',
  Reviewed: 'info',
  Failed: 'danger',
  Success: 'success',
}

export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={toneMap[status] ?? 'neutral'} dot>{status}</Badge>
}

export function KpiCard({
  label,
  value,
  trend,
  icon,
  color = '#2878d0',
  note,
}: {
  label: string
  value: string | number
  trend?: string
  icon: ReactNode
  color?: string
  note?: string
}) {
  const positive = trend?.startsWith('+')
  return (
    <section className="card kpi-card">
      <div className="kpi-top">
        <span className="kpi-label">{label}</span>
        <span className="kpi-icon" style={{ color, backgroundColor: `${color}12` }}>{icon}</span>
      </div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-foot">
        {trend && (
          <span className={`kpi-trend${positive ? '' : ' down'}`}>
            {positive ? <ArrowUpRight size={11} /> : <ArrowDownRight size={11} />} {trend}
          </span>
        )}
        <span>{note ?? 'vs. last month'}</span>
      </div>
    </section>
  )
}

export function TablePagination({
  current,
  total,
  pageSize,
  onChange,
}: {
  current: number
  total: number
  pageSize: number
  onChange: (page: number) => void
}) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize))
  const start = total === 0 ? 0 : (current - 1) * pageSize + 1
  const end = Math.min(total, current * pageSize)
  return (
    <div className="table-footer">
      <span>Showing {start}–{end} of {total} records</span>
      <div className="pagination">
        <button className="page-number" onClick={() => onChange(Math.max(1, current - 1))} aria-label="Previous page"><ChevronLeft size={14} /></button>
        {Array.from({ length: Math.min(3, pageCount) }, (_, index) => {
          const page = pageCount <= 3 ? index + 1 : Math.min(Math.max(1, current - 1), pageCount - 2) + index
          return <button key={page} className={`page-number${current === page ? ' current' : ''}`} onClick={() => onChange(page)}>{page}</button>
        })}
        <button className="page-number" onClick={() => onChange(Math.min(pageCount, current + 1))} aria-label="Next page"><ChevronRight size={14} /></button>
      </div>
    </div>
  )
}

export function ExportButton({ onClick }: { onClick: () => void }) {
  return <Button variant="outline" onClick={onClick}><Download size={14} /> Export CSV</Button>
}

export function EmptyState({ label = 'No records found' }: { label?: string }) {
  return <div className="empty-state"><FileText size={22} style={{ marginBottom: 8, opacity: .6 }} /><div>{label}</div></div>
}

