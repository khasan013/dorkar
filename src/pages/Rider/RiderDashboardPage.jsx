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

function WorkCard({ row, kind, busy, onAccept, onDecline, onProgress }) {
  const status = String(row.assignmentStatus || row.status || 'REQUESTED').toUpperCase()
  const assigned = Boolean(row.assignmentStatus)
  const parcel = kind === 'PARCEL'
  const ride = kind === 'RIDE'
  const title = ride ? `${row.rideType || 'Ride'} · ${row.passengers || 1} passenger${Number(row.passengers || 1) === 1 ? '' : 's'}` : parcel ? `${row.recipientName || 'Parcel recipient'} · ${row.parcelSize || 'Parcel'}` : row.restaurantName || 'Food order'
  const subtitle = ride || parcel ? row.pickupAddress : row.restaurantAddress
  const destination = ride ? row.deliveryAddress : parcel ? row.deliveryAddress : row.deliveryAddress
  const next = status === 'ACCEPTED' ? 'PICKED_UP' : status === 'PICKED_UP' ? 'IN_TRANSIT' : status === 'IN_TRANSIT' ? 'DELIVERED' : null
  const progressLabel = status === 'ACCEPTED' ? (ride ? 'Passenger picked up' : parcel ? 'Parcel collected' : 'Picked up from restaurant') : status === 'PICKED_UP' ? 'Start trip' : 'Complete delivery'

  return <article className={`rider-work-card ${assigned ? 'is-assigned' : 'is-offer'}`}>
    <div className="rider-work-top"><span className={`rider-service-mark ${kind.toLowerCase()}`}><Icon name={ride ? 'distance' : parcel ? 'parcel' : 'bag'} size={19}/></span><div className="rider-work-title"><b>{title}</b><small>{row.reference || `Request #${row.id}`} · {dateText(row.createdAt)}</small></div><span className={`rider-work-status ${assigned ? 'assigned' : ''}`}>{assigned ? status.replaceAll('_', ' ') : 'Offer'}</span></div>
    <div className="rider-work-route"><div><i className="pickup-dot"/><span><small>{ride ? 'Pickup' : parcel ? 'Collect parcel from' : 'Restaurant pickup'}</small><b>{subtitle || 'Address not provided'}</b></span></div><div><i className="destination-dot"/><span><small>{ride ? 'Drop-off' : parcel ? 'Recipient' : 'Customer delivery'}</small><b>{destination || 'Address not provided'}</b></span></div></div>
    {kind === 'FOOD' && row.items?.length > 0 && <p className="rider-work-items">{row.items.map(item => `${item.quantity || 1} × ${item.name || 'Item'}`).join(' · ')}</p>}
    <div className="rider-work-bottom"><span className="rider-work-amount">Rider earning · {money(row.estimatedRiderEarning ?? row.rideEarning ?? row.riderEarning)}</span><div className="rider-work-actions">
      {!assigned ? <><button type="button" className="rider-decline-button" disabled={busy} onClick={() => onDecline(row)}>Decline</button><button type="button" className="rider-accept-button" disabled={busy} onClick={() => onAccept(row)}>{busy ? 'Working…' : 'Accept request'}</button></> : <>{parcel && row.recipientPhone && <a className="rider-call-button" href={`tel:${row.recipientPhone}`}>Call recipient</a>}{next && <button type="button" className="rider-accept-button" disabled={busy} onClick={() => onProgress(row, next)}>{busy ? 'Updating…' : progressLabel}</button>}</>}
    </div></div>
  </article>
}

export default function RiderDashboardPage() {
  const session = readAuthSession()
  const user = session?.user || {}
  const token = session?.accessToken
  const [profile, setProfile] = useState(user)
  const partnerType = String(profile.partnerType || user.partnerType || '').toUpperCase()
  const isRideShare = partnerType === 'RIDE' || partnerType.includes('RIDE_SHARE') || partnerType.includes('RIDE-SHARE')
  const isParcelRider = partnerType === 'PARCEL_RIDER'
  const type = isRideShare ? 'RIDE' : isParcelRider ? 'PARCEL' : 'FOOD'
  const riderType = serviceName(type)
  const workLabel = isRideShare ? 'Trips' : isParcelRider ? 'Parcels' : 'Deliveries'
  const [dashboard, setDashboard] = useState(null)
  const [offers, setOffers] = useState([])
  const [orders, setOrders] = useState([])
  const [profileOpen, setProfileOpen] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const watchId = useRef(null)
  const polling = useRef(false)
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
      const [nextDashboard, nextOffers, nextOrders] = await Promise.all([
        riderApi(token, '/api/v1/rider/dashboard'),
        riderApi(token, '/api/v1/rider/requests'),
        riderApi(token, '/api/v1/rider/orders'),
      ])
      setDashboard(nextDashboard || null)
      setOffers(Array.isArray(nextOffers) ? nextOffers.filter(row => row.serviceType === type) : [])
      setOrders(Array.isArray(nextOrders) ? nextOrders.filter(row => row.serviceType === type) : [])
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
    fetch(`${apiBase}/api/v1/users/me`, { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => { const result = await response.json().catch(() => null); if (response.ok && result?.data) setProfile(result.data) })
      .catch(() => {})
    refresh()
    return () => controller.abort()
  }, [token, refresh])

  useEffect(() => {
    if (!online || !token) return undefined
    const timer = window.setInterval(() => refresh(true), 9000)
    if (!navigator.geolocation) return () => window.clearInterval(timer)
    watchId.current = navigator.geolocation.watchPosition(position => {
      riderApi(token, '/api/v1/rider/location', 'POST', { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy }).catch(() => {})
    }, () => setError('Location access stopped. Turn it on to keep receiving nearby requests.'), { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 })
    return () => { window.clearInterval(timer); if (watchId.current != null) navigator.geolocation.clearWatch(watchId.current); watchId.current = null }
  }, [online, token, refresh])

  const toggleAvailability = async () => {
    setError(''); setNotice('')
    try {
      if (!online) {
        if (!navigator.geolocation) throw new Error('This browser cannot share your location. Use the Dorkar Rider app to go online.')
        const position = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error('Allow location access before going online.')), { enableHighAccuracy: true, maximumAge: 15000, timeout: 12000 }))
        await riderApi(token, '/api/v1/rider/availability?online=true', 'PATCH')
        await riderApi(token, '/api/v1/rider/location', 'POST', { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy })
        setNotice('You are online and ready for nearby requests.')
      } else {
        await riderApi(token, '/api/v1/rider/availability?online=false', 'PATCH')
        setNotice('You are offline.')
      }
      await refresh(true)
    } catch (requestError) { setError(requestError.message || 'Could not update your availability.') }
  }

  const perform = async (row, action, status) => {
    if (busyId != null) return
    setBusyId(row.id); setError(''); setNotice('')
    try {
      if (action === 'accept') await riderApi(token, `/api/v1/rider/requests/${row.id}/accept`, 'POST')
      else if (action === 'decline') await riderApi(token, `/api/v1/rider/requests/${row.id}/decline`, 'POST')
      else await riderApi(token, `/api/v1/rider/orders/${row.id}/progress`, 'PATCH', { status })
      setNotice(action === 'accept' ? 'Request accepted. It is now in your active work.' : action === 'decline' ? 'Request declined.' : `Status updated to ${status.replaceAll('_', ' ').toLowerCase()}.`)
      await refresh(true)
    } catch (requestError) { setError(requestError.message || 'The request could not be updated.') }
    finally { setBusyId(null) }
  }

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
      <section className="rider-app-card"><span className="rider-app-icon"><Icon name={isParcelRider ? 'parcel' : 'bag'} size={23}/></span><b>{riderType} workspace</b><p>Accept nearby offers, update pickup and travel status, and complete assigned work here or in the Dorkar Rider app.</p>{appLinks.length > 0 ? <div className="rider-app-links">{appLinks.map(([label, href]) => <a key={label} href={href} target="_blank" rel="noreferrer">Get the app <Icon name="arrow" size={14}/></a>)}</div> : <small>Keep this page open while online to receive live offers.</small>}</section>
      <div className="rider-sidebar-foot"><span className={online ? 'online' : ''}/><b>{online ? 'Available for offers' : 'Currently offline'}</b><small>{serviceName(dashboard?.serviceType || type)}</small></div>
    </aside>

    <main className="rider-main">
      <header className="rider-header"><div className="rider-header-title"><button className="rider-mobile-menu" type="button" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation"><Icon name="menu"/></button><div><span className="rider-kicker">DORKAR RIDER PORTAL · {serviceName(type).toUpperCase()}</span><h1>{section === 'dashboard' ? 'Rider Dashboard' : current[1]}</h1><p>Manage your requests, active {isRideShare ? 'trips' : isParcelRider ? 'parcels' : 'deliveries'}, and work history.</p></div></div><div className="rider-header-actions"><button type="button" className={`rider-online-toggle ${online ? 'online' : ''}`} onClick={toggleAvailability} disabled={!token || loading}>{online ? 'Go offline' : 'Go online'}</button><div className="rider-account-wrap"><button type="button" className="rider-account-button" onClick={() => setProfileOpen(!profileOpen)} aria-expanded={profileOpen}><span className="rider-header-avatar">{avatar ? <img src={avatar} alt=""/> : <Icon name="profile" size={20}/>}</span><span><b>{displayName}</b><small>{riderType}</small></span><span aria-hidden="true">⌄</span></button>{profileOpen && <div className="rider-account-popover"><b>{displayName}</b><small>{profile.email || profile.phone || riderType}</small><a href="/profile">My profile</a><button type="button" onClick={signOut}>Sign out</button></div>}</div></div></header>

      {error && <div className="rider-alert error" role="alert">{error}<button type="button" onClick={() => refresh()}>Retry</button></div>}
      {notice && <div className="rider-alert success" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}

      {section === 'dashboard' && <>
        <section className="rider-live-banner"><span className={`rider-live-dot ${online ? 'online' : ''}`}/><div><b>{online ? 'You’re online' : 'You’re offline'}</b><p>{online ? 'Your location is shared for nearby ' + workLabel.toLowerCase() + ' offers.' : 'Go online to receive eligible requests near your current location.'}</p></div><button type="button" onClick={toggleAvailability} disabled={!token || loading}>{online ? 'Pause requests' : 'Start accepting'}</button></section>
        <section className="rider-metrics" aria-label="Rider performance summary">{metrics.map(metric => <article className={`rider-metric ${metric.color}`} key={metric.label}><span className="rider-metric-icon"><Icon name={metric.icon} size={22}/></span><div><small>{metric.label}</small><b>{metric.value}</b><span>{metric.note}</span></div></article>)}</section>
        <section className="rider-ops-grid">
          <article className="rider-panel rider-requests-panel"><header><div><h2>New {isRideShare ? 'ride' : isParcelRider ? 'parcel' : 'delivery'} requests</h2><p>Offers are sent one rider at a time by proximity.</p></div><span className="rider-count-chip">{offers.length} available</span></header>{loading ? <EmptyPanel icon="clock" title="Loading requests…" message="Checking for nearby offers."/> : offers.length ? <div className="rider-work-list">{offers.map(row => <WorkCard key={row.id} row={row} kind={type} busy={busyId != null} onAccept={value => perform(value, 'accept')} onDecline={value => perform(value, 'decline')}/>)}</div> : <EmptyPanel icon={isRideShare ? 'distance' : isParcelRider ? 'parcel' : 'bag'} title={online ? 'No new offers right now' : 'Go online to receive requests'} message={online ? 'We’ll show a request here when a nearby customer needs a rider.' : 'Your rider account must be online with location access to receive offers.'}/>}</article>
          <article className="rider-panel rider-active-panel"><header><div><h2>Active {workLabel}</h2><p>Update the status as each step is completed.</p></div><span className="rider-count-chip active">{activeOrders.length} in progress</span></header>{activeOrders.length ? <div className="rider-work-list">{activeOrders.map(row => <WorkCard key={row.id} row={row} kind={type} busy={busyId != null} onProgress={(value, status) => perform(value, 'progress', status)}/>)}</div> : <EmptyPanel icon="clock" title="No active work" message="Accepted requests will appear here with the next pickup or completion action."/>}</article>
        </section>
        <p className="rider-data-note">Keep this page or the Dorkar Rider app open while online. Offers expire if they aren’t accepted and are then sent to the next eligible rider.</p>
      </>}

      {section === 'deliveries' && <section className="rider-panel rider-section-panel"><header><div><h2>My {workLabel}</h2><p>Requests and completed work from the rider API.</p></div><button type="button" onClick={() => refresh()} disabled={loading}>Refresh</button></header>{loading ? <EmptyPanel icon="clock" title="Loading your work…" message="Syncing with Dorkar."/> : orders.length ? <div className="rider-work-list">{orders.map(row => <WorkCard key={row.id} row={row} kind={type} busy={busyId === row.id} onProgress={(value, status) => perform(value, 'progress', status)}/>)}</div> : <EmptyPanel icon="bag" title={`No ${workLabel.toLowerCase()} yet`} message="Accepted and completed work will appear here."/>}</section>}
      {section === 'earnings' && <section className="rider-panel rider-section-panel"><span className="rider-section-icon"><Icon name="wallet" size={25}/></span><h2>Earnings</h2><p>Rider earnings are read from the same dashboard API used by the Android app.</p><div className="rider-earnings-summary"><span>Today’s earnings</span><b>{money(dashboard?.earnings)}</b><small>{dashboard?.earningsAvailable ? 'Current rider earnings' : 'Earnings reporting has not been connected on the backend yet.'}</small></div><div className="rider-earnings-summary"><span>Completed today</span><b>{dashboard?.completedToday ?? 0}</b><small>{workLabel}</small></div></section>}
      {section === 'performance' && <section className="rider-panel rider-section-panel"><span className="rider-section-icon"><Icon name="chart" size={25}/></span><h2>Performance</h2><p>Live work metrics returned by the rider dashboard API.</p><div className="rider-performance-grid"><div><small>Completed today</small><b>{dashboard?.completedToday ?? 0}</b></div><div><small>Online time today</small><b>{metrics[3].value}</b></div><div><small>Rating</small><b>{dashboard?.rating ?? '—'}</b></div><div><small>Completed history</small><b>{completedOrders.length}</b></div></div></section>}
      <footer className="rider-footer">© {new Date().getFullYear()} Dorkar · {serviceName(type)} workspace</footer>
    </main>
  </div>
}
