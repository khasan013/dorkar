import { CircleMarker, MapContainer, Polyline, TileLayer, useMap } from 'react-leaflet'
import { useEffect, useRef } from 'react'
import 'leaflet/dist/leaflet.css'

const EMPTY_POSITIONS = []

function FitRoute({ origin, destination, rider, positions }) {
  const map = useMap()
  const routeKeyRef = useRef('')
  useEffect(() => {
    const routePoints = [...(positions || []), ...(origin ? [[origin.latitude, origin.longitude]] : []), ...(destination ? [[destination.latitude, destination.longitude]] : [])]
      .filter(point => point.every(value => Number.isFinite(Number(value))))
    const routeKey = routePoints.length ? `${routePoints.length}:${routePoints[0].join(',')}:${routePoints[routePoints.length - 1].join(',')}` : ''
    const points = [...routePoints, ...(rider ? [[rider.latitude, rider.longitude]] : [])]
      .filter(point => point.every(value => Number.isFinite(Number(value))))
    if (routeKey && routeKeyRef.current !== routeKey) {
      if (points.length > 1) map.fitBounds(points, { padding: [36, 36], maxZoom: 15 })
      else if (points.length) map.setView(points[0], 15)
      routeKeyRef.current = routeKey
    } else if (rider) {
      map.panTo([Number(rider.latitude), Number(rider.longitude)], { animate: true, duration: 0.6 })
    } else if (points.length) map.setView(points[0], 15)
  }, [map, origin?.latitude, origin?.longitude, destination?.latitude, destination?.longitude, rider?.latitude, rider?.longitude, positions])
  return null
}

export default function RoadRoutePreview({ origin, destination, rider, positions = EMPTY_POSITIONS, steps = EMPTY_POSITIONS, loading = false, error = '' }) {
  const center = origin ? [Number(origin.latitude), Number(origin.longitude)] : [23.8103, 90.4125]
  return <section className="road-route-preview" aria-label="Road route preview">
    <div className="road-route-preview-map"><MapContainer center={center} zoom={12} scrollWheelZoom>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
      <FitRoute origin={origin} destination={destination} positions={positions}/>
      {origin && <CircleMarker center={[Number(origin.latitude), Number(origin.longitude)]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#18a465', fillOpacity: 1 }}/>}
      {destination && <CircleMarker center={[Number(destination.latitude), Number(destination.longitude)]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#ef233c', fillOpacity: 1 }}/>}
      {rider && <CircleMarker center={[Number(rider.latitude), Number(rider.longitude)]} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#1687f8', fillOpacity: 1 }}/>}
      {positions.length > 1 && <><Polyline positions={positions} pathOptions={{ color: '#fff', weight: 9, opacity: .95 }}/><Polyline positions={positions} pathOptions={{ color: '#1769ff', weight: 5, opacity: .95 }}/></>}
    </MapContainer></div>
    {loading && <p role="status">Finding the driving route…</p>}{error && <p className="service-booking-error" role="alert">{error}</p>}
    {steps.length > 0 && <section className="road-route-guidance" aria-label="Driving directions"><h3>Driving directions</h3><ol>{steps.slice(0, 5).map((step, index) => <li key={`${step.instruction}-${index}`}><span aria-hidden="true">{index === 0 ? '↑' : '↱'}</span><div><b>{step.instruction}</b><small>{step.roadName || 'Road'} · {step.distanceMeters >= 1000 ? `${(step.distanceMeters / 1000).toFixed(1)} km` : `${Math.round(step.distanceMeters)} m`} · about {Math.max(1, Math.ceil(Number(step.durationSeconds || 0) / 60))} min</small></div></li>)}</ol>{steps.length > 5 && <details><summary>Show all {steps.length} steps</summary><ol>{steps.slice(5).map((step, index) => <li key={`${step.instruction}-more-${index}`}><span aria-hidden="true">↱</span><div><b>{step.instruction}</b><small>{step.roadName || 'Road'} · {step.distanceMeters >= 1000 ? `${(step.distanceMeters / 1000).toFixed(1)} km` : `${Math.round(step.distanceMeters)} m`}</small></div></li>)}</ol></details>}</section>}
  </section>
}
