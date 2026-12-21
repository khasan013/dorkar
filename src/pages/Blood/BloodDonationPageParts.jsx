export function BloodAction({ href, icon, title, text }) {
  return <a className="blood-action" href={href}><span className="blood-action-icon" aria-hidden="true">{icon}</span><span><b>{title}</b><small>{text}</small></span><span aria-hidden="true">›</span></a>
}
