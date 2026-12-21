import { useEffect, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import '../ride-shareing/RideDetailsPage.css'

const api = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const labels = { REQUESTED: 'Requested', CONFIRMED: 'Confirmed', ASSIGNED: 'Rider assigned', IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled' }

export default function RideHistoryPage() {
  const token = readAuthSession()?.accessToken
  const [rides, setRides] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!token) return undefined
    const controller = new AbortController()
    fetch(`${api}/api/v1/rides`, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => {
        const result = await response.json().catch(() => null)
        if (!response.ok || result?.success === false || !Array.isArray(result?.data)) throw new Error(result?.message || 'Could not load rides.')
        setRides(result.data)
      })
      .catch(e => { if (e.name !== 'AbortError') setError(e.message) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [token, attempt])
  return <main className="ride-details-page"><header><a href="/profile" aria-label="Back to profile">←</a><h1>My Rides</h1></header>
    {!token ? <p>Sign in to view your rides.</p> : loading ? <p role="status">Loading your rides…</p> : error ? <section className="ride-details-box" role="alert"><p>{error}</p><button onClick={() => { setLoading(true); setError(''); setAttempt(n => n + 1) }}>Try again</button></section> :
      rides.length ? rides.map(ride => <section className="ride-details-box" key={ride.id}>
        <h2>Ride #{ride.id}</h2><p>{labels[ride.status] || 'Status unavailable'}</p>
        <p>{ride.details?.pickupLocation || 'Pickup unavailable'} → {ride.details?.dropoffLocation || 'Drop-off unavailable'}</p>
        <a className="ride-details-link" href={`/ride/details?id=${encodeURIComponent(ride.id)}`}>View Ride Details ›</a>
      </section>) : <p>No rides yet.</p>}
  </main>
}
