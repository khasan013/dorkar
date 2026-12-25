import { useEffect, useState } from 'react'
import { outletRequest, selectedOutlet, selectOutlet } from '../services/outlets'
import './RestaurantEarnings.css'

function useOutlets(admin, revision = 0) {
  const [rows, setRows] = useState([])
  const [error, setError] = useState('')
  const path = admin ? 'admin/food/outlets' : 'restaurant/partner/outlets'
  useEffect(() => {
    const controller = new AbortController()
    outletRequest(path, 'GET', undefined, controller.signal).then(items => {
      setRows(items)
      setError('')
    }).catch(e => { if (!controller.signal.aborted) setError(e.message) })
    return () => controller.abort()
  }, [path, revision])
  return { rows, error, path }
}

export function BrandField() {
  const { rows, error } = useOutlets(true)
  return <label>Restaurant brand<select name="brandId" className="outlet-picker">
    <option value="">Create new brand</option>
    {rows.filter(r => r.id === r.brand_id).map(r => <option key={r.id} value={r.id}>{r.brand_name} · #{r.id}</option>)}
  </select>{error && <small>{error}</small>}<small>For an existing brand, include the branch in the display name.</small></label>
}

export function OutletTools({ admin = false }) {
  const [revision, refresh] = useState(0)
  const [message, notify] = useState('')
  const [busy, setBusy] = useState(false)
  const { rows, error, path } = useOutlets(admin, revision)
  async function save(id, action, method, body) {
    setBusy(true)
    try {
      const result = await outletRequest(path + '/' + id + '/' + action, method, body)
      notify(action === 'menu' ? result + ' new menu items copied.' : 'Outlet settings saved.')
      refresh(n => n + 1)
    } catch (e) { notify(e.message) }
    finally { setBusy(false) }
  }
  const owner = rows.some(r => r.owner)
  if (!admin && !owner && !selectedOutlet()) return error ? <p role="alert">{error}</p> : null
  return <div className="outlet-tools">
    {!admin && <label>Current outlet <select className="outlet-picker" value={selectedOutlet()} onChange={e => selectOutlet(e.target.value)}>
      <option value="">My primary outlet</option>
      {rows.filter(r => r.id !== r.brand_id).map(r => <option key={r.id} value={r.id}>{r.name} · {r.area}</option>)}
    </select></label>}
    {(admin || owner) && <details><summary>Outlets &amp; staff · {rows.length}</summary>
      {!admin && <p>Use the first outlet’s menu as the master. Copying adds missing dishes and preserves existing prices and availability.</p>}
      {rows.map(row => <article key={row.id}>
        <b>{row.brand_name} / {row.name} · {row.area} · #{row.id}</b>
        <span>{row.id === row.brand_id ? 'Brand owner' : 'Outlet manager'} · {row.manager || 'No login'}</span>
        {!row.manager && <form onSubmit={e => { e.preventDefault(); save(row.id, 'staff', 'POST', Object.fromEntries(new FormData(e.currentTarget))) }}>
          <input name="name" placeholder="Contact name" required/>
          <input name="phone" placeholder="01XXXXXXXXX" pattern="01[3-9][0-9]{8}" required/>
          <input name="password" type="password" autoComplete="new-password" minLength="8" placeholder="Temporary password" required/>
          <button disabled={busy}>Create login</button>
        </form>}
        {row.id !== row.brand_id && <>
          {row.manager && <form onSubmit={e => {
            e.preventDefault()
            const fields = new FormData(e.currentTarget)
            save(row.id, 'permissions?enabled=' + fields.has('enabled') + '&withdrawals=' + fields.has('withdrawals'), 'PUT')
          }}>
            <label><input type="checkbox" name="enabled" defaultChecked={Boolean(row.manager_enabled)}/> Manager access</label>
            <label><input type="checkbox" name="withdrawals" defaultChecked={Boolean(row.manager_withdrawals)}/> Allow withdrawals</label>
            <button disabled={busy}>Save access</button>
          </form>}
          {!admin && <button disabled={busy} onClick={() => save(row.id, 'menu', 'POST')}>Copy master menu here</button>}
        </>}
      </article>)}
    </details>}
    {(message || error) && <p role="status">{message || error}</p>}
  </div>
}
