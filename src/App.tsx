import { lazy, Suspense, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Sidebar } from './components/layout/Sidebar'
import { Topbar } from './components/layout/Topbar'
import { DemoStoreProvider } from './data/store'
import { useDemoStore } from './data/storeContext'

const FirebaseApplication = lazy(() => import('./auth/FirebaseApplication'))
const DashboardPage = lazy(() => import('./pages/Dashboard/DashboardPage').then((module) => ({ default: module.DashboardPage })))
const EmployeesPage = lazy(() => import('./pages/Employees/EmployeesPage').then((module) => ({ default: module.EmployeesPage })))
const AttendancePage = lazy(() => import('./pages/Attendance/AttendancePage').then((module) => ({ default: module.AttendancePage })))
const LocationsPage = lazy(() => import('./pages/Locations/LocationsPage').then((module) => ({ default: module.LocationsPage })))
const GeofencePage = lazy(() => import('./pages/Geofence/GeofencePage').then((module) => ({ default: module.GeofencePage })))
const FieldWorkPage = lazy(() => import('./pages/FieldWork/FieldWorkPage').then((module) => ({ default: module.FieldWorkPage })))
const LeavePage = lazy(() => import('./pages/Leave/LeavePage').then((module) => ({ default: module.LeavePage })))
const FaceVerificationPage = lazy(() => import('./pages/FaceVerification/FaceVerificationPage').then((module) => ({ default: module.FaceVerificationPage })))
const ReportsPage = lazy(() => import('./pages/Reports/ReportsPage').then((module) => ({ default: module.ReportsPage })))
const DepartmentsPage = lazy(() => import('./pages/Departments/DepartmentsPage').then((module) => ({ default: module.DepartmentsPage })))
const NotificationsPage = lazy(() => import('./pages/Notifications/NotificationsPage').then((module) => ({ default: module.NotificationsPage })))
const AuditLogsPage = lazy(() => import('./pages/AuditLogs/AuditLogsPage').then((module) => ({ default: module.AuditLogsPage })))
const SettingsPage = lazy(() => import('./pages/Settings/SettingsPage').then((module) => ({ default: module.SettingsPage })))

function RoutedApp() {
  const { data } = useDemoStore()
  const location = useLocation()
  const [currentYear] = useState(() => new Date().getFullYear())

  useEffect(() => {
    document.documentElement.classList.toggle('dark-mode', data.settings.theme === 'dark')
    document.documentElement.style.setProperty('--blue', data.settings.accent)
  }, [data.settings.theme, data.settings.accent])

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="main-shell">
        <Topbar />
        <main className="content" key={location.pathname}>
          <Suspense fallback={<div className="page-loading"><span className="loading-spinner" /> Loading workspace…</div>}>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/employees" element={<EmployeesPage />} />
              <Route path="/attendance" element={<AttendancePage />} />
              <Route path="/locations" element={<LocationsPage />} />
              <Route path="/geofence" element={<GeofencePage />} />
              <Route path="/field-work" element={<FieldWorkPage />} />
              <Route path="/leave" element={<LeavePage />} />
              <Route path="/face-verification" element={<FaceVerificationPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/departments" element={<DepartmentsPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
              <Route path="/audit-logs" element={<AuditLogsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          <footer className="app-footer">© {currentYear} NEXORA TECHNOLOGIES <span>·</span> SMART WORKFORCE. BETTER MANAGEMENT.</footer>
        </main>
      </div>
    </div>
  )
}

export default function App() {
  const appMode = import.meta.env.VITE_APP_MODE
  if (appMode === 'firebase') {
    return <Suspense fallback={<div className="page-loading"><span className="loading-spinner" /> Loading secure sign-in…</div>}>
      <FirebaseApplication />
    </Suspense>
  }
  if (appMode && appMode !== 'demo') {
    return <main className="auth-page"><section className="auth-card">
      <h1>Application mode is invalid</h1>
      <p className="auth-footnote">Set VITE_APP_MODE to either demo or firebase. No data provider was started.</p>
    </section></main>
  }
  return <DemoStoreProvider><RoutedApp /></DemoStoreProvider>
}
