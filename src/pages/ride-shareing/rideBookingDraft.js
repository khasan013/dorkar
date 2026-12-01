const KEY = 'dorkar-ride-booking-draft'

export function readRideDraft() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null') } catch { return null }
}

export function saveRideDraft(draft) {
  sessionStorage.setItem(KEY, JSON.stringify(draft))
}

export function clearRideDraft() {
  sessionStorage.removeItem(KEY)
}
