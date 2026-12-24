import { useCallback, useEffect, useState } from 'react'
import { readAuthSession } from '../../auth/session'
import { createSupportTicket, getMySupportTickets, sendContactMessage } from '../../services/supportApi'
import './SupportDesk.css'

const topics = ['RIDE', 'FOOD', 'PARCEL', 'BLOOD_DONATION', 'ACCOUNT', 'PAYMENT', 'CONTACT', 'OTHER']
const contactSubjects = ['Order Issue', 'Payment Problem', 'Account Problem', 'Technical Issue', 'Delivery/Rider Issue', 'Feedback or Suggestion', 'Other']
const label = value => String(value || '').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())

export default function SupportDesk({ contact = false }) {
  const session = readAuthSession()
  const token = session?.accessToken
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const load = useCallback(async signal => {
    if (!token || contact) return
    setLoading(true)
    setError('')
    try {
      const rows = await getMySupportTickets(token, signal)
      if (!signal?.aborted) setTickets(Array.isArray(rows) ? rows : [])
    } catch (reason) {
      if (reason.name !== 'AbortError') setError(reason.message || 'Could not load tickets.')
    } finally { if (!signal?.aborted) setLoading(false) }
  }, [token, contact])
  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
    return () => controller.abort()
  }, [load])
  const submit = async event => {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setBusy(true)
    setFeedback(null)
    try {
      const result = contact ? await sendContactMessage(values) : await createSupportTicket(values, token)
      setFeedback({ ok: true, text: result?.id ? `Ticket #${result.id} submitted.` : 'Your message was submitted.' })
      form.reset()
      if (!contact) await load()
    } catch (reason) {
      setFeedback({ ok: false, text: reason.message || 'Could not submit your request. Please try again.' })
    } finally { setBusy(false) }
  }
  return <section className="support-desk">
    <div className="support-desk-card">
      <h2>{contact ? 'Send a message' : 'Create a support ticket'}</h2>
      <form onSubmit={submit}>
        <label>Name<input name="name" required maxLength={120} defaultValue={session?.user?.name || ''}/></label>
        <label>{contact ? 'Email' : 'Email or phone'}<input name={contact ? 'email' : 'contact'} type={contact ? 'email' : 'text'} required maxLength={190} defaultValue={contact ? session?.user?.email || '' : session?.user?.email || session?.user?.phone || ''}/></label>
        {contact ? <><label>Phone (optional)<input name="phone" type="tel" maxLength={20} defaultValue={session?.user?.phone || ''}/></label><label>Subject<select name="subject" required defaultValue=""><option value="" disabled>Select a subject</option>{contactSubjects.map(subject => <option key={subject}>{subject}</option>)}</select></label></>
          : <label>Topic<select name="topic" defaultValue="OTHER">{topics.map(topic => <option key={topic} value={topic}>{label(topic)}</option>)}</select></label>}
        <label>Message<textarea name="message" required maxLength={5000} rows={5}/></label>
        <button className="button primary" disabled={busy}>{busy ? 'Submitting…' : contact ? 'Send message' : 'Submit ticket'}</button>
        {feedback && <p role={feedback.ok ? 'status' : 'alert'} className={feedback.ok ? 'success' : 'failure'}>{feedback.text}</p>}
      </form>
    </div>
    {!contact && <div className="support-desk-card"><header><h2>My tickets</h2>{token && <button type="button" onClick={() => load()} disabled={loading}>Refresh</button>}</header>
      {!token ? <p><a href="/login">Sign in</a> to view your ticket history.</p> : loading ? <p role="status">Loading tickets…</p> : error ? <p role="alert">{error}</p> : tickets.length ? tickets.map(ticket => <article key={ticket.id}><b>#{ticket.id} · {label(ticket.topic)}</b><span>{label(ticket.status)}</span><p>{ticket.message}</p></article>) : <p>No tickets yet.</p>}
    </div>}
  </section>
}
