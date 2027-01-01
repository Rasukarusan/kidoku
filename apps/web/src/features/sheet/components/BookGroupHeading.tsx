interface Props {
  label: string
  count: number
}

export const BookGroupHeading: React.FC<Props> = ({ label, count }) => (
  <div className="flex items-baseline gap-2 text-gray-700">
    <span className="text-base font-bold">{label}</span>
    <span className="text-sm text-gray-500">{count}冊</span>
  </div>
)
