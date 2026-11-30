import AdminRecordsPage from './AdminRecordsPage'

export default function DriversPage() {
  return <AdminRecordsPage title="Riders & Drivers" description="Review food delivery, parcel delivery, and ride-share partner applications." source="partners" partnerTypes={['ride', 'delivery', 'parcel_rider']} singular="Rider application"/>
}
