import { useMemo, useState, type FormEvent } from 'react'
import { BriefcaseBusiness, Building2, Pencil, Plus, Search, Users } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError } from '../../data/repositories/contracts'
import { Avatar, PageHeader } from '../../components/common/Common'
import { Button } from '../../components/ui/Button'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'

export function DepartmentsPage() {
  const { data, repositories } = useDemoStore()
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'department' | 'designation'>('department')
  const [draft, setDraft] = useState({ name: '', oldName: '' })
  const filtered = useMemo(() => data.departments.filter((name) => name.toLowerCase().includes(query.toLowerCase())), [data.departments, query])
  const focusedDepartment = data.departments.find((name) => name === selected) ?? data.departments[0]
  const team = data.employees.filter((employee) => employee.department === focusedDepartment)
  const head = team[0]

  function createDepartment() {
    setMode('department')
    setDraft({ name: '', oldName: '' })
    setOpen(true)
  }

  function createDesignation() {
    setMode('designation')
    setDraft({ name: '', oldName: '' })
    setOpen(true)
  }

  function editDepartment(name: string) {
    setMode('department')
    setDraft({ name, oldName: name })
    setOpen(true)
  }

  function editDesignation(name: string) {
    setMode('designation')
    setDraft({ name, oldName: name })
    setOpen(true)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.name.trim()
    if (!name) return
    try {
      if (mode === 'department') {
        await requireRepositorySuccess(draft.oldName
          ? repositories.departments.updateDepartment(draft.oldName, name)
          : repositories.departments.createDepartment(name))
        setSelected(name)
      } else {
        await requireRepositorySuccess(draft.oldName
          ? repositories.departments.updateDesignation(draft.oldName, name)
          : repositories.departments.createDesignation(name))
      }
      setOpen(false)
    } catch (error) {
      showRepositoryError(error)
    }
  }

  return (
    <>
      <PageHeader title="Departments & designations" description="Organize teams, manage job titles and review workforce assignments." actions={<><Button variant="outline" onClick={createDesignation}><Plus size={14} /> Add designation</Button><Button onClick={createDepartment}><Plus size={14} /> Add department</Button></>} />
      <div className="grid two-col">
        <Card>
          <CardHeader title="Departments" subtitle={`${data.departments.length} teams in your workspace`} action={<label className="search-field compact-search"><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search departments" placeholder="Search..." /></label>} />
          <CardContent>
            <div className="department-list">
              {filtered.map((department, index) => {
                const members = data.employees.filter((employee) => employee.department === department && employee.status !== 'Inactive')
                return <button key={department} className={`department-card${focusedDepartment === department ? ' selected' : ''}`} onClick={() => setSelected(department)}>
                  <span className={`department-color department-color-${index % 6}`}><Building2 size={16} /></span>
                  <span className="department-copy"><strong>{department}</strong><small>{members.length} team members</small></span>
                  <span className="department-lead-mini">{members[0] ? `Lead · ${members[0].name}` : 'No team members'}</span>
                  <span className="department-edit" onClick={(event) => { event.stopPropagation(); editDepartment(department) }}><Pencil size={14} /></span>
                </button>
              })}
              {filtered.length === 0 && <div className="empty-state">No departments match your search.</div>}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title={focusedDepartment ?? 'Department details'} subtitle="Team profile and current assignment overview" />
          {focusedDepartment && <CardContent>
            <div className="department-overview">
              <span className="department-color department-color-0"><Building2 size={18} /></span>
              <div><h3>{focusedDepartment}</h3><span>{team.filter((employee) => employee.status !== 'Inactive').length} active members</span></div>
              <Button size="small" variant="outline" onClick={() => editDepartment(focusedDepartment)}><Pencil size={12} /> Edit</Button>
            </div>
            <div className="department-metrics"><span><Users size={14} /> {team.length} total employees</span><span><BriefcaseBusiness size={14} /> {new Set(team.map((employee) => employee.designation)).size} job titles</span></div>
            <div className="department-lead">
              <span className="section-mini-title">Department lead</span>
              {head ? <div className="lead-person"><Avatar name={head.name} /><span><strong>{head.name}</strong><small>{head.designation}</small></span><span className="lead-tag">TEAM LEAD</span></div> : <div className="muted small">No team member assigned yet.</div>}
            </div>
            <div className="team-preview">
              <span className="section-mini-title">Team members</span>
              {team.slice(0, 5).map((employee) => <div className="team-preview-row" key={employee.id}><span className="inline-meta"><Avatar name={employee.name} small /><span>{employee.name}</span></span><span className="muted small">{employee.designation}</span></div>)}
              {team.length > 5 && <div className="muted small">and {team.length - 5} more</div>}
            </div>
          </CardContent>}
        </Card>
      </div>
      <Card className="section-spacer">
        <CardHeader title="Designation library" subtitle="Common job titles used across the organization." action={<Button size="small" variant="outline" onClick={createDesignation}><Plus size={12} /> Add title</Button>} />
        <CardContent><div className="designation-grid">{data.designations.map((designation) => <div className="designation-chip" key={designation}><span>{designation}</span><button aria-label={`Edit ${designation}`} onClick={() => editDesignation(designation)}><Pencil size={12} /></button></div>)}</div></CardContent>
      </Card>
      <div className="demo-footnote">Department and designation changes are saved in local demo storage and do not affect any external directory.</div>
      <Modal open={open} onOpenChange={setOpen} title={`${draft.oldName ? 'Edit' : 'Add'} ${mode}`} description={`Manage a ${mode} within this demo workspace.`}>
        <form className="form-grid" onSubmit={submit}>
          <div className="form-field full"><label className="field-label" htmlFor="taxonomy-name">{mode === 'department' ? 'Department name' : 'Designation name'}</label><input id="taxonomy-name" autoFocus required className="input-field" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder={mode === 'department' ? 'e.g. Data & Insights' : 'e.g. Data Analyst'} /></div>
          <div className="form-actions full"><Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit">{draft.oldName ? 'Save changes' : `Add ${mode}`}</Button></div>
        </form>
      </Modal>
    </>
  )
}
