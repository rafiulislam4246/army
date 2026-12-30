'use client'

import { useParams } from 'next/navigation'
import DrillBar from '@/components/drill/DrillBar'
import DepartmentView from '@/components/drill/DepartmentView'
import { useBoardData, useStartAtTop } from '@/components/drill/useBoardData'
import { UNASSIGNED_NAME } from '@/lib/board'
import { useNow } from '@/lib/useSnapshot'

// /board/<dept>: one department and its projects. Deep-linkable; back goes to the board at /.
export default function DepartmentPage() {
  const params = useParams<{ dept: string }>()
  const deptId = decodeURIComponent(params.dept)
  const data = useBoardData()
  useStartAtTop(deptId)
  const now = useNow()
  const name = deptId === 'unassigned'
    ? UNASSIGNED_NAME
    : data.company?.departments.find((d) => d.id === deptId)?.name ?? deptId

  return (
    <div className="drill-page">
      <DrillBar
        crumbs={[{ label: 'Departments', href: '/departments' }, { label: name }]}
        back={{ href: '/departments', label: 'Departments' }}
      />
      <div className="drill-main">
        <DepartmentView deptId={deptId} data={data} now={now} />
      </div>
    </div>
  )
}
