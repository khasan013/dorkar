import { useEffect, useState } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { reverseGeocode, searchLocations } from '../../services/locationApi'
import 'leaflet/dist/leaflet.css'
import './RideRouteMap.css'

const DHAKA_BOUNDS = [[23.6, 90.3], [23.95, 90.55]]
const DHAKA_CENTER = [23.8103, 90.4125]
const EMPTY_ROUTE = []
const isDhakaPoint = (lat, lng) => Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && Number(lat) >= DHAKA_BOUNDS[0][0] && Number(lat) <= DHAKA_BOUNDS[1][0] && Number(lng) >= DHAKA_BOUNDS[0][1] && Number(lng) <= DHAKA_BOUNDS[1][1]
const markerIcon = type => L.divIcon({ className: `ride-route-marker-wrap ${type}`, html: `<span>${type === 'pickup' ? 'P' : 'D'}</span>`, iconSize: [34, 42], iconAnchor: [17, 39] })
const pickupIcon = markerIcon('pickup')
const destinationIcon = markerIcon('destination')
const labelOf = point => point?.formattedAddress || point?.address || point?.manualAddress || ''

function MapInteractions({ active, onPlace }) {
  useMapEvents({ click: event => onPlace(active, event.latlng.lat, event.latlng.lng) })
  return null
}

function RouteViewport({ pickup, destination, routeGeometry }) {
  const map = useMap()
  useEffect(() => {
    const points = [pickup, destination].filter(point => point && isDhakaPoint(point.latitude, point.longitude)).map(point => [Number(point.latitude), Number(point.longitude)])
    if (routeGeometry.length > 1) points.push(...routeGeometry)
    if (points.length === 2) map.fitBounds(points, { padding: [48, 48], maxZoom: 15 })
    else if (points.length > 2) map.fitBounds(points, { padding: [48, 48], maxZoom: 15 })
    else if (points.length === 1) map.setView(points[0], 15)
    else map.setView(DHAKA_CENTER, 12)
  }, [map, pickup, destination, routeGeometry])
  return null
}

export default function RideRouteMap({ pickup, destination, routeGeometry = EMPTY_ROUTE, onPickupChange, onDestinationChange }) {
  const [active, setActive] = useState('pickup')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const selected = active === 'pickup' ? pickup : destination
  const onChange = active === 'pickup' ? onPickupChange : onDestinationChange
  const center = selected && isDhakaPoint(selected.latitude, selected.longitude) ? [Number(selected.latitude), Number(selected.longitude)] : DHAKA_CENTER

  const place = async (type, latitude, longitude, preset = null) => {
    if (!isDhakaPoint(latitude, longitude)) { setError('Dorkar currently serves Dhaka only. Choose a point inside Dhaka.'); return }
    setActive(type)
    setBusy(true); setError(''); setResults([])
    const point = { latitude: Number(latitude), longitude: Number(longitude) }
    try {
      const found = preset || await reverseGeocode(point.latitude, point.longitude, 'bn,en')
      point.formattedAddress = found?.formattedAddress || `Dhaka · ${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`
      point.address = point.formattedAddress
      point.addressComponents = found?.address || {}
    } catch {
      point.formattedAddress = `Dhaka · ${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`
      point.address = point.formattedAddress
    }
    onChange(point)
    setBusy(false)
  }

  const search = async event => {
    event.preventDefault()
    if (!query.trim()) return
    setBusy(true); setError(''); setResults([])
    try {
      const matches = await searchLocations(query.trim(), 'bn,en')
      const insideDhaka = (Array.isArray(matches) ? matches : []).filter(item => isDhakaPoint(item.latitude, item.longitude))
      setResults(insideDhaka)
      if (!insideDhaka.length) setError('No Dhaka places matched. Search a local street, area, or landmark.')
    } catch (reason) { setError(reason.message || 'Location search is unavailable right now.') }
    finally { setBusy(false) }
  }

  const useCurrentLocation = () => {
    setError('')
    if (!navigator.geolocation) { setError('This browser does not provide location access.'); return }
    setBusy(true)
    navigator.geolocation.getCurrentPosition(result => {
      if (!isDhakaPoint(result.coords.latitude, result.coords.longitude)) { setBusy(false); setError('Your current location is outside Dhaka. Choose a Dhaka pickup point.'); return }
      place('pickup', result.coords.latitude, result.coords.longitude)
    }, () => { setBusy(false); setError('Could not read your location. Check browser location permission.') }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 })
  }

  const pickupPosition = pickup && isDhakaPoint(pickup.latitude, pickup.longitude) ? [Number(pickup.latitude), Number(pickup.longitude)] : null
  const destinationPosition = destination && isDhakaPoint(destination.latitude, destination.longitude) ? [Number(destination.latitude), Number(destination.longitude)] : null

  return <section className="ride-route-map-card" aria-label="Ride pickup and destination map">
    <div className="ride-route-points">
      <button type="button" className={`ride-route-point pickup${active === 'pickup' ? ' active' : ''}`} onClick={() => { setActive('pickup'); setResults([]); setError('') }} aria-pressed={active === 'pickup'}>
        <i aria-hidden="true">P</i><span><small>Pickup</small><b>{labelOf(pickup) || 'Choose pickup location'}</b></span>
      </button>
      <span className="ride-route-connector" aria-hidden="true"/>
      <button type="button" className={`ride-route-point destination${active === 'destination' ? ' active' : ''}`} onClick={() => { setActive('destination'); setResults([]); setError('') }} aria-pressed={active === 'destination'}>
        <i aria-hidden="true">D</i><span><small>Destination</small><b>{labelOf(destination) || 'Choose destination'}</b></span>
      </button>
    </div>
    <div className="ride-route-search-wrap">
      <form className="ride-route-search" onSubmit={search}>
        <label className="sr-only" htmlFor="ride-route-search-input">Search for a Dhaka location</label>
        <input id="ride-route-search-input" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${active === 'pickup' ? 'pickup' : 'destination'} in Dhaka`} />
        <button type="submit" disabled={busy || !query.trim()}>{busy ? 'Searching…' : 'Search'}</button>
        {active === 'pickup' && <button className="ride-route-current" type="button" onClick={useCurrentLocation} disabled={busy}>◎ Current location</button>}
      </form>
      {results.length > 0 && <div className="ride-route-results" role="listbox" aria-label="Dhaka location search results">{results.map((item, index) => <button type="button" key={`${item.latitude}-${item.longitude}-${index}`} onClick={() => { setQuery(''); place(active, item.latitude, item.longitude, item) }}><b>{item.placeName || item.formattedAddress}</b><span>{item.formattedAddress}</span></button>)}</div>}
    </div>
    <div className="ride-route-map">
      <MapContainer center={center} zoom={12} minZoom={10} maxBounds={DHAKA_BOUNDS} maxBoundsViscosity={1} scrollWheelZoom>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
        <MapInteractions active={active} onPlace={place}/>
        <RouteViewport pickup={pickup} destination={destination} routeGeometry={routeGeometry}/>
        {pickupPosition && <Marker position={pickupPosition} icon={pickupIcon} draggable eventHandlers={{ dragend: event => { const point = event.target.getLatLng(); place('pickup', point.lat, point.lng) } }}/>}
        {destinationPosition && <Marker position={destinationPosition} icon={destinationIcon} draggable eventHandlers={{ dragend: event => { const point = event.target.getLatLng(); place('destination', point.lat, point.lng) } }}/>}
        {routeGeometry.length > 1 && <><Polyline positions={routeGeometry} pathOptions={{ color: '#fff', weight: 9, opacity: .9 }}/><Polyline positions={routeGeometry} pathOptions={{ color: '#ef233c', weight: 5, opacity: .95 }}/></>}
      </MapContainer>
      <div className="ride-route-map-legend"><span><i className="pickup">P</i> Pickup</span><span><i className="destination">D</i> Destination</span>{routeGeometry.length>1&&<span className="route-key"><i aria-hidden="true"/>Driving route</span>}</div>
    </div>
    <p className="ride-route-map-hint">Select a point above, then search or tap and drag its pin on the map.</p>
    {error && <p className="service-booking-error" role="alert">{error}</p>}
  </section>
}
