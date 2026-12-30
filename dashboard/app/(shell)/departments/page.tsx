import { UntilFirstSnapshot } from '@/components/shell/Empty'
import DepartmentsView from '@/components/shell/views/DepartmentsView'

export default function Page() {
  return <UntilFirstSnapshot><DepartmentsView /></UntilFirstSnapshot>
}
