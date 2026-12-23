import assert from 'node:assert/strict'
import test from 'node:test'
import { back, lend, list } from '../src/shelf.js'
test('a loan is listed until it comes back', () => {
  const l = lend([], 'Dune', 'Ada', '2026-01-01')
  assert.equal(list(l), 'Dune: Ada')
  assert.deepEqual(back(l, 'Dune'), [])
})
