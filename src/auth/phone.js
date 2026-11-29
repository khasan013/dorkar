export function normalizeBangladeshPhone(value) {
  let digits = String(value || '').replace(/\D/g, '')

  if (digits.startsWith('00880')) digits = digits.slice(5)
  else if (digits.startsWith('0088')) digits = digits.slice(4)
  else if (digits.startsWith('880')) digits = digits.slice(3)
  else if (digits.startsWith('88')) digits = digits.slice(2)

  if (digits.length === 10 && digits.startsWith('1')) digits = `0${digits}`
  return /^01[3-9]\d{8}$/.test(digits) ? digits : null
}

export function toBangladeshE164(value) {
  const localNumber = normalizeBangladeshPhone(value)
  return localNumber ? `+880${localNumber.slice(1)}` : null
}
