import { UntilFirstSnapshot } from '@/components/shell/Empty'
import OrdersView from '@/components/shell/views/OrdersView'

export default function Page() {
  return <UntilFirstSnapshot><OrdersView /></UntilFirstSnapshot>
}
