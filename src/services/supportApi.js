const base = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')

async function request(path, { token, ...options } = {}) {
  const response = await fetch(`${base}/api/v1${path}`, {
    ...options,
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) throw new Error(result?.message || `Support request failed (HTTP ${response.status}).`)
  return result?.data
}

export const sendContactMessage = body => request('/contact/messages', { method: 'POST', body: JSON.stringify(body) })
export const createSupportTicket = (body, token) => request('/support/tickets', { method: 'POST', body: JSON.stringify(body), token })
export const getMySupportTickets = (token, signal) => request('/support/tickets', { token, signal })
