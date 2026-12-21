import { useEffect, useMemo, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import { getRoadRoute } from '../../services/roadRoutingApi'
import RoadRoutePreview from '../../components/RoadRoutePreview'
import './RideDetailsPage.css'

const api = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const statuses = { REQUESTED: 'Requested', CONFIRMED: 'Confirmed', ASSIGNED: 'Rider assigned', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled' }
const friendly = value => String(value || '').toLowerCase().replaceAll('_', ' ').replace(/^./, c => c.toUpperCase())
const point = (lat, lng) => lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180 ? { latitude: Number(lat), longitude: Number(lng) } : null
const address = value => typeof value === 'string' && value.trim() && !/^[-+]?\d+(\.\d+)?\s*,\s*[-+]?\d+(\.\d+)?$/.test(value.trim()) ? value : 'Location details unavailable'

export default function RideDetailsPage() {
  const token = readAuthSession()?.accessToken
  const id = new URLSearchParams(window.location.search).get('id')
  const [ride, setRide] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [route, setRoute] = useState(null)
  const [routeError, setRouteError] = useState('')
  useEffect(() => {
    if (!id || !token) return undefined
    const controller = new AbortController()
    fetch(`${api}/api/v1/rides/${encodeURIComponent(id)}`, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => {
        const result = await response.json().catch(() => null)
        if (!response.ok || result?.success === false || !result?.data) throw new Error(result?.message || 'Ride details could not be loaded.')
        setRide(result.data)
      })
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [id, token, attempt])
  const details = ride?.details || {}
  const pickup = useMemo(() => point(details.pickupLatitude, details.pickupLongitude), [details.pickupLatitude, details.pickupLongitude])
  const dropoff = useMemo(() => point(details.dropoffLatitude, details.dropoffLongitude), [details.dropoffLatitude, details.dropoffLongitude])
  useEffect(() => {
    if (!pickup || !dropoff) return undefined
    const controller = new AbortController()
    getRoadRoute(pickup, dropoff, token, controller.signal).then(setRoute)
      .catch(e => { if (e.name !== 'AbortError') setRouteError('Road route unavailable. Showing locations only.') })
    return () => controller.abort()
  }, [pickup, dropoff, token])
  const created = ride?.createdAt ? new Date(ride.createdAt) : null
  const payment = ['CASH', 'CASH_ON_DELIVERY'].includes(String(details.paymentMethod).toUpperCase()) ? 'Cash' : friendly(details.paymentMethod)
  return <main className="ride-details-page">
    <header><a href="/ride/history" aria-label="Back to ride history">←</a><h1>Ride Details</h1></header>
    {!id || !token ? <p>Sign in and select a ride from your history.</p> : loading ? <p role="status">Loading ride details…</p> : error ? <section className="ride-details-box" role="alert"><p>{error}</p><button onClick={() => { setLoading(true); setError(''); setAttempt(n => n + 1) }}>Try again</button></section> : ride && <>
      <section className="ride-details-summary"><div><h2>Ride #{ride.id}</h2><span>{statuses[ride.status] || 'Status unavailable'}</span></div><a href={`/support?ride=${encodeURIComponent(id)}`}>Help</a></section>
      <section className="ride-details-box"><h3>Created</h3><p>{created && !Number.isNaN(created.getTime()) ? created.toLocaleString('en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }) : 'Date unavailable'}</p></section>
      <section className="ride-details-box"><h3>Route</h3>
        {pickup && dropoff ? <RoadRoutePreview origin={pickup} destination={dropoff} positions={route?.positions} error={routeError}/> : <p>Map unavailable for this ride.</p>}
        <div className="ride-details-location"><i/><div><h3>Pickup Location</h3><p>{address(details.pickupLocation)}</p></div></div>
        <div className="ride-details-location destination"><i/><div><h3>Drop-off Location</h3><p>{address(details.dropoffLocation)}</p></div></div>
      </section>
      <section className="ride-details-box"><h3>Ride Type</h3><p>{friendly(details.rideType) || 'Ride type unavailable'}</p></section>
      <section className="ride-details-box"><h3>Payment Method</h3><p>{payment || 'Payment method unavailable'}</p></section>
      <section className="ride-details-summary"><div><h3>Fare</h3><strong>{ride.amount == null ? 'Fare unavailable' : `৳ ${Number(ride.amount).toLocaleString('en-BD')}`}</strong></div></section>
    </>}
  </main>
}
