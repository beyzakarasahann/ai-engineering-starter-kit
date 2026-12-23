// Before 1.2 the list was drawn as boxes.
export function box(order) {
  const line = '-'.repeat(40)
  return `${line}\n| #${order.id} ${order.customer}\n| ${order.state}\n${line}`
}
