import { readAuthSession } from '../auth/session'

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
const DHAKA_AREAS = [
  ['Airport', 23.8435, 90.3979], ['Uttara', 23.8759, 90.3795], ['Mirpur', 23.8041, 90.3661],
  ['Gulshan', 23.7937, 90.4066], ['Mohakhali', 23.7772, 90.4009], ['Tejgaon', 23.7616, 90.3982],
  ['Dhanmondi', 23.7465, 90.3760], ['Farmgate', 23.7579, 90.3890], ['Shahbagh', 23.7389, 90.3957],
  ['Motijheel', 23.7332, 90.4176], ['Wari', 23.7098, 90.4125], ['Badda', 23.7806, 90.4242],
  ['Rampura', 23.7620, 90.4300], ['Bashundhara', 23.8197, 90.4272], ['Jatrabari', 23.7104, 90.4350],
]
const PHOTON_BASE = 'https://photon.komoot.io'

// Coordinates stay in the request payload/map state. Never expose raw lat/lng as an address.
export function locationFallback(latitude, longitude) {
  const lat = Number(latitude)
  const lon = Number(longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 23.6 || lat > 23.95 || lon < 90.3 || lon > 90.55) return 'Selected location'
  const nearest = DHAKA_AREAS.map(([name, areaLat, areaLon]) => ({
    name,
    distanceKm: Math.hypot((lat - areaLat) * 111, (lon - areaLon) * 102),
  })).sort((a, b) => a.distanceKm - b.distanceKm)[0]
  return nearest?.distanceKm <= 3 ? `Near ${nearest.name}, Dhaka` : 'Selected place, Dhaka'
}

export function locationLabel(point) {
  const candidates = [point?.formattedAddress, point?.address, point?.manualAddress]
  const readable = candidates.find(value => {
    if (typeof value !== 'string' || !value.trim()) return false
    if (/^(?:pinned location in dhaka|selected location)$/i.test(value.trim())) return false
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
  const response = await fetch(`${API_BASE}${path}`, options)
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) throw new Error(result?.message || `Location request failed (${response.status})`)
  return result?.data
}

export function reverseGeocode(latitude, longitude, language = 'bn,en', signal) {
  const query = new URLSearchParams({ lat: String(latitude), lon: String(longitude), language })
  return request(`/api/v1/location/reverse?${query}`, { signal })
}

function photonLocation(feature) {
  const [longitude, latitude] = feature?.geometry?.coordinates || []
  const props = feature?.properties || {}
  if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) return null
  const street = [props.housenumber, props.street].filter(Boolean).join(' ')
  const parts = [props.name, street, props.locality, props.district, props.city, props.state, props.country]
    .filter(Boolean).map(value => String(value).trim()).filter((value, index, all) => all.findIndex(other => other.toLowerCase() === value.toLowerCase()) === index)
  const formattedAddress = parts.join(', ')
  return {
    latitude: Number(latitude),
    longitude: Number(longitude),
    placeName: props.name || street || props.district || props.city || 'Dhaka location',
    formattedAddress: formattedAddress || 'Dhaka location',
    address: { road: props.street || '', houseNumber: props.housenumber || '', neighbourhood: props.locality || '', suburb: props.district || '', city: props.city || 'Dhaka', country: props.country || 'Bangladesh' },
  }
}

async function searchPhotonDhaka(query, signal) {
  const params = new URLSearchParams({ q: query, limit: '8', lang: 'en', countrycode: 'BD', lat: '23.8103', lon: '90.4125', zoom: '11', bbox: '90.30,23.60,90.55,23.95' })
  const response = await fetch(`${PHOTON_BASE}/api/?${params}`, { headers: { Accept: 'application/json' }, signal })
  if (!response.ok) throw new Error(`Dhaka place search is unavailable (HTTP ${response.status})`)
  const result = await response.json()
  return (Array.isArray(result?.features) ? result.features : []).map(photonLocation).filter(Boolean)
    .filter(item => item.latitude >= 23.6 && item.latitude <= 23.95 && item.longitude >= 90.3 && item.longitude <= 90.55)
}

export function searchLocations(query, language = 'bn,en', signal) {
  return searchPhotonDhaka(query, signal)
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
