import { readAuthSession } from '../auth/session'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')

// Coordinates stay in the request payload/map state. Never expose raw lat/lng as an address.
export function locationFallback(latitude, longitude) {
  const lat = Number(latitude)
  const lon = Number(longitude)
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= 23.6 && lat <= 23.95 && lon >= 90.3 && lon <= 90.55
    ? 'Pinned location in Dhaka'
    : 'Selected location'
}

export function locationLabel(point) {
  const candidates = [point?.formattedAddress, point?.address, point?.manualAddress]
  const readable = candidates.find(value => {
    if (typeof value !== 'string' || !value.trim()) return false
    return !/^(?:dhaka\s*[·,|-]\s*)?-?\d{1,2}\.\d+\s*,\s*-?\d{1,3}\.\d+$/i.test(value.trim())
  })
  return readable || (point ? locationFallback(point.latitude, point.longitude) : '')
}

async function request(path, { token, method = 'GET', body, signal } = {}) {
  const options = {
    method,
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal,
  }
  let response
  for (let attempt = 0; attempt < 3; attempt += 1) {
    response = await fetch(`${API_BASE}${path}`, options)
    if (response.status !== 503 || attempt === 2 || signal?.aborted) break
    await new Promise(resolve => window.setTimeout(resolve, 800 * (attempt + 1)))
  }
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) throw new Error(result?.message || `Location request failed (${response.status})`)
  return result?.data
}

export function reverseGeocode(latitude, longitude, language = 'bn,en', signal) {
  const query = new URLSearchParams({ lat: String(latitude), lon: String(longitude), language })
  return request(`/api/v1/location/reverse?${query}`, { signal })
}

export function searchLocations(query, language = 'bn,en', signal) {
  const params = new URLSearchParams({ q: query, language })
  return request(`/api/v1/location/search/dhaka?${params}`, { signal })
}

export function getDeliveryLocations(signal) {
  const token = readAuthSession()?.accessToken
  return token ? request('/api/v1/users/me/locations', { token, signal }) : Promise.resolve([])
}

export function saveDeliveryLocation(location) {
  const token = readAuthSession()?.accessToken
  if (!token) return Promise.reject(new Error('Sign in to save delivery addresses.'))
  return request('/api/v1/users/me/locations', { token, method: 'POST', body: location })
}
