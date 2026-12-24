const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')

function restaurantRows(result) {
  const payload = result?.data ?? result
  if (Array.isArray(payload)) return payload
  for (const key of ['restaurants', 'items', 'content', 'results']) {
    if (Array.isArray(payload?.[key])) return payload[key]
  }
  return []
}

async function fetchRestaurants(path, signal) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    headers: { Accept: 'application/json' },
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) {
    throw new Error(result?.message || `Restaurants could not be loaded (HTTP ${response.status})`)
  }
  return restaurantRows(result)
}

export async function getPublicRestaurants(signal, location) {
  const nearby = location?.latitude != null && location?.longitude != null
  if (nearby) {
    try {
      const rows = await fetchRestaurants(
        `/api/v1/food/restaurants/nearby?latitude=${encodeURIComponent(location.latitude)}&longitude=${encodeURIComponent(location.longitude)}`,
        signal,
      )
      if (rows.length) return rows
    } catch (error) {
      if (error.name === 'AbortError') throw error
      // Keep the public catalog usable when nearby routing is unavailable.
    }
  }
  return fetchRestaurants('/api/v1/food/restaurants', signal)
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

export function getPickupOptions(slug, signal) {
  return fetchRestaurants(`/api/v1/food/restaurants/${encodeURIComponent(slug)}/pickup-options`, signal)
}
