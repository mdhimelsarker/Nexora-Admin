import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { ChevronDown, CircleHelp, LogOut, Menu } from 'lucide-react'
import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ADMIN_ROLE_LABELS } from '../../auth/roles'
import { getAuthErrorMessage } from '../../auth/errors'
import { useAdminAuth } from '../../auth/useAdminAuth'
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
  '/admin-management': 'Admin management',
}

export function AdminTopbar() {
  const { membership, signOutAdmin } = useAdminAuth()
  const location = useLocation()
  const [date] = useState(() => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const name = membership?.displayName || membership?.email || 'Admin'

  async function logout() {
    setLogoutError(null)
    try {
      await signOutAdmin()
    } catch (error) {
      setLogoutError(getAuthErrorMessage(error))
    }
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
        <button className="icon-button top-help" title="Help & support" aria-label="Help and support"><CircleHelp size={17} /></button>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button className="profile-button">
              {membership?.photoURL
                ? <img className="avatar" src={membership.photoURL} alt="" />
                : <Avatar name={name} />}
              <span className="profile-meta">
                <span className="profile-name">{name}</span>
                <span className="profile-role">{membership ? ADMIN_ROLE_LABELS[membership.role] : 'Admin'}</span>
              </span>
              <ChevronDown size={13} color="#8f99a8" />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content sideOffset={8} align="end" className="profile-menu">
              <DropdownMenu.Label className="profile-menu-label">{membership?.email}</DropdownMenu.Label>
              <DropdownMenu.Separator className="profile-menu-separator" />
              <DropdownMenu.Item className="profile-menu-item" onSelect={() => void logout()}><LogOut size={14} /> Sign out</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>
      {logoutError && <span className="auth-topbar-error" role="alert">{logoutError}</span>}
    </header>
  )
}
