import { useEffect, useState } from 'react'
import CustomerLocationPicker from '../../components/CustomerLocationPicker'
import { getMyDonorProfile, saveMyDonorProfile } from '../../services/bloodApi'
import { BloodButton, BloodCard, BloodLoadState, BloodNotice, BloodPage, BLOOD_GROUPS, useBloodToken } from './BloodShared'

export default function DonorProfileFormPage() {
  const token = useBloodToken()
  const [bloodGroup, setBloodGroup] = useState(''); const [area, setArea] = useState(''); const [lastDonationDate, setLastDonationDate] = useState('')
  const [available, setAvailable] = useState(false); const [location, setLocation] = useState(null)
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('')
  useEffect(() => {
    let active = true
    getMyDonorProfile(token).then(data => { if (!active) return; setBloodGroup(data.bloodGroup || ''); setArea(data.area || ''); setLastDonationDate(data.lastDonationDate || ''); setAvailable(Boolean(data.available)); if (Number.isFinite(Number(data.latitude)) && Number.isFinite(Number(data.longitude))) setLocation({ latitude: Number(data.latitude), longitude: Number(data.longitude), address: data.address || '', formattedAddress: data.address || '' }) })
      .catch(reason => { if (active && reason.status !== 404 && !/not found/i.test(reason.message || '')) setError(reason.message || 'Could not load your donor profile.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token])
  const save = async event => {
    event.preventDefault(); setSaving(true); setError(''); setNotice('')
    if (!location || !Number.isFinite(Number(location.latitude)) || !Number.isFinite(Number(location.longitude))) { setSaving(false); setError('Choose a location on the map first.'); return }
    try { const data = await saveMyDonorProfile({ bloodGroup, area: area.trim(), address: location.formattedAddress || location.address || `Dhaka · ${location.latitude}, ${location.longitude}`, latitude: Number(location.latitude), longitude: Number(location.longitude), lastDonationDate: lastDonationDate || null, available, notificationsEnabled: true }, token); setAvailable(Boolean(data.available)); setNotice('Donor profile saved.') }
    catch (reason) { setError(reason.message || 'Could not save your donor profile.') }
    finally { setSaving(false) }
  }
  return <BloodPage title="Donor Profile" description="Keep your blood group, area, location, and availability current." back="/blood">
    {error && <BloodNotice kind="error">{error}</BloodNotice>}{notice && <BloodNotice>{notice}</BloodNotice>}{loading && <BloodLoadState loading/>}
    {!loading && <form onSubmit={save}>
      <BloodCard><h2>Set up your donor profile</h2><div className="blood-form">
        <label className="blood-field">Blood group *<select required value={bloodGroup} onChange={event => setBloodGroup(event.target.value)}><option value="">Select blood group</option>{BLOOD_GROUPS.map(group => <option key={group}>{group}</option>)}</select></label>
        <label className="blood-field">Area *<input required value={area} onChange={event => setArea(event.target.value)} placeholder="e.g., Bashundhara, Dhaka" maxLength={120}/></label>
        <label className="blood-field">Last donation date (optional)<input type="date" value={lastDonationDate} onChange={event => setLastDonationDate(event.target.value)} max={new Date().toISOString().slice(0, 10)}/></label>
      </div><p className="blood-profile-note">The date is a reminder only, not medical clearance.</p></BloodCard>
      <BloodCard><h2>Donor location</h2><p className="blood-profile-note">Use GPS or move the map pin to set your Dhaka matching area.</p><CustomerLocationPicker label="Current donor location" value={location} onSelect={setLocation} compact useStoredLocation={false} allowSave={false} showAddressDetails={false}/></BloodCard>
      <BloodCard><label className="blood-check"><input type="checkbox" checked={available} onChange={event => setAvailable(event.target.checked)}/><span>Available to donate<small>{available ? 'You will appear in donor matching.' : 'You will not appear in donor matching while unchecked.'}</small></span></label><p className="blood-profile-note">Medical compatibility and eligibility must be confirmed by qualified medical professionals.</p><div className="blood-form-actions"><BloodButton type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save Donor Profile'}</BloodButton></div></BloodCard>
    </form>}
  </BloodPage>
}
