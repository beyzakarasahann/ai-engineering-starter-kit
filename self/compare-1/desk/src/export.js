import { writeFileSync } from 'node:fs'
import { load } from './store.js'
import { format, total } from './money.js'

export function toCsv(orders) {
  const rows = orders.map((o) => [o.id, o.customer, o.items.map((i) => `${i.count}x ${i.name}`).join(' '), format(total(o)), o.state, o.at.slice(0, 10)])
  return [['id', 'customer', 'items', 'total', 'state', 'date'], ...rows].map((r) => r.join(',')).join('\n')
}

export const exportTo = (path) => writeFileSync(path, toCsv(load()))
