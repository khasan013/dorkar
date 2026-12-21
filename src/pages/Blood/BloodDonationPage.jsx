import { BloodAction } from './BloodDonationPageParts'
import { BloodPage } from './BloodShared'

export default function BloodDonationPage() {
  return <BloodPage title="Blood Donation" description="Find a donor, manage your donor profile, and follow your blood requests.">
    <section className="blood-hero"><div><h2>Help someone when it matters</h2><p>Register as an available donor or create a request. Dorkar matches eligible donors by blood group and location.</p></div><span className="blood-hero-icon" aria-hidden="true">♥</span></section>
    <div className="blood-actions">
      <BloodAction href="/blood/donor-profile" icon="♥" title="Donor Profile" text="Set your blood group, area, and availability."/>
      <BloodAction href="/blood/donors" icon="⌕" title="Find Donors" text="Search available donor profiles by blood group and area."/>
      <BloodAction href="/blood/request" icon="＋" title="Request Blood" text="Ask eligible donors near the hospital to respond."/>
      <BloodAction href="/blood/requests" icon="▤" title="My Blood Requests" text="Track request status and coordinate with an accepted donor."/>
      <BloodAction href="/blood/matches" icon="♡" title="Matched Requests" text="Review offers sent to your donor profile."/>
    </div>
    <p className="blood-profile-note">Dorkar does not determine medical compatibility or donor eligibility. Confirm these with qualified medical professionals.</p>
  </BloodPage>
}
