import { Fragment, useEffect, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import { adminRequest } from '../../services/adminApi'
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

function FoodOrder({ order }) {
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
      <td><span className={'admin-record-status ' + order.status.toLowerCase()}>{label(order.status)}</span></td>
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
  const [query, setQuery] = useState('')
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
          <div><h2>Food orders {data && <span>· {data.total}</span>}</h2><p>View items, pickup progress and charges for each order.</p></div>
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
        {current?.error && <div role="alert" className="admin-records-alert">{current.error}</div>}
        <div className="admin-records-table-scroll"><table className="admin-records-table">
          <thead><tr><th>Order</th><th>Restaurant</th><th>Customer</th><th>Total</th><th>Status</th><th>View</th></tr></thead>
          <tbody>
            {!current && <tr><td colSpan={6}>Loading food orders…</td></tr>}
            {data?.items.map(order => <FoodOrder key={order.id} order={order}/>)}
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
