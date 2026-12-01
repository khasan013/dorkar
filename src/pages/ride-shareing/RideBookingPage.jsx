import { useEffect, useRef, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import { locationFallback, locationLabel, reverseGeocode } from '../../services/locationApi'
import { getRoadRoute } from '../../services/roadRoutingApi'
import RideRouteMap from './RideRouteMap'
import { readRideDraft, saveRideDraft } from './rideBookingDraft'
import './RideBookingPage.css'
import '../parcel/ServiceBookingFlow.css'

const api = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const isDhakaPoint = point => Number(point?.latitude) >= 23.6 && Number(point?.latitude) <= 23.95 && Number(point?.longitude) >= 90.3 && Number(point?.longitude) <= 90.55
const storedDraft = readRideDraft
const savedPickup = () => {
  const draft = storedDraft()
  if (isDhakaPoint(draft?.pickup)) return draft.pickup
  try { const point = JSON.parse(localStorage.getItem('dorkar-selected-location') || 'null'); return isDhakaPoint(point) ? { ...point, latitude: Number(point.latitude), longitude: Number(point.longitude), formattedAddress: point.formattedAddress || point.address || '' } : null } catch { return null }
}
const address = point => locationLabel(point)

export default function RideBookingPage() {
  const session = readAuthSession()
  const initialDraft = storedDraft()
  const [pickup, setPickup] = useState(savedPickup)
  const pickupChosen = useRef(Boolean(initialDraft?.pickup))
  const [destination, setDestination] = useState(isDhakaPoint(initialDraft?.destination) ? initialDraft.destination : null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [roadRoute, setRoadRoute] = useState(null)
  const [routeError, setRouteError] = useState('')
  const [routeLoading, setRouteLoading] = useState(false)

  useEffect(() => {
    if (!navigator.geolocation) return
    let active = true
    navigator.geolocation.getCurrentPosition(async result => {
      const point = { latitude: result.coords.latitude, longitude: result.coords.longitude }
      if (!active || pickupChosen.current || !isDhakaPoint(point)) return
      try {
        const place = await reverseGeocode(point.latitude, point.longitude, 'bn,en')
        if (active && !pickupChosen.current) setPickup({ ...point, formattedAddress: place?.formattedAddress || locationFallback(point.latitude, point.longitude), addressComponents: place?.address || {} })
      } catch { if (active && !pickupChosen.current) setPickup({ ...point, formattedAddress: locationFallback(point.latitude, point.longitude) }) }
    }, () => {}, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!isDhakaPoint(pickup) || !isDhakaPoint(destination) || !session?.accessToken) { setRoadRoute(null); setRouteError(''); return undefined }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setRouteLoading(true); setRouteError('')
      try { setRoadRoute(await getRoadRoute(pickup, destination, session.accessToken, controller.signal)) }
      catch (e) { if (e.name !== 'AbortError') { setRoadRoute(null); setRouteError(e.message || 'Road directions are temporarily unavailable.') } }
      finally { if (!controller.signal.aborted) setRouteLoading(false) }
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [pickup?.latitude, pickup?.longitude, destination?.latitude, destination?.longitude, session?.accessToken])

  const selectPickup = point => { pickupChosen.current = true; setPickup(point) }
  const estimateAndContinue = async event => {
    event.preventDefault(); setError('')
    if (!session?.accessToken) { setError('Sign in to find a ride.'); return }
    if (!isDhakaPoint(pickup) || !isDhakaPoint(destination)) { setError('Set pickup and destination inside Dhaka before continuing.'); return }
    setBusy(true)
    try {
      const response = await fetch(`${api}/api/v1/rides/estimate`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}` }, body: JSON.stringify({ pickupLocation: address(pickup), dropoffLocation: address(destination), pickupLatitude: pickup.latitude, pickupLongitude: pickup.longitude, dropoffLatitude: destination.latitude, dropoffLongitude: destination.longitude, rideType: 'Bike', passengers: 1, paymentMethod: 'CASH_ON_DELIVERY' }) })
      const result = await response.json().catch(() => null)
      if (!response.ok || result?.success === false) throw new Error(result?.message || `Could not find rides (${response.status})`)
      const quote = result?.data
      if (!quote?.vehicleOptions?.length) throw new Error('No ride vehicles are available for this route right now.')
      saveRideDraft({ pickup, destination, quote, rideType: 'BIKE', paymentMethod: 'CASH_ON_DELIVERY', createdAt: Date.now() })
      window.location.assign('/ride/confirm')
    } catch (e) { setError(e.message || 'Could not calculate your ride fare.') }
    finally { setBusy(false) }
  }

  return <section className="service-booking-page">
    <header className="service-booking-heading"><span className="eyebrow">DORKAR RIDE</span><h1>Where would you like to go?</h1><p>Set pickup and destination on one map, then compare available ride fares.</p></header>
    <div className="service-booking-grid">
      <div>
        <RideRouteMap pickup={pickup} destination={destination} routeGeometry={roadRoute?.positions} onPickupChange={selectPickup} onDestinationChange={setDestination} initialActive={new URLSearchParams(window.location.search).get('edit') === 'destination' ? 'destination' : 'pickup'}/>
        {(routeLoading || routeError || roadRoute) && <section className="service-booking-card ride-directions" aria-live="polite"><b>{routeLoading ? 'Finding the road route…' : roadRoute ? `${(roadRoute.distanceMeters / 1000).toFixed(1)} km · about ${Math.ceil(roadRoute.durationSeconds / 60)} min` : 'Road directions unavailable'}</b>{routeError && <p className="service-booking-error" role="alert">{routeError}</p>}{roadRoute?.steps?.length > 0 && <ol>{roadRoute.steps.slice(0, 4).map((step, index) => <li key={`${step.instruction}-${index}`}><b>{index + 1}.</b> {step.instruction} <small>{step.distanceMeters >= 1000 ? `${(step.distanceMeters / 1000).toFixed(1)} km` : `${Math.round(step.distanceMeters)} m`}</small></li>)}</ol>}</section>}
      </div>
      <form className="service-booking-card" onSubmit={estimateAndContinue}>
        <div className="service-booking-route"><div><b>Pickup</b><span>{address(pickup) || 'Choose pickup location'}</span></div><div><b>Destination</b><span>{address(destination) || 'Choose destination'}</span></div></div>
        <p className="ride-demand-note">Your fare uses the current route, open ride requests across Dhaka, and fresh rider supply near pickup.</p>
        {error && <p className="service-booking-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy || routeLoading}>{busy ? 'Checking fares…' : 'Find a Ride'}</button>
        {!session?.accessToken && <small className="service-booking-auth">You’ll need to <a href="/login?returnTo=%2Fride%2Fbooking">sign in</a> to request a ride.</small>}
      </form>
    </div>
  </section>
}
