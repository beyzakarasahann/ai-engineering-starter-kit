import assert from 'node:assert/strict'
import { test } from 'node:test'
import { options, shortId, slug } from '../template/.ai-kit/state.mjs'

test('options: values, flags, repeated names and plain words', () => {
  const o = options(['collect', '2', '--why', 'late', '--json', '--met', '1: a', '--met', '2: b'], { many: ['met'], flags: ['json'] })
  assert.deepEqual(o, { _: ['collect', '2'], met: ['1: a', '2: b'], why: 'late', json: true })
  assert.deepEqual(options([], { many: ['met'] }), { _: [], met: [] })
})
test('options: a name at the end without its value is a mistake, not an empty value', () => {
  assert.throws(() => options(['done', '--why']), /--why needs a value/)
})
test('shortId: eight characters, the same for the same text and another for another', () => {
  assert.match(shortId('a'), /^[0-9a-f]{8}$/)
  assert.equal(shortId('a'), shortId('a'))
  assert.notEqual(shortId('a'), shortId('b'))
})
test('slug: a branch becomes one file name of bounded length', () => {
  assert.equal(slug('feat/a b'), 'feat-a-b')
  assert.equal(slug('x'.repeat(200)).length, 80)
})
