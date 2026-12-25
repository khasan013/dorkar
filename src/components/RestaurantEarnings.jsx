import { useEffect, useState } from 'react'
import { outletRequest } from '../services/outlets'
import './RestaurantEarnings.css'

const money = n => '৳' + Number(n).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const total = (rows, field) => rows.reduce((sum, row) => sum + Math.round(Number(row[field]) * 100), 0) / 100
const methods = ['BANK', 'BKASH', 'NAGAD', 'CASH']
const adminPath = 'admin/payments/food'
const dateText = date => date.toISOString().slice(0, 10)
function period(value) {
  const date = new Date(Date.now() + 6 * 3600000)
  const today = dateText(date)
  if (value === 'Today') return [today, today]
  if (value === 'Yesterday') {
    date.setUTCDate(date.getUTCDate() - 1)
    return [dateText(date), dateText(date)]
  }
  if (value === 'This week') date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7)
  else if (value === 'This month') date.setUTCDate(1)
  else return ['', '']
  return [dateText(date), today]
}

function exportRows(rows) {
  const keys = ['brand_name','id','name','area','orders','gross','discount','commission','net','lifetime','paid','reserved','balance']
  const cell = value => {
    const text = String(value ?? '')
    const prefix = typeof value === 'string' && /^[\s]*[=+@-]/.test(text) ? "'" : ''
    return '"' + prefix + text.replaceAll('"', '""') + '"'
  }
  const csv = [keys.join(','), ...rows.map(row => keys.map(k => cell(row[k])).join(','))].join('\r\n')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
  link.download = 'restaurant-earnings.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href),1000)
}

function receipt(row, outlet) {
  const popup = window.open('', '_blank')
  if (!popup) return
  const id = row.payment_id ? 'DKR-P' + row.payment_id : 'DKR-W' + row.id
  popup.document.title = id
  const header = popup.document.createElement('h1')
  header.textContent = 'Dorkar · ' + id
  popup.document.body.append(header)
  for (const line of [outlet.brand_name + ' / ' + outlet.name + ' · #' + outlet.id, 'Outlet payment ' + money(row.amount),
    row.resolved_at, row.method, 'Reference ' + row.reference_code, row.memo, 'Recorded by admin #' + row.resolved_by]) {
    if (!line) continue
    const p = popup.document.createElement('p')
    p.textContent = line
    popup.document.body.append(p)
  }
  popup.print()
}

function allocate(rows, amount) {
  let remaining = Math.round(Number(amount) * 100)
  const result = []
  for (const r of rows) {
    const share = Math.max(0,Math.min(remaining,Math.round(r.balance*100)))
    remaining -= share
    if (share) result.push({ id:r.id, name:r.name, amount:share/100 })
  }
  return result
}

function Settlement({ rows, central, admin, save, busy }) {
  const row = rows[0]
  const available = total(rows,'balance')
  const id = central ? row.brand_id : row.id
  const [amount,setAmount] = useState('')
  const [requestKey] = useState(() => crypto.randomUUID())
  const account = central ? row.brand_account : row.payout_account
  const method = central ? row.brand_method : row.payout_method
  const enabled = row.settlement_mode !== (central ? 'OUTLET' : 'BRAND')
  const allocation = allocate(rows, amount)
  function submit(e) {
    e.preventDefault()
    if (!admin || !amount) return
    const fields = Object.fromEntries(new FormData(e.currentTarget))

    if (!window.confirm('Record the completed transfer of ' + money(amount) + ' to ' + fields.destination + '? This deducts the amounts shown from the wallets.')) return
    save(adminPath + '/direct','POST',{ ...fields, requestKey, shares:Object.fromEntries(allocation.map(r => [r.id,r.amount])), brandId:row.brand_id, outletId:central ? null : row.id })
  }
  return <details className="settlement">
    <summary>{central ? 'Brand' : 'Outlet'} {admin ? 'payment' : 'payout account'} · {money(available)} available</summary>
    {admin && central && <label>Payment scope <select disabled={busy} value={row.settlement_mode}
      onChange={e => save(adminPath + '/brands/' + id + '?mode=' + e.target.value,'PUT')}>
      <option value="BOTH">Brand and outlet</option><option value="BRAND">Brand only</option><option value="OUTLET">Outlet only</option>
    </select></label>}
    {!enabled ? <p>This payment scope is disabled.</p> : <form onSubmit={submit}>
      <label>Method<select name="method" defaultValue={method || 'BANK'}>{methods.map(m => <option key={m}>{m}</option>)}</select></label>
      <label>Account or cash recipient<input name="destination" required maxLength="120" defaultValue={account || ''}/></label>
      <button type="button" disabled={busy} onClick={e => {
        e.preventDefault()
        const form = e.currentTarget.form
        if (form.elements.destination.reportValidity()) save((admin ? adminPath : 'restaurant/partner') + '/accounts/' + id + '?central=' + central,'PUT',
          { method:form.elements.method.value, destination:form.elements.destination.value })
      }}>Save account</button>
      {admin && available > 0 && <>
        <p>Transfer funds manually first. A partial brand payment covers outlets in ID order.</p>
        <label>Amount (৳)<input type="number" name="amount" value={amount} onChange={e => setAmount(e.target.value)} min="0.01" max={available} step="0.01" required/></label>
        <label>Transaction ID or cash voucher<input name="reference" maxLength="100" required/></label>
        <label>Note<input name="memo" maxLength="240"/></label>
        <p>{allocation.map(r => r.name + ' #' + r.id + ' · ' + money(r.amount)).join(' / ')}</p>
        <button className="fw-primary" disabled={busy || !allocation.length}>Record payment</button>
      </>}
    </form>}
  </details>
}

export default function RestaurantEarnings({ admin = false }) {
  const [range, changeRange] = useState(['',''])
  const [query, search] = useState('')
  const [id, select] = useState(null)
  const [version, reload] = useState(0)
  const [response, setResponse] = useState(null)
  const [notice, notify] = useState('')
  const [busy, setBusy] = useState(false)
  const args = new URLSearchParams()
  if (range[0]) args.set('from',range[0])
  if (range[1]) args.set('to',range[1])
  if (id) args.set('outlet',id)
  const path = (admin ? adminPath : 'restaurant/partner') + '/earnings?' + args
  const key = path + ':' + version
  const current = response?.key === key ? response : null
  useEffect(() => {
    const controller = new AbortController()
    outletRequest(path,'GET',undefined,controller.signal).then(data => setResponse({key,data})).catch(e => {
      if (!controller.signal.aborted) setResponse({key,error:e.message})
    })
    return () => controller.abort()
  },[key,path])

  async function save(target, method, fields) {
    setBusy(true)
    try {
      const result = await outletRequest(target,method,fields)
      notify(result.receipt ? 'Payment saved · ' + result.receipt : 'Settings saved')
      reload(v => v + 1)
    } catch (e) { notify(e.message) }
    finally { setBusy(false) }
  }
  const all = current?.data?.outlets || []
  const matches = all.filter(r => [r.brand_name,r.name,r.area,r.slug].join(' ').toLowerCase().includes(query.toLowerCase()))
  const brands = [...new Set(matches.map(r => r.brand_id))]
  const owner = admin || all.some(r => r.id === r.brand_id)
  const selected = all.find(r => r.id === id)
  return <div className="food-wallet earnings">
    <header><h2>{admin ? 'Settlement overview' : 'Earnings by outlet'}</h2>
      <button onClick={() => reload(v => v+1)}>Refresh</button>
      <button disabled={!matches.length} onClick={() => exportRows(matches)}>Export CSV</button>
    </header>
    <div className="earning-filters">
      <input type="search" placeholder="Brand, outlet or area" value={query} onChange={e => search(e.target.value)}/>
      <select aria-label="Report period" value="" onChange={e => changeRange(period(e.target.value))}><option disabled value="">Date presets</option>
        {['All time','Today','Yesterday','This week','This month'].map(v => <option key={v}>{v}</option>)}</select>
      <label>From <input type="date" value={range[0]} max={range[1]} onChange={e => changeRange([e.target.value,range[1]])}/></label>
      <label>To <input type="date" value={range[1]} min={range[0]} onChange={e => changeRange([range[0],e.target.value])}/></label>
    </div>
    <p>Dates filter completed sales in Bangladesh time. Paid, reserved and available amounts always reflect the full wallet.</p>
    {notice && <p role="status">{notice}</p>}
    {!current ? <p>Loading earnings…</p> : current.error ? <p role="alert">{current.error}</p> : <>
      <div className="fw-stats">{[['Net sales','net'],['Commission','commission'],['Paid','paid'],['Reserved','reserved'],['Available','balance']].map(([title,k]) =>
        <div key={k}>{title}<strong>{money(total(matches,k))}</strong></div>)}</div>
      {!brands.length && <p>No matching outlets.</p>}
      {brands.map(brand => {
        const rows = all.filter(r => r.brand_id === brand)
        return <section key={brand}>
          <h3>{rows[0].brand_name} · {rows.length} {rows.length === 1 ? 'outlet' : 'outlets'}</h3>
          <p>Net sales {money(total(rows,'net'))} · Paid {money(total(rows,'paid'))} · Available {money(total(rows,'balance'))}</p>
          {owner && <Settlement rows={rows} central admin={admin} save={save} busy={busy}/>}
          {rows.filter(row => matches.includes(row)).map(row => <article key={row.id}>
            <div><b>{row.name} · {row.area} · #{row.id}</b>
              <p>{row.orders} orders · Gross {money(row.gross)} · Coupons {money(row.discount)} · Commission {money(row.commission)} · Net {money(row.net)}</p>
              <p>{row.lifetime <= 0 ? 'No earnings' : row.paid <= 0 ? 'Unpaid' : row.paid < row.lifetime ? 'Partially paid' : 'Paid'} · Paid {money(row.paid)} · Reserved {money(row.reserved)} · Available {money(row.balance)}</p>
              {owner && <Settlement rows={[row]} admin={admin} save={save} busy={busy}/>}
            </div>
            <button onClick={() => select(id === row.id ? null : row.id)}>{id === row.id ? 'Hide history' : 'View history'}</button>
            {selected === row && <div className="outlet-history">
              <b>Payment and withdrawal history</b>
              {!current.data.payments.length && <p>No records yet.</p>}
              {current.data.payments.map(w => <div key={w.id}><p>{w.payment_id ? 'Paid by admin · DKR-P'+w.payment_id : 'Withdrawal #'+w.id} · {w.status} · {money(w.amount)} · {w.method} · {w.resolved_at || w.created_at} · {w.reference_code || w.rejection_reason} {w.resolved_by && ' · Admin #'+w.resolved_by}</p>
                {w.status === 'PAID' && <button onClick={() => receipt(w,row)}>Print / save PDF</button>}</div>)}
              <b>Orders for selected period</b>
              {current.data.orders.map(o => <p key={o.order_id}>#{o.order_id} · {o.updated_at} · {money(o.gross)} − {money(o.discount)} coupon − {money(o.commission)} ({o.rate_percent}%) = {money(o.net)}</p>)}
            </div>}
          </article>)}
        </section>
      })}
    </>}
  </div>
}
