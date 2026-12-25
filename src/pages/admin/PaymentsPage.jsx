import AdminLayout from './AdminLayout'
import FoodWallet from '../../components/FoodWallet'

export default function PaymentsPage() {
  return <AdminLayout title="Payments & Transactions" description="Food order fees and restaurant payouts">
    <FoodWallet admin/>
  </AdminLayout>
}
