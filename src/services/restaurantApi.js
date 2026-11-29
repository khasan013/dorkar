const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')

export async function getPublicRestaurants(signal, location) {
  const nearby = location?.latitude != null && location?.longitude != null
  const path = nearby
    ? `/api/v1/food/restaurants/nearby?latitude=${encodeURIComponent(location.latitude)}&longitude=${encodeURIComponent(location.longitude)}`
    : '/api/v1/food/restaurants'
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { Accept: 'application/json' },
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) {
    throw new Error(result?.message || `Restaurants could not be loaded (HTTP ${response.status})`)
  }
  const rows = result?.data ?? result
  if (!Array.isArray(rows)) return []
  return rows
}

export async function getPublicRestaurant(slug, signal) {
  const response = await fetch(`${API_BASE_URL}/api/v1/food/restaurants/${encodeURIComponent(slug)}`, {
    headers: { Accept: 'application/json' },
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) {
    throw new Error(result?.message || `Restaurant could not be loaded (HTTP ${response.status})`)
  }
  return result?.data ?? result
}
