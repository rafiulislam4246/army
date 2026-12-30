import { UntilFirstSnapshot } from '@/components/shell/Empty'
import ApprovalsView from '@/components/shell/views/ApprovalsView'

export default function Page() {
  return <UntilFirstSnapshot><ApprovalsView /></UntilFirstSnapshot>
}
