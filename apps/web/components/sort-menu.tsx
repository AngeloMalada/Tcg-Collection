import { Menu } from './controls'
import { Icon } from './icons'

/** A button showing how cards are sorted, with a menu to change it. */
export function SortMenu<K extends string>(props: {
  sorts: Record<K, { label: string; short: string }>
  value: K
  onChange: (sort: K) => void
  className?: string
  /** What is sorted. */
  what?: string
}) {
  const { sorts, value } = props
  return (
    <Menu
      label={`Sort ${props.what ?? 'cards'}, now by ${sorts[value].label}`}
      align="right"
      className={`${props.className ?? 'pill'} font-mono text-ink`}
      items={(Object.keys(sorts) as K[]).map((key) => ({
        key,
        label: sorts[key].label,
        selected: key === value,
        onSelect: () => props.onChange(key),
      }))}
    >
      <Icon name="sort" className="size-3.5 text-accent" />
      {sorts[value].short}
    </Menu>
  )
}

/** Next to a search bar, and as high. */
export const besideSearch = 'pill h-[42px] px-3.5'
