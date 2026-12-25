import { withOutlet } from '../services/outlets'
import { useEffect, useState } from 'react'
import { readAuthSession } from '../auth/session'
import './FoodWallet.css'

const api = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const money = n => '৳' + Number(n).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

async function send(path, method = 'GET', body, signal) {
  const response = await fetch(api + '/api/v1' + (path.startsWith('/restaurant/') ? withOutlet(path) : path), {
    method, signal, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + readAuthSession()?.accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok || result.success === false) throw new Error(result.message || 'Unable to load wallet')
  return result.data
}

export default function FoodWallet({ admin = false }) {
  const path = admin ? '/admin/payments/food' : '/restaurant/partner/wallet'
  const [data, setData] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  const [requestKey, setKey] = useState(() => crypto.randomUUID())
  function refresh() {
    setData(null)
    setVersion(v => v + 1)
  }
  useEffect(() => {
    const controller = new AbortController()
    send(path, 'GET', undefined, controller.signal).then(setData).catch(error => {
      if (!controller.signal.aborted) setMessage(error.message)
    })
    return () => controller.abort()
  }, [path, version])

  async function save(endpoint, payload, method = 'POST') {
    setBusy(true)
    try {
      await send(path + endpoint, method, payload)
      setMessage(method === 'PUT' ? 'Platform fee saved.' : admin ? 'Withdrawal updated.' : 'Withdrawal requested.')
      setKey(crypto.randomUUID())
      refresh()
    } catch (error) { setMessage(error.message) }
    finally { setBusy(false) }
  }

  function submit(event) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    if (admin) return save('/fee', fields, 'PUT')
    if (window.confirm(`Request ${money(fields.amount)} to ${fields.method} · ${fields.destination}?`))
      save('/withdrawals', { ...fields, requestKey })
  }

  function decide(row, status) {
    let note = ''
    if (status === 'APPROVED' && !window.confirm(`Approve ${money(row.amount)} for ${row.name}?`)) return
    if (status !== 'APPROVED') {
      note = window.prompt(status === 'PAID' ? `Confirm you already transferred ${money(row.amount)} to ${row.destination}. Enter the transfer reference.` : 'Reason for rejection')
      if (!note?.trim()) return
    }
    save('/withdrawals/' + row.id, { status, note })
  }

  const stats = admin ? [['Platform earnings','revenue'],['Commissions','commissions'],['Platform fees','fees'],['Reserved','reserved'],['Paid out','paid'],['Unreserved balance','balance']]
    : [['Available balance','balance'],['Gross food sales','gross'],['Coupon discounts','discounts'],['Commission','commissions'],['Net earnings','net'],['Reserved','reserved'],['Paid out','paid']]
  return <div className="food-wallet">
    <header><h2>{admin ? 'Food payments' : 'Outlet wallet'}</h2><button disabled={busy} onClick={() => {setMessage(''); refresh()}}>Refresh</button></header>
    {message && <p role="status">{message}</p>}
    {!data ? !message && <p>Loading balances…</p> : <>
      <p>Completed deliveries since wallet activation · BDT{!admin && ` · Current commission ${data.commissionRate}% after discounts`}</p>
      <div className="fw-stats">{stats.map(([label,key]) => <div key={key}>{label}<strong>{money(data[key])}</strong></div>)}</div>
      <section>
        <h3>{admin ? 'Customer platform fee' : 'Request a withdrawal'}</h3>
        <p>{admin ? 'Charged once per new food order, including orders with two pickups.' : 'Pending and approved withdrawals reserve funds until paid or rejected. Never enter a PIN or password.'}</p>
        {!admin && data.canWithdraw === false ? <p>Withdrawals are managed by the brand owner or through central settlement.</p> : <form onSubmit={submit}>
          {admin ? <label>Fee per order (৳)<input name="platformFee" type="number" min="0" max="9999.99" step="0.01" defaultValue={data.platformFee} required/></label>
            : <><label>Amount (৳)<input name="amount" type="number" min="0.01" max={data.balance} step="0.01" required/></label>
              <label>Method<select name="method"><option value="BKASH">bKash</option><option value="NAGAD">Nagad</option><option value="BANK">Bank transfer</option></select></label>
              <label>Account number and bank if applicable<input name="destination" minLength="5" maxLength="120" required/></label></>}
          <button className="fw-primary" disabled={busy || (!admin && data.balance <= 0)}>{admin ? 'Save fee' : 'Request payout'}</button>
        </form>}
      </section>
      <section><h3>Withdrawals</h3>
        {admin && <p>Approval reserves funds. Send the transfer manually before marking it paid.</p>}
        {!data.withdrawals.length && <p>No withdrawals yet.</p>}
        {data.withdrawals.map(row => <article key={row.id}>
          <div><b>{row.payment_id ? `Paid by admin · DKR-P${row.payment_id}` : `Withdrawal #${row.id}`} · {row.name} · {money(row.amount)}</b><p>{row.created_at} · {row.method} · {row.destination}</p>
            {row.transfer_reference && <p>Transfer reference · {row.transfer_reference}</p>}
            {row.rejection_reason && <p>Reason · {row.rejection_reason}</p>}</div>
          <strong>{row.status}</strong>
          {admin && ['APPROVED','PENDING'].includes(row.status) && <>
            <button disabled={busy} onClick={() => decide(row,'REJECTED')}>Reject</button>
            <button className="fw-primary" disabled={busy} onClick={() => decide(row,row.status === 'PENDING' ? 'APPROVED' : 'PAID')}>{row.status === 'PENDING' ? 'Approve' : 'Mark paid'}</button>
          </>}
        </article>)}
      </section>
      <section><h3>Latest earnings</h3>
        {!data.earnings.length && <p>No completed deliveries yet.</p>}
        {data.earnings.map(row => <article key={row.order_id + '-' + row.name}><div><b>#{row.order_id} · {row.name}</b>
          <p>{money(row.gross)} food − {money(row.discount)} coupon − {money(row.commission)} commission ({row.rate_percent}%)</p></div>
          <strong>{money(row.net)} net</strong></article>)}
      </section>
    </>}
  </div>
}
