import { useState, type FormEvent } from 'react'
import { Circle, MapPin, Pencil, Plus, Radius, Users } from 'lucide-react'
import { useDemoStore } from '../../data/storeContext'
import { requireRepositorySuccess, showRepositoryError } from '../../data/repositories/contracts'
import type { Workplace } from '../../types'
import { PageHeader, StatusBadge } from '../../components/common/Common'
import { MapView } from '../../components/maps/MapView'
import { Button } from '../../components/ui/Button'
import { Card, CardContent, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'

type WorkplaceDraft = Omit<Workplace, 'id' | 'employees'> & { id?: string; employees?: number }
const initialDraft: WorkplaceDraft = { name: '', address: '', latitude: 23.774403, longitude: 90.424728, radius: 150, active: true }

export function GeofencePage() {
  const { data, repositories } = useDemoStore()
  const [selectedId, setSelectedId] = useState(data.workplaces[0]?.id ?? '')
  const [draft, setDraft] = useState<WorkplaceDraft>(initialDraft)
  const [open, setOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const selected = data.workplaces.find((workplace) => workplace.id === selectedId) ?? data.workplaces[0]

  function startCreate() {
    setDraft({ ...initialDraft })
    setOpen(true)
    setPicking(true)
  }

  function startEdit(workplace: Workplace) {
    setSelectedId(workplace.id)
    setDraft({ ...workplace })
    setOpen(true)
    setPicking(false)
  }

  function handleMapPick(position: [number, number]) {
    setDraft((current) => ({ ...current, latitude: Number(position[0].toFixed(6)), longitude: Number(position[1].toFixed(6)) }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.name.trim() || !draft.address.trim()) return
    const workplace: Workplace = {
      id: draft.id ?? `wp-${crypto.randomUUID().slice(0, 7)}`,
      name: draft.name.trim(),
      address: draft.address.trim(),
      latitude: Number(draft.latitude),
      longitude: Number(draft.longitude),
      radius: Number(draft.radius),
      employees: draft.employees ?? 0,
      active: draft.active,
    }
    try {
      await requireRepositorySuccess(draft.id
        ? repositories.workplaces.update(workplace)
        : repositories.workplaces.create(workplace))
      setSelectedId(workplace.id)
      setOpen(false)
      setPicking(false)
    } catch (error) {
      showRepositoryError(error)
    }
  }

  async function toggleActive(workplace: Workplace) {
    try {
      await requireRepositorySuccess(repositories.workplaces.setActive(workplace.id, !workplace.active))
    } catch (error) {
      showRepositoryError(error)
    }
  }

  return (
    <>
      <PageHeader title="Geofence management" description="Configure workplace boundaries and their demo check-in radius." actions={<Button onClick={startCreate}><Plus size={14} /> Add workplace</Button>} />
      <div className="grid two-col">
        <Card>
          <CardHeader title="Workplace directory" subtitle={`${data.workplaces.length} configured locations`} />
          <CardContent>
            <div className="workplace-list">
              {data.workplaces.map((workplace) => <button key={workplace.id} className={`workplace-card${selected?.id === workplace.id ? ' selected' : ''}`} onClick={() => setSelectedId(workplace.id)}>
                <span className="workplace-icon"><MapPin size={16} /></span>
                <span className="workplace-copy"><strong>{workplace.name}</strong><span>{workplace.address}</span><small><Users size={11} /> {workplace.employees} assigned employees <i /> <Radius size={11} /> {workplace.radius} m radius</small></span>
                <span className="workplace-actions">
                  <span onClick={(event) => { event.stopPropagation(); startEdit(workplace) }}><Pencil size={14} /></span>
                  <span onClick={(event) => { event.stopPropagation(); toggleActive(workplace) }} title={workplace.active ? 'Deactivate' : 'Activate'}><StatusBadge status={workplace.active ? 'Active' : 'Inactive'} /></span>
                </span>
              </button>)}
              {data.workplaces.length === 0 && <div className="empty-state">No workplaces yet. Add your first location.</div>}
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader title={selected?.name ?? 'Workplace details'} subtitle="Geofence configuration overview" action={selected && <Button variant="outline" size="small" onClick={() => startEdit(selected)}><Pencil size={12} /> Edit</Button>} />
          {selected && <CardContent>
            <div className="workplace-summary">
              <div><span>Latitude</span><strong>{selected.latitude.toFixed(6)}</strong></div>
              <div><span>Longitude</span><strong>{selected.longitude.toFixed(6)}</strong></div>
              <div><span>Boundary radius</span><strong>{selected.radius} m</strong></div>
              <div><span>Assigned team</span><strong>{selected.employees} employees</strong></div>
            </div>
            <div className="map-coordinates-note"><Circle size={13} /> Blue circle indicates the saved demo geofence boundary.</div>
          </CardContent>}
        </Card>
      </div>
      <Card className="section-spacer">
        <CardHeader title="Workplace map" subtitle="Interactive OpenStreetMap · Select a workplace or place a pin while editing." />
        <CardContent>
          {selected
            ? <MapView workplaces={[selected]} center={[selected.latitude, selected.longitude]} zoom={15} height="385px" onPick={picking ? handleMapPick : undefined} />
            : <div className="empty-state">Add a workplace to display its geofence on the map.</div>}
          {picking && <p className="map-instruction">Click on the map to set the workplace coordinates. The form preview updates immediately.</p>}
        </CardContent>
      </Card>
      <div className="demo-footnote">The initial Badda HQ workplace is demo configuration only. No location configuration is sent or saved to a backend.</div>

      <Modal open={open} onOpenChange={(value) => { setOpen(value); setPicking(value && !draft.id) }} title={draft.id ? 'Edit workplace' : 'Add workplace'} description="Coordinates and geofence details are stored in this browser demo only." wide>
        <form className="form-grid" onSubmit={submit}>
          <div className="form-field"><label className="field-label" htmlFor="workplace-name">Workplace name</label><input id="workplace-name" className="input-field" required autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Badda HQ" /></div>
          <div className="form-field"><label className="field-label" htmlFor="workplace-address">Address</label><input id="workplace-address" className="input-field" required value={draft.address} onChange={(event) => setDraft({ ...draft, address: event.target.value })} placeholder="Street, city" /></div>
          <div className="form-field"><label className="field-label" htmlFor="workplace-lat">Latitude</label><input id="workplace-lat" className="input-field" type="number" step="0.000001" required value={draft.latitude} onChange={(event) => setDraft({ ...draft, latitude: Number(event.target.value) })} /></div>
          <div className="form-field"><label className="field-label" htmlFor="workplace-lng">Longitude</label><input id="workplace-lng" className="input-field" type="number" step="0.000001" required value={draft.longitude} onChange={(event) => setDraft({ ...draft, longitude: Number(event.target.value) })} /></div>
          <div className="form-field full"><label className="field-label" htmlFor="workplace-radius">Geofence radius · {draft.radius} m</label><input id="workplace-radius" className="range-field" type="range" min="50" max="1000" step="10" value={draft.radius} onChange={(event) => setDraft({ ...draft, radius: Number(event.target.value) })} /></div>
          <div className="form-field full"><button type="button" className="button button-outline pick-toggle" onClick={() => setPicking((value) => !value)}><MapPin size={13} /> {picking ? 'Map selection enabled · click to place pin' : 'Pick coordinates on map'}</button></div>
          {picking && <div className="form-field full"><MapView workplaces={[{ id: draft.id ?? 'draft-workplace', name: draft.name || 'New workplace', address: draft.address || 'Map pin preview', latitude: draft.latitude, longitude: draft.longitude, radius: draft.radius, employees: draft.employees ?? 0, active: true }]} center={[draft.latitude, draft.longitude]} zoom={15} height="240px" onPick={handleMapPick} /></div>}
          <div className="form-actions full"><Button variant="outline" onClick={() => { setOpen(false); setPicking(false) }}>Cancel</Button><Button type="submit">{draft.id ? 'Save changes' : 'Add workplace'}</Button></div>
        </form>
      </Modal>
    </>
  )
}
