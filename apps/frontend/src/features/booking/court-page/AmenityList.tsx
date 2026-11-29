import { CheckIcon } from './icons'

export default function AmenityList({ items }: { items: string[] }) {
  return (
    <ul className="booking-amenities">
      {items.map((item) => (
        <li key={item}>
          <CheckIcon />
          {item}
        </li>
      ))}
    </ul>
  )
}
