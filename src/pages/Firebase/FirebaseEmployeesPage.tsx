import { useCallback, useMemo, useState } from 'react'
import { ArrowDownUp, Eye, Search, ShieldCheck } from 'lucide-react'
import { useAdminAuth } from '../../auth/useAdminAuth'
import type { RepositoryResult } from '../../data/repositories/contracts'
import {
  firebaseReadRepository,
  type FirebaseEmployee,
  type PaginatedEmployeesResponse,
} from '../../data/repositories/firebase'
import { Avatar, EmptyState, PageHeader, StatusBadge } from '../../components/common/Common'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Drawer } from '../../components/ui/Drawer'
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

export function FirebaseEmployeesPage() {
  const { membership } = useAdminAuth()
  const isManager = membership?.role === 'department_manager'
  const managerDepartments = useMemo(() => membership?.departmentIds ?? [], [membership])
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>(
    () => (isManager ? managerDepartments[0] ?? '' : ''),
  )

  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined])
  const [query, setQuery] = useState('')
  const [departmentFilter, setDepartmentFilter] = useState('All departments')
  const [statusFilter, setStatusFilter] = useState('All statuses')
  const [sortKey, setSortKey] = useState<'name' | 'employeeId' | 'department'>('name')
  const [ascending, setAscending] = useState(true)
  const [selected, setSelected] = useState<FirebaseEmployee | null>(null)

  const currentToken = cursorStack[cursorStack.length - 1]

  const fetchEmployees = useCallback((): Promise<RepositoryResult<PaginatedEmployeesResponse>> => {
    if (isManager && !selectedDepartmentId) {
      return Promise.resolve({
        ok: false,
        error: { code: 'permission-denied', message: 'No assigned department scope found on your membership.' },
        source: 'firebase',
      })
    }
    return firebaseReadRepository.listEmployees({
      pageSize: PAGE_SIZE,
      ...(currentToken ? { pageToken: currentToken } : {}),
      ...(isManager && selectedDepartmentId ? { departmentId: selectedDepartmentId } : {}),
    })
  }, [isManager, selectedDepartmentId, currentToken])

  const { data: pageData, error, loading, reload } = useFirebaseQuery(fetchEmployees)
  const employees = useMemo(() => pageData?.employees ?? [], [pageData])
  const nextPageToken = pageData?.nextPageToken ?? null

  function refresh() {
    if (cursorStack.length === 1) reload()
    else setCursorStack([undefined])
  }

  function nextPage() {
    if (!nextPageToken) return
    setCursorStack((prev) => [...prev, nextPageToken])
  }

  function prevPage() {
    if (cursorStack.length <= 1) return
    setCursorStack((prev) => prev.slice(0, -1))
  }

  const departmentOptions = useMemo(() => {
    const names = new Set<string>()
    for (const emp of employees) {
      const label = emp.department || emp.departmentId
      if (label) names.add(label)
    }
    return [...names].sort()
  }, [employees])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return employees
      .filter((emp) => {
        const deptLabel = emp.department || emp.departmentId
        const statusLabel = emp.isActive ? 'Active' : 'Inactive'
        const text = `${emp.name} ${emp.employeeId} ${emp.email ?? ''} ${deptLabel}`.toLowerCase()
        return (!q || text.includes(q))
          && (departmentFilter === 'All departments' || deptLabel === departmentFilter)
          && (statusFilter === 'All statuses' || statusLabel === statusFilter)
      })
      .sort((a, b) => {
        const left = sortKey === 'department' ? (a.department || a.departmentId) : a[sortKey]
        const right = sortKey === 'department' ? (b.department || b.departmentId) : b[sortKey]
        const cmp = left.localeCompare(right)
        return ascending ? cmp : -cmp
      })
  }, [employees, query, departmentFilter, statusFilter, sortKey, ascending])

  const hasLegacy = employees.some((emp) => emp.ownershipScope === 'legacy_unscoped')

  function sortBy(key: typeof sortKey) {
    if (sortKey === key) setAscending((value) => !value)
    else {
      setSortKey(key)
      setAscending(true)
    }
  }

  return (
    <>
      <PageHeader
        title="Employee directory"
        description="Server-authorized, sanitized employee directory from Firebase."
        actions={
          <>
            <FirebaseReadOnlyPill />
            <FirebaseRefreshButton onClick={refresh} loading={loading} />
          </>
        }
      />

      <div className="privacy-note" style={{ marginTop: 0 }}>
        <ShieldCheck size={15} />
        <span>
          <strong>Biometric protection active</strong>
          {' '}Employee profiles are sanitized server-side. Biometric vectors (<code>faceFeatureVector</code>) and private credentials are never transmitted.
        </span>
      </div>

      {error && <FirebaseErrorState message={error} onRetry={reload} loading={loading} />}

      <Card>
        <CardHeader
          title="Employees"
          subtitle="Read-only live view · Paginated server results"
          action={<span className="muted small">{filtered.length} shown on page</span>}
        />
        <div className="toolbar">
          <div className="toolbar-left">
            <label className="search-field">
              <Search />
              <input
                aria-label="Search employees"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Filter loaded page by name, ID, email..."
              />
            </label>
            {isManager ? (
              <select
                className="select-field"
                aria-label="Assigned department scope"
                value={selectedDepartmentId}
                onChange={(event) => {
                  setSelectedDepartmentId(event.target.value)
                  setCursorStack([undefined])
                }}
              >
                {managerDepartments.map((deptId) => (
                  <option key={deptId} value={deptId}>{deptId}</option>
                ))}
              </select>
            ) : (
              <select
                className="select-field"
                aria-label="Filter by department"
                value={departmentFilter}
                onChange={(event) => setDepartmentFilter(event.target.value)}
              >
                <option>All departments</option>
                {departmentOptions.map((dept) => <option key={dept}>{dept}</option>)}
              </select>
            )}
            <select
              className="select-field"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option>All statuses</option>
              <option>Active</option>
              <option>Inactive</option>
            </select>
          </div>
        </div>

        {loading && employees.length === 0 ? (
          <FirebaseLoadingState label="Loading sanitized employee directory…" />
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th><button className="sort-heading" onClick={() => sortBy('name')}>Employee <ArrowDownUp size={11} /></button></th>
                    <th><button className="sort-heading" onClick={() => sortBy('employeeId')}>Employee ID <ArrowDownUp size={11} /></button></th>
                    <th><button className="sort-heading" onClick={() => sortBy('department')}>Department <ArrowDownUp size={11} /></button></th>
                    <th>Joining date</th>
                    <th>Face ID</th>
                    <th>Status</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((employee) => (
                    <tr key={employee.uid}>
                      <td>
                        <div className="person-cell">
                          <Avatar name={employee.name} small />
                          <div>
                            <div className="person-name">{employee.name}</div>
                            <div className="person-meta">{employee.email || 'Email hidden for scope'}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className="text-strong">{employee.employeeId}</span></td>
                      <td>{employee.department || employee.departmentId || '—'}</td>
                      <td>{employee.joiningDate || '—'}</td>
                      <td>
                        {employee.faceRegistered === undefined
                          ? '—'
                          : <StatusBadge status={employee.faceRegistered ? 'Success' : 'Pending'} />}
                      </td>
                      <td><StatusBadge status={employee.isActive ? 'Active' : 'Inactive'} /></td>
                      <td>
                        <Button
                          size="icon"
                          variant="ghost"
                          title="View sanitized profile"
                          aria-label={`View ${employee.name}`}
                          onClick={() => setSelected(employee)}
                        >
                          <Eye size={14} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {!loading && filtered.length === 0 && (
                    <tr><td colSpan={7}><EmptyState label="No sanitized employee records found for this query." /></td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <FirebaseCursorPagination
              pageNumber={cursorStack.length}
              itemCount={employees.length}
              hasNext={Boolean(nextPageToken)}
              loading={loading}
              onPrevious={prevPage}
              onNext={nextPage}
            />
          </>
        )}
      </Card>

      <FirebaseLegacyNotice visible={hasLegacy} />

      <Drawer
        open={Boolean(selected)}
        onOpenChange={(open) => { if (!open) setSelected(null) }}
        title="Employee profile (Sanitized)"
      >
        {selected && (
          <div className="profile-drawer">
            <div className="profile-hero">
              <Avatar name={selected.name} />
              <div>
                <h3>{selected.name}</h3>
                <span>{selected.employeeId} · {selected.department || selected.departmentId || 'No department'}</span>
              </div>
              <StatusBadge status={selected.isActive ? 'Active' : 'Inactive'} />
            </div>
            <div className="profile-details">
              <div><label>Auth UID</label><strong>{selected.uid}</strong></div>
              <div><label>Employee ID</label><strong>{selected.employeeId}</strong></div>
              <div><label>Email</label><strong>{selected.email || 'Restricted'}</strong></div>
              <div><label>Phone</label><strong>{selected.phone || 'Restricted'}</strong></div>
              <div><label>Department</label><strong>{selected.department || selected.departmentId || '—'}</strong></div>
              <div><label>Joined</label><strong>{selected.joiningDate || '—'}</strong></div>
              <div>
                <label>Face registered</label>
                <strong>{selected.faceRegistered === undefined ? 'Restricted' : selected.faceRegistered ? 'Yes' : 'No'}</strong>
              </div>
              <div>
                <label>Record scope</label>
                <strong>{selected.ownershipScope === 'workspace' ? 'nexora_main' : 'Legacy unscoped'}</strong>
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </>
  )
}
