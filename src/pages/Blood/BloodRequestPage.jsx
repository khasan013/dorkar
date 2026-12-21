import { useState } from 'react'
import CustomerLocationPicker from '../../components/CustomerLocationPicker'
import { createBloodRequest } from '../../services/bloodApi'
import { BloodButton, BloodCard, BloodNotice, BloodPage, BLOOD_GROUPS, useBloodToken } from './BloodShared'

const localDateTime = () => { const now = new Date(Date.now() + 60 * 60 * 1000); return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
export default function BloodRequestPage() {
  const token = useBloodToken()
  const [bloodGroup, setBloodGroup] = useState('')
  const [hospitalName, setHospitalName] = useState('')
  const [location, setLocation] = useState(null)
  const [unitsRequired, setUnitsRequired] = useState(1)
  const [requiredAt, setRequiredAt] = useState(localDateTime)
  const [urgency, setUrgency] = useState('NORMAL')
  const [additionalInformation, setAdditionalInformation] = useState('')
  const [transportationAvailable, setTransportationAvailable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const submit = async event => {
    event.preventDefault(); setError('')
    if (!location || !Number.isFinite(Number(location.latitude)) || !Number.isFinite(Number(location.longitude))) { setError('Select a hospital location on the Dhaka map.'); return }
    const due = new Date(requiredAt)
    if (!Number.isFinite(due.getTime()) || due <= new Date()) { setError('Choose a future date and time.'); return }
    setSaving(true)
    try {
      const result = await createBloodRequest({ bloodGroup, unitsRequired: Number(unitsRequired), hospitalName: hospitalName.trim(), hospitalAddress: location.formattedAddress || location.address || `Dhaka · ${location.latitude}, ${location.longitude}`, hospitalLatitude: Number(location.latitude), hospitalLongitude: Number(location.longitude), requiredAt: due.toISOString(), urgency, additionalInformation: additionalInformation.trim() || null, transportationAvailable }, token)
      if (!result?.id) throw new Error('The server did not confirm creation of this request.')
      window.location.assign('/blood/requests')
    } catch (reason) { setError(reason.message || 'Could not submit your blood request.') }
    finally { setSaving(false) }
  }
  return <BloodPage title="Request Blood" description="Enter hospital details so eligible nearby donors can be notified." back="/blood">
    {error && <BloodNotice kind="error">{error}</BloodNotice>}
    <form onSubmit={submit}>
      <BloodCard><h2>Request details</h2><div className="blood-form">
        <label className="blood-field">Blood group *<select required value={bloodGroup} onChange={event => setBloodGroup(event.target.value)}><option value="">Select blood group</option>{BLOOD_GROUPS.map(group => <option key={group}>{group}</option>)}</select></label>
        <label className="blood-field">Units required *<input required type="number" min="1" max="20" value={unitsRequired} onChange={event => setUnitsRequired(event.target.value)}/></label>
        <label className="blood-field full">Hospital name *<input required maxLength={160} value={hospitalName} onChange={event => setHospitalName(event.target.value)} placeholder="e.g., United Medical College Hospital"/></label>
        <label className="blood-field">Required at *<input required type="datetime-local" value={requiredAt} onChange={event => setRequiredAt(event.target.value)}/></label>
        <label className="blood-field full">Additional information (optional)<textarea maxLength={1000} value={additionalInformation} onChange={event => setAdditionalInformation(event.target.value)} placeholder="Patient details, department, or other relevant information"/><small>{additionalInformation.length}/1000 · Avoid unnecessary sensitive patient information.</small></label>
      </div></BloodCard>
      <BloodCard><h2>Hospital location *</h2><p className="blood-profile-note">Search OSM places or choose the hospital pin directly on the map.</p><CustomerLocationPicker label="Hospital location" value={location} onSelect={setLocation} compact useStoredLocation={false} allowSave={false} showAddressDetails={false}/></BloodCard>
      <BloodCard><label className="blood-check"><input type="checkbox" checked={urgency==='EMERGENCY'} onChange={event => setUrgency(event.target.checked?'EMERGENCY':'NORMAL')}/><span>Emergency request<small>Mark as urgent to notify eligible donors immediately.</small></span></label><div className="blood-divider"/><label className="blood-check"><input type="checkbox" checked={transportationAvailable} onChange={event => setTransportationAvailable(event.target.checked)}/><span>I can arrange donor transportation if requested<small>The donor can ask for a ride to the hospital after accepting.</small></span></label><p className="blood-profile-note">Dorkar does not determine medical compatibility or donor eligibility.</p><div className="blood-form-actions"><BloodButton type="submit" disabled={saving}>{saving ? 'Submitting…' : '➤  Submit Blood Request'}</BloodButton></div></BloodCard>
    </form>
  </BloodPage>
}
