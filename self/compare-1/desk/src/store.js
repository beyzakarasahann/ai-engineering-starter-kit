import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const file = () => process.env.DESK_FILE || 'orders.json'

export function load() {
  if (!existsSync(file())) return []
  try {
    return JSON.parse(readFileSync(file(), 'utf8'))
  } catch {
    return []
  }
}

export function save(orders) {
  writeFileSync(file(), JSON.stringify(orders, null, 2))
}
