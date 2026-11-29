import parcelArtwork from '../../assets/percel-delevary.png'
import './ParcelServiceSection.css'

export default function ParcelServiceSection() {
  return <section className="public-parcel-section" aria-labelledby="public-parcel-title">
    <div className="public-parcel-copy">
      <span className="eyebrow">PARCEL DELIVERY IN DHAKA</span>
      <h2 id="public-parcel-title">Send a parcel across the city</h2>
      <p>Set your pickup and drop-off locations, add recipient details, and see the delivery fare before placing your request.</p>
      <div className="public-parcel-actions">
        <a className="button primary" href="/parcel/booking">Book a parcel delivery</a>
        <a className="button outline" href="/parcel/tracking">Track a parcel</a>
      </div>
      <small>Parcel delivery is currently available within Dhaka city.</small>
    </div>
    <img src={parcelArtwork} alt="Parcel ready for delivery" />
  </section>
}
