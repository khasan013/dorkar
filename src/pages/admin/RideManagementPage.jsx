import AdminRecordsPage from './AdminRecordsPage'

export default function RideManagementPage() {
  return <AdminRecordsPage title="Ride Management" description="Ride requests are matched automatically with the nearest online rider. Riders receive one offer at a time; declined or timed-out offers move to the next eligible rider." source="requests" serviceType="RIDE" singular="Ride request" allowStatusUpdates={false}/>
}
