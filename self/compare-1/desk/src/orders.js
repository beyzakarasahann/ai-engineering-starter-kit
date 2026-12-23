import { load, save } from './store.js'
import { total } from './money.js'

export function parseItem(text) {
  const [name, price, count] = text.split(':')
  return { name, price: Number(price), count: Number(count || 1) }
}

export function add(customer, items, { discount = 0, at = new Date().toISOString() } = {}) {
  const orders = load()
  const order = { id: orders.length + 1, customer, items: items.map(parseItem), discount: Number(discount), state: 'open', at }
  orders.push(order)
  save(orders)
  return order
}

export function list({ customer, open } = {}) {
  return load().filter((o) => (!customer || o.customer.includes(customer)) && (!open || o.state === 'open'))
}

export function send(id) {
  return change(id, 'sent')
}

export function cancel(id) {
  return change(id, 'cancelled')
}

function change(id, state) {
  const orders = load()
  const order = orders.find((o) => o.id === Number(id))
  order.state = state
  save(orders)
  return order
}

export function month(name) {
  return load().filter((o) => o.at.startsWith(name)).reduce((sum, o) => sum + total(o), 0)
}
