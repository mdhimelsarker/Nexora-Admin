import { useCallback, useMemo, useState } from 'react'
import { CalendarDays, Check, Clock3, Search } from 'lucide-react'
import { canPerformAdminPermission } from '../../auth/roles'
import { useAdminAuth } from '../../auth/useAdminAuth'
import type { RepositoryResult } from '../../data/repositories/contracts'
import {
  firebaseReadRepository,
  type FirebaseLeaveBalance,
  type FirebaseLeaveRequest,
} from '../../data/repositories/firebase'
import { Avatar, EmptyState, PageHeader, StatusBadge } from '../../components/common/Common'
import { readableDate } from '../../components/common/utils'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import {
  FirebaseCursorPagination,
  FirebaseErrorState,
  FirebaseLegacyNotice,
  FirebaseLoadingState,
  FirebaseReadOnlyPill,
  FirebaseRefreshButton,
} from './FirebaseDataStates'
import { useFirebaseQuery } from './useFirebaseQuery'

const PAGE_SIZE = 20
type Tab = 'All requests' | 'Pending' | 'Approved' | 'Rejected' | 'Cancelled' | 'Leave balances'

type LeaveTabPayload =
  | { kind: 'leaves'; leaves: FirebaseLeaveRequest[]; nextPageToken: string | null }
  | { kind: 'balances'; balances: FirebaseLeaveBalance[]; nextPageToken: string | null }

export function FirebaseLeavePage() {
  const { membership } = useAdminAuth()
  const isManager = membership?.role === 'department_manager'
  const managerDepartments = useMemo(() => membership?.departmentIds ?? [], [membership])
  const canReadBalances = Boolean(membership && canPerformAdminPermission(membership.role, 'leave_balances.read'))
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>(
    () => (isManager ? managerDepartments[0] ?? '' : ''),
  )

  const tabs: Tab[] = canReadBalances
    ? ['All requests', 'Pending', 'Approved', 'Rejected', 'Cancelled', 'Leave balances']
    : ['All requests', 'Pending', 'Approved', 'Rejected', 'Cancelled']

  const [tab, setTab] = useState<Tab>('All requests')
  const [query, setQuery] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined])
  const [selected, setSelected] = useState<FirebaseLeaveRequest | null>(null)

  const currentToken = cursorStack[cursorStack.length - 1]
  const isBalancesTab = tab === 'Leave balances'

  const fetchTabData = useCallback(async (): Promise<RepositoryResult<LeaveTabPayload>> => {
    if (isBalancesTab) {
      const result = await firebaseReadRepository.listLeaveBalances({
        pageSize: PAGE_SIZE,
        ...(currentToken ? { pageToken: currentToken } : {}),
      })
      if (!result.ok) return result
      return {
        ok: true,
        source: result.source,
        value: {
          kind: 'balances',
          balances: result.value.balances,
          nextPageToken: result.value.nextPageToken,
        },
      }
    }

    if (isManager && !selectedDepartmentId) {
      return {
        ok: false,
        error: { code: 'permission-denied', message: 'No assigned department scope found on your membership.' },
        source: 'firebase',
      }
    }
    const result = await firebaseReadRepository.listLeaves({
      pageSize: PAGE_SIZE,
      ...(tab !== 'All requests' ? { status: tab } : {}),
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {}),
      ...(currentToken ? { pageToken: currentToken } : {}),
      ...(isManager && selectedDepartmentId ? { departmentId: selectedDepartmentId } : {}),
    })
    if (!result.ok) return result
    return {
      ok: true,
      source: result.source,
      value: {
        kind: 'leaves',
        leaves: result.value.leaves,
        nextPageToken: result.value.nextPageToken,
      },
    }
  }, [isBalancesTab, isManager, selectedDepartmentId, tab, startDate, endDate, currentToken])

  const { data: tabData, error, loading, reload } = useFirebaseQuery(fetchTabData)
  const leaves = useMemo(
    () => (tabData?.kind === 'leaves' ? tabData.leaves : []),
    [tabData],
  )
  const balances = useMemo(
    () => (tabData?.kind === 'balances' ? tabData.balances : []),
    [tabData],
  )
  const nextPageToken = tabData?.nextPageToken ?? null

  function refresh() {
    if (cursorStack.length === 1) reload()
    else setCursorStack([undefined])
  }

  const filteredLeaves = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return leaves
    return leaves.filter((item) =>
      `${item.employeeName} ${item.employeeId} ${item.leaveType} ${item.reason}`.toLowerCase().includes(q),
    )
  }, [leaves, query])

  const filteredBalances = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return balances
    return balances.filter((item) =>
      `${item.employeeName} ${item.employeeId} ${item.department} ${item.uid}`.toLowerCase().includes(q),
    )
  }, [balances, query])

  const pendingCount = leaves.filter((item) => item.status === 'Pending').length
  const approvedCount = leaves.filter((item) => item.status === 'Approved').length
  const hasLegacy = isBalancesTab
    ? balances.some((item) => item.ownershipScope === 'legacy_unscoped')
    : leaves.some((item) => item.ownershipScope === 'legacy_unscoped')

  return (
    <>
      <PageHeader
        title="Leave management"
        description="Read-only leave requests and employee leave balances from Firebase."
        actions={
          <>
            <FirebaseReadOnlyPill />
            <FirebaseRefreshButton onClick={refresh} loading={loading} />
          </>
        }
      />

      {!isBalancesTab && (
        <div className="grid three-col leave-summary">
          <section className="card leave-kpi"><span className="summary-icon blue"><CalendarDays /></span><div><span>Loaded requests</span><strong>{filteredLeaves.length}</strong></div></section>
          <section className="card leave-kpi"><span className="summary-icon amber"><Clock3 /></span><div><span>Pending on page</span><strong>{pendingCount}</strong></div></section>
          <section className="card leave-kpi"><span className="summary-icon green"><Check /></span><div><span>Approved on page</span><strong>{approvedCount}</strong></div></section>
        </div>
      )}

      {error && <FirebaseErrorState message={error} onRetry={reload} loading={loading} />}

      <Card>
        <CardHeader
          title={isBalancesTab ? 'Employee leave balances' : 'Leave requests'}
          subtitle={isBalancesTab ? 'Annual, sick, and casual leave entitlements from leave_balances.' : 'Read-only leave requests ordered by application timestamp.'}
          action={
            <div className="tabs">
              {tabs.map((item) => (
                <button
                  key={item}
                  className={`tab${tab === item ? ' active' : ''}`}
                  onClick={() => {
                    setTab(item)
                    setCursorStack([undefined])
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          }
        />

        <div className="toolbar">
          <div className="toolbar-left">
            <label className="search-field">
              <Search />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={isBalancesTab ? 'Filter loaded balances...' : 'Filter employee, type, or reason...'}
                aria-label="Search leave data"
              />
            </label>
            {!isBalancesTab && (
              <>
                <input
                  className="input-field compact-date"
                  type="date"
                  aria-label="Leave start date filter"
                  value={startDate}
                  onChange={(event) => { setStartDate(event.target.value); setCursorStack([undefined]) }}
                />
                <input
                  className="input-field compact-date"
                  type="date"
                  aria-label="Leave end date filter"
                  value={endDate}
                  onChange={(event) => { setEndDate(event.target.value); setCursorStack([undefined]) }}
                />
                {isManager && (
                  <select
                    className="select-field"
                    aria-label="Assigned department scope"
                    value={selectedDepartmentId}
                    onChange={(event) => { setSelectedDepartmentId(event.target.value); setCursorStack([undefined]) }}
                  >
                    {managerDepartments.map((deptId) => <option key={deptId} value={deptId}>{deptId}</option>)}
                  </select>
                )}
              </>
            )}
          </div>
          <span className="muted small">
            {isBalancesTab ? `${filteredBalances.length} balance records` : `${filteredLeaves.length} requests`}
          </span>
        </div>

        {loading && (isBalancesTab ? balances.length === 0 : leaves.length === 0) ? (
          <FirebaseLoadingState label={isBalancesTab ? 'Loading leave balances…' : 'Loading leave requests…'} />
        ) : isBalancesTab ? (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Annual remaining</th>
                    <th>Sick remaining</th>
                    <th>Casual remaining</th>
                    <th>Total remaining</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBalances.map((item) => {
                    const annualRem = Math.max(0, item.annualTotal - item.annualUsed)
                    const sickRem = Math.max(0, item.sickTotal - item.sickUsed)
                    const casualRem = Math.max(0, item.casualTotal - item.casualUsed)
                    return (
                      <tr key={item.uid}>
                        <td>
                          <div className="person-cell">
                            <Avatar name={item.employeeName || item.uid} small />
                            <div>
                              <div className="person-name">{item.employeeName || item.uid}</div>
                              <div className="person-meta">{item.employeeId || item.uid}</div>
                            </div>
                          </div>
                        </td>
                        <td>{item.department || '—'}</td>
                        <td>{annualRem} / {item.annualTotal} days</td>
                        <td>{sickRem} / {item.sickTotal} days</td>
                        <td>{casualRem} / {item.casualTotal} days</td>
                        <td><strong className="text-strong">{annualRem + sickRem + casualRem} days</strong></td>
                      </tr>
                    )
                  })}
                  {!loading && filteredBalances.length === 0 && (
                    <tr><td colSpan={6}><EmptyState label="No leave balance records found." /></td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <FirebaseCursorPagination
              pageNumber={cursorStack.length}
              itemCount={balances.length}
              hasNext={Boolean(nextPageToken)}
              loading={loading}
              onPrevious={() => { if (cursorStack.length > 1) setCursorStack((p) => p.slice(0, -1)) }}
              onNext={() => { if (nextPageToken) setCursorStack((p) => [...p, nextPageToken]) }}
            />
          </>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Leave type</th>
                    <th>Dates</th>
                    <th>Duration</th>
                    <th>Reason</th>
                    <th>Applied</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLeaves.map((leave) => (
                    <tr key={leave.leaveId}>
                      <td>
                        <div className="person-cell">
                          <Avatar name={leave.employeeName || leave.uid} small />
                          <div>
                            <div className="person-name">{leave.employeeName || leave.uid}</div>
                            <div className="person-meta">{leave.employeeId || '—'}</div>
                          </div>
                        </div>
                      </td>
                      <td>{leave.leaveType}</td>
                      <td>
                        {readableDate(leave.startDate)}
                        <div className="person-meta">to {readableDate(leave.endDate)}</div>
                      </td>
                      <td>{leave.durationDays} {leave.durationDays === 1 ? 'day' : 'days'}</td>
                      <td><span className="reason-cell">{leave.reason || '—'}</span></td>
                      <td>{leave.appliedAt || '—'}</td>
                      <td><StatusBadge status={leave.status} /></td>
                      <td>
                        <Button size="small" variant="ghost" onClick={() => setSelected(leave)}>View</Button>
                      </td>
                    </tr>
                  ))}
                  {!loading && filteredLeaves.length === 0 && (
                    <tr><td colSpan={8}><EmptyState label="No leave requests match the selected filters." /></td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <FirebaseCursorPagination
              pageNumber={cursorStack.length}
              itemCount={leaves.length}
              hasNext={Boolean(nextPageToken)}
              loading={loading}
              onPrevious={() => { if (cursorStack.length > 1) setCursorStack((p) => p.slice(0, -1)) }}
              onNext={() => { if (nextPageToken) setCursorStack((p) => [...p, nextPageToken]) }}
            />
          </>
        )}
      </Card>

      <FirebaseLegacyNotice visible={hasLegacy} />

      <Modal
        open={Boolean(selected)}
        onOpenChange={(open) => { if (!open) setSelected(null) }}
        title="Leave request details"
        description="Read-only leave request from AttendFlow Firestore."
      >
        {selected && (
          <div className="leave-detail">
            <div className="profile-hero">
              <Avatar name={selected.employeeName || selected.uid} />
              <div>
                <h3>{selected.employeeName || selected.uid}</h3>
                <span>{selected.employeeId || selected.uid} · {selected.department || selected.departmentId || 'No department'}</span>
              </div>
              <StatusBadge status={selected.status} />
            </div>
            <div className="profile-details">
              <div><label>Leave type</label><strong>{selected.leaveType}</strong></div>
              <div><label>Duration</label><strong>{selected.durationDays} {selected.durationDays === 1 ? 'day' : 'days'}</strong></div>
              <div><label>Start date</label><strong>{readableDate(selected.startDate)}</strong></div>
              <div><label>End date</label><strong>{readableDate(selected.endDate)}</strong></div>
              <div className="detail-full"><label>Reason</label><strong>{selected.reason || '—'}</strong></div>
              <div><label>Applied at</label><strong>{selected.appliedAt || '—'}</strong></div>
              <div><label>Supporting doc</label><strong>{selected.hasSupportingDocument ? 'Attached' : 'None'}</strong></div>
              <div><label>Reviewer</label><strong>{selected.approverName || 'Pending review'}</strong></div>
              <div><label>Record scope</label><strong>{selected.ownershipScope === 'workspace' ? 'nexora_main' : 'Legacy unscoped'}</strong></div>
            </div>
          </div>
        )}
      </Modal>
    </>
  )
}
