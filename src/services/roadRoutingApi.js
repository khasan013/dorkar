const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')
// Match the backend's configured default provider so route previews still render
// while the API is recovering from an upstream routing failure.
const OSRM_BASE_URL = (import.meta.env.VITE_OSRM_BASE_URL || 'https://router.project-osrm.org').trim().replace(/\/$/, '')

const instructionFor = step => {
  const maneuver = step?.maneuver || {}
  const action = ({ depart: 'Start', arrive: 'Arrive', turn: 'Turn', fork: 'Keep', merge: 'Merge', roundabout: 'Take the roundabout', rotary: 'Take the roundabout', 'on ramp': 'Take the ramp', 'off ramp': 'Take the exit' })[maneuver.type] || 'Continue'
  const direction = maneuver.modifier ? ` ${maneuver.modifier.replaceAll('-', ' ')}` : ''
  const road = step?.name ? ` onto ${step.name}` : ''
  return `${action}${direction}${road}`
}

async function getOsrmRoute(origin, destination, signal) {
  const coordinates = `${Number(origin.longitude)},${Number(origin.latitude)};${Number(destination.longitude)},${Number(destination.latitude)}`
  const url = `${OSRM_BASE_URL}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=true&alternatives=true`
  const response = await fetch(url, { headers: { Accept: 'application/json' }, signal })
  const data = await response.json().catch(() => null)
  const route = data?.routes?.[0]
  const coordinatesList = route?.geometry?.coordinates
  if (!response.ok || data?.code !== 'Ok' || !Array.isArray(coordinatesList) || coordinatesList.length < 2) {
    throw new Error(data?.message || `Routing provider returned HTTP ${response.status || 502}`)
  }
  const steps = (route.legs || []).flatMap(leg => leg.steps || []).map(step => ({
    instruction: instructionFor(step),
    roadName: step.name || '',
    distanceMeters: Number(step.distance || 0),
    durationSeconds: Number(step.duration || 0),
    latitude: Number(step.maneuver?.location?.[1]),
    longitude: Number(step.maneuver?.location?.[0]),
  }))
  return {
    distanceMeters: Number(route.distance),
    distanceKm: Number(route.distance) / 1000,
    durationSeconds: Number(route.duration),
    geometry: { type: 'LineString', coordinates: coordinatesList },
    positions: coordinatesList.map(([longitude, latitude]) => [Number(latitude), Number(longitude)]),
    steps,
    provider: 'OSRM',
    directProviderFallback: true,
  }
}

export async function getRoadRoute(origin, destination, token, signal) {
  let backendError
  try {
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
  } catch (error) {
    if (error.name === 'AbortError') throw error
    backendError = error
  }
  try {
    return await getOsrmRoute(origin, destination, signal)
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error(`Road directions are unavailable. Backend: ${backendError?.message || 'request failed'}. Route provider: ${error.message || 'request failed'}.`)
  }
}
