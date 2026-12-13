import { useMemo, useState } from 'react'
import { Bell, Check, CheckCheck, Search, Trash2 } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError } from '../../data/repositories/contracts'
import { PageHeader } from '../../components/common/Common'
import { Button } from '../../components/ui/Button'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'

const typeStyles: Record<string, string> = {
  Attendance: 'tone-attendance',
  Leave: 'tone-leave',
  'Field work': 'tone-field-work',
  System: 'tone-system',
}

export function NotificationsPage() {
  const { data, repositories } = useDemoStore()
  const [filter, setFilter] = useState('All')
  const [query, setQuery] = useState('')
  const unread = data.notifications.filter((item) => !item.read).length
  const filtered = useMemo(() => data.notifications.filter((item) =>
    (filter !== 'Unread' || !item.read)
    && (filter === 'All' || filter === 'Unread' || item.type === filter)
    && `${item.title} ${item.description}`.toLowerCase().includes(query.toLowerCase()),
  ), [data.notifications, filter, query])

  async function markRead(id: string) {
    try {
      await requireRepositorySuccess(repositories.notifications.markRead(id))
    } catch (error) {
      showRepositoryError(error)
    }
  }

  async function markAllRead() {
    try {
      await requireRepositorySuccess(repositories.notifications.markAllRead())
    } catch (error) {
      showRepositoryError(error)
    }
  }

  async function deleteNotification(id: string) {
    try {
      await requireRepositorySuccess(repositories.notifications.delete(id))
    } catch (error) {
      showRepositoryError(error)
    }
  }

  return (
    <>
      <PageHeader title="Notification center" description="Keep up with attendance, leave and field activity updates." actions={<Button variant="outline" onClick={markAllRead}><CheckCheck size={14} /> Mark all as read</Button>} />
      <div className="notification-overview">
        <section className="card notification-summary"><span className="notification-summary-icon"><Bell size={17} /></span><div><strong>{data.notifications.length}</strong><span>Total notifications</span></div></section>
        <section className="card notification-summary"><span className="notification-summary-icon unread"><Bell size={17} /></span><div><strong>{unread}</strong><span>Unread updates</span></div></section>
        <section className="notification-summary-copy"><strong>You're all caught up in one place.</strong><span>Use filters to focus on the updates you need.</span></section>
      </div>
      <Card>
        <CardHeader title="Your inbox" subtitle={`${unread} unread update${unread === 1 ? '' : 's'}`} action={<span className="demo-pill">DEMO INBOX</span>} />
        <div className="toolbar">
          <div className="toolbar-left">
            <label className="search-field"><Search /><input aria-label="Search notifications" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search notifications..." /></label>
            <div className="tabs">{['All', 'Unread', 'Attendance', 'Leave', 'Field work', 'System'].map((item) => <button key={item} className={`tab${filter === item ? ' active' : ''}`} onClick={() => setFilter(item)}>{item}</button>)}</div>
          </div>
        </div>
        <CardContent className="notification-list">
          {filtered.map((notification) => <article className={`notification-item${notification.read ? '' : ' unread'}`} key={notification.id}>
            <span className={`notification-type-icon ${typeStyles[notification.type] ?? 'tone-system'}`}><Bell size={15} /></span>
            <div className="notification-copy"><div className="notification-title">{notification.title}{!notification.read && <i className="unread-dot" />}</div><p>{notification.description}</p><div className="notification-meta"><span>{notification.type}</span><i />{notification.time}</div></div>
            <div className="notification-actions">{!notification.read && <Button size="icon" variant="ghost" title="Mark as read" aria-label="Mark as read" onClick={() => markRead(notification.id)}><Check size={14} /></Button>}<Button size="icon" variant="ghost" title="Delete notification" aria-label="Delete notification" onClick={() => deleteNotification(notification.id)}><Trash2 size={14} /></Button></div>
          </article>)}
          {filtered.length === 0 && <div className="empty-state">No notifications to display.</div>}
        </CardContent>
      </Card>
    </>
  )
}
