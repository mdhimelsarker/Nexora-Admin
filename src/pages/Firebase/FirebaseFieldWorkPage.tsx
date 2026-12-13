import { useCallback, useMemo, useState } from 'react'
import { BriefcaseBusiness, Check, Clock3, MapPin, Route, Search } from 'lucide-react'
import { firebaseReadRepository } from '../../data/repositories/firebase'
import { Avatar, EmptyState, PageHeader, StatusBadge } from '../../components/common/Common'
import { MapView, type MapPoint } from '../../components/maps/MapView'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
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

export function FirebaseFieldWorkPage() {
  const [statusFilter, setStatusFilter] = useState('All status')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined])

  const currentToken = cursorStack[cursorStack.length - 1]

  const fetchFieldWork = useCallback(() => firebaseReadRepository.listFieldWork({
    pageSize: PAGE_SIZE,
    ...(statusFilter !== 'All status' ? { status: statusFilter } : {}),
    ...(startDate ? { startDate } : {}),
    ...(endDate ? { endDate } : {}),
    ...(currentToken ? { pageToken: currentToken } : {}),
  }), [statusFilter, startDate, endDate, currentToken])

  const { data: pageData, error, loading, reload } = useFirebaseQuery(fetchFieldWork)
  const items = useMemo(() => pageData?.fieldWork ?? [], [pageData])
  const nextPageToken = pageData?.nextPageToken ?? null

  function refresh() {
    if (cursorStack.length === 1) reload()
    else setCursorStack([undefined])
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return items
    return items.filter((item) =>
      `${item.employeeName} ${item.employeeId} ${item.taskTitle} ${item.taskDescription}`.toLowerCase().includes(q),
    )
  }, [items, query])

  const selected = filtered.find((item) => item.fieldWorkId === selectedId) ?? filtered[0]
  const activeCount = filtered.filter((item) => item.status === 'Active').length
  const completedCount = filtered.filter((item) => item.status === 'Completed').length
  const scheduledCount = filtered.filter((item) => item.status === 'Scheduled').length
  const hasLegacy = items.some((item) => item.ownershipScope === 'legacy_unscoped')

  const route: [number, number][] = selected
    ? selected.route.map((point) => [point.latitude, point.longitude])
    : []
  const points: MapPoint[] = selected
    ? [
        ...(selected.start ? [{
          id: 'start',
          name: 'Start location',
          detail: selected.startTime || 'Start',
          position: [selected.start.latitude, selected.start.longitude] as [number, number],
          kind: 'field' as const,
        }] : []),
        ...(selected.end ? [{
          id: 'end',
          name: selected.status === 'Active' ? 'Latest position' : 'End location',
          detail: selected.endTime || selected.status,
          position: [selected.end.latitude, selected.end.longitude] as [number, number],
          kind: 'employee' as const,
        }] : []),
      ]
    : []

  return (
    <>
      <PageHeader
        title="Field work"
        description="Read-only field work sessions and recorded coordinates from Firebase."
        actions={
          <>
            <FirebaseReadOnlyPill />
            <FirebaseRefreshButton onClick={refresh} loading={loading} />
          </>
        }
      />

      <div className="grid four-col field-summary">
        <section className="card field-kpi"><span className="summary-icon blue"><BriefcaseBusiness /></span><div><span>Loaded sessions</span><strong>{filtered.length}</strong></div></section>
        <section className="card field-kpi"><span className="summary-icon green"><Route /></span><div><span>Active in field</span><strong>{activeCount}</strong></div></section>
        <section className="card field-kpi"><span className="summary-icon purple"><Check /></span><div><span>Completed</span><strong>{completedCount}</strong></div></section>
        <section className="card field-kpi"><span className="summary-icon amber"><Clock3 /></span><div><span>Scheduled</span><strong>{scheduledCount}</strong></div></section>
      </div>

      {error && <FirebaseErrorState message={error} onRetry={reload} loading={loading} />}

      <div className="grid field-layout section-spacer">
        <Card>
          <CardHeader title="Field sessions" subtitle="Select a session to inspect its recorded route." />
          <div className="toolbar">
            <div className="toolbar-left">
              <label className="search-field">
                <Search />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search task or employee..."
                  aria-label="Search field work"
                />
              </label>
              <input
                className="input-field compact-date"
                type="date"
                aria-label="Field work start date"
                value={startDate}
                onChange={(event) => { setStartDate(event.target.value); setCursorStack([undefined]) }}
              />
              <input
                className="input-field compact-date"
                type="date"
                aria-label="Field work end date"
                value={endDate}
                onChange={(event) => { setEndDate(event.target.value); setCursorStack([undefined]) }}
              />
              <select
                className="select-field"
                aria-label="Filter field work status"
                value={statusFilter}
                onChange={(event) => { setStatusFilter(event.target.value); setCursorStack([undefined]) }}
              >
                <option>All status</option>
                <option>Active</option>
                <option>Completed</option>
                <option>Scheduled</option>
              </select>
            </div>
          </div>

          {loading && items.length === 0 ? (
            <FirebaseLoadingState label="Loading field work records…" />
          ) : (
            <>
              <div className="assignment-list">
                {filtered.map((work) => (
                  <button
                    key={work.fieldWorkId}
                    className={`assignment-item${selected?.fieldWorkId === work.fieldWorkId ? ' selected' : ''}`}
                    onClick={() => setSelectedId(work.fieldWorkId)}
                  >
                    <div className="assignment-head">
                      <span className="assignment-task">{work.taskTitle}</span>
                      <StatusBadge status={work.status} />
                    </div>
                    <div className="assignment-employee">
                      <Avatar name={work.employeeName || work.uid} small />
                      <span>{work.employeeName || work.uid} <i>·</i> {work.employeeId || '—'}</span>
                    </div>
                    <div className="assignment-meta">
                      <span><Clock3 size={11} /> {work.duration || work.startTime || '—'}</span>
                      <span><MapPin size={11} /> {work.route.length} route point{work.route.length === 1 ? '' : 's'}</span>
                    </div>
                  </button>
                ))}
                {!loading && filtered.length === 0 && (
                  <EmptyState label="No field work sessions match these filters." />
                )}
              </div>
              <FirebaseCursorPagination
                pageNumber={cursorStack.length}
                itemCount={items.length}
                hasNext={Boolean(nextPageToken)}
                loading={loading}
                onPrevious={() => { if (cursorStack.length > 1) setCursorStack((p) => p.slice(0, -1)) }}
                onNext={() => { if (nextPageToken) setCursorStack((p) => [...p, nextPageToken]) }}
              />
            </>
          )}
        </Card>

        <Card>
          <CardHeader
            title={selected?.taskTitle ?? 'Session route'}
            subtitle={selected ? `${selected.employeeName || selected.uid}${selected.department ? ` · ${selected.department}` : ''}` : 'Select a session to inspect details'}
            action={selected && <StatusBadge status={selected.status} />}
          />
          <CardContent>
            {selected ? (
              <>
                <div className="field-task-detail">
                  <p>{selected.taskDescription || 'No task description recorded.'}</p>
                  <div className="field-route-meta">
                    <span><Clock3 size={12} /> {selected.startTime || '—'} – {selected.endTime || 'Ongoing'}</span>
                    <span><Clock3 size={12} /> {selected.duration || '—'}</span>
                    <span><MapPin size={12} /> {selected.route.length} recorded point{selected.route.length === 1 ? '' : 's'}</span>
                  </div>
                </div>
                {selected.start ? (
                  <>
                    <MapView
                      points={points}
                      center={[selected.start.latitude, selected.start.longitude]}
                      zoom={15}
                      height="320px"
                      route={route.length >= 2 ? route : undefined}
                    />
                    <div className="route-legend">
                      <span>Start: {selected.start.latitude.toFixed(5)}, {selected.start.longitude.toFixed(5)}</span>
                      {selected.end && (
                        <span>End: {selected.end.latitude.toFixed(5)}, {selected.end.longitude.toFixed(5)}</span>
                      )}
                    </div>
                  </>
                ) : (
                  <EmptyState label="No GPS route coordinates were recorded on this legacy field work session." />
                )}
              </>
            ) : (
              <EmptyState label="Select a field work session to inspect its details and route." />
            )}
          </CardContent>
        </Card>
      </div>

      <FirebaseLegacyNotice visible={hasLegacy} />
    </>
  )
}
