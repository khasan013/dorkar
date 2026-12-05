const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')

export async function getFoodOrderTracking(orderId, token, signal) {
  const response = await fetch(`${API_BASE_URL}/api/v1/orders/${encodeURIComponent(orderId)}/tracking`, {
    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) {
    const error = new Error(result?.message || result?.detail || `Could not load order tracking (HTTP ${response.status})`)
    error.status = response.status
    throw error
  }
  const data = result?.data
  if (!data || String(data.serviceType).toUpperCase() !== 'FOOD') throw new Error('This tracking page is only for food orders.')
  return data
}
