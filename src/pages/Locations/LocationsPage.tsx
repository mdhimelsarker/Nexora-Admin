import { useMemo, useState } from 'react'
import { Activity, LocateFixed, MapPin, Search, Users } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { Avatar, PageHeader, StatusBadge } from '../../components/common/Common'
import { MapView, type MapPoint } from '../../components/maps/MapView'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'

export function LocationsPage() {
  const { data } = useDemoStore()
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState('')
  const activeFieldIds = useMemo(() => new Set(data.fieldWork.filter((work) => work.status === 'Active').map((work) => work.employeeId)), [data.fieldWork])
  const employees = data.employees.filter((employee) => employee.status === 'Active')
  const points: MapPoint[] = useMemo(() => employees.map((employee) => ({
    id: employee.id,
    name: employee.name,
    employeeId: employee.employeeId,
    detail: `Last updated ${12 + (Number(employee.id.slice(-3)) % 38)} min ago · ${employee.workplace}`,
    position: [employee.latitude, employee.longitude],
    kind: activeFieldIds.has(employee.id) ? 'field' : 'employee',
  })), [employees, activeFieldIds])
  const filtered = employees.filter((employee) => `${employee.name} ${employee.employeeId} ${employee.department}`.toLowerCase().includes(query.toLowerCase()))
  const selected = employees.find((employee) => employee.id === selectedId)

  return (
    <>
      <PageHeader title="Live locations" description="Explore simulated workforce positions around your workplaces." actions={<span className="demo-pill">SIMULATED DATA · NOT LIVE TRACKING</span>} />
      <div className="grid three-col location-kpis">
        <section className="card location-kpi"><span className="location-kpi-icon blue"><Users size={16} /></span><div><strong>{employees.length}</strong><span>Employees shown</span></div></section>
        <section className="card location-kpi"><span className="location-kpi-icon green"><Activity size={16} /></span><div><strong>{activeFieldIds.size}</strong><span>On field assignment</span></div></section>
        <section className="card location-kpi"><span className="location-kpi-icon navy"><MapPin size={16} /></span><div><strong>{data.workplaces.length}</strong><span>Workplaces</span></div></section>
      </div>
      <div className="location-layout section-spacer">
        <Card className="map-card">
          <CardHeader title="Workforce map" subtitle="OpenStreetMap · Simulated coordinates for this demo" action={<span className="map-updated"><LocateFixed size={12} /> Updated just now</span>} />
          <CardContent><MapView points={points} workplaces={data.workplaces} center={selected ? [selected.latitude, selected.longitude] : undefined} selectedId={selectedId} onSelect={(point) => setSelectedId(point.id)} /></CardContent>
        </Card>
        <Card>
          <CardHeader title="Team locations" subtitle="Demo position snapshot" />
          <div className="toolbar"><label className="search-field"><Search /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search employees..." aria-label="Search locations" /></label></div>
          <div className="location-list locations-list-pad">
            {filtered.map((employee) => {
              const isField = activeFieldIds.has(employee.id)
              return <button key={employee.id} className={`location-person${selectedId === employee.id ? ' selected' : ''}`} onClick={() => setSelectedId(employee.id)}>
                <Avatar name={employee.name} small />
                <span className="location-person-copy">
                  <span className="person-name">{employee.name}</span>
                  <span className="location-status">{employee.employeeId} · {employee.workplace}</span>
                  <span className="location-status">Updated {12 + (Number(employee.id.slice(-3)) % 38)} min ago</span>
                </span>
                <StatusBadge status={isField ? 'Active' : 'Present'} />
              </button>
            })}
            {filtered.length === 0 && <div className="empty-state">No matching demo locations.</div>}
          </div>
          {selected && <div className="selected-location-detail"><div className="person-name">{selected.name}</div><div className="location-status">Approx. {selected.latitude.toFixed(5)}, {selected.longitude.toFixed(5)}</div><div className="location-status">These coordinates are simulated and do not represent actual people.</div></div>}
        </Card>
      </div>
    </>
  )
}
