import { AlertTriangle, ChevronLeft, ChevronRight, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button } from '../../components/ui/Button'

export function FirebaseLoadingState({ label = 'Loading live Firebase records…' }: { label?: string }) {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="loading-spinner" />
      <span>{label}</span>
    </div>
  )
}

export function FirebaseErrorState({
  message,
  onRetry,
  loading = false,
}: {
  message: string
  onRetry: () => void
  loading?: boolean
}) {
  return (
    <div className="auth-alert" role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, margin: '14px 0' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
        <AlertTriangle size={16} style={{ flex: '0 0 auto', marginTop: 2 }} />
        <div>
          <strong>Unable to load Firebase data</strong>
          <div>{message}</div>
        </div>
      </div>
      <Button variant="outline" size="small" onClick={onRetry} disabled={loading}>
        <RefreshCw size={13} /> Retry
      </Button>
    </div>
  )
}

export function FirebaseRefreshButton({
  onClick,
  loading,
}: {
  onClick: () => void
  loading: boolean
}) {
  return (
    <Button variant="outline" onClick={onClick} disabled={loading}>
      <RefreshCw size={14} className={loading ? 'spin' : undefined} />
      {loading ? 'Refreshing…' : 'Refresh'}
    </Button>
  )
}

export function FirebaseReadOnlyPill() {
  return <span className="demo-pill">FIREBASE · READ-ONLY</span>
}

export function FirebaseLegacyNotice({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <div className="audit-notice" role="status" style={{ marginTop: 12 }}>
      <ShieldCheck size={16} />
      <span>
        <strong>AttendFlow compatibility view</strong>
        {' '}Legacy Android records without a <code>workspaceId</code> are displayed read-only without modifying or assigning production ownership.
      </span>
    </div>
  )
}

export function FirebaseCursorPagination({
  pageNumber,
  itemCount,
  hasNext,
  loading,
  onPrevious,
  onNext,
}: {
  pageNumber: number
  itemCount: number
  hasNext: boolean
  loading: boolean
  onPrevious: () => void
  onNext: () => void
}) {
  return (
    <div className="table-footer">
      <span>Page {pageNumber} · {itemCount} record{itemCount === 1 ? '' : 's'} shown</span>
      <div className="pagination">
        <button
          type="button"
          className="page-number"
          onClick={onPrevious}
          disabled={loading || pageNumber <= 1}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} />
        </button>
        <span className="page-number current" aria-current="page">{pageNumber}</span>
        <button
          type="button"
          className="page-number"
          onClick={onNext}
          disabled={loading || !hasNext}
          aria-label="Next page"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  )
}
