import { readAuthSession } from '../auth/session'

const base = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const key = () => 'dorkar-outlet-' + readAuthSession()?.user?.id
export const selectedOutlet = () => sessionStorage.getItem(key()) || ''
export function selectOutlet(id) {
  if (id) sessionStorage.setItem(key(), id)
  else sessionStorage.removeItem(key())
  window.location.reload()
}
export function withOutlet(path) {
  const id = selectedOutlet()
  return id ? path + (path.includes('?') ? '&' : '?') + 'outletId=' + encodeURIComponent(id) : path
}
export async function outletRequest(path, method = 'GET', body, signal) {
  const response = await fetch(base + '/api/v1/' + path, {
    method, signal, cache: 'no-store',
    headers: { Authorization: 'Bearer ' + readAuthSession()?.accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok || result.success === false) throw new Error(result.message || 'Request failed')
  return result.data
}
