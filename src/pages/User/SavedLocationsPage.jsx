import { useCallback, useEffect, useRef, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import { createSavedLocation, deleteSavedLocation, getSavedLocations, updateSavedLocation } from '../../services/profileApi'
import { reverseGeocode } from '../../services/locationApi'
import './SavedLocationsPage.css'

const labels = [
  { value: 'HOME', title: 'Home', icon: '⌂' },
  { value: 'HOSTEL', title: 'Hostel', icon: '▦' },
  { value: 'UNIVERSITY', title: 'University', icon: '⌑' },
  { value: 'OTHER', title: 'Other', icon: '⌖' },
]
const emptyForm = () => ({ building: '', apartment: '', roadName: '', label: 'HOME' })
const displayLabel = value => labels.find(item => item.value === String(value || '').toUpperCase())?.title || (String(value || '').toUpperCase() === 'WORK' ? 'Work' : 'Other')
const addressText = value => {
  if (typeof value === 'string') return value.trim()
  if (!value || typeof value !== 'object') return ''
  return [value.name, value.road, value.neighbourhood, value.suburb, value.city, value.district]
    .filter(Boolean).map(String).filter((part, index, all) => all.findIndex(other => other.toLowerCase() === part.toLowerCase()) === index).join(', ')
}
const savedAddressParts = value => {
  const line = String(value.address || '').split(',').map(item => item.trim()).filter(Boolean)
  return {
    building: value.building || '',
    apartment: value.apartment || value.flatNumber || '',
    roadName: value.roadName || value.road || '',
    locality: value.manualAddress || line.slice(-2).join(', '),
  }
}

export default function SavedLocationsPage() {
  const token = readAuthSession()?.accessToken
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [form, setForm] = useState(emptyForm)
  const [location, setLocation] = useState(null)
  const [detecting, setDetecting] = useState(true)
  const [geocoding, setGeocoding] = useState(false)
  const [locationError, setLocationError] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [editingId, setEditingId] = useState(null)
  const mounted = useRef(false)
  const generation = useRef(0)
  const busy = useRef(false)

  const load = useCallback(async (signal) => {
    if (!token) {
      setLoadError('Sign in to view and save locations.')
      setLoading(false)
      return
    }
    setLoading(true)
    setLoadError('')
    try {
      const result = await getSavedLocations(token, signal)
      if (!signal?.aborted && mounted.current) setItems(Array.isArray(result) ? result : [])
    } catch (error) {
      if (!signal?.aborted && mounted.current) setLoadError(error.message || 'Saved locations could not be loaded.')
    } finally {
      if (!signal?.aborted && mounted.current) setLoading(false)
    }
  }, [token])

  const detect = useCallback(() => {
    const current = ++generation.current
    setDetecting(true)
    setGeocoding(false)
    setLocationError('')
    setLocation(null)
    if (!navigator.geolocation) {
      setDetecting(false)
      setLocationError('Location detection is unavailable in this browser. Check browser permissions and try again.')
      return
    }
    navigator.geolocation.getCurrentPosition(async position => {
      if (!mounted.current || current !== generation.current) return
      const point = { latitude: position.coords.latitude, longitude: position.coords.longitude }
      setLocation(point)
      setDetecting(false)
      setGeocoding(true)
      try {
        const result = await reverseGeocode(point.latitude, point.longitude, 'en')
        if (!mounted.current || current !== generation.current) return
        const readable = addressText(result?.formattedAddress || result?.displayName || result?.address || result?.manualAddress || result)
        setLocation({ ...point, locality: readable })
      } catch {
        if (mounted.current && current === generation.current) setLocationError('Your GPS location was found, but the nearby address could not be loaded. You can retry or continue with the detected location.')
      } finally {
        if (mounted.current && current === generation.current) setGeocoding(false)
      }
    }, error => {
      if (!mounted.current || current !== generation.current) return
      setDetecting(false)
      const messages = {
        1: 'Location access was denied. Allow location access in your browser settings, then tap Update.',
        2: 'Your location is unavailable. Check that device location is enabled, then try again.',
        3: 'Location detection timed out. Please try again.',
      }
      setLocationError(messages[error.code] || 'Could not detect your location. Please try again.')
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 })
  }, [])

  useEffect(() => {
    mounted.current = true
    const controller = new AbortController()
    const start = window.setTimeout(() => {
      void load(controller.signal)
      detect()
    }, 0)
    return () => { window.clearTimeout(start); mounted.current = false; generation.current += 1; controller.abort() }
  }, [detect, load])

  const beginEdit = item => {
    const parts = savedAddressParts(item)
    generation.current += 1
    setLocation({ latitude: Number(item.latitude), longitude: Number(item.longitude), locality: parts.locality })
    setForm({ building: parts.building, apartment: parts.apartment, roadName: parts.roadName, label: String(item.label || 'OTHER').toUpperCase() })
    setEditingId(item.id)
    setLocationError('')
    setNotice('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setForm(emptyForm())
    detect()
  }

  const submit = async event => {
    event.preventDefault()
    if (busy.current || !location || !Number.isFinite(location.latitude) || !Number.isFinite(location.longitude)) return
    const building = form.building.trim()
    const apartment = form.apartment.trim()
    const roadName = form.roadName.trim()
    if (!building || !apartment || !roadName) {
      setNotice('Enter the building name, flat number, and road name to continue.')
      return
    }
    busy.current = true
    setSaving(true)
    setNotice('')
    const payload = {
      label: form.label,
      building,
      apartment,
      houseNumber: apartment,
      roadName,
      latitude: location.latitude,
      longitude: location.longitude,
      manualAddress: (location.locality || '').slice(0, 300),
      address: [building, apartment, roadName, location.locality].filter(Boolean).join(', ').slice(0, 300),
      isDefault: false,
    }
    try {
      if (editingId !== null) await updateSavedLocation(editingId, payload, token)
      else await createSavedLocation(payload, token)
      setNotice(editingId !== null ? 'Location updated.' : 'Location saved.')
      setEditingId(null)
      setForm(emptyForm())
      const controller = new AbortController()
      await load(controller.signal)
      detect()
    } catch (error) {
      setNotice(error.message || 'Location could not be saved. Your details are still here.')
    } finally {
      busy.current = false
      if (mounted.current) setSaving(false)
    }
  }

  const remove = async item => {
    if (busy.current || !window.confirm(`Delete your ${displayLabel(item.label).toLowerCase()} location?`)) return
    busy.current = true
    try {
      await deleteSavedLocation(item.id, token)
      setNotice('Location deleted.')
      const controller = new AbortController()
      await load(controller.signal)
    } catch (error) {
      setNotice(error.message || 'Location could not be deleted.')
    } finally { busy.current = false }
  }

  const currentText = detecting ? 'Detecting your location…' : geocoding ? 'Finding the nearby address…' : location?.locality || (location ? 'GPS location found. Nearby address unavailable.' : 'Location not detected yet.')

  return <main className="saved-locations-page">
    <header className="saved-locations-header"><button type="button" onClick={() => window.history.length > 1 ? window.history.back() : window.location.assign('/profile')} aria-label="Go back">←</button><h1>Saved Locations</h1></header>
    <div className="saved-locations-content">
      <section className="saved-locations-intro"><span className="saved-location-pin" aria-hidden="true">⌖</span><div><h2>Save your favorite places</h2><p>Add Home, Hostel, University, or any frequently used location for quicker booking.</p></div></section>
      <form className="saved-location-form" onSubmit={submit}>
        <div className="saved-current-location"><span className="saved-location-crosshair" aria-hidden="true">◎</span><div className="saved-current-copy"><b>Current Location <span>(Auto-detected)</span></b><p aria-live="polite">{currentText}</p>{locationError && <p className="saved-location-error" role="status">{locationError}</p>}</div><button className="saved-update-button" type="button" onClick={detect} disabled={detecting || geocoding}>↻ <span>{detecting || geocoding ? 'Updating' : 'Update'}</span></button></div>
        <div className="saved-form-fields"><label className="saved-field saved-field-wide"><span>House / Building Name <em>*</em></span><input maxLength="160" required value={form.building} onChange={event => setForm(current => ({ ...current, building: event.target.value }))} placeholder="e.g., Harmony Paradise" /></label>
          <label className="saved-field"><span>Flat Number <em>*</em></span><input maxLength="120" required value={form.apartment} onChange={event => setForm(current => ({ ...current, apartment: event.target.value }))} placeholder="e.g., Flat 5B" /></label>
          <label className="saved-field"><span>Road Number / Name <em>*</em></span><input maxLength="120" required value={form.roadName} onChange={event => setForm(current => ({ ...current, roadName: event.target.value }))} placeholder="e.g., Road 18" /></label>
        </div>
        <fieldset className="saved-label-picker"><legend>Location Label</legend><div>{labels.map(item => <button key={item.value} type="button" className={form.label === item.value ? 'is-selected' : ''} aria-pressed={form.label === item.value} onClick={() => setForm(current => ({ ...current, label: item.value }))}><span aria-hidden="true">{item.icon}</span>{item.title}</button>)}</div></fieldset>
        {notice && <p className="saved-form-notice" role="status">{notice}</p>}
        <div className="saved-form-actions"><button className="saved-submit" type="submit" disabled={saving || detecting || !location}>{saving ? (editingId !== null ? 'Updating…' : 'Saving…') : (editingId !== null ? 'Update Location' : 'Save Location')}</button>{editingId !== null && <button className="saved-cancel" type="button" onClick={cancelEdit} disabled={saving}>Cancel editing</button>}</div>
      </form>
      <section className="saved-list-section"><div className="saved-list-heading"><h2>Your Saved Locations</h2><span>{items.length}</span></div>
        {loading && <p className="saved-list-message" role="status">Loading your saved locations…</p>}
        {!loading && loadError && <div className="saved-list-message saved-list-error" role="alert"><p>{loadError}</p><button type="button" onClick={() => { const controller = new AbortController(); void load(controller.signal) }}>Try again</button></div>}
        {!loading && !loadError && items.length === 0 && <div className="saved-list-message saved-list-empty"><span aria-hidden="true">⌂</span><div><b>No saved locations yet.</b><p>Add your home, hostel, or another frequently used place to make booking faster.</p></div></div>}
        {!loading && !loadError && items.map(item => {
          const details = savedAddressParts(item)
          return <article className="saved-location-card" key={item.id}><span className="saved-card-icon" aria-hidden="true">{labels.find(entry => entry.value === String(item.label || '').toUpperCase())?.icon || '⌖'}</span><div className="saved-card-copy"><h3>{displayLabel(item.label)}{item.isDefault || item.default ? <small>Default</small> : null}</h3><p>{[details.building, details.apartment, details.roadName].filter(Boolean).join(', ') || item.address}</p>{details.locality && <p className="saved-card-locality">{details.locality}</p>}</div><div className="saved-card-actions"><button type="button" onClick={() => beginEdit(item)}>Edit</button><button type="button" onClick={() => void remove(item)}>Delete</button></div></article>
        })}
      </section>
    </div>
  </main>
}
