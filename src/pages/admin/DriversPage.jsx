import AdminRecordsPage from './AdminRecordsPage'

export default function DriversPage() {
  return <AdminRecordsPage title="Riders & Drivers" description="Review rider applications and current online availability." source="partners" partnerTypes={['ride', 'delivery', 'parcel_rider']} singular="Rider application" showPartnerAvailability/>
}
