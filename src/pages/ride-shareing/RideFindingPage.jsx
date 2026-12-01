import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import RoadRoutePreview from '../../components/RoadRoutePreview'
import { getRoadRoute } from '../../services/roadRoutingApi'
import { locationLabel } from '../../services/locationApi'
import { readRideDraft, saveRideDraft } from './rideBookingDraft'
import './RideConfirmPage.css'

const api = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const money = value => `৳ ${Number(value || 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export default function RideFindingPage() {
  const session = readAuthSession()
  const id = new URLSearchParams(window.location.search).get('id')
  const [draft, setDraft] = useState(readRideDraft)
  const [record, setRecord] = useState(null)
  const [tracking, setTracking] = useState(null)
  const [route, setRoute] = useState(null)
  const [routeError, setRouteError] = useState('')
  const [error, setError] = useState('')
  const [cancelBusy, setCancelBusy] = useState(false)
  const routeOrigin = useRef(null)

  const refresh = useCallback(async signal => {
    if (!id || !session?.accessToken) return
    const headers = { Accept: 'application/json', Authorization: `Bearer ${session.accessToken}` }
    const [rideResponse, trackingResponse] = await Promise.all([
      fetch(`${api}/api/v1/rides/${encodeURIComponent(id)}`, { headers, signal }),
      fetch(`${api}/api/v1/orders/${encodeURIComponent(id)}/tracking`, { headers, signal }),
    ])
    const [rideJson, trackingJson] = await Promise.all([rideResponse.json().catch(() => null), trackingResponse.json().catch(() => null)])
    if (!rideResponse.ok || !trackingResponse.ok || rideJson?.success === false || trackingJson?.success === false) throw new Error(rideJson?.message || trackingJson?.message || 'Could not refresh ride status.')
    if (rideJson?.data) setRecord(rideJson.data)
    if (trackingJson?.data) setTracking(trackingJson.data)
  }, [id, session?.accessToken])

  useEffect(() => {
    if (!id) { setError('Ride request number is missing.'); return undefined }
    const controller = new AbortController()
    let timer
    let active = true
    const tick = async () => {
      try { await refresh(controller.signal); if (active) setError('') }
      catch (e) { if (active && e.name !== 'AbortError') setError(e.message || 'Could not refresh rider search.') }
      if (active && !controller.signal.aborted) timer = window.setTimeout(tick, 3500)
    }
    tick()
    return () => { active = false; controller.abort(); window.clearTimeout(timer) }
  }, [id, refresh])

  const details = tracking?.details || record?.details || {}
  const pickup = draft?.pickup || { latitude: Number(details.pickupLatitude), longitude: Number(details.pickupLongitude), formattedAddress: details.pickupLocation }
  const destination = draft?.destination || { latitude: Number(details.dropoffLatitude), longitude: Number(details.dropoffLongitude), formattedAddress: details.dropoffLocation }
  const status = String(tracking?.status || record?.status || 'REQUESTED').toUpperCase()
  const assignmentStatus = String(tracking?.assignmentStatus || '').toUpperCase()
  const accepted = Boolean(tracking?.riderAssigned)
  const available = Boolean(tracking?.available && Number.isFinite(Number(tracking?.latitude)) && Number.isFinite(Number(tracking?.longitude)))
  const rider = available ? { latitude: Number(tracking.latitude), longitude: Number(tracking.longitude) } : null
  const target = useMemo(() => status === 'IN_PROGRESS' || status === 'ON_TRIP' || status === 'PICKED_UP' || assignmentStatus === 'PICKED_UP' || assignmentStatus === 'IN_TRANSIT' ? destination : pickup, [status, assignmentStatus, destination?.latitude, destination?.longitude, pickup?.latitude, pickup?.longitude])

  useEffect(() => {
    if (!rider || !target?.latitude || !target?.longitude || !session?.accessToken) return undefined
    const moved = routeOrigin.current ? Math.hypot((rider.latitude - routeOrigin.current.latitude) * 111000, (rider.longitude - routeOrigin.current.longitude) * 85000) : Infinity
    const key = `${target.latitude.toFixed(5)},${target.longitude.toFixed(5)}`
    const sameTarget = routeOrigin.current?.key === key
    if (sameTarget && moved < 350 && (route || Date.now() - routeOrigin.current.attemptedAt < 15000)) return undefined
    const controller = new AbortController()
    routeOrigin.current = { latitude: rider.latitude, longitude: rider.longitude, key, attemptedAt: Date.now() }
    setRouteError('')
    getRoadRoute(rider, target, session.accessToken, controller.signal).then(value => { setRoute(value); setRouteError('') }).catch(e => { if (e.name !== 'AbortError') { setRoute(null); setRouteError(e.message || 'Rider route is unavailable.') } })
    return () => controller.abort()
  }, [rider?.latitude, rider?.longitude, target?.latitude, target?.longitude, session?.accessToken, route])

  const cancel = async () => {
    if (!id || cancelBusy) return
    if (status === 'IN_PROGRESS' || status === 'COMPLETED' || status === 'CANCELLED') { setError('This ride can no longer be cancelled.'); return }
    setCancelBusy(true); setError('')
    try {
      const response = await fetch(`${api}/api/v1/rides/${encodeURIComponent(id)}/cancel`, { method: 'POST', headers: { Accept: 'application/json', Authorization: `Bearer ${session?.accessToken || ''}` } })
      const result = await response.json().catch(() => null)
      if (!response.ok || result?.success === false) throw new Error(result?.message || 'Could not cancel this ride.')
      setRecord(result?.data || record); setTracking(current => ({ ...current, status: 'CANCELLED' })); setDraft(current => { if (current) saveRideDraft({ ...current, status: 'CANCELLED' }); return current })
    } catch (e) { setError(e.message || 'Could not cancel this ride.') }
    finally { setCancelBusy(false) }
  }

  const rideOptions = draft?.quote?.vehicleOptions || []
  const fare = rideOptions.find(item => String(item.category || item.rideType).toUpperCase().includes(String(draft?.rideType || 'BIKE').toUpperCase())) || rideOptions[0]
  const cancellable = !['IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(status)
  const routePositions = route?.positions || draft?.quote?.routeGeometry || []
  return <main className="ride-confirm-page ride-finding-page">
    <header className="ride-confirm-heading"><span className="eyebrow">DORKAR RIDE · #{id || '—'}</span><h1>{status === 'CANCELLED' ? 'Ride cancelled' : status === 'COMPLETED' ? 'Ride completed' : accepted ? 'Your rider is on the way' : 'Finding a nearby rider'}</h1><p>{accepted ? 'The rider accepted your request. Their latest location appears on the map.' : 'We are offering your request to nearby riders. You will see the rider after they accept.'}</p></header>
    <nav className="ride-progress" aria-label="Ride progress"><span className="complete"><i>✓</i>Pick Locations</span><span className="complete"><i>✓</i>Confirm Ride</span><span className={accepted ? 'complete' : 'current'}><i>{accepted ? '✓' : '3'}</i>Finding Rider</span><span className={status === 'IN_PROGRESS' || status === 'COMPLETED' ? 'complete' : ''}><i>{status === 'IN_PROGRESS' || status === 'COMPLETED' ? '✓' : '4'}</i>Ride</span></nav>
    <div className="ride-finding-layout"><section className="ride-confirm-card ride-finding-map"><RoadRoutePreview origin={pickup} destination={destination} rider={rider} positions={routePositions} steps={route?.steps || []} loading={accepted && !route && !routeError} error={accepted ? routeError : ''}/>{accepted && <div className="ride-rider-live"><i/> Rider location {available ? `updated ${tracking?.updatedAt || 'just now'}` : 'is connecting'}</div>}</section><section className="ride-confirm-card ride-search-card"><div className={`ride-search-indicator ${accepted ? 'accepted' : ''}`} aria-hidden="true"><span>{accepted ? '✓' : 'D'}</span></div><h2>{accepted ? 'Rider accepted your trip' : status === 'CANCELLED' ? 'This request was cancelled' : status === 'COMPLETED' ? 'Thanks for riding with Dorkar' : 'Matching you with a rider'}</h2><p>{accepted ? 'Keep your phone available. Your rider is heading to the pickup point.' : status === 'CANCELLED' ? 'Your request has been cancelled.' : 'We are checking riders near your pickup. This page updates automatically.'}</p>{error && <p className="service-booking-error" role="alert">{error}</p>}<div className="ride-search-summary"><div><span>Pickup</span><b>{locationLabel(pickup) || details.pickupLocation || 'Dhaka'}</b></div><div><span>Destination</span><b>{locationLabel(destination) || details.dropoffLocation || 'Dhaka'}</b></div><div><span>{draft?.rideType === 'CAR' ? 'Car' : 'Bike'} · {draft?.paymentMethod === 'CASH_ON_DELIVERY' ? 'Cash to rider' : draft?.paymentMethod}</span><b>{money(record?.amount ?? draft?.confirmedAmount ?? fare?.total)}</b></div></div>{cancellable && <button className="ride-cancel-button" type="button" disabled={cancelBusy} onClick={cancel}>{cancelBusy ? 'Cancelling…' : 'Cancel ride'}</button>}{status === 'CANCELLED' && <a href="/ride/booking" className="ride-confirm-primary">Find another ride</a>}</section></div>
  </main>
}
