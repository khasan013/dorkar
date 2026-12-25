import AdminLayout from './AdminLayout'
import RestaurantEarnings from '../../components/RestaurantEarnings'

export default function RestaurantEarningsPage() {
  return <AdminLayout title="Restaurant Earnings" description="Review brand and outlet balances and record completed transfers.">
    <RestaurantEarnings admin/>
  </AdminLayout>
}
