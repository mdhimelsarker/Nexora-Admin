import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { Bell, ChevronDown, CircleHelp, Menu, Search, Settings, UserRound } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useDemoStore } from '../../data/storeContext'
import { Avatar } from '../common/Common'

const pageNames: Record<string, string> = {
  '/': 'Overview',
  '/employees': 'Employees',
  '/attendance': 'Attendance',
  '/locations': 'Live locations',
  '/geofence': 'Geofence management',
  '/field-work': 'Field work',
  '/leave': 'Leave management',
  '/face-verification': 'Face verification',
  '/reports': 'Reports & analytics',
  '/departments': 'Departments',
  '/notifications': 'Notifications',
  '/audit-logs': 'Audit logs',
  '/settings': 'Settings',
}

export function Topbar() {
  const { data } = useDemoStore()
  const navigate = useNavigate()
  const location = useLocation()
  const [search, setSearch] = useState('')
  const [date] = useState(() => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))
  const name = data.settings.adminName

  function submitSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    navigate(`/employees?q=${encodeURIComponent(search)}`)
  }

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => window.dispatchEvent(new Event('nexora:open-menu'))}><Menu size={17} /></button>
        <div>
          <h1>{pageNames[location.pathname] ?? 'Workforce dashboard'}</h1>
          <div className="breadcrumb">Workspace <span style={{ padding: '0 4px' }}>›</span> {pageNames[location.pathname] ?? 'Overview'}</div>
        </div>
      </div>
      <div className="topbar-right">
        <span className="top-date">{date}</span>
        <form className="global-search" onSubmit={submitSearch}>
          <Search size={15} />
          <input aria-label="Search employees" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search anything..." />
          <kbd style={{ fontSize: 8, color: '#9aa3b0' }}>↵</kbd>
        </form>
        <button className="icon-button top-help" title="Help & support" aria-label="Help and support"><CircleHelp size={17} /></button>
        <button className="icon-button" title="Notifications" aria-label="Open notifications" onClick={() => navigate('/notifications')}>
          <Bell size={17} />
          {data.notifications.some((notification) => !notification.read) && <span className="notification-dot" />}
        </button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button className="profile-button">
              <Avatar name={name} />
              <span className="profile-meta"><span className="profile-name">{name}</span><span className="profile-role">Workspace admin</span></span>
              <ChevronDown size={13} color="#8f99a8" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content sideOffset={8} align="end" className="profile-menu">
              <DropdownMenu.Label className="profile-menu-label">{data.settings.adminEmail}</DropdownMenu.Label>
              <DropdownMenu.Separator className="profile-menu-separator" />
              <DropdownMenu.Item className="profile-menu-item" onSelect={() => navigate('/settings')}><UserRound size={14} /> Profile settings</DropdownMenu.Item>
              <DropdownMenu.Item className="profile-menu-item" onSelect={() => navigate('/settings')}><Settings size={14} /> Workspace settings</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      <span className="demo-pill">DEMO MODE</span>
    </header>
  )
}
