import { useEffect, useMemo, useRef, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import RoadRoutePreview from '../../components/RoadRoutePreview'
import { readRideDraft, saveRideDraft } from './rideBookingDraft'
import './RideConfirmPage.css'

const api = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const money = value => `৳ ${Number(value || 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const options = [{ id: 'BIKE', title: 'Bike', subtitle: 'Fast & affordable', icon: '🏍️' }, { id: 'CAR', title: 'Car', subtitle: 'Comfortable · AC', icon: '🚘' }]
const loadDraft = () => readRideDraft()
const ridePayload = draft => ({ pickupLocation: draft.pickup.formattedAddress || draft.pickup.address || 'Dhaka', dropoffLocation: draft.destination.formattedAddress || draft.destination.address || 'Dhaka', pickupLatitude: Number(draft.pickup.latitude), pickupLongitude: Number(draft.pickup.longitude), dropoffLatitude: Number(draft.destination.latitude), dropoffLongitude: Number(draft.destination.longitude), rideType: 'Bike', passengers: 1, paymentMethod: 'CASH_ON_DELIVERY' })
async function refreshQuote(draft, token) {
  const response = await fetch(`${api}/api/v1/rides/estimate`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(ridePayload(draft)) })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) throw new Error(result?.message || 'Could not update the ride fare.')
  if (!result?.data?.vehicleOptions?.length) throw new Error('No ride vehicles are available on this route right now.')
  return { ...draft, quote: result.data, createdAt: Date.now() }
}

export default function RideConfirmPage() {
  const session = readAuthSession()
  const [draft, setDraft] = useState(loadDraft)
  const [paymentMethods, setPaymentMethods] = useState([])
  const [paymentMethod, setPaymentMethod] = useState(draft?.paymentMethod || 'CASH_ON_DELIVERY')
  const [rideType, setRideType] = useState(draft?.rideType || 'BIKE')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [methodsLoading, setMethodsLoading] = useState(true)
  const submitting = useRef(false)
  const selected = useMemo(() => draft?.quote?.vehicleOptions?.find(item => String(item.category || item.rideType).toUpperCase().includes(rideType)) || draft?.quote?.vehicleOptions?.find(item => String(item.rideType).toUpperCase() === rideType) || null, [draft, rideType])

  useEffect(() => {
    if (!session?.accessToken) { setMethodsLoading(false); return }
    let active = true
    fetch(`${api}/api/v1/payment/methods`, { headers: { Accept: 'application/json', Authorization: `Bearer ${session.accessToken}` } })
      .then(async response => { const result = await response.json().catch(() => null); if (!response.ok) throw new Error(result?.message || 'Could not load payment methods'); return Array.isArray(result?.data) ? result.data : [] })
      .then(methods => { if (!active) return; setPaymentMethods(methods); if (!methods.some(method => method.id === paymentMethod) && methods[0]) setPaymentMethod(methods[0].id) })
      .catch(e => { if (active) setError(e.message) })
      .finally(() => { if (active) setMethodsLoading(false) })
    return () => { active = false }
  }, [session?.accessToken])

  useEffect(() => {
    if (!draft || !session?.accessToken || Date.now() - Number(draft.createdAt || 0) < 3 * 60 * 1000) return
    let active = true
    refreshQuote(draft, session.accessToken).then(fresh => { if (active) { setDraft(fresh); saveRideDraft(fresh); setNotice('We refreshed the fare using current rider demand. Please review it.') } }).catch(e => { if (active) setError(e.message) })
    return () => { active = false }
  }, [draft?.createdAt, session?.accessToken])

  useEffect(() => { if (draft) saveRideDraft({ ...draft, rideType, paymentMethod }) }, [rideType, paymentMethod])

  if (!draft?.pickup || !draft?.destination || !draft?.quote) return <main className="ride-confirm-page"><div className="ride-confirm-empty"><h1>Your ride details expired</h1><p>Choose pickup and destination again to get a current route and fare.</p><a className="ride-confirm-primary" href="/ride/booking">Find a ride</a></div></main>

  const canConfirm = Boolean(session?.accessToken && selected && paymentMethod && !methodsLoading && paymentMethods.some(method => method.id === paymentMethod) && !busy)
  const confirmRide = async () => {
    if (!canConfirm || submitting.current) return
    submitting.current = true
    setBusy(true); setError(''); setNotice('')
    const payload = { ...ridePayload(draft), rideType: rideType === 'CAR' ? 'Car' : 'Bike', paymentMethod, quotedTotal: Number(selected.total), quotedSurgePercent: Number(selected.surgePercent || 0) }
    try {
      const response = await fetch(`${api}/api/v1/rides`, { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${session.accessToken}` }, body: JSON.stringify(payload) })
      const result = await response.json().catch(() => null)
      if (response.status === 409) {
        const fresh = await refreshQuote(draft, session.accessToken)
        setDraft(fresh); saveRideDraft(fresh); setNotice('Nearby demand changed. The fare has been updated; review it and confirm again.'); return
      }
      if (!response.ok || result?.success === false) throw new Error(result?.message || `Could not confirm your ride (${response.status})`)
      const request = result?.data
      if (!request?.id) throw new Error('The server did not return a ride request number.')
      saveRideDraft({ ...draft, rideType, paymentMethod, requestId: request.id, confirmedAmount: Number(request.amount ?? selected.total) })
      window.location.assign(`/ride/finding?id=${encodeURIComponent(request.id)}`)
    } catch (e) {
      setError(e.message || 'Ride confirmation failed. Please retry.')
      if (String(e.message).toLowerCase().includes('demand-based fare changed')) setNotice('Nearby ride demand changed. Update the fare before confirming again.')
    } finally { submitting.current = false; setBusy(false) }
  }

  const adjustment = Number(selected.demandAdjustment || 0)
  const quote = draft.quote
  const routePositions = Array.isArray(quote.routeGeometry) ? quote.routeGeometry : []
  return <main className="ride-confirm-page">
    <header className="ride-confirm-heading"><span className="eyebrow">DORKAR RIDE</span><h1>Confirm your ride</h1><p>Review the trip, choose a vehicle and payment method.</p></header>
    <nav className="ride-progress" aria-label="Ride booking progress"><span className="complete"><i>✓</i>Pick Locations</span><span className="current"><i>2</i>Confirm Ride</span><span><i>3</i>Finding Rider</span><span><i>4</i>Ride</span></nav>
    <div className="ride-confirm-layout">
      <section className="ride-confirm-left">
        <article className="ride-confirm-card ride-confirm-map-card"><header><div><h2>Your route</h2><p>{(Number(quote.distanceKm) || 0).toFixed(1)} km · approximately {Math.ceil(Number(quote.durationSeconds || 0) / 60)} min</p></div><span className="ride-area-chip">Dhaka</span></header><RoadRoutePreview origin={draft.pickup} destination={draft.destination} positions={routePositions} steps={quote.steps || []}/></article>
        <article className="ride-confirm-card ride-locations-card"><div className="ride-location-row"><i className="pickup-dot"/><div><small>Pickup</small><b>{draft.pickup.formattedAddress || draft.pickup.address || 'Pickup in Dhaka'}</b></div><a href="/ride/booking?edit=pickup" aria-label="Edit pickup location">Edit</a></div><div className="ride-location-row"><i className="destination-dot"/><div><small>Destination</small><b>{draft.destination.formattedAddress || draft.destination.address || 'Destination in Dhaka'}</b></div><a href="/ride/booking?edit=destination" aria-label="Edit destination location">Edit</a></div><footer><span><b>{(Number(quote.distanceKm) || 0).toFixed(1)} km</b><small>Road distance</small></span><span><b>≈ {Math.ceil(Number(quote.durationSeconds || 0) / 60)} min</b><small>Estimated time</small></span><span><b>Dhaka</b><small>Ride area</small></span></footer></article>
      </section>
      <section className="ride-confirm-card ride-checkout-card">
        <fieldset className="ride-select-vehicle"><legend>Select Vehicle</legend>{options.map(vehicle => { const fare = quote.vehicleOptions.find(item => String(item.category || item.rideType).toUpperCase().includes(vehicle.id)) || quote.vehicleOptions.find(item => String(item.rideType).toUpperCase() === vehicle.id); return <button key={vehicle.id} type="button" className={rideType === vehicle.id ? 'selected' : ''} onClick={() => { setRideType(vehicle.id); setError('') }} disabled={!fare} aria-pressed={rideType === vehicle.id}><span className="ride-option-icon" aria-hidden="true">{vehicle.icon}</span><span className="ride-option-title"><b>{vehicle.title}</b><small>{fare ? vehicle.subtitle : 'Unavailable on this route'}</small></span><strong>{fare ? money(fare.total) : 'Unavailable'}</strong><i>{rideType === vehicle.id ? '●' : '○'}</i></button> })}</fieldset>
        {selected && <section className="ride-fare-breakdown"><h2>Fare Breakdown</h2><div><span>Base fare</span><b>{money(selected.baseFare)}</b></div><div><span>Distance charge ({(Number(quote.distanceKm) || 0).toFixed(1)} km × {money(selected.farePerKm)}/km)</span><b>{money(selected.distanceCharge)}</b></div>{Number(selected.minimumFareAdjustment) > 0 && <div><span>Minimum fare adjustment</span><b>{money(selected.minimumFareAdjustment)}</b></div>}{Number(selected.roundingAdjustment) > 0 && <div><span>Fare rounding</span><b>{money(selected.roundingAdjustment)}</b></div>}{adjustment > 0 && <div className="demand-row"><span>Current demand adjustment ({Number(selected.surgePercent).toFixed(1)}%)</span><b>{money(adjustment)}</b></div>}<div className="ride-fare-total"><span>Total Fare</span><b>{money(selected.total)}</b></div><p className="ride-demand-explainer">{quote.rushHour ? 'Rush-hour demand is active.' : 'Fare reflects current nearby rider supply and ride requests.'} Demand adjustment varies with local demand and is capped at 10%.</p></section>}
        <fieldset className="ride-payment-methods"><legend>Payment Method</legend>{methodsLoading && <p>Loading enabled payment methods…</p>}{!methodsLoading && paymentMethods.map(method => <label className={paymentMethod === method.id ? 'selected' : ''} key={method.id}><input type="radio" name="ride-payment" value={method.id} checked={paymentMethod === method.id} onChange={() => setPaymentMethod(method.id)}/><span className="payment-method-icon" aria-hidden="true">{method.id.includes('CASH') ? '▣' : '◉'}</span><span><b>{method.label}</b><small>{method.id.includes('CASH') ? 'Pay the rider after your trip' : 'Payment handled by Dorkar'}</small></span></label>)}{!methodsLoading && paymentMethods.length === 0 && <p>No payment method is available right now.</p>}</fieldset>
        {notice && <p className="ride-confirm-notice" role="status">{notice}</p>}{error && <p className="service-booking-error" role="alert">{error}</p>}
        <button className="ride-confirm-primary" type="button" onClick={confirmRide} disabled={!canConfirm}>{busy ? 'Confirming…' : `Confirm Ride (${money(selected?.total)})`}</button>
        {!session?.accessToken && <p className="ride-confirm-auth">Please <a href="/login?returnTo=%2Fride%2Fconfirm">sign in</a> to confirm the ride.</p>}
      </section>
    </div>
  </main>
}
