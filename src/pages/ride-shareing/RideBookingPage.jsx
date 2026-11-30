import { useEffect, useRef, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import { locationFallback, locationLabel, reverseGeocode } from '../../services/locationApi'
import RideRouteMap from './RideRouteMap'
import { getRoadRoute } from '../../services/roadRoutingApi'
import './RideBookingPage.css'
import '../parcel/ServiceBookingFlow.css'

const api = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const address = point => locationLabel(point)
const isDhakaPoint = point => Number(point?.latitude) >= 23.6 && Number(point?.latitude) <= 23.95 && Number(point?.longitude) >= 90.3 && Number(point?.longitude) <= 90.55
const savedPickup = () => {
  try {
    const point = JSON.parse(localStorage.getItem('dorkar-selected-location') || 'null')
    return isDhakaPoint(point) ? { ...point, latitude: Number(point.latitude), longitude: Number(point.longitude), formattedAddress: point.formattedAddress || point.address || '' } : null
  } catch { return null }
}

export default function RideBookingPage() {
  const session = readAuthSession()
  const [pickup, setPickup] = useState(savedPickup)
  const pickupChosen = useRef(false)
  const [destination, setDestination] = useState(null)
  const [rideType, setRideType] = useState('Bike')
  const [passengers, setPassengers] = useState(1)
  const [quote, setQuote] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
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
      } catch {
        if (active && !pickupChosen.current) setPickup({ ...point, formattedAddress: locationFallback(point.latitude, point.longitude) })
      }
    }, () => {}, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 })
    return () => { active = false }
  }, [])
  useEffect(() => {
    if (!isDhakaPoint(pickup) || !isDhakaPoint(destination) || !session?.accessToken) { setRoadRoute(null); setRouteError(''); return undefined }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setRouteLoading(true); setRouteError('')
      try { setRoadRoute(await getRoadRoute(pickup, destination, session.accessToken, controller.signal)) }
      catch (error) { if (error.name !== 'AbortError') { setRoadRoute(null); setRouteError(error.message || 'Road directions are temporarily unavailable.') } }
      finally { if (!controller.signal.aborted) setRouteLoading(false) }
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [pickup?.latitude, pickup?.longitude, destination?.latitude, destination?.longitude, session?.accessToken])
  const selectPickup = point => { pickupChosen.current = true; setPickup(point); setQuote(null) }
  const selectedFare = quote?.vehicleOptions?.find(option => option.rideType === rideType) || quote
  const payload = () => ({ pickupLocation: address(pickup), dropoffLocation: address(destination), pickupLatitude: pickup?.latitude, pickupLongitude: pickup?.longitude, dropoffLatitude: destination?.latitude, dropoffLongitude: destination?.longitude, rideType, passengers, paymentMethod: 'CASH' })
  const request = async (path, method = 'POST') => {
    const response = await fetch(`${api}${path}`, { method, headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${session?.accessToken || ''}` }, body: JSON.stringify(payload()) })
    const result = await response.json().catch(() => null)
    if (!response.ok || result?.success === false) throw new Error(result?.message || `Ride request failed (${response.status})`)
    return result?.data
  }
  const estimate = async event => { event.preventDefault(); setError(''); setMessage(''); setQuote(null); if (!session?.accessToken) { setError('Sign in to see a fare and request a ride.'); return } if (!pickup?.latitude || !destination?.latitude) { setError('Set both map pins before estimating your fare.'); return } if (!isDhakaPoint(pickup) || !isDhakaPoint(destination)) { setError('Ride pickup and drop-off must both be within Dhaka city.'); return } setBusy(true); try { setQuote(await request('/api/v1/rides/estimate')) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  const book = async () => { if (busy || !quote) return; if (!isDhakaPoint(pickup) || !isDhakaPoint(destination)) { setError('Ride pickup and drop-off must both be within Dhaka city.'); return } setBusy(true); setError(''); try { const result = await request('/api/v1/rides'); setMessage(`Ride request #${result?.id || ''} was submitted. You can track it in Order History.`); setQuote(null) } catch (e) { setError(e.message) } finally { setBusy(false) } }
  return <section className="service-booking-page"><header className="service-booking-heading"><span className="eyebrow">DORKAR RIDE</span><h1>Where would you like to go?</h1><p>Set pickup and destination on one map, then compare available ride fares.</p></header><div className="service-booking-grid"><div><RideRouteMap pickup={pickup} destination={destination} routeGeometry={roadRoute?.positions || (quote && !quote.approximateRoute ? quote.routeGeometry : undefined)} onPickupChange={selectPickup} onDestinationChange={point => { setDestination(point); setQuote(null) }}/>{(routeLoading || routeError || roadRoute) && <section className="service-booking-card ride-directions" aria-live="polite"><b>{routeLoading ? 'Finding the road route…' : roadRoute ? `${(roadRoute.distanceMeters / 1000).toFixed(1)} km · about ${Math.ceil(roadRoute.durationSeconds / 60)} min` : 'Road directions unavailable'}</b>{routeError && <p className="service-booking-error" role="alert">{routeError}</p>}{roadRoute?.steps?.length > 0 && <ol>{roadRoute.steps.filter(step => step.instruction).slice(0, 8).map((step, index) => <li key={`${index}-${step.instruction}`}>{step.instruction}{step.distanceMeters > 0 ? ` · ${step.distanceMeters >= 1000 ? `${(step.distanceMeters / 1000).toFixed(1)} km` : `${Math.round(step.distanceMeters)} m`}` : ''}</li>)}</ol>}</section>}</div><form className="service-booking-card" onSubmit={estimate}><label><span>Passengers</span><select value={passengers} onChange={e => setPassengers(Number(e.target.value))}>{[1,2,3,4,5,6].map(n => <option key={n} value={n}>{n}</option>)}</select></label>{quote?.vehicleOptions?.length > 0 && <fieldset className="ride-vehicle-options"><legend>Choose a ride</legend><div>{quote.vehicleOptions.map(option=><button type="button" key={option.rideType} className={rideType===option.rideType?'selected':''} aria-pressed={rideType===option.rideType} onClick={()=>setRideType(option.rideType)}><span><b>{option.rideType}</b><small>{option.rideType==='Bike'?'Quick and affordable':'More room for your trip'}</small></span><strong>৳ {Number(option.total).toLocaleString('en-BD')}</strong></button>)}</div></fieldset>}<div className="service-booking-route"><div><b>Pickup</b><span>{address(pickup) || 'Choose pickup location'}</span></div><div><b>Destination</b><span>{address(destination) || 'Choose destination'}</span></div></div>{quote && <div className="service-booking-quote"><span>{quote.approximateRoute?'Estimated fare':'Selected fare'}</span><strong>৳ {Number(selectedFare?.total ?? quote.total).toLocaleString('en-BD')}</strong><small>{Number(quote.distanceKm).toFixed(1)} km · about {Math.ceil(quote.durationSeconds/60)} min · actual OSRM road route</small></div>}{error && <p className="service-booking-error" role="alert">{error}</p>}{message && <p className="service-booking-success" role="status">{message}</p>}{quote ? <div className="service-booking-actions"><button type="button" className="secondary" onClick={() => setQuote(null)} disabled={busy}>Change trip</button><button type="button" onClick={book} disabled={busy}>{busy ? 'Requesting…' : 'Confirm ' + rideType + ' · ৳ ' + Number(selectedFare?.total ?? quote.total).toLocaleString('en-BD')}</button></div> : <button type="submit" disabled={busy}>{busy ? 'Calculating fares…' : 'Compare bike and car fares'}</button>}{!session?.accessToken && <small className="service-booking-auth">You’ll need to <a href="/login?returnTo=%2Fride%2Fbooking">sign in</a> to request a ride.</small>}</form></div></section>
}
