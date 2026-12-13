import { Fragment, useEffect, useMemo } from 'react'
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import type { Workplace } from '../../types'

export interface MapPoint {
  id: string
  name: string
  employeeId?: string
  detail?: string
  position: [number, number]
  kind?: 'employee' | 'field' | 'office'
}

const iconCache = new Map<string, L.DivIcon>()

function markerIcon(kind: MapPoint['kind'] = 'employee') {
  const cached = iconCache.get(kind)
  if (cached) return cached
  const icon = L.divIcon({
    className: 'nexora-map-icon',
    html: `<div class="map-marker ${kind}"><span>${kind === 'office' ? '⌂' : kind === 'field' ? '↗' : '•'}</span></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 30],
    popupAnchor: [0, -28],
  })
  iconCache.set(kind, icon)
  return icon
}

function MapClick({ onPick }: { onPick?: (position: [number, number]) => void }) {
  useMapEvents({
    click(event) {
      onPick?.([event.latlng.lat, event.latlng.lng])
    },
  })
  return null
}

function MapUpdater({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap()
  const latitude = center[0]
  const longitude = center[1]
  useEffect(() => {
    map.setView([latitude, longitude], zoom, { animate: true })
  }, [map, latitude, longitude, zoom])
  return null
}

export function MapView({
  points = [],
  workplaces = [],
  center,
  zoom = 14,
  height = '430px',
  onPick,
  route,
  selectedId,
  onSelect,
}: {
  points?: MapPoint[]
  workplaces?: Workplace[]
  center?: [number, number]
  zoom?: number
  height?: string
  onPick?: (position: [number, number]) => void
  route?: [number, number][]
  selectedId?: string
  onSelect?: (point: MapPoint) => void
}) {
  const initialCenter: [number, number] = center
    ?? (workplaces[0] ? [workplaces[0].latitude, workplaces[0].longitude] : [23.774403, 90.424728])
  const routes = useMemo(() => route ?? [], [route])

  return (
    <div className="map-frame" style={{ height }}>
      <MapContainer center={initialCenter} zoom={zoom} scrollWheelZoom>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <MapUpdater center={initialCenter} zoom={zoom} />
        <MapClick onPick={onPick} />
        {workplaces.map((workplace) => (
          <Fragment key={workplace.id}>
            <Circle
              center={[workplace.latitude, workplace.longitude]}
              radius={workplace.radius}
              pathOptions={{ color: '#2878d0', fillColor: '#2878d0', fillOpacity: .1, weight: 2 }}
            />
            <Marker position={[workplace.latitude, workplace.longitude]} icon={markerIcon('office')}>
              <Popup><strong>{workplace.name}</strong>{workplace.address}<br />Geofence radius: {workplace.radius} m</Popup>
            </Marker>
          </Fragment>
        ))}
        {points.map((point) => (
          <Marker
            key={point.id}
            position={point.position}
            icon={markerIcon(point.kind ?? 'employee')}
            eventHandlers={{ click: () => onSelect?.(point) }}
            opacity={selectedId && point.id !== selectedId ? .65 : 1}
          >
            <Popup><strong>{point.name}</strong>{point.employeeId && <>{point.employeeId}<br /></>}{point.detail}</Popup>
          </Marker>
        ))}
        {routes.length > 1 && <Polyline positions={routes} pathOptions={{ color: '#16a36a', weight: 4, opacity: .8 }} />}
      </MapContainer>
      <span className="map-label">SIMULATED DEMO LOCATIONS</span>
      {onPick && <span className="map-pick-hint">Click map to place workplace</span>}
      <div className="map-legend">
        <span className="legend-item"><i className="legend-dot" style={{ background: '#142b4a' }} />Workplace</span>
        <span className="legend-item"><i className="legend-dot" style={{ background: '#2878d0' }} />Employee</span>
        <span className="legend-item"><i className="legend-dot" style={{ background: '#16a36a' }} />Field work</span>
      </div>
    </div>
  )
}
