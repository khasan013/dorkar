import { useEffect, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import dorkarLogo from '../../assets/D-Logo.png'
import './BloodPages.css'

export const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']
export const useBloodToken = () => readAuthSession()?.accessToken || ''
export const displayDate = value => {
  if (!value) return 'Time not provided'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? String(value) : new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}
export const bloodStatus = value => String(value || 'UNKNOWN').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase())

export function BloodPage({ title, description, children, back = '/blood' }) {
  return <main className="blood-page"><header className="blood-page-header"><a className="blood-back" href={back} aria-label="Back">‹</a><div><span className="blood-kicker">DORKAR BLOOD DONATION</span><h1>{title}</h1>{description && <p>{description}</p>}</div><img src={dorkarLogo} alt="Dorkar"/></header>{children}</main>
}
export function BloodCard({ children, className = '' }) { return <section className={`blood-card ${className}`}>{children}</section> }
export function BloodNotice({ kind = 'info', children }) { return <div className={`blood-notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div> }
export function BloodLoadState({ loading, error, onRetry }) {
  if (loading) return <BloodNotice>Loading blood information…</BloodNotice>
  if (error) return <BloodNotice kind="error">{error} {onRetry && <button type="button" onClick={onRetry}>Retry</button>}</BloodNotice>
  return null
}
export function useBloodLoader(load, deps = []) {
  const [value, setValue] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const refresh = async () => {
    setLoading(true); setError('')
    try { setValue(await load()) } catch (reason) { setError(reason.message || 'Could not load blood information.') }
    finally { setLoading(false) }
  }
  useEffect(() => { refresh() }, deps)
  return { value, setValue, loading, error, refresh }
}
export function BloodButton({ children, onClick, href, disabled = false, secondary = false, type = 'button' }) {
  const className = `blood-button${secondary ? ' secondary' : ''}`
  return href ? <a className={className} href={href}>{children}</a> : <button className={className} type={type} onClick={onClick} disabled={disabled}>{children}</button>
}
