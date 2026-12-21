import { useCallback, useEffect, useState } from 'react'
import CustomerLocationPicker from '../../components/CustomerLocationPicker'
import { acceptBloodRequest, cancelBloodRequest, confirmBloodDonation, declineBloodRequest, decideBloodTransport, getAcceptedBloodRequests, getMyBloodRequests, getNearbyBloodOffers, requestBloodTransport } from '../../services/bloodApi'
import { BloodButton, BloodCard, BloodLoadState, BloodNotice, BloodPage, bloodStatus, displayDate, useBloodToken } from './BloodShared'

const rows = value => Array.isArray(value) ? value : []
const statusTone = status => ['COMPLETED'].includes(String(status).toUpperCase()) ? 'green' : ['IN_PROGRESS','DONATION_SCHEDULED','ASSIGNED'].includes(String(status).toUpperCase()) ? 'blue' : ''
const requestAddress = request => request.hospitalAddress || 'Hospital address unavailable'

export function MyBloodRequestsPage() {
  const token = useBloodToken()
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const load = useCallback(async () => { setLoading(true); setError(''); try { setRequests(rows(await getMyBloodRequests(token))) } catch (reason) { setError(reason.message || 'Could not load your blood requests.') } finally { setLoading(false) } }, [token])
  useEffect(() => { load() }, [load])
  useEffect(() => { const timer = window.setInterval(load, 15000); return () => window.clearInterval(timer) }, [load])
  const run = async (id, action, successText) => { setBusyId(id); setError(''); try { await action(id, token); await load(); if (successText) window.dispatchEvent(new CustomEvent('dorkar-blood-notice', { detail: successText })) } catch (reason) { setError(reason.message || 'The blood request could not be updated.') } finally { setBusyId(null) } }
  return <BloodPage title="My Blood Requests" description="Track request status and coordinate with an accepted donor." back="/blood">
    <div className="blood-section-title"><h2>Your requests</h2><button className="blood-button secondary" type="button" onClick={load}>↻ Refresh</button></div>
    {error && <BloodLoadState error={error} onRetry={load}/>}{loading && requests.length === 0 && <BloodLoadState loading/>}
    {!loading && !error && requests.length === 0 && <div className="blood-empty"><b>No blood requests yet</b>Create a request to notify eligible nearby donors.<p><BloodButton href="/blood/request">Create blood request</BloodButton></p></div>}
    <div className="blood-list">{requests.map(request => { const status = String(request.status || '').toUpperCase(); const transport = String(request.transportationStatus || '').toUpperCase(); const terminal = ['COMPLETED','CANCELLED','REJECTED'].includes(status); return <BloodRequestCard key={request.id} request={request}>
      {request.donorName && <div className="blood-meta"><span>Accepted donor · {request.donorName}</span>{request.donorPhone && <a href={`tel:${request.donorPhone}`}>Call · {request.donorPhone}</a>}</div>}
      {!terminal && <div className="blood-request-actions">
        {transport === 'WAITING_FOR_RECIPIENT' && <><BloodButton disabled={busyId===request.id} onClick={() => run(request.id,(id,t)=>decideBloodTransport(id,true,t))}>Approve donor ride</BloodButton><BloodButton secondary disabled={busyId===request.id} onClick={() => run(request.id,(id,t)=>decideBloodTransport(id,false,t))}>Decline ride</BloodButton></>}
        {(['DONOR_ACCEPTED','DONATION_SCHEDULED'].includes(status)) && <BloodButton disabled={busyId===request.id} onClick={() => window.confirm('Confirm that the donation took place? The donor must also confirm.')&&run(request.id,confirmBloodDonation)}>Confirm donation</BloodButton>}
        <BloodButton secondary disabled={busyId===request.id} onClick={() => window.confirm('Cancel this blood request?')&&run(request.id,cancelBloodRequest)}>Cancel request</BloodButton>
      </div>}
    </BloodRequestCard>})}</div>
  </BloodPage>
}

export function MatchedBloodRequestsPage() {
  const token = useBloodToken()
  const [accepted, setAccepted] = useState([])
  const [offers, setOffers] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [transportId, setTransportId] = useState(null)
  const load = useCallback(async () => {
    setLoading(true); setError('')
    const [acceptedResult, offerResult] = await Promise.allSettled([getAcceptedBloodRequests(token), getNearbyBloodOffers(token)])
    if (acceptedResult.status === 'fulfilled') setAccepted(rows(acceptedResult.value))
    if (offerResult.status === 'fulfilled') setOffers(rows(offerResult.value))
    const problems = [acceptedResult, offerResult].filter(result => result.status === 'rejected').map(result => result.reason?.message || 'A blood request list could not be loaded.')
    setError(problems.join(' ')); setLoading(false)
  }, [token])
  useEffect(() => { load() }, [load])
  useEffect(() => { const timer = window.setInterval(load, 15000); return () => window.clearInterval(timer) }, [load])
  const run = async (id, action) => { setBusyId(id); setError(''); try { await action(id, token); await load() } catch (reason) { setError(reason.message || 'The donor response could not be saved.') } finally { setBusyId(null) } }
  const accept = id => run(id, acceptBloodRequest)
  const decline = id => run(id, declineBloodRequest)
  const confirmDonation = id => window.confirm('Confirm that you participated in this donation? The requester must also confirm.') && run(id, confirmBloodDonation)
  const sendTransport = (id, location) => run(id, (requestId, accessToken) => requestBloodTransport(requestId, { pickupAddress: location.formattedAddress || location.address || `Dhaka · ${location.latitude}, ${location.longitude}`, latitude: Number(location.latitude), longitude: Number(location.longitude) }, accessToken)).then(() => setTransportId(null))
  return <BloodPage title="Matched Blood Requests" description="Review offers matched to your blood group and Dhaka location." back="/blood">
    <div className="blood-section-title"><h2>Donor inbox</h2><button className="blood-button secondary" type="button" onClick={load}>↻ Refresh</button></div>
    {error && <BloodLoadState error={error} onRetry={load}/>}{loading && accepted.length===0&&offers.length===0&&<BloodLoadState loading/>}
    {!loading&&!error&&accepted.length===0&&offers.length===0&&<div className="blood-empty"><b>No matched requests right now</b>Offers will appear after your donor profile is saved and available.</div>}
    {accepted.length>0&&<><div className="blood-section-title"><h2>Accepted donations</h2><span>{accepted.length}</span></div><div className="blood-list">{accepted.map(request=><BloodRequestCard key={`accepted-${request.id}`} request={request} accepted>
      {request.requesterName&&<div className="blood-meta"><span>Requester · {request.requesterName}</span>{request.requesterPhone&&<a href={`tel:${request.requesterPhone}`}>Call · {request.requesterPhone}</a>}</div>}
      {request.transportationAvailable&&<div className="blood-request-actions">{request.transportationStatus==='WAITING_FOR_RECIPIENT'?<span className="blood-status">Transportation approval pending</span>:<BloodButton secondary disabled={busyId===request.id} onClick={() => setTransportId(transportId===request.id?null:request.id)}>{request.transportationStatus==='CANCELLED'?'Request transport again':'Request donor transportation'}</BloodButton>}</div>}
      {transportId===request.id&&<div className="blood-location-wrap"><CustomerLocationPicker compact label="Donor pickup location" useStoredLocation={false} allowSave={false} showAddressDetails={false} onSelect={location=>sendTransport(request.id,location)}/></div>}
      {['DONOR_ACCEPTED','DONATION_SCHEDULED'].includes(String(request.status).toUpperCase())&&<div className="blood-request-actions"><BloodButton disabled={busyId===request.id} onClick={() => confirmDonation(request.id)}>Confirm donation participation</BloodButton></div>}
    </BloodRequestCard>)}</div></>}
    {offers.length>0&&<><div className="blood-section-title"><h2>Nearby offers</h2><span>{offers.length}</span></div><div className="blood-list">{offers.map(request=><BloodRequestCard key={`offer-${request.id}`} request={request}>
      <div className="blood-request-actions"><BloodButton secondary disabled={busyId===request.id} onClick={() => decline(request.id)}>Decline</BloodButton><BloodButton disabled={busyId===request.id} onClick={() => accept(request.id)}>{busyId===request.id?'Please wait…':'Accept request'}</BloodButton></div>
    </BloodRequestCard>)}</div></>}
  </BloodPage>
}

function BloodRequestCard({ request, children }) {
  const status = String(request.status || 'REQUESTED').toUpperCase()
  return <article className="blood-request"><div className="blood-request-head"><span className="blood-group-badge">{request.bloodGroup || 'Blood'}</span><div><b>{request.hospitalName || 'Hospital request'} · {request.unitsRequired || 1} unit{Number(request.unitsRequired || 1)===1?'':'s'}</b><small>#{request.id} · {requestAddress(request)}</small></div><span className={`blood-status ${statusTone(status)}`}>{bloodStatus(status)}</span></div><div className="blood-meta"><span>Required · {displayDate(request.requiredAt)}</span>{Number.isFinite(Number(request.distanceKm))&&<span>{Number(request.distanceKm).toFixed(1)} km away</span>}{request.urgency==='EMERGENCY'&&<span className="blood-status">Emergency</span>}</div>{children}</article>
}
