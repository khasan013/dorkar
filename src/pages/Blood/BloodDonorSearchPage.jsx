import { useCallback, useEffect, useState } from 'react'
import { searchBloodDonors } from '../../services/bloodApi'
import { BloodCard, BloodLoadState, BloodPage, BLOOD_GROUPS, useBloodToken } from './BloodShared'

export default function BloodDonorSearchPage() {
  const token = useBloodToken()
  const [bloodGroup, setBloodGroup] = useState('')
  const [area, setArea] = useState('')
  const [donors, setDonors] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async (filters = { bloodGroup, area }) => {
    setLoading(true); setError('')
    try { const result = await searchBloodDonors(filters, token); setDonors(Array.isArray(result) ? result : []) }
    catch (reason) { setError(reason.message || 'Could not search donor profiles.') }
    finally { setLoading(false) }
  }, [area, bloodGroup, token])
  useEffect(() => { let active = true; setLoading(true); searchBloodDonors({ bloodGroup: '', area: '' }, token).then(result => { if (active) setDonors(Array.isArray(result) ? result : []) }).catch(reason => { if (active) setError(reason.message || 'Could not search donor profiles.') }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [token])

  return <BloodPage title="Find a Blood Donor" description="Search donor profiles by blood group and Dhaka area." back="/blood">
    <BloodCard><form className="blood-form" onSubmit={event => { event.preventDefault(); load() }}>
      <label className="blood-field">Blood group<select value={bloodGroup} onChange={event => setBloodGroup(event.target.value)}><option value="">All blood groups</option>{BLOOD_GROUPS.map(group => <option key={group}>{group}</option>)}</select></label>
      <label className="blood-field">Area<input value={area} onChange={event => setArea(event.target.value)} placeholder="e.g., Bashundhara, Dhaka" maxLength={120}/></label>
      <div className="blood-form-actions blood-field full"><button className="blood-button" type="submit" disabled={loading}>{loading ? 'Searching…' : 'Search donors'}</button></div>
    </form></BloodCard>
    <div className="blood-section-title"><h2>Available donor profiles</h2><span>{donors.length}</span></div>
    {error ? <BloodLoadState error={error} onRetry={() => load()}/> : loading ? <BloodLoadState loading/> : donors.length === 0 ? <div className="blood-empty"><b>No matching donor profiles</b>Try another blood group or nearby Dhaka area.</div> : <div className="blood-list">{donors.map(donor => <article className="blood-result" key={donor.id}>
      <div className="blood-result-head"><span className="blood-group-badge">{donor.bloodGroup || '—'}</span><div><b>Available donor</b><small>{donor.area || 'Dhaka area not listed'}</small></div><span className={`blood-status${donor.available ? ' green' : ''}`}>{donor.available ? 'Available' : 'Unavailable'}</span></div>
      <p className="blood-profile-note">Contact details are shared only after a donor accepts a blood request matched to them.</p>
    </article>)}</div>}
  </BloodPage>
}
