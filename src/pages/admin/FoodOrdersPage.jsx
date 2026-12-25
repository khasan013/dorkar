import { Fragment, useEffect, useRef, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import { adminRequest, updateAdminFoodOrder } from '../../services/adminApi'
import AdminLayout, { AdminIcon } from './AdminLayout'
import './AdminRecordsPage.css'
import './FoodOrdersPage.css'

const statuses = ['REQUESTED', 'CONFIRMED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']
const label = value => value.replaceAll('_', ' ').toLowerCase().replace(/^./, c => c.toUpperCase())
const money = value => value == null ? '—' : '৳ ' + Number(value).toLocaleString('en-BD')
const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })

function orderDetails(value) {
  if (typeof value !== 'string') return value || {}
  try { return JSON.parse(value) || {} } catch { return {} }
}

function orderActions(order, details, pickups) {
  const actions = []
  if (['COMPLETED', 'CANCELLED'].includes(order.status)) return actions
  const stage = details.foodDeliveryStatus
  const add = (action, text, restaurantId) => actions.push({ action, text, restaurantId })
  if (stage === 'OUT_FOR_DELIVERY') {
    add('DELIVERED', 'Mark delivered')
  } else if (stage === 'PICKED_UP') {
    add('IN_TRANSIT', 'Mark out for delivery')
  } else {
    const assigned = details.riderAssignedAt || stage === 'RIDER_ASSIGNED'
    if (pickups.length === 2) {
      pickups.forEach((stop, index) => {
        const name = stop.restaurantName || stop.restaurantId
        if (stop.status === 'REQUESTED') {
          add('CONFIRMED', 'Accept · ' + name, stop.restaurantId)
          if (!assigned) add('CANCELLED', index ? 'Remove second pickup · ' + name : 'Cancel entire order', stop.restaurantId)
        } else if (stop.status === 'CONFIRMED') {
          add('IN_PROGRESS', 'Mark ready · ' + name, stop.restaurantId)
        }
      })
      const next = pickups.find(stop => stop.status !== 'CANCELLED' && !stop.pickedUpAt)
      if (assigned && next?.readyAt) add('PICKED_UP', 'Confirm pickup · ' + next.restaurantName, next.restaurantId)
    } else {
      if (order.status === 'REQUESTED') add('CONFIRMED', 'Confirm order', details.restaurantId)
      if (order.status === 'CONFIRMED') add('IN_PROGRESS', 'Mark in progress', details.restaurantId)
      if (assigned) add('PICKED_UP', 'Confirm pickup', details.restaurantId)
      else if (['REQUESTED', 'CONFIRMED'].includes(order.status)) add('CANCELLED', 'Cancel order', details.restaurantId)
    }
  }
  return actions
}

function StatusControl({ order, details, pickups, onUpdated }) {
  const dialog = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const actions = orderActions(order, details, pickups)
  if (!actions.length) return ['COMPLETED', 'CANCELLED'].includes(order.status) ? null : <small>Awaiting rider</small>

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const change = actions[Number(new FormData(event.currentTarget).get('change'))]
    setBusy(true)
    setError('')
    try {
      await updateAdminFoodOrder(order.id, {
        action: change.action,
        restaurantId: change.restaurantId,
        expectedStatus: order.status,
      }, readAuthSession()?.accessToken)
      dialog.current?.close()
      onUpdated('Order #' + order.id + ' updated · ' + change.text)
    } catch (reason) {
      setError(reason.message || 'Could not update this order.')
    } finally { setBusy(false) }
  }

  return <>
    <button type="button" className="food-status-edit" onClick={() => { setError(''); dialog.current.showModal() }}>Update status</button>
    <dialog ref={dialog} className="food-status-modal" aria-label={'Update order #' + order.id} onCancel={event => { if (busy) event.preventDefault() }}>
      <form onSubmit={submit}>
        <h2>Update order #{order.id}</h2>
        <p>{details.restaurantName} · {money(order.amount)} · {label(order.status)}</p>
        <label>Next action
          <select name="change" required defaultValue="" disabled={busy}>
            <option disabled value="">Choose an action</option>
            {actions.map((change, index) => <option key={index} value={index}>{change.text}</option>)}
          </select>
        </label>
        {actions.some(change => change.action === 'CANCELLED') && <p>Cancellation is final. {pickups.length === 2 && 'Removing only the second pickup keeps the first and recalculates the total.'}</p>}
        {actions[0].action === 'DELIVERED' && <p>Confirm delivery only after handoff. This completes the order and credits restaurant earnings.</p>}
        {error && <p role="alert">{error}</p>}
        <div><button type="button" disabled={busy} onClick={() => dialog.current.close()}>Close</button>
          <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Confirm update'}</button></div>
      </form>
    </dialog>
  </>
}

function FoodOrder({ order, onUpdated }) {
  const [expanded, setExpanded] = useState(false)
  const details = orderDetails(order.details)
  const pickups = Array.isArray(details.pickups) ? details.pickups : []
  const items = Array.isArray(details.items) ? details.items : []
  const names = pickups.map(stop => stop.restaurantName || stop.restaurantId).join(' + ')
  return <Fragment>
    <tr>
      <td><b>#{order.id}</b><small>{date.format(new Date(order.createdAt))}</small></td>
      <td><b>{names || details.restaurantName || details.restaurantId || '—'}</b>
        <small>{items.reduce((n, item) => n + Number(item.quantity || 1), 0)} items</small></td>
      <td>Customer #{order.userId}<small>{details.contactPhone}</small></td>
      <td><b>{money(order.amount)}</b></td>
      <td><span className={'admin-record-status ' + order.status.toLowerCase()}>{label(order.status)}</span>
        {details.foodDeliveryStatus && <small>{label(details.foodDeliveryStatus)}</small>}
        <StatusControl order={order} details={details} pickups={pickups} onUpdated={onUpdated}/>
      </td>
      <td><button className="admin-records-reset" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Hide' : 'Details'}</button></td>
    </tr>
    {expanded && <tr><td colSpan={6}><div className="food-order-inspector">
      <div><b>Order items</b>{items.map((item, i) => <p key={i}>{item.quantity} × {item.name} · {money(item.lineTotal)} {item.restaurantName}</p>)}</div>
      <div><b>Delivery</b><p>{details.deliveryAddress || 'Address unavailable'}</p>
        {pickups.map(stop => <p key={stop.restaurantId}>{stop.restaurantName} · {stop.pickedUpAt ? 'Picked up' : label(stop.status || 'Requested')}</p>)}</div>
      <div><b>Price breakdown</b><p>Food {money(details.subtotal)} · Delivery {money(details.deliveryFee)}</p>
        <p>Platform fee {money(details.platformFee ?? 0)} · Discount {money(details.discount ?? 0)}</p>
        {details.paymentMethod && <p>{label(details.paymentMethod)}</p>}</div>
    </div></td></tr>}
  </Fragment>
}

export default function FoodOrdersPage() {
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') || '')
  const [notice, setNotice] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState(null)
  const token = readAuthSession()?.accessToken
  const params = new URLSearchParams({ page, q: query.trim() })
  if (status) params.set('status', status)
  const path = '/food/orders?' + params.toString()
  const key = path + ':' + revision
  const current = result?.key === key ? result : null
  const data = current?.data
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const data = await adminRequest(path, token, controller.signal)
        if (!controller.signal.aborted) setResult({ key, data })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, error: error.message })
      }
    }, 220)
    return () => { clearTimeout(timer); controller.abort() }
  }, [path, key, token])

  return <AdminLayout title="Food Management" description="All restaurant orders, newest first. Times are shown in Bangladesh time.">
    <div className="admin-records-page food-orders-admin">
      <section className="admin-records-panel">
        <div className="admin-records-panel-head">
          <div><h2>Food orders {data && <span>· {data.total}</span>}</h2><p>Review charges and update restaurant and delivery progress.</p></div>
          <button className="admin-records-reset" disabled={!current} onClick={() => setRevision(n => n + 1)}><AdminIcon name="refresh" size={15}/>Refresh</button>
        </div>
        <div className="admin-records-toolbar">
          <label className="admin-records-search"><AdminIcon name="search" size={17}/>
            <input aria-label="Search food orders" placeholder="Order ID, restaurant or phone" value={query} onChange={e => { setQuery(e.target.value); setPage(1) }}/>
          </label>
          <label className="admin-records-status"><select aria-label="Order status" value={status} onChange={e => { setStatus(e.target.value); setPage(1) }}>
            <option value="">All statuses</option>{statuses.map(value => <option key={value} value={value}>{label(value)}</option>)}
          </select><AdminIcon name="chevron" size={15}/></label>
          <button className="admin-records-reset" onClick={() => { setPage(1); setStatus(''); setQuery('') }}>Reset</button>
        </div>
        {notice && <p role="status" className="food-status-success">{notice}</p>}
        {current?.error && <div role="alert" className="admin-records-alert">{current.error}</div>}
        <div className="admin-records-table-scroll"><table className="admin-records-table">
          <thead><tr><th>Order</th><th>Restaurant</th><th>Customer</th><th>Total</th><th>Status</th><th>View</th></tr></thead>
          <tbody>
            {!current && <tr><td colSpan={6}>Loading food orders…</td></tr>}
            {data?.items.map(order => <FoodOrder key={order.id} order={order} onUpdated={message => { setNotice(message); setRevision(n => n + 1) }}/>)}
            {data?.total === 0 && <tr><td colSpan={6}>{query || status ? 'No matching food orders.' : 'No food orders yet.'}</td></tr>}
          </tbody>
        </table></div>
        {pages > 0 && <div className="admin-records-foot"><span>{data.total} orders</span>
          <div className="admin-records-pagination">
            <button aria-label="Previous page" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>‹</button>
            <span>Page {data.page} of {pages}</span>
            <button aria-label="Next page" disabled={data.page >= pages} onClick={() => setPage(data.page + 1)}>›</button>
          </div>
        </div>}
      </section>
    </div>
  </AdminLayout>
}
