import { useMemo } from 'react'
import { Book } from '@/types/book'
import { BasePieChart, PieSlice } from './BasePieChart'

interface Props {
  sheet: string
  records: Book[]
  // 絞り込みを解除するときは null を渡す
  setFilter: (filter: string | null) => void
}

export function CategoryPieChart({ sheet, records, setFilter }: Props) {
  const data: PieSlice[] = useMemo(() => {
    const categories: Record<string, number> = {}
    records.forEach((record) => {
      const category = record.category
      if (category in categories) {
        categories[category] = categories[category] + 1
      } else {
        categories[category] = 1
      }
    })
    return Object.keys(categories).map((name) => {
      const value = categories[name]
      const percent = (value / records.length) * 100
      return { name, value, percent }
    })
  }, [records])

  return (
    <div style={{ width: '100%', height: '300px' }} key={sheet}>
      <BasePieChart
        data={data}
        outerRadius={100}
        onSelect={setFilter}
        onDeselect={() => setFilter(null)}
      />
    </div>
  )
}
