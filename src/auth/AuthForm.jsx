import { useState } from 'react'
import { getPostLoginPath, saveAuthSession } from './session'
import { toBangladeshE164 } from './phone'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'https://dorker-backend.onrender.com').trim().replace(/\/$/, '')

const fieldLabels = {
  name: 'Name',
  phone: 'Phone number',
  email: 'Email address',
  dateOfBirth: 'Date of birth',
  bloodGroup: 'Blood group',
  gender: 'Gender',
  willingToDonate: 'Blood donor consent',
  password: 'Password',
}

function localToday() {
  const date = new Date()
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 10)
}

function getResponseError(response, result, isRegister) {
  const fieldErrors = result?.data?.fields || result?.errors || result?.data?.errors
  if (fieldErrors && typeof fieldErrors === 'object') {
    const messages = Object.entries(fieldErrors)
      .map(([field, message]) => `${fieldLabels[field] || field}: ${Array.isArray(message) ? message.join(', ') : message}`)
      .filter((entry) => !entry.endsWith(': '))
    if (messages.length) return messages.join(' ')
  }

  if (response.status === 401 && result?.message?.toLowerCase() === 'authentication is required') {
    return isRegister
      ? 'Account creation is temporarily unavailable. Please try again later.'
      : 'Sign-in is temporarily unavailable. Please try again later.'
  }
  if (response.status === 401) {
    return isRegister
      ? 'We could not create your account. Please try again or contact support.'
      : 'Phone number or password is incorrect. Please check both and try again.'
  }
  if (response.status === 403) return 'This account does not have permission to continue.'
  if (response.status === 404 && !result?.message) {
    return isRegister ? 'The registration service is unavailable. Please try again later.' : 'No account was found for this phone number. Create an account to get started.'
  }
  if (response.status === 409) return 'An account already exists with this phone number or email. Try signing in instead.'
  if (response.status === 429) return 'Too many attempts. Please wait a few minutes and try again.'
  if (response.status >= 500) return 'The service is temporarily unavailable. Please try again shortly.'
  if (result?.message && result.message !== 'Request validation failed') return result.message
  if (response.status === 400) return 'Please check the information you entered and try again.'
  return `Request could not be completed (HTTP ${response.status}). Please try again.`
}

export default function AuthForm({ path }) {
  const isRegister = path === '/register'
  const [values, setValues] = useState({ name: '', phone: '', email: '', bloodGroup: '', dateOfBirth: '', gender: '', willingToDonate: false, password: '' })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const update = (event) => {
    setValues((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    const phone = toBangladeshE164(values.phone)
    if (!phone) {
      setError('Enter a valid Bangladesh mobile number, such as 01XXXXXXXXX or +8801XXXXXXXXX.')
      return
    }
    setSubmitting(true)

    try {
      const endpoint = isRegister ? 'register' : 'login'
      const payload = isRegister
        ? { name: values.name.trim(), phone, email: values.email.trim() || null, bloodGroup: values.bloodGroup || null, dateOfBirth: values.dateOfBirth, gender: values.gender || null, willingToDonate: Boolean(values.willingToDonate), password: values.password }
        : { phone, password: values.password }
      const response = await fetch(API_BASE_URL + '/api/v1/auth/' + endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const result = await response.json().catch(() => null)

      if (!response.ok || result?.success === false) {
        throw new Error(getResponseError(response, result, isRegister))
      }

      const auth = result?.data
      if (!auth?.accessToken || !auth?.user) {
        throw new Error('The server response was incomplete. Please try again.')
      }

      saveAuthSession(auth)
      if (auth.user.mustChangePassword) {
        window.location.replace('/change-password')
        return
      }
      window.location.replace(getPostLoginPath(auth.user))
    } catch (requestError) {
      setError(requestError instanceof TypeError
        ? 'Could not connect to Dorkar. Make sure the backend is running, then try again.'
        : requestError.message || 'Sign in failed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="form-card auth-api-form" onSubmit={submit}>
      <div className="fields-grid">
        {isRegister && <label className="form-field">
          <span>Full name</span>
          <input name="name" value={values.name} onChange={update} placeholder="Your name" autoComplete="name" required maxLength={120}/>
        </label>}
        <label className="form-field">
          <span>Phone number</span>
          <input name="phone" value={values.phone} onChange={update} placeholder="01XXXXXXXXX or +8801XXXXXXXXX" type="tel" inputMode="tel" autoComplete="tel" maxLength={24} title="Enter a Bangladesh number with or without the +880 country code" required/>
        </label>
        {isRegister && <label className="form-field">
          <span>Email address <small>(optional)</small></span>
          <input name="email" value={values.email} onChange={update} placeholder="you@example.com" type="email" autoComplete="email" maxLength={190}/>
        </label>}
        {isRegister && <div className="auth-register-pair">
          <label className="form-field">
            <span>Blood group <small>(optional)</small></span>
            <select name="bloodGroup" value={values.bloodGroup} onChange={update}>
              <option value="">Select blood group</option>
              {['A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'].map(group => <option key={group} value={group.replace('−', '-')}>{group}</option>)}
            </select>
          </label>
          <label className="form-field">
            <span>Date of birth <b className="auth-required-mark">*</b></span>
            <input name="dateOfBirth" type="date" value={values.dateOfBirth} onChange={update} max={localToday()} required autoComplete="bday"/>
          </label>
        </div>}
        {isRegister && <label className="form-field">
          <span>Gender <small>(optional)</small></span>
          <select name="gender" value={values.gender} onChange={update}>
            <option value="">Select gender</option>
            <option value="FEMALE">Female</option>
            <option value="MALE">Male</option>
          </select>
        </label>}
        {isRegister && <label className="auth-donor-consent">
          <input name="willingToDonate" type="checkbox" checked={values.willingToDonate} onChange={event => setValues(current => ({ ...current, willingToDonate: event.target.checked }))}/>
          <span className="auth-donor-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 21s-8-4.4-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6.6-8 11-8 11Z"/><path d="M12 9v6m-3-3h6"/></svg></span>
          <span><b>I want to donate blood if needed</b><small>You may be contacted for a matching request. You can change this later; opting in does not confirm medical eligibility or availability.</small></span>
        </label>}
        {isRegister && values.willingToDonate && !values.bloodGroup && <small className="auth-donor-reminder">Add your blood group if you want to be considered for matching.</small>}
        <label className="form-field">
          <span>Password</span>
          <input name="password" value={values.password} onChange={update} placeholder="At least 8 characters" type="password" autoComplete={isRegister ? 'new-password' : 'current-password'} required minLength={isRegister ? 8 : undefined} maxLength={72}/>
        </label>
      </div>
      <button className="button primary" type="submit" disabled={submitting}>
        {submitting ? 'Please wait…' : isRegister ? 'Create account ' : 'Sign in '}
     </button>
      {error && <p className="form-notice auth-error" role="alert" aria-live="polite">{error}</p>}
    </form>
  )
}
