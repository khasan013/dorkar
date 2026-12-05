import { useEffect, useRef } from 'react'
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

function ValidPoint({ point }) {
  return point && Number.isFinite(Number(point.latitude)) && Number.isFinite(Number(point.longitude))
}

function FitDeliveryBounds({ restaurant, customer, rider, route }) {
  const map = useMap()
  const fittedRef = useRef(false)
  const routeFitRef = useRef(false)
  const userMovedRef = useRef(false)
  useEffect(() => {
    const markMoved = event => { if (event.originalEvent) userMovedRef.current = true }
    map.on('dragstart zoomstart', markMoved)
    return () => map.off('dragstart zoomstart', markMoved)
  }, [map])
  useEffect(() => {
    if (userMovedRef.current) return
    const points = [
      ...(route || []),
      ...(ValidPoint(restaurant) ? [[Number(restaurant.latitude), Number(restaurant.longitude)]] : []),
      ...(ValidPoint(customer) ? [[Number(customer.latitude), Number(customer.longitude)]] : []),
      ...(ValidPoint(rider) ? [[Number(rider.latitude), Number(rider.longitude)]] : []),
    ]
    if (!fittedRef.current) {
      if (points.length > 1) map.fitBounds(points, { padding: [34, 34], maxZoom: 15 })
      else if (points.length === 1) map.setView(points[0], 14)
      fittedRef.current = true
    } else if (!routeFitRef.current && route?.length > 1 && points.length > 1) {
      map.fitBounds(points, { padding: [34, 34], maxZoom: 15 })
      routeFitRef.current = true
    }
  }, [map, restaurant?.latitude, restaurant?.longitude, customer?.latitude, customer?.longitude, route, rider?.latitude, rider?.longitude])
  return null
}

function RecenterControl({ points }) {
  const map = useMap()
  const recenter = () => {
    if (points.length > 1) map.fitBounds(points, { padding: [34, 34], maxZoom: 15 })
    else if (points.length) map.setView(points[0], 15)
  }
  return <button type="button" className="food-track-recenter" aria-label="Recenter delivery map" onClick={event => { event.stopPropagation(); recenter() }}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>
  </button>
}

export default function FoodDeliveryTrackingMap({ restaurant, customer, rider, positions = [] }) {
  const validPoints = [
    ...(restaurant ? [[Number(restaurant.latitude), Number(restaurant.longitude)]] : []),
    ...(customer ? [[Number(customer.latitude), Number(customer.longitude)]] : []),
    ...(rider ? [[Number(rider.latitude), Number(rider.longitude)]] : []),
  ].filter(point => point.every(Number.isFinite))
  const center = validPoints[0] || [23.8103, 90.4125]
  return <div className="food-track-map">
    <MapContainer center={center} zoom={13} scrollWheelZoom className="food-track-leaflet">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
      <FitDeliveryBounds restaurant={restaurant} customer={customer} rider={rider} route={positions}/>
      {ValidPoint(restaurant) && <CircleMarker center={[Number(restaurant.latitude), Number(restaurant.longitude)]} radius={9} pathOptions={{ color: '#fff', weight: 3, fillColor: '#e49a23', fillOpacity: 1 }}><Tooltip direction="top">Restaurant pickup</Tooltip></CircleMarker>}
      {ValidPoint(customer) && <CircleMarker center={[Number(customer.latitude), Number(customer.longitude)]} radius={9} pathOptions={{ color: '#fff', weight: 3, fillColor: '#ef233c', fillOpacity: 1 }}><Tooltip direction="top">Delivery address</Tooltip></CircleMarker>}
      {ValidPoint(rider) && <CircleMarker center={[Number(rider.latitude), Number(rider.longitude)]} radius={9} pathOptions={{ color: '#fff', weight: 3, fillColor: '#1677d2', fillOpacity: 1 }}><Tooltip direction="top">Delivery rider</Tooltip></CircleMarker>}
      {positions.length > 1 && <><Polyline positions={positions} pathOptions={{ color: '#fff', weight: 10, opacity: .94 }}/><Polyline positions={positions} pathOptions={{ color: '#ef233c', weight: 6, opacity: .96 }}/></>}
      <RecenterControl points={validPoints}/>
    </MapContainer>
  </div>
}
