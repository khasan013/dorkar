import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import { getFoodOrderTracking } from '../../services/foodTrackingApi'
import { getRoadRoute } from '../../services/roadRoutingApi'
import FoodDeliveryTrackingMap from './FoodDeliveryTrackingMap'
import './OrderTrackingPage.css'

const STEPS = [
  ['ORDER_PLACED', 'Order placed', 'createdAt'],
  ['CONFIRMED', 'Confirmed by restaurant', 'restaurantAcceptedAt'],
  ['PREPARING', 'Preparing your food', 'preparingAt'],
  ['RIDER_ASSIGNED', 'Rider assigned', 'riderAssignedAt'],
  ['PICKED_UP', 'Picked up', 'pickedUpAt'],
  ['OUT_FOR_DELIVERY', 'Out for delivery', 'outForDeliveryAt'],
  ['DELIVERED', 'Delivered', 'deliveredAt'],
]

function currentStage(data) {
  const lifecycle = String(data?.foodDeliveryStatus || data?.details?.foodDeliveryStatus || '').toUpperCase()
  const assignment = String(data?.assignmentStatus || '').toUpperCase()
  const status = String(data?.status || '').toUpperCase()
  if (status === 'CANCELLED' || lifecycle === 'CANCELLED') return -1
  if (status === 'COMPLETED' || lifecycle === 'DELIVERED') return 6
  if (lifecycle === 'OUT_FOR_DELIVERY' || assignment === 'IN_TRANSIT') return 5
  if (lifecycle === 'PICKED_UP' || assignment === 'PICKED_UP') return 4
  if (lifecycle === 'RIDER_ASSIGNED' || assignment === 'ACCEPTED' || data?.riderAssigned) return 3
  if (lifecycle === 'PREPARING' || status === 'IN_PROGRESS' || status === 'CONFIRMED') return 2
  if (status === 'REQUESTED') return 0
  return 0
}

function readableStatus(data) {
  const stage = currentStage(data)
  if (stage < 0) return 'Order cancelled'
  return STEPS[stage]?.[1] || 'Order received'
}

function formatTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('en-BD', { hour: 'numeric', minute: '2-digit' }).format(date)
}

function point(lat, lng) {
  const latitude = Number(lat), longitude = Number(lng)
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : null
}

function PinIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
}

export default function OrderTrackingPage({ orderId: routeOrderId }) {
  const session = readAuthSession()
  const orderId = routeOrderId || new URLSearchParams(window.location.search).get('id')
  const [tracking, setTracking] = useState(null)
  const [loading, setLoading] = useState(Boolean(orderId))
  const [error, setError] = useState('')
  const [route, setRoute] = useState(null)
  const [routeLoading, setRouteLoading] = useState(false)
  const [routeError, setRouteError] = useState('')
  const lastRouteRef = useRef(null)

  const refresh = useCallback(async signal => {
    if (!orderId || !session?.accessToken) return null
    const next = await getFoodOrderTracking(orderId, session.accessToken, signal)
    setTracking(next)
    setError('')
    return next
  }, [orderId, session?.accessToken])

  useEffect(() => {
    if (!orderId) return undefined
    let stopped = false
    let timer
    let controller
    const poll = async () => {
      controller = new AbortController()
      try {
        const next = await refresh(controller.signal)
        if (stopped) return
        setLoading(false)
        const status = String(next?.status || '').toUpperCase()
        if (status === 'COMPLETED' || status === 'CANCELLED') return
      } catch (failure) {
        if (!stopped && failure.name !== 'AbortError') {
          setLoading(false)
          setError(failure.message || 'Order tracking could not be loaded.')
        }
      }
      if (!stopped) timer = window.setTimeout(poll, 5000)
    }
    poll()
    return () => { stopped = true; window.clearTimeout(timer); controller?.abort() }
  }, [orderId, refresh])

  const details = tracking?.details && typeof tracking.details === 'object' ? tracking.details : {}
  const nextStop = details.pickups?.find(stop => !stop.pickedUpAt && stop.status !== 'CANCELLED')
  const pickupLat = nextStop?.latitude ?? details.restaurantLatitude
  const pickupLng = nextStop?.longitude ?? details.restaurantLongitude
  const restaurant = useMemo(() => point(pickupLat, pickupLng), [pickupLat, pickupLng])
  const customer = useMemo(() => point(details.deliveryLatitude, details.deliveryLongitude), [details.deliveryLatitude, details.deliveryLongitude])
  const rider = tracking?.available ? point(tracking.latitude, tracking.longitude) : null
  const stage = currentStage(tracking)
  const isTerminal = ['COMPLETED', 'CANCELLED'].includes(String(tracking?.status || '').toUpperCase())
  const pickedUp = stage >= 4
  const target = pickedUp ? customer : restaurant

  useEffect(() => {
    if (!tracking?.riderAssigned || !rider || !target || isTerminal) return undefined
    const targetKey = pickedUp ? 'customer' : `restaurant-${target.latitude}-${target.longitude}`
    const previous = lastRouteRef.current
    if (previous?.targetKey === targetKey) {
      const dx = (rider.latitude - previous.latitude) * 111000
      const dy = (rider.longitude - previous.longitude) * 80000
      if (Math.hypot(dx, dy) < 250) return undefined
    }
    lastRouteRef.current = { latitude: rider.latitude, longitude: rider.longitude, targetKey }
    const controller = new AbortController()
    setRouteLoading(true)
    setRouteError('')
    if (previous?.targetKey !== targetKey) setRoute(null)
    getRoadRoute(rider, target, session?.accessToken, controller.signal)
      .then(value => { setRoute(value); setRouteError('') })
      .catch(failure => { if (failure.name !== 'AbortError') setRouteError('Road directions are updating. The rider’s live location will keep refreshing.') })
      .finally(() => setRouteLoading(false))
    return () => controller.abort()
  }, [tracking?.riderAssigned, rider?.latitude, rider?.longitude, target?.latitude, target?.longitude, pickedUp, isTerminal, session?.accessToken])

  const timeline = useMemo(() => {
    const timestamps = tracking?.statusTimestamps || {}
    return STEPS.map(([key, title, timestampKey], index) => ({
      key, title,
      done: index < stage || (stage === 6 && index === 6),
      current: index === stage,
      time: formatTime(timestampKey === 'createdAt' ? tracking?.createdAt : timestamps[timestampKey] || details[timestampKey]),
    }))
  }, [tracking, details, stage])

  const deliveryMinutes = route?.durationSeconds != null ? Math.max(1, Math.ceil(Number(route.durationSeconds) / 60)) : null
  const routeDistance = route?.distanceKm != null ? Number(route.distanceKm) : null
  const items = Array.isArray(details.items) ? details.items : []

  if (!orderId) return <main className="food-track-page"><div className="food-track-empty"><span className="food-track-kicker">DORKAR FOOD</span><h1>Track an order</h1><p>Open tracking from one of your food orders to see its current progress.</p><a href="/orders/history">Go to order history</a></div></main>

  return <main className="food-track-page">
    <div className="food-track-breadcrumb"><a href="/">Home</a><span>›</span><a href="/orders/history">My Orders</a><span>›</span><b>Order #{orderId}</b></div>
    <header className="food-track-heading">
      <div className="food-track-heading-icon"><span>↗</span></div>
      <div><span className="food-track-kicker">DORKAR FOOD DELIVERY</span><h1>Track your order</h1><p>{stage >= 5 ? 'Your food is on the way. Follow your courier and get live updates.' : 'Follow your order from restaurant confirmation through delivery.'}</p></div>
      {tracking && <span className={`food-track-live-pill ${isTerminal ? 'terminal' : ''}`}><i/>{isTerminal ? readableStatus(tracking) : 'Live order updates'}</span>}
    </header>

    {loading && !tracking && <section className="food-track-state" role="status"><span className="food-track-spinner"/><div><b>Loading your order</b><p>Getting the latest restaurant and delivery updates.</p></div></section>}
    {error && !tracking && <section className="food-track-state food-track-state-error" role="alert"><div><b>We couldn’t load this order</b><p>{error}</p><button type="button" onClick={() => { setLoading(true); refresh().catch(failure => { setLoading(false); setError(failure.message) }) }}>Try again</button></div></section>}

    {tracking && <div className="food-track-grid">
      <section className="food-track-main">
        <div className="food-track-map-card">
          <div className="food-track-map-header"><div><span className="food-track-section-icon"><PinIcon/></span><div><h2>Live delivery map</h2><p>{rider ? (pickedUp ? 'Rider heading to your address' : 'Rider heading to the restaurant') : tracking.riderAssigned ? 'Waiting for the rider’s latest location' : 'Restaurant and delivery points'}</p></div></div><span className="food-track-map-legend"><i className="restaurant"/>Pickup <i className="customer"/>You {rider && <><i className="courier"/>Rider</>}</span></div>
          <FoodDeliveryTrackingMap restaurant={restaurant} customer={customer} rider={rider} positions={route?.positions || []}/>
          <div className="food-track-map-foot"><span>{tracking.available ? `Location updated ${formatTime(tracking.updatedAt) || 'just now'}` : tracking.riderAssigned ? 'Rider location is not available yet' : 'Live rider location appears after assignment'}</span>{routeDistance != null && <b>{routeDistance.toFixed(1)} km road route</b>}</div>
          {routeError && <p className="food-track-route-note" role="status">{routeError}</p>}
        </div>

        <section className="food-track-card food-track-rider-card">
          {tracking.riderAssigned && tracking.rider ? <>
            <div className="food-track-rider-avatar">{tracking.rider.profileImageUrl ? <img src={tracking.rider.profileImageUrl} alt=""/> : <span>{String(tracking.rider.name || 'R').charAt(0).toUpperCase()}</span>}<i/></div>
            <div className="food-track-rider-copy"><span className="food-track-kicker">YOUR DELIVERY COURIER</span><h2>{tracking.rider.name || 'Assigned delivery rider'}</h2><p>{tracking.available ? 'Sharing current location' : 'Location update pending'}</p></div>
            <span className="food-track-rider-note">Rider details are shared after assignment</span>
          </> : <><div className="food-track-rider-avatar placeholder"><span>⌁</span></div><div className="food-track-rider-copy"><span className="food-track-kicker">DELIVERY PARTNER</span><h2>{tracking.riderAssigned ? 'Rider assigned' : 'Your rider will appear here'}</h2><p>{tracking.riderAssigned ? 'Waiting for the first location update.' : 'A nearby food courier will be assigned after restaurant acceptance.'}</p></div></>}
        </section>

        <section className="food-track-card food-track-summary">
          <div className="food-track-card-title"><div><span className="food-track-section-icon">▤</span><h2>Order summary</h2></div><span>Order #{tracking.requestId || orderId}</span></div>
          {details.pickups?.length === 2 ? details.pickups.map((stop, i) =>
            <div key={stop.restaurantId} className="food-track-restaurant">
              <div className="food-track-restaurant-logo">{i + 1}</div>
              <div><b>{stop.restaurantName}</b><small>{tracking.status === 'CANCELLED' ? 'Cancelled' :
                stop.status === 'CANCELLED' ? 'Declined · Items and extra fee removed' :
                stop.pickedUpAt ? 'Pickup confirmed' : stop.readyAt ? 'Ready for pickup' :
                stop.acceptedAt ? 'Preparing' : 'Awaiting acceptance'}</small></div>
            </div>) : <div className="food-track-restaurant"><div className="food-track-restaurant-logo">{details.restaurantImageUrl ? <img src={details.restaurantImageUrl} alt=""/> : '🍽'}</div><div><b>{details.restaurantName || 'Restaurant'}</b><small>{details.restaurantAddress || ''}</small></div></div>}
          <div className="food-track-items">{items.map((item, index) => <div className="food-track-item" key={`${item.itemId || item.slug || item.name}-${index}`}>
            <div className="food-track-item-image">{item.imageUrl ? <img src={item.imageUrl} alt=""/> : '🍽'}</div><div><b>{item.name || 'Food item'}</b><small>{item.restaurantName && item.restaurantName + " · "}Qty {item.quantity || 1}</small></div><strong>{item.lineTotal == null ? '' : `৳ ${Number(item.lineTotal).toLocaleString('en-BD')}`}</strong>
          </div>)}</div>
          {details.platformFee != null && <div className="food-track-total"><span>Platform fee</span><b>৳ {details.platformFee}</b></div>}
          {tracking.amount != null && <div className="food-track-total"><span>Total paid on delivery</span><b>৳ {Number(tracking.amount).toLocaleString('en-BD')}</b></div>}
        </section>
      </section>

      <aside className="food-track-side">
        <section className="food-track-eta"><div className="food-track-eta-icon">◷</div><div><span>ESTIMATED DELIVERY</span><strong>{isTerminal && stage === 6 ? 'Delivered' : deliveryMinutes ? `${deliveryMinutes} min` : tracking.riderAssigned ? (routeLoading ? 'Updating…' : 'Estimate pending') : 'After pickup'}</strong><small>{deliveryMinutes ? 'Road estimate from current courier location' : tracking.riderAssigned ? 'Waiting for a route estimate' : 'We’ll update this after a rider is assigned'}</small></div></section>
        {routeDistance != null && <div className="food-track-eta-meta"><span>{routeDistance.toFixed(1)} km current route</span>{routeLoading && <span>Refreshing route…</span>}</div>}
        {error && tracking && <p className="food-track-inline-error" role="status">Connection interrupted. Showing the last order update while reconnecting.</p>}
        {String(tracking.status).toUpperCase() === 'CANCELLED' ? <section className="food-track-card food-track-cancelled"><b>Order cancelled</b><p>The order is no longer being prepared or delivered.</p></section> : <section className="food-track-card food-track-timeline"><div className="food-track-card-title"><div><span className="food-track-section-icon">✓</span><h2>Order status</h2></div></div><ol>{timeline.map((step, index) => <li key={step.key} className={`${step.done ? 'done' : ''} ${step.current ? 'current' : ''}`}><span className="food-track-step-marker">{step.done ? '✓' : index + 1}</span><div><b>{step.title}</b>{step.current && <small>{readableStatus(tracking)}</small>}</div>{step.time && <time>{step.time}</time>}</li>)}</ol></section>}
        <section className="food-track-card food-track-address"><div className="food-track-card-title"><div><span className="food-track-section-icon"><PinIcon/></span><h2>Delivery address</h2></div></div><b>{details.addressLabel || 'Deliver to address'}</b><p>{details.deliveryAddress || 'Delivery address unavailable'}</p><span className="food-track-no-edit">Placed order addresses stay fixed for this delivery.</span></section>
      </aside>
    </div>}
  </main>
}
