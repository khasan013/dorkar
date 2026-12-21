const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')

async function bloodRequest(path, { token, method = 'GET', body, signal } = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.success === false) {
    const error = new Error(result?.message || `Blood request failed (HTTP ${response.status})`)
    error.status = response.status
    throw error
  }
  return result?.data
}

const auth = (token, options = {}) => ({ ...options, token })
export const getMyDonorProfile = (token, signal) => bloodRequest('/api/v1/blood/donors/profile', auth(token, { signal }))
export const saveMyDonorProfile = (body, token) => bloodRequest('/api/v1/blood/donors/profile', auth(token, { method: 'PUT', body }))
export function searchBloodDonors({ bloodGroup, area }, token, signal) {
  const query = new URLSearchParams()
  if (bloodGroup) query.set('bloodGroup', bloodGroup)
  if (area) query.set('area', area)
  return bloodRequest(`/api/v1/blood/donors${query.size ? `?${query}` : ''}`, auth(token, { signal }))
}
export const createBloodRequest = (body, token) => bloodRequest('/api/v1/blood/requests', auth(token, { method: 'POST', body }))
export const getMyBloodRequests = (token, signal) => bloodRequest('/api/v1/blood/requests', auth(token, { signal }))
export const getNearbyBloodOffers = (token, signal) => bloodRequest('/api/v1/blood/requests/nearby', auth(token, { signal }))
export const getAcceptedBloodRequests = (token, signal) => bloodRequest('/api/v1/blood/requests/accepted', auth(token, { signal }))
export const getBloodRequest = (id, token, signal) => bloodRequest(`/api/v1/blood/requests/${encodeURIComponent(id)}`, auth(token, { signal }))
export const acceptBloodRequest = (id, token) => bloodRequest(`/api/v1/blood/requests/${encodeURIComponent(id)}/accept`, auth(token, { method: 'POST', body: {} }))
export const declineBloodRequest = (id, token) => bloodRequest(`/api/v1/blood/requests/${encodeURIComponent(id)}/decline`, auth(token, { method: 'POST', body: {} }))
export const cancelBloodRequest = (id, token) => bloodRequest(`/api/v1/blood/requests/${encodeURIComponent(id)}/cancel`, auth(token, { method: 'POST', body: {} }))
export const confirmBloodDonation = (id, token) => bloodRequest(`/api/v1/blood/requests/${encodeURIComponent(id)}/complete`, auth(token, { method: 'POST', body: {} }))
export const requestBloodTransport = (id, body, token) => bloodRequest(`/api/v1/blood/requests/${encodeURIComponent(id)}/transport/request`, auth(token, { method: 'POST', body }))
export const decideBloodTransport = (id, approve, token) => bloodRequest(`/api/v1/blood/requests/${encodeURIComponent(id)}/transport/approve`, auth(token, { method: 'POST', body: { approve } }))
