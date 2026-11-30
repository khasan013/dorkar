import { useCallback, useEffect, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import AdminLayout from './AdminLayout'
import './SettingsPage.css'

const base = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const scopes = { RIDE: ['BIKE', 'CAR'], PARCEL: ['STANDARD', 'LARGE'] }
const blank = { baseFare: '0', farePerKm: '0', minimumFare: '0', waitingChargePerMinute: '0', cancellationFee: '0', active: true }

async function call(path, token, method = 'GET', body) {
  const response = await fetch(`${base}${path}`, { method, headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) throw new Error(result?.message || `Request failed (${response.status})`)
  return result?.data
}

export default function SettingsPage() {
  const session = readAuthSession()
  const [prices, setPrices] = useState({ RIDE: {}, PARCEL: {} })
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [serviceErrors, setServiceErrors] = useState({})
  const load = useCallback(async () => {
    if (!session?.accessToken) return
    setBusy(true); setError('')
    try {
      const mapped = { RIDE: {}, PARCEL: {} }
      const errors = {}
      const results = await Promise.all(['RIDE', 'PARCEL'].map(async service => {
        try { return [service, await call(`/api/v1/admin/pricing/${service}`, session.accessToken)] }
        catch (reason) { errors[service] = reason.message; return [service, []] }
      }))
      for (const [service, rows] of results) for (const row of rows || []) mapped[service][row.vehicleCategory] = Object.fromEntries(Object.keys(blank).map(key => [key, key === 'active' ? Boolean(row.active) : String(row[key] ?? 0)]))
      setPrices(mapped)
      setServiceErrors(errors)
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }, [session?.accessToken])
  useEffect(() => { load() }, [load])
  const change = (service, category, key, value) => setPrices(current => ({ ...current, [service]: { ...current[service], [category]: { ...(current[service][category] || blank), [key]: value } } }))
  const save = async (service, category) => {
    const id = `${service}-${category}`; setSaving(id); setError(''); setNotice('')
    try {
      const row = prices[service][category] || blank
      await call(`/api/v1/admin/pricing/${service}/${category}`, session.accessToken, 'PUT', { ...row, baseFare: Number(row.baseFare), farePerKm: Number(row.farePerKm), minimumFare: Number(row.minimumFare), waitingChargePerMinute: Number(row.waitingChargePerMinute), cancellationFee: Number(row.cancellationFee) })
      setNotice(`${service === 'RIDE' ? 'Ride' : 'Parcel'} ${category.toLowerCase()} pricing saved.`)
    } catch (e) { setError(e.message) } finally { setSaving('') }
  }
  return <AdminLayout title="Service pricing" description="Set server-side ride and parcel fares. Each booking stores a snapshot of the active rate.">
    <section className="admin-pricing-page">
    <div className="admin-pricing-toolbar"><span>Fare settings are managed centrally for all customers.</span><button type="button" onClick={load} disabled={busy}>{busy ? 'Loading…' : 'Refresh'}</button></div>
    {error && <p className="admin-pricing-alert error" role="alert">{error}</p>}{notice && <p className="admin-pricing-alert success" role="status">{notice}</p>}
    {busy ? <div className="admin-pricing-empty">Loading pricing…</div> : <div className="admin-pricing-services">{Object.entries(scopes).map(([service, categories]) => <article className="admin-pricing-panel" key={service}><div className="admin-pricing-panel-title"><span>{service === 'RIDE' ? 'Ride fares' : 'Parcel fares'}</span><small>Bangladesh taka · BDT</small></div>{serviceErrors[service] && <p className="admin-pricing-alert error" role="status">{serviceErrors[service]}</p>}{categories.map(category => {
      const row = prices[service][category] || blank; const id = `${service}-${category}`
      return <fieldset className="admin-pricing-row" key={category} disabled={Boolean(serviceErrors[service])}><legend>{category === 'BIKE' ? 'Bike' : category === 'CAR' ? 'Car' : category === 'LARGE' ? 'Large parcel' : 'Standard parcel'}</legend><div className="admin-pricing-fields">{[['baseFare','Base fare'],['farePerKm','Per road km'],['minimumFare','Minimum fare'],['waitingChargePerMinute','Wait / min'],['cancellationFee','Cancel fee']].map(([key,label]) => <label key={key}><span>{label} (৳)</span><input type="number" min="0" step="1" value={row[key]} onChange={event => change(service,category,key,event.target.value)}/></label>)}</div><div className="admin-pricing-actions"><label className="admin-pricing-active"><input type="checkbox" checked={row.active} onChange={event => change(service,category,'active',event.target.checked)}/> Available to customers</label><button type="button" onClick={() => save(service,category)} disabled={saving === id || Boolean(serviceErrors[service])}>{saving === id ? 'Saving…' : 'Save rate'}</button></div></fieldset>
    })}</article>)}</div>}
    <p className="admin-pricing-footnote">Fare estimates use OSRM road distance and duration. A request keeps the rate snapshot used when it was placed.</p>
    </section>
  </AdminLayout>
}
