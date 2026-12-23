export const TAX = 0.2

export const round = (n) => Math.round(n * 100) / 100

export function total(order) {
  const goods = order.items.reduce((sum, item) => sum + round(item.price * item.count), 0)
  const taxed = round(goods * (1 + TAX))
  return round(taxed - goods * ((order.discount || 0) / 100))
}

export const format = (n) => n.toFixed(2)
