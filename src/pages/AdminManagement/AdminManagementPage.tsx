import { AlertTriangle, LockKeyhole, ShieldCheck, UsersRound } from 'lucide-react'
import { ADMIN_ROLES, ADMIN_ROLE_LABELS, ADMIN_ROLE_SUMMARIES } from '../../auth/roles'
import { useAdminAuth } from '../../auth/useAdminAuth'
import { Avatar, PageHeader, StatusBadge } from '../../components/common/Common'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'

function formatDate(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Unavailable'
    : date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function AdminManagementPage() {
  const { membership } = useAdminAuth()

  if (!membership) return null

  const departmentScope = membership.role === 'department_manager'
    ? membership.departmentIds?.join(', ') || 'No assigned departments'
    : 'Not applicable'
  const statusLabel = membership.status === 'active' ? 'Active' : 'Inactive'

  return (
    <>
      <PageHeader
        title="Admin management"
        description="Review verified administrator access for the NEXORA workspace."
      />

      <section className="admin-management-notice" role="status">
        <AlertTriangle size={17} />
        <div>
          <strong>Trusted Admin directory is not connected</strong>
          <p>
            This page only displays your own validated membership. Listing other admins and changing
            membership status require a trusted backend; new Admin provisioning and role changes remain
            trusted-process-only. No client-side membership queries or writes are made.
          </p>
        </div>
      </section>

      <div className="admin-management-summary">
        <Card className="admin-summary-card">
          <span className="admin-summary-icon"><UsersRound size={17} /></span>
          <div><span>Visible memberships</span><strong>1</strong><small>Current account only</small></div>
        </Card>
        <Card className="admin-summary-card">
          <span className="admin-summary-icon"><ShieldCheck size={17} /></span>
          <div><span>Current role</span><strong>{ADMIN_ROLE_LABELS[membership.role]}</strong><small>{membership.workspaceId}</small></div>
        </Card>
        <Card className="admin-summary-card">
          <span className="admin-summary-icon"><LockKeyhole size={17} /></span>
          <div><span>Membership controls</span><strong>Backend required</strong><small>No client writes enabled</small></div>
        </Card>
      </div>

      <Card className="admin-directory-card">
        <CardHeader
          title="Admin directory"
          subtitle="Only the authenticated membership can currently be verified in this client."
          action={<span className="admin-connection-state"><span /> Backend unavailable</span>}
        />
        <div className="table-wrap">
          <table className="data-table admin-directory-table">
            <thead>
              <tr>
                <th>Admin</th>
                <th>Role</th>
                <th>Account status</th>
                <th>Department scope</th>
                <th>Created</th>
                <th>Last updated</th>
                <th>Permission summary</th>
                <th>Membership status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <div className="person-cell">
                    <Avatar name={membership.displayName || membership.email} small />
                    <div>
                      <div className="person-name">{membership.displayName || 'Unnamed admin'}</div>
                      <div className="person-meta">{membership.email || 'Email unavailable'}</div>
                    </div>
                  </div>
                </td>
                <td>{ADMIN_ROLE_LABELS[membership.role]}</td>
                <td><StatusBadge status={statusLabel} /></td>
                <td className="admin-scope-cell">{departmentScope}</td>
                <td>{formatDate(membership.createdAt)}</td>
                <td>{formatDate(membership.updatedAt)}</td>
                <td className="admin-summary-cell">{ADMIN_ROLE_SUMMARIES[membership.role]}</td>
                <td>
                  <Button
                    variant="outline"
                    size="small"
                    disabled
                    title="A trusted membership-management backend is not configured."
                    aria-label="Change membership status unavailable"
                  >
                    Manage status
                  </Button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <div className="admin-role-grid">
        {ADMIN_ROLES.map((role) => (
          <Card className="admin-role-card" key={role}>
            <span className="admin-role-label">{ADMIN_ROLE_LABELS[role]}</span>
            <p>{ADMIN_ROLE_SUMMARIES[role]}</p>
          </Card>
        ))}
      </div>
    </>
  )
}
