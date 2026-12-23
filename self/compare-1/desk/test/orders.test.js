import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { add, list, send } from '../src/orders.js'
import { total } from '../src/money.js'

test('an order is added, listed and sent', () => {
  process.env.DESK_FILE = join(mkdtempSync(join(tmpdir(), 'desk-')), 'orders.json')
  const order = add('Ada', ['Lamp:10:2'])
  assert.equal(list().length, 1)
  assert.equal(send(order.id).state, 'sent')
})

test('the total has tax', () => {
  assert.equal(total({ items: [{ price: 10, count: 2 }] }), 24)
})
