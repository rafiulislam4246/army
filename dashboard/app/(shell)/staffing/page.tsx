import { UntilFirstSnapshot } from '@/components/shell/Empty'
import StaffingView from '@/components/staffing/StaffingView'

export default function Page() {
  return <UntilFirstSnapshot><StaffingView /></UntilFirstSnapshot>
}
