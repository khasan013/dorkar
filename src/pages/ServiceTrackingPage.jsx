import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readAuthSession } from '../auth/session'
import RoadRoutePreview from '../components/RoadRoutePreview'
import { getRoadRoute } from '../services/roadRoutingApi'
import './ServiceTrackingPage.css'

const api = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const coordinate = (latitude, longitude) => {
  const lat = Number(latitude), lng = Number(longitude)
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { latitude: lat, longitude: lng }
    : null
}
const labels = {
  REQUESTED: 'Finding a rider', CONFIRMED: 'Rider assigned', ASSIGNED: 'Rider assigned',
  IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled',
  SEARCHING_FOR_RIDER: 'Finding a rider', RIDER_ASSIGNED: 'Rider assigned',
  PICKED_UP: 'Picked up', IN_TRANSIT: 'On the way', OUT_FOR_DELIVERY: 'On the way', DELIVERED: 'Delivered',
}
const labelFor = status => labels[status] || String(status || 'Updating').replaceAll('_', ' ').toLowerCase().replace(/^\w/, letter => letter.toUpperCase())

export default function ServiceTrackingPage({ serviceType }) {
  const session = readAuthSession()
  const requestId = new URLSearchParams(window.location.search).get('id')
  const ride = serviceType === 'RIDE'
  const title = ride ? 'Ride tracking' : 'Parcel tracking'
  const [tracking, setTracking] = useState(null)
  const [loading, setLoading] = useState(Boolean(requestId))
  const [error, setError] = useState('')
  const [route, setRoute] = useState(null)
  const [routeError, setRouteError] = useState('')
  const [routeLoading, setRouteLoading] = useState(false)
  const [cancelBusy, setCancelBusy] = useState(false)
  const routeOrigin = useRef(null)

  const refresh = useCallback(async signal => {
    if (!requestId || !session?.accessToken) return null
    const response = await fetch(api + '/api/v1/orders/' + encodeURIComponent(requestId) + '/tracking', {
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + session.accessToken },
      signal,
    })
    const result = await response.json().catch(() => null)
    if (!response.ok || result?.success === false) throw new Error(result?.message || result?.detail || 'Tracking is unavailable (HTTP ' + response.status + ').')
    const next = result?.data
    if (!next || String(next.serviceType).toUpperCase() !== serviceType) throw new Error('This request is not a ' + (ride ? 'ride' : 'parcel') + ' request.')
    setTracking(next)
    setError('')
    return next
  }, [requestId, session?.accessToken, serviceType, ride])

  useEffect(() => {
    if (!requestId || !session?.accessToken) { setLoading(false); return undefined }
    let stopped = false
    let timer
    let controller
    const poll = async () => {
      controller = new AbortController()
      try {
        const next = await refresh(controller.signal)
        if (stopped) return
        setLoading(false)
        if (['COMPLETED', 'CANCELLED'].includes(String(next?.status).toUpperCase())) return
      } catch (failure) {
        if (!stopped && failure.name !== 'AbortError') {
          setLoading(false)
          setError(failure.message || 'Could not refresh tracking.')
        }
      }
      if (!stopped) timer = window.setTimeout(poll, 4000)
    }
    poll()
    return () => { stopped = true; window.clearTimeout(timer); controller?.abort() }
  }, [requestId, session?.accessToken, refresh])

  const details = tracking?.details && typeof tracking.details === 'object' ? tracking.details : {}
  const pickup = useMemo(() => coordinate(details.pickupLatitude, details.pickupLongitude), [details.pickupLatitude, details.pickupLongitude])
  const destination = useMemo(() => ride
    ? coordinate(details.dropoffLatitude, details.dropoffLongitude)
    : coordinate(details.deliveryLatitude, details.deliveryLongitude),
  [details.dropoffLatitude, details.dropoffLongitude, details.deliveryLatitude, details.deliveryLongitude, ride])
  const rider = tracking?.available ? coordinate(tracking.latitude, tracking.longitude) : null
  const assignmentStatus = String(tracking?.assignmentStatus || '').toUpperCase()
  // The tracking API exposes service-specific lifecycle state at the top level;
  // `details` is the original request payload and may not contain later updates.
  const serviceStatus = String((ride ? tracking?.rideStatus : tracking?.deliveryStatus) || details[ride ? 'rideStatus' : 'deliveryStatus'] || '').toUpperCase()
  const requestStatus = String(tracking?.status || '').toUpperCase()
  const terminal = ['COMPLETED', 'CANCELLED'].includes(requestStatus)
  const started = requestStatus === 'IN_PROGRESS' || ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(serviceStatus) || ['PICKED_UP', 'IN_TRANSIT'].includes(assignmentStatus)
  const routeTarget = started ? destination : pickup
  const steps = ride
    ? [['REQUESTED', 'Finding rider'], ['RIDER_ASSIGNED', 'Rider assigned'], ['IN_PROGRESS', 'Ride started'], ['COMPLETED', 'Completed']]
    : [['SEARCHING_FOR_RIDER', 'Finding rider'], ['RIDER_ASSIGNED', 'Rider assigned'], ['PICKED_UP', 'Picked up'], ['IN_TRANSIT', 'On the way'], ['DELIVERED', 'Delivered']]
  const activeIndex = requestStatus === 'CANCELLED' ? -1 : ride
    ? (requestStatus === 'COMPLETED' ? 3 : started ? 2 : tracking?.riderAssigned ? 1 : 0)
    : (requestStatus === 'COMPLETED' || serviceStatus === 'DELIVERED' ? 4 : serviceStatus === 'IN_TRANSIT' || serviceStatus === 'OUT_FOR_DELIVERY' ? 3 : serviceStatus === 'PICKED_UP' ? 2 : tracking?.riderAssigned ? 1 : 0)

  useEffect(() => {
    if (!pickup || !destination || terminal) return undefined
    const origin = rider || pickup
    const target = rider && routeTarget ? routeTarget : destination
    const previous = routeOrigin.current
    if (previous && previous.target === target && Math.hypot((origin.latitude - previous.latitude) * 111000, (origin.longitude - previous.longitude) * 80000) < 180) return undefined
    routeOrigin.current = { latitude: origin.latitude, longitude: origin.longitude, target }
    const controller = new AbortController()
    setRouteLoading(true)
    setRouteError('')
    getRoadRoute(origin, target, session?.accessToken, controller.signal)
      .then(value => setRoute(value))
      .catch(failure => { if (failure.name !== 'AbortError') setRouteError(failure.message || 'Road directions are unavailable.') })
      .finally(() => { if (!controller.signal.aborted) setRouteLoading(false) })
    return () => controller.abort()
  }, [pickup?.latitude, pickup?.longitude, destination?.latitude, destination?.longitude, rider?.latitude, rider?.longitude, routeTarget, terminal, session?.accessToken])

  const cancel = async () => {
    if (cancelBusy || terminal || started || !session?.accessToken || !window.confirm('Cancel this ' + (ride ? 'ride' : 'parcel') + ' request?')) return
    setCancelBusy(true)
    setError('')
    try {
      const response = await fetch(api + '/api/v1/' + (ride ? 'rides' : 'parcels') + '/' + encodeURIComponent(requestId) + '/cancel', {
        method: 'POST',
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + session.accessToken },
      })
      const result = await response.json().catch(() => null)
      if (!response.ok || result?.success === false) throw new Error(result?.message || 'Cancel failed (HTTP ' + response.status + ')')
      await refresh()
    } catch (failure) {
      setError(failure.message || 'Could not cancel this request.')
    } finally {
      setCancelBusy(false)
    }
  }

  if (!requestId) return <main className="service-tracking-page"><section className="service-tracking-state"><h1>{title}</h1><p>Open tracking from your request history to see its current status.</p><a href={ride ? '/ride/history' : '/orders/history'}>Go to history</a></section></main>
  if (loading && !tracking) return <main className="service-tracking-page"><section className="service-tracking-state"><span className="service-tracking-spinner"/><div><h1>Loading {ride ? 'ride' : 'parcel'} status</h1><p>Checking the latest update from Dorkar.</p></div></section></main>
  if (error && !tracking) return <main className="service-tracking-page"><section className="service-tracking-state is-error"><h1>Couldn’t load tracking</h1><p>{error}</p><button type="button" onClick={() => { setLoading(true); refresh().catch(failure => setError(failure.message)).finally(() => setLoading(false)) }}>Try again</button></section></main>

  const riderProfile = tracking?.rider
  return <main className="service-tracking-page">
    <header className="service-tracking-heading"><a href={ride ? '/ride/history' : '/orders/history'} aria-label="Back to history">‹</a><div><span>{ride ? 'DORKAR RIDESHARE' : 'DORKAR PARCEL'}</span><h1>{title}</h1><p>Request #{tracking?.requestId || requestId}</p></div><span className="service-tracking-live">{terminal ? 'Updated' : 'Live updates'}</span></header>
    {error && tracking && <p className="service-tracking-inline-error" role="status">Connection interrupted. Showing the last confirmed update while reconnecting.</p>}
    <section className="service-tracking-status"><span className="service-tracking-status-icon">{terminal ? (requestStatus === 'CANCELLED' ? '×' : '✓') : '↗'}</span><div><span>Current status</span><b>{labelFor(serviceStatus || requestStatus)}</b><small>{tracking?.dispatchStatus === 'FINDING_RIDER' ? 'Searching nearby available riders' : tracking?.dispatchStatus === 'WAITING_FOR_RIDER_ACCEPTANCE' ? 'Offer sent to a nearby rider' : tracking?.riderAssigned ? 'Assignment confirmed by the backend' : 'Waiting for the next backend update'}</small></div></section>
    <section className="service-tracking-card"><div className="service-tracking-card-heading"><div><h2>Live route</h2><p>{rider ? 'Route starts from the rider’s latest shared GPS location.' : 'Route uses the request pickup and destination.'}</p></div><span className={rider ? 'is-live' : ''}>{rider ? '● Rider live' : 'Waiting for rider'}</span></div>
      {pickup && destination ? <RoadRoutePreview origin={rider || pickup} destination={rider && routeTarget ? routeTarget : destination} rider={rider} positions={route?.positions || []} steps={route?.steps || []} loading={routeLoading} error={routeError} /> : <p className="service-tracking-no-map">Map route is unavailable because valid request coordinates were not supplied.</p>}
      <div className="service-tracking-locations"><p><span className="pickup-dot"/><span><small>{started ? 'Pickup' : 'Pickup'}</small><b>{ride ? (details.pickupLocation || 'Pickup location') : (details.pickupAddress || 'Pickup location')}</b></span></p><p><span className="dropoff-dot"/><span><small>Destination</small><b>{ride ? (details.dropoffLocation || 'Drop-off location') : (details.deliveryAddress || 'Delivery address')}</b></span></p></div>
    </section>
    <section className="service-tracking-card"><div className="service-tracking-card-heading"><div><h2>Request progress</h2><p>Stages advance only when the backend confirms them.</p></div></div><ol className="service-tracking-steps">{steps.map(([key, name], index) => <li key={key} className={index < activeIndex ? 'done' : index === activeIndex ? 'current' : ''}><i>{index < activeIndex ? '✓' : index + 1}</i><span>{name}</span></li>)}</ol></section>
    {tracking?.riderAssigned && <section className="service-tracking-card service-tracking-rider"><div className="service-tracking-card-heading"><div><h2>Your rider</h2><p>{rider ? 'Receiving current location updates' : 'Waiting for a fresh location update'}</p></div></div>{riderProfile ? <div className="service-tracking-rider-row">{riderProfile.profileImageUrl ? <img src={riderProfile.profileImageUrl} alt=""/> : <span className="service-tracking-avatar">{String(riderProfile.name || 'R').slice(0,1).toUpperCase()}</span>}<div><b>{riderProfile.name || 'Assigned rider'}</b><small>{tracking.available ? 'Location sharing active' : 'Location temporarily unavailable'}</small></div>{riderProfile.phone && <a href={'tel:' + encodeURIComponent(riderProfile.phone)}>Call rider</a>}</div> : <p>Assignment is confirmed; rider profile details are not available.</p>}</section>}
    <section className="service-tracking-summary"><span>{ride ? 'Estimated trip distance' : 'Estimated route distance'}</span><b>{route?.distanceKm != null ? Number(route.distanceKm).toFixed(1) + ' km' : (details.routeDistanceKm != null ? Number(details.routeDistanceKm).toFixed(1) + ' km' : 'Not available')}</b><span>{ride ? 'Route time' : 'Route time after pickup'}</span><b>{route?.durationSeconds != null ? Math.max(1, Math.ceil(route.durationSeconds / 60)) + ' min' : (details.estimatedMinutes != null ? '~' + details.estimatedMinutes + ' min' : 'Not available')}</b></section>
    {error && tracking && <button className="service-tracking-retry" type="button" onClick={() => refresh().catch(failure => setError(failure.message))}>Refresh now</button>}
    {!terminal && !started && <button className="service-tracking-cancel" type="button" onClick={cancel} disabled={cancelBusy}>{cancelBusy ? 'Cancelling…' : 'Cancel ' + (ride ? 'ride' : 'parcel')}</button>}
  </main>
}
