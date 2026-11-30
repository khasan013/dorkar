const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')

export async function getRoadRoute(origin, destination, token, signal) {
  const response = await fetch(`${API_BASE_URL}/api/v1/maps/route`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ origin: { latitude: Number(origin.latitude), longitude: Number(origin.longitude) }, destination: { latitude: Number(destination.latitude), longitude: Number(destination.longitude) }, profile: 'driving' }),
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) throw new Error(result?.message || result?.detail || `Could not load road route (HTTP ${response.status})`)
  const route = result?.data
  const coordinates = route?.geometry?.coordinates
  if (!Array.isArray(coordinates) || coordinates.length < 2) throw new Error('The routing service returned no road geometry.')
  return { ...route, positions: coordinates.map(([longitude, latitude]) => [Number(latitude), Number(longitude)]) }
}
