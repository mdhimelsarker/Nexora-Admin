import { useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { canAccessAdminPath } from './roles'
import { useAdminAuth } from './useAdminAuth'
import { AdminSidebar } from '../components/layout/AdminSidebar'
import { AdminTopbar } from '../components/layout/AdminTopbar'
import { AdminManagementPage } from '../pages/AdminManagement/AdminManagementPage'
import { AccessDeniedPage } from '../pages/Auth/AccessDeniedPage'
import { AuthFrame } from '../pages/Auth/AuthFrame'
import { ForgotPasswordPage } from '../pages/Auth/ForgotPasswordPage'
import { LoginPage } from '../pages/Auth/LoginPage'
import { ResetPasswordPage } from '../pages/Auth/ResetPasswordPage'
import { UnauthorizedPage } from '../pages/Auth/UnauthorizedPage'

const adminPages = [
  { path: '/', title: 'Overview' },
  { path: '/employees', title: 'Employees' },
  { path: '/attendance', title: 'Attendance' },
  { path: '/locations', title: 'Live locations' },
  { path: '/geofence', title: 'Geofence management' },
  { path: '/field-work', title: 'Field work' },
  { path: '/leave', title: 'Leave management' },
  { path: '/face-verification', title: 'Face verification' },
  { path: '/reports', title: 'Reports & analytics' },
  { path: '/departments', title: 'Departments' },
  { path: '/notifications', title: 'Notifications' },
  { path: '/audit-logs', title: 'Audit logs' },
  { path: '/settings', title: 'Settings' },
]

function AuthenticationRequired() {
  const { status, error } = useAdminAuth()
  const location = useLocation()

  if (status === 'loading') {
    return <div className="page-loading auth-loading"><span className="loading-spinner" /> Verifying admin access…</div>
  }
  if (status === 'error') {
    return (
      <AuthFrame title="Admin sign-in unavailable" description="Firebase is not ready for this environment.">
        <div className="auth-alert" role="alert">{error}</div>
        <p className="auth-footnote">Demo mode remains available by setting <code>VITE_APP_MODE=demo</code>.</p>
      </AuthFrame>
    )
  }
  if (status === 'denied') return <Navigate to="/unauthorized" replace />
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  return <Outlet />
}

function AdminShell() {
  const location = useLocation()
  const [currentYear] = useState(() => new Date().getFullYear())
  return (
    <div className="app-shell">
      <AdminSidebar />
      <div className="main-shell">
        <AdminTopbar />
        <main className="content" key={location.pathname}>
          <Outlet />
          <footer className="app-footer">© {currentYear} NEXORA TECHNOLOGIES <span>·</span> SMART WORKFORCE. BETTER MANAGEMENT.</footer>
        </main>
      </div>
    </div>
  )
}

function ProtectedAdminPage({
  path,
  title,
  children,
}: {
  path: string
  title: string
  children?: ReactNode
}) {
  const { membership } = useAdminAuth()
  if (!membership || !canAccessAdminPath(membership.role, path)) {
    return <AccessDeniedPage />
  }
  if (children) return children
  return (
    <div className="admin-phase-placeholder">
      <div className="page-heading">
        <div>
          <h2>{title}</h2>
          <p>Workspace: {membership.workspaceId}</p>
        </div>
      </div>
      <section className="card card-pad admin-integration-notice">
        <h3>Business data is not connected yet</h3>
        <p>
          Your admin session is active. This route is protected by workspace membership and role,
          but business records remain unavailable until a later integration phase.
        </p>
        <p>Demo localStorage and sample records are not loaded in authenticated mode.</p>
      </section>
    </div>
  )
}

function FirebaseAdminRoutes() {
  const { status } = useAdminAuth()
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/unauthorized" element={<UnauthorizedPage />} />
      <Route element={<AuthenticationRequired />}>
        <Route element={<AdminShell />}>
          {adminPages.map(({ path, title }) => (
            <Route key={path} path={path} element={<ProtectedAdminPage path={path} title={title} />} />
          ))}
          <Route
            path="/admin-management"
            element={
              <ProtectedAdminPage path="/admin-management" title="Admin management">
                <AdminManagementPage />
              </ProtectedAdminPage>
            }
          />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to={status === 'authenticated' ? '/' : '/login'} replace />} />
    </Routes>
  )
}

export function FirebaseAdminApp() {
  return <FirebaseAdminRoutes />
}
