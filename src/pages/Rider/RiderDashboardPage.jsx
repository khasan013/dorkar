import { useCallback, useEffect, useRef, useState } from 'react'
import { readAuthSession, signOut } from '../../auth/session'
import dorkarLogo from '../../assets/D-Logo.png'
import './RiderDashboardPage.css'

const sections = [
  ['dashboard', 'Dashboard', '/rider/dashboard'],
  ['deliveries', 'My work', '/rider/deliveries'],
  ['earnings', 'Earnings', '/rider/earnings'],
  ['performance', 'Performance', '/rider/performance'],
]
const apiBase = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const appLinks = [['Google Play', import.meta.env.VITE_RIDER_ANDROID_URL], ['App Store', import.meta.env.VITE_RIDER_IOS_URL]].filter(([, href]) => href)
const money = value => value == null ? '—' : `৳ ${Number(value).toLocaleString('en-BD')}`
const serviceName = type => ({ RIDE: 'Ride share', FOOD: 'Food delivery', PARCEL: 'Parcel delivery' }[String(type || '').toUpperCase()] || 'Rider')
const dateText = value => value && !Number.isNaN(Date.parse(value)) ? new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '—'

async function riderApi(token, path, method = 'GET', body) {
  const response = await fetch(`${apiBase}${path}`, {
    method,
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) throw new Error(result?.message || `Rider request failed (${response.status})`)
  return result?.data
}

function Icon({ name, size = 21 }) {
  const paths = {
    grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></>,
    bag: <><path d="M5 8h14l1 12H4L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2m-6 4v2m6-2v2"/></>,
    wallet: <><rect x="3" y="5" width="18" height="15" rx="2.5"/><path d="M3 9h18m-5 5h2"/></>,
    chart: <><path d="M4 20V11m5 9V5m5 15v-7m5 7V3M2 20h20"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></>,
    distance: <><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8 16.5c2.2-4.7 5.8-5.3 8-10"/></>,
    star: <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9L12 3Z"/>,
    menu: <><path d="M4 7h16M4 12h16M4 17h16"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    profile: <><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></>,
    parcel: <><path d="m12 3 9 5v8l-9 5-9-5V8l9-5Z"/><path d="m3.5 8.2 8.5 4.7 8.5-4.7M12 13v8"/></>,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name] || paths.bag}</svg>
}

function EmptyPanel({ icon, title, message }) {
  return <div className="rider-empty"><span><Icon name={icon} size={22}/></span><b>{title}</b><p>{message}</p></div>
}

function WorkCard({ row, kind, onPickup }) {
  const [confirming, setConfirming] = useState(false)
  const next = row.pickups?.find(stop => stop.restaurantId === row.nextPickupId)
  const status = String(row.assignmentStatus || row.status || 'REQUESTED').toUpperCase()
  const assigned = Boolean(row.assignmentStatus)
  const parcel = kind === 'PARCEL'
  const ride = kind === 'RIDE'
  const title = ride ? `${row.rideType || 'Ride'}` : parcel ? `${row.recipientName || 'Parcel recipient'} · ${row.parcelSize || 'Parcel'}` : row.restaurantName || 'Food order'
  const subtitle = ride || parcel ? row.pickupAddress : row.restaurantAddress
  const destination = ride ? row.deliveryAddress : parcel ? row.deliveryAddress : row.deliveryAddress
  return <article className={`rider-work-card ${assigned ? 'is-assigned' : 'is-offer'}`}>
    <div className="rider-work-top"><span className={`rider-service-mark ${kind.toLowerCase()}`}><Icon name={ride ? 'distance' : parcel ? 'parcel' : 'bag'} size={19}/></span><div className="rider-work-title"><b>{title}</b><small>{row.reference || `Request #${row.id}`} · {dateText(row.createdAt)}</small></div><span className={`rider-work-status ${assigned ? 'assigned' : ''}`}>{assigned ? status.replaceAll('_', ' ') : 'Offer'}</span></div>
    <div className="rider-work-route"><div><i className="pickup-dot"/><span><small>{ride ? 'Pickup' : parcel ? 'Collect parcel from' : 'Restaurant pickup'}</small><b>{subtitle || 'Address not provided'}</b></span></div><div><i className="destination-dot"/><span><small>{ride ? 'Drop-off' : parcel ? 'Recipient' : 'Customer delivery'}</small><b>{destination || 'Address not provided'}</b></span></div></div>
    {row.pickups?.filter(stop => stop.status !== 'CANCELLED').map((stop, index) =>
      <p key={stop.restaurantId} className="rider-work-items">Pickup {index + 1} · {stop.restaurantName} · {stop.pickedUpAt ? 'Confirmed' : stop.readyAt ? 'Ready' : 'Preparing'}</p>)}
    {assigned && status === 'ACCEPTED' && next && <button type="button" className="rider-confirm-stop"
      disabled={confirming || !next.readyAt} onClick={async () => {
        if (!window.confirm(`Confirm you collected the food from ${next.restaurantName}?`)) return
        setConfirming(true)
        try { await onPickup(row) } finally { setConfirming(false) }
      }}>{confirming ? 'Confirming…' : next.readyAt ? `Confirm pickup · ${next.restaurantName}` : `Waiting for ${next.restaurantName}`}</button>}
    {row.extraDeliveryFee > 0 && <p className="rider-work-items">Includes {money(row.extraDeliveryFee)} extra for the second pickup</p>}
    {kind === 'FOOD' && row.items?.length > 0 && <p className="rider-work-items">{row.items.map(item => `${item.quantity || 1} × ${item.name || 'Item'}`).join(' · ')}</p>}
    {assigned && parcel && row.recipientPhone && <div className="rider-work-bottom"><span className="rider-work-amount">Recipient contact</span><span>{row.recipientPhone}</span></div>}
    <div className="rider-work-bottom"><span className="rider-work-amount">Rider earning · {money(row.estimatedRiderEarning ?? row.rideEarning ?? row.riderEarning)}</span><span className={`rider-work-status ${assigned ? 'assigned' : ''}`}>{assigned ? status.replaceAll('_', ' ') : 'History record'}</span></div>
  </article>
}

export default function RiderDashboardPage() {
  const session = readAuthSession()
  const user = session?.user || {}
  const token = session?.accessToken
  const [profile, setProfile] = useState(user)
  const partnerType = String(profile.partnerType || user.partnerType || '').toUpperCase()
  const isRideShare = partnerType === 'RIDE' || partnerType === 'PARCEL_RIDER' || partnerType.includes('RIDE_SHARE') || partnerType.includes('RIDE-SHARE')
  const isParcelRider = false
  const type = isRideShare ? 'RIDE' : isParcelRider ? 'PARCEL' : 'FOOD'
  const riderType = serviceName(type)
  const workLabel = isRideShare ? 'Trips' : isParcelRider ? 'Parcels' : 'Deliveries'
  const [dashboard, setDashboard] = useState(null)
  const [orders, setOrders] = useState([])
  const [profileOpen, setProfileOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const polling = useRef(false)
  const confirmPickup = async row => {
    try {
      const updated = await riderApi(token, `/api/v1/rider/orders/${row.id}/progress`, 'PATCH',
        { status: 'PICKED_UP', restaurantId: row.nextPickupId })
      setOrders(current => current.map(item => item.id === row.id ? updated : item))
      setError('')
    } catch (failure) { setError(failure.message) }
  }
  const pathSection = window.location.pathname.split('/')[2] || 'dashboard'
  const section = sections.some(([key]) => key === pathSection) ? pathSection : 'dashboard'
  const current = sections.find(([key]) => key === section)
  const displayName = profile.name || 'Rider account'
  const avatar = profile.avatarUrl || profile.profileImageUrl
  const accountId = profile.id ? `Account ID · ${profile.id}` : 'Rider account'
  const online = Boolean(dashboard?.online)

  const refresh = useCallback(async (quiet = false) => {
    if (!token || polling.current) return
    polling.current = true
    if (!quiet) setLoading(true)
    try {
      const [nextDashboard, nextOrders] = await Promise.all([
        riderApi(token, '/api/v1/rider/dashboard'),
        riderApi(token, '/api/v1/rider/orders'),
      ])
      setDashboard(nextDashboard || null)
      const allowedTypes = type === 'RIDE' ? ['RIDE', 'PARCEL'] : [type]
      setOrders(Array.isArray(nextOrders) ? nextOrders.filter(row => allowedTypes.includes(String(row.serviceType || '').toUpperCase())) : [])
      setError('')
    } catch (requestError) {
      setError(requestError.message || 'Could not load rider information.')
    } finally {
      polling.current = false
      setLoading(false)
    }
  }, [token, type])

  useEffect(() => {
    if (!token) return undefined
    const controller = new AbortController()
    const refreshTimer = window.setTimeout(() => refresh(), 0)
    fetch(`${apiBase}/api/v1/users/me`, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => { const result = await response.json().catch(() => null); if (response.ok && result?.data) setProfile(result.data) })
      .catch(() => {})
    return () => { window.clearTimeout(refreshTimer); controller.abort() }
  }, [token, refresh])

  useEffect(() => {
    if (!token) return undefined
    const timer = window.setInterval(() => refresh(true), 30000)
    return () => window.clearInterval(timer)
  }, [token, refresh])

  const activeOrders = orders.filter(row => ['ACCEPTED', 'PICKED_UP', 'IN_TRANSIT'].includes(String(row.assignmentStatus || row.status).toUpperCase()))
  const completedOrders = orders.filter(row => ['DELIVERED', 'COMPLETED'].includes(String(row.assignmentStatus || row.status).toUpperCase()))
  const metrics = [
    { icon: 'bag', label: `Completed ${workLabel} today`, value: dashboard?.completedToday ?? 0, note: 'Completed by you today', color: 'red' },
    { icon: 'wallet', label: 'Today’s earnings', value: money(dashboard?.earnings), note: dashboard?.earningsAvailable ? 'Updated from rider records' : 'Earnings data not connected', color: 'green' },
    { icon: 'distance', label: 'Active work', value: activeOrders.length, note: `Current ${workLabel.toLowerCase()}`, color: 'blue' },
    { icon: 'clock', label: 'Online time today', value: `${Math.floor((dashboard?.onlineSecondsToday || 0) / 3600)}h ${Math.floor(((dashboard?.onlineSecondsToday || 0) % 3600) / 60)}m`, note: 'Today · Dhaka time', color: 'purple' },
  ]

  return <div className="rider-portal">
    {mobileNavOpen && <button className="rider-scrim" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation"/>}
    <aside className={`rider-sidebar ${mobileNavOpen ? 'is-open' : ''}`}>
      <a className="rider-brand" href="/rider/dashboard"><img src={dorkarLogo} alt=""/><span>Dorkar</span></a>
      <div className="rider-sidebar-profile"><span className="rider-avatar">{avatar ? <img src={avatar} alt=""/> : <Icon name="profile" size={27}/>}</span><span className="rider-profile-copy"><b>{displayName}</b><small>{riderType}</small><em>{accountId}</em></span></div>
      <nav className="rider-nav" aria-label="Rider dashboard pages">{sections.map(([key, label, href]) => <a key={key} href={href} className={section === key ? 'active' : ''} onClick={() => setMobileNavOpen(false)}><Icon name={key === 'dashboard' ? 'grid' : key === 'deliveries' ? 'bag' : key === 'earnings' ? 'wallet' : 'chart'}/><span>{label}</span></a>)}</nav>
      <section className="rider-app-card"><span className="rider-app-icon"><Icon name={isParcelRider ? 'parcel' : 'bag'} size={23}/></span><b>{riderType} workspace</b><p>Use the Dorkar Rider Android app to manage availability, receive nearby offers, update pickup and trip status, and complete deliveries.</p>{appLinks.length > 0 && <div className="rider-app-links">{appLinks.map(([label, href]) => <a key={label} href={href} target="_blank" rel="noreferrer">Get the app <Icon name="arrow" size={14}/></a>)}</div>}</section>
      <div className="rider-sidebar-foot"><span className={online ? 'online' : ''}/><b>{online ? 'Available for offers' : 'Currently offline'}</b><small>{serviceName(dashboard?.serviceType || type)}</small></div>
    </aside>

    <main className="rider-main">
      <header className="rider-header"><div className="rider-header-title"><button className="rider-mobile-menu" type="button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Icon name="menu"/></button><div><span className="rider-kicker">DORKAR RIDER PORTAL · {serviceName(type).toUpperCase()}</span><h1>{section === 'dashboard' ? 'Rider Dashboard' : current[1]}</h1><p>View earnings, performance, and your completed {workLabel.toLowerCase()}.</p></div></div><div className="rider-header-actions"><div className="rider-account-wrap"><button type="button" className="rider-account-button" onClick={() => setProfileOpen(!profileOpen)} aria-expanded={profileOpen}><span className="rider-header-avatar">{avatar ? <img src={avatar} alt=""/> : <Icon name="profile" size={20}/>}</span><span><b>{displayName}</b><small>{riderType}</small></span><span aria-hidden="true">⌄</span></button>{profileOpen && <div className="rider-account-popover"><b>{displayName}</b><small>{profile.email || profile.phone || riderType}</small><a href="/profile">My profile</a><button type="button" onClick={signOut}>Sign out</button></div>}</div></div></header>

      {error && <div className="rider-alert error" role="alert">{error}<button type="button" onClick={() => refresh()}>Retry</button></div>}

      {section === 'dashboard' && <>
        <section className="rider-live-banner"><span className={`rider-live-dot ${online ? 'online' : ''}`}/><div><b>{online ? 'Online in the Rider app' : 'Offline in the Rider app'}</b><p>Confirm combined food pickups here. Manage availability and navigation in the Rider Android app.</p></div></section>
        <section className="rider-metrics" aria-label="Rider performance summary">{metrics.map(metric => <article className={`rider-metric ${metric.color}`} key={metric.label}><span className="rider-metric-icon"><Icon name={metric.icon} size={22}/></span><div><small>{metric.label}</small><b>{metric.value}</b><span>{metric.note}</span></div></article>)}</section>
        <section className="rider-panel rider-active-panel"><header><div><h2>Recent {workLabel}</h2><p>Your current assignments and past work.</p></div><span className="rider-count-chip active">{orders.length} records</span></header>{orders.length ? <div className="rider-work-list">{orders.slice(0, 8).map(row => <WorkCard onPickup={confirmPickup} key={row.id} row={row} kind={row.serviceType === 'PARCEL' ? 'PARCEL' : type}/>)}</div> : <EmptyPanel icon="clock" title="No work history yet" message="Your completed and assigned work will appear here when available."/>}</section>
        <p className="rider-data-note">Request acceptance, location sharing, ride progress, and delivery confirmation are available only in the Dorkar Rider Android app.</p>
      </>}

      {section === 'deliveries' && <section className="rider-panel rider-section-panel"><header><div><h2>My {workLabel}</h2><p>Assigned and completed work.</p></div><button type="button" onClick={() => refresh()} disabled={loading}>Refresh</button></header>{loading ? <EmptyPanel icon="clock" title="Loading your work…" message="Syncing with Dorkar."/> : orders.length ? <div className="rider-work-list">{orders.map(row => <WorkCard onPickup={confirmPickup} key={row.id} row={row} kind={row.serviceType === 'PARCEL' ? 'PARCEL' : type}/>)}</div> : <EmptyPanel icon="bag" title={`No ${workLabel.toLowerCase()} yet`} message="Assigned and completed work will appear here."/>}</section>}
      {section === 'earnings' && <section className="rider-panel rider-section-panel"><span className="rider-section-icon"><Icon name="wallet" size={25}/></span><h2>Earnings</h2><p>Rider earnings are read from the same dashboard API used by the Android app.</p><div className="rider-earnings-summary"><span>Today’s earnings</span><b>{money(dashboard?.earnings)}</b><small>{dashboard?.earningsAvailable ? 'Current rider earnings' : 'Earnings reporting has not been connected on the backend yet.'}</small></div><div className="rider-earnings-summary"><span>Completed today</span><b>{dashboard?.completedToday ?? 0}</b><small>{workLabel}</small></div></section>}
      {section === 'performance' && <section className="rider-panel rider-section-panel"><span className="rider-section-icon"><Icon name="chart" size={25}/></span><h2>Performance</h2><p>Live work metrics returned by the rider dashboard API.</p><div className="rider-performance-grid"><div><small>Completed today</small><b>{dashboard?.completedToday ?? 0}</b></div><div><small>Online time today</small><b>{metrics[3].value}</b></div><div><small>Rating</small><b>{dashboard?.rating ?? '—'}</b></div><div><small>Completed history</small><b>{completedOrders.length}</b></div></div></section>}
      <footer className="rider-footer">© {new Date().getFullYear()} Dorkar · {serviceName(type)} workspace</footer>
    </main>
  </div>
}
