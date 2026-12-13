import { useEffect, useState } from 'react'
import {
  BadgeCheck, Bell, BriefcaseBusiness, Building2, CalendarCheck2, ChartNoAxesCombined,
  ClipboardList, Gauge, MapPin, MapPinned, PanelLeftClose, PanelLeftOpen,
  Settings2, ShieldCheck, Users, X,
} from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { useDemoStore } from '../../data/storeContext'

const navigation = [
  {
    label: 'WORKSPACE',
    links: [
      { to: '/', label: 'Overview', icon: Gauge },
      { to: '/employees', label: 'Employees', icon: Users },
      { to: '/attendance', label: 'Attendance', icon: CalendarCheck2 },
      { to: '/locations', label: 'Live locations', icon: MapPin },
      { to: '/geofence', label: 'Geofence', icon: MapPinned },
      { to: '/field-work', label: 'Field work', icon: BriefcaseBusiness },
      { to: '/leave', label: 'Leave management', icon: ClipboardList, count: true },
      { to: '/face-verification', label: 'Face verification', icon: BadgeCheck },
    ],
  },
  {
    label: 'INSIGHTS',
    links: [
      { to: '/reports', label: 'Reports & analytics', icon: ChartNoAxesCombined },
      { to: '/departments', label: 'Departments', icon: Building2 },
    ],
  },
  {
    label: 'ADMINISTRATION',
    links: [
      { to: '/notifications', label: 'Notifications', icon: Bell, count: true },
      { to: '/audit-logs', label: 'Audit logs', icon: ShieldCheck },
      { to: '/settings', label: 'Settings', icon: Settings2 },
    ],
  },
]

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const { data } = useDemoStore()
  const pendingLeaves = data.leaves.filter((leave) => leave.status === 'Pending').length
  const unread = data.notifications.filter((notification) => !notification.read).length
  const counts: Record<string, number> = { '/leave': pendingLeaves, '/notifications': unread }

  useEffect(() => {
    const openMenu = () => setMobileOpen(true)
    window.addEventListener('nexora:open-menu', openMenu)
    return () => window.removeEventListener('nexora:open-menu', openMenu)
  }, [])

  return (
    <>
      {mobileOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar${collapsed ? ' collapsed' : ''}${mobileOpen ? ' mobile-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">N</div>
          <div className="brand-copy">
            <div className="brand-name">NEXORA</div>
            <div className="brand-sub">TECHNOLOGIES</div>
            <div className="brand-product">WORKFORCE MANAGEMENT</div>
          </div>
          {mobileOpen && <button className="icon-button mobile-menu" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={17} /></button>}
        </div>
        <nav className="sidebar-nav">
          {navigation.map((group) => (
            <div key={group.label}>
              <div className="nav-caption">{group.label}</div>
              {group.links.map(({ to, label, icon: Icon, count }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/'}
                  onClick={() => setMobileOpen(false)}
                  data-tooltip={label}
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  title={collapsed ? label : undefined}
                >
                  <Icon aria-hidden="true" />
                  <span className="nav-label">{label}</span>
                  {count && (counts[to] ?? 0) > 0 && <span className="nav-count">{counts[to]}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          {!collapsed && <div className="support-card"><strong>Need a hand?</strong>Explore your workspace shortcuts and reports from one place.</div>}
          <button className="collapse-btn" onClick={() => setCollapsed((value) => !value)} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={15} /> : <><PanelLeftClose size={15} /> Collapse sidebar</>}
          </button>
        </div>
      </aside>
    </>
  )
}
