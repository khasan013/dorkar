import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { MapContainer, Marker, Polyline, TileLayer, useMap, useMapEvents } from 'react-leaflet'
import { locationFallback, locationLabel, reverseGeocode, searchLocations } from '../../services/locationApi'
import 'leaflet/dist/leaflet.css'
import './RideRouteMap.css'

const DHAKA_BOUNDS = [[23.6, 90.3], [23.95, 90.55]]
const DHAKA_CENTER = [23.8103, 90.4125]
const EMPTY_ROUTE = []
const isDhakaPoint = (lat, lng) => Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && Number(lat) >= DHAKA_BOUNDS[0][0] && Number(lat) <= DHAKA_BOUNDS[1][0] && Number(lng) >= DHAKA_BOUNDS[0][1] && Number(lng) <= DHAKA_BOUNDS[1][1]
const markerIcon = type => L.divIcon({ className: `ride-route-marker-wrap ${type}`, html: `<span>${type === 'pickup' ? 'P' : 'D'}</span>`, iconSize: [34, 42], iconAnchor: [17, 39] })
const pickupIcon = markerIcon('pickup')
const destinationIcon = markerIcon('destination')
const labelOf = point => locationLabel(point)

function MapInteractions({ active, onPlace }) {
  useMapEvents({ dblclick: event => onPlace(active, event.latlng.lat, event.latlng.lng, null, true) })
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

export default function RideRouteMap({ pickup, destination, routeGeometry = EMPTY_ROUTE, onPickupChange, onDestinationChange, initialActive = 'pickup' }) {
  const [active, setActive] = useState(initialActive === 'destination' || pickup ? 'destination' : 'pickup')
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [searching, setSearching] = useState(false)
  const [retrySearch, setRetrySearch] = useState(0)
  const reverseRequests = useRef({ pickup: 0, destination: 0 })
  const autoSelectedDestination = useRef(Boolean(pickup) || initialActive === 'destination')
  const selected = active === 'pickup' ? pickup : destination
  const center = selected && isDhakaPoint(selected.latitude, selected.longitude) ? [Number(selected.latitude), Number(selected.longitude)] : DHAKA_CENTER

  const place = (type, latitude, longitude, preset = null, shouldReverseGeocode = false) => {
    if (!isDhakaPoint(latitude, longitude)) { setError('Dorkar currently serves Dhaka only. Choose a point inside Dhaka.'); return }
    setBusy(true); setError(''); setResults([])
    const point = { latitude: Number(latitude), longitude: Number(longitude) }
    const onChange = type === 'pickup' ? onPickupChange : onDestinationChange
    const requestId = ++reverseRequests.current[type]
    const found = preset
    point.formattedAddress = found?.formattedAddress || locationFallback(point.latitude, point.longitude)
    point.address = point.formattedAddress
    point.addressComponents = found?.address || {}
    onChange?.(point)
    if (type === 'pickup') {
      setActive('destination')
      autoSelectedDestination.current = true
    }
    setBusy(false)
    if (shouldReverseGeocode) {
      reverseGeocode(point.latitude, point.longitude, 'bn,en')
        .then(address => {
          if (requestId !== reverseRequests.current[type]) return
          const updateSelected = type === 'pickup' ? onPickupChange : onDestinationChange
          updateSelected?.({ ...point, ...address, latitude: point.latitude, longitude: point.longitude })
        })
        .catch(() => {})
    }
  }

  useEffect(() => {
    if (pickup && !autoSelectedDestination.current) {
      setActive('destination')
      autoSelectedDestination.current = true
    }
  }, [pickup])

  useEffect(() => {
    const term = query.trim()
    if (term.length < 3) return undefined
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setSearching(true); setError('')
      try {
        const matches = await searchLocations(term, 'bn,en', controller.signal)
        const insideDhaka = (Array.isArray(matches) ? matches : []).filter(item => isDhakaPoint(item.latitude, item.longitude))
        const normalized = term.toLocaleLowerCase()
        const ranked = insideDhaka.map((item, index) => {
          const name = String(item.placeName || '').toLocaleLowerCase()
          const address = String(item.formattedAddress || '').toLocaleLowerCase()
          const score = name === normalized ? 100 : name.startsWith(normalized) ? 80 : name.includes(normalized) ? 60 : address.includes(normalized) ? 40 : 0
          return { item, index, score }
        }).sort((a, b) => b.score - a.score || a.index - b.index).map(entry => entry.item)
        setResults(ranked)
        if (!ranked.length) setError('No Dhaka places matched. Try a nearby area, street, or landmark.')
      } catch (reason) {
        if (reason.name !== 'AbortError') setError('Dhaka place search is temporarily unavailable. You can still choose a point on the map.')
      } finally { if (!controller.signal.aborted) setSearching(false) }
    }, 1250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [query, retrySearch])

  const search = event => { event.preventDefault(); if (results.length) place(active, results[0].latitude, results[0].longitude, results[0]) }
  const chooseResult = item => { setQuery(''); setResults([]); place(active, item.latitude, item.longitude, item) }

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
        <input id="ride-route-search-input" value={query} onChange={event => { const value = event.target.value; setQuery(value); setResults([]); setError(''); if (value.trim().length < 3) setSearching(false) }} onKeyDown={event => { if (event.key === 'Enter' && results.length) { event.preventDefault(); search(event) } if (event.key === 'Escape') setResults([]) }} placeholder={`Search ${active === 'pickup' ? 'pickup' : 'destination'} in Dhaka`} autoComplete="off" aria-autocomplete="list" aria-controls="ride-route-results" />
        <span className="ride-route-search-status" aria-live="polite">{searching ? 'Searching…' : query.trim().length < 3 ? 'Type 3+ characters' : results.length ? `${results.length} places` : ''}</span>
        {active === 'pickup' && <button className="ride-route-current" type="button" onClick={useCurrentLocation} disabled={busy}>◎ Current location</button>}
      </form>
      {results.length > 0 && <div id="ride-route-results" className="ride-route-results" role="listbox" aria-label="Dhaka location search results">{results.map((item, index) => <button type="button" role="option" aria-selected="false" key={`${item.latitude}-${item.longitude}-${index}`} onClick={() => chooseResult(item)}><b>{index === 0 ? 'Best match · ' : ''}{item.placeName || item.formattedAddress}</b><span>{item.formattedAddress}</span></button>)}</div>}
    </div>
    <div className="ride-route-selection-toggle" role="group" aria-label="Choose which location to set on the map">
      <span>Set on map</span>
      <button type="button" className={active === 'pickup' ? 'active pickup' : 'pickup'} aria-pressed={active === 'pickup'} onClick={() => setActive('pickup')}><i aria-hidden="true">P</i>Pickup</button>
      <button type="button" className={active === 'destination' ? 'active destination' : 'destination'} aria-pressed={active === 'destination'} onClick={() => setActive('destination')}><i aria-hidden="true">D</i>Destination</button>
    </div>
    <div className="ride-route-map">
      <MapContainer center={center} zoom={12} minZoom={10} maxBounds={DHAKA_BOUNDS} maxBoundsViscosity={1} scrollWheelZoom doubleClickZoom={false}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"/>
        <MapInteractions active={active} onPlace={place}/>
        <RouteViewport pickup={pickup} destination={destination} routeGeometry={routeGeometry}/>
        {pickupPosition && <Marker position={pickupPosition} icon={pickupIcon} draggable={false} bubblingMouseEvents={false}/>}
        {destinationPosition && <Marker position={destinationPosition} icon={destinationIcon} draggable={false} bubblingMouseEvents={false}/>}
        {routeGeometry.length > 1 && <><Polyline positions={routeGeometry} pathOptions={{ color: '#fff', weight: 9, opacity: .9 }}/><Polyline positions={routeGeometry} pathOptions={{ color: '#ef233c', weight: 5, opacity: .95 }}/></>}
      </MapContainer>
      <div className="ride-route-map-legend"><span><i className="pickup">P</i> Pickup</span><span><i className="destination">D</i> Destination</span>{routeGeometry.length>1&&<span className="route-key"><i aria-hidden="true"/>Driving route</span>}</div>
    </div>
    <p className="ride-route-map-hint">Search for an address, or double-click the map to set the selected location. Single clicks and dragging pan the map.</p>
    {error && <div className="ride-location-search-error" role="alert"><p>{error}</p>{query.trim().length >= 3 && <button type="button" onClick={() => setRetrySearch(value => value + 1)}>Retry search</button>}</div>}
  </section>
}
