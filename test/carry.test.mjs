import assert from 'node:assert/strict'
import { test } from 'node:test'
import { carry } from '../template/.ai-kit/discover.mjs'
import { barredCommand } from '../template/.ai-kit/limits.mjs'
import { ineligible } from '../template/.ai-kit/autopilot.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { using } from './helpers.mjs'

const A = 'aaaaaaaa'
const B = 'bbbbbbbb'
const idea = (id, more = {}) => ({
  id, title: 'Cancel an order', type: 'missing functionality', who: 'a customer', problem: 'nothing takes it back', solution: 'a cancel action', instead: 'a phone call',
  nothing: 'the shop phones and corrects it by hand', success: 'fewer orders are corrected by hand within a month', mustNot: ['an order that was sent is not cancelled'],
  evidence: [{ at: 'src/a.js:1', has: 'export const a = 1' }], value: 4, impact: 4, innovation: 2, technical: 1, effort: 2, risk: 'low', files: ['src/a.js'], requirements: ['before it is sent'], criteria: [{ text: 'it can be cancelled', check: 'node --test' }], ...more,
})
const answer = (state, day, more = {}) => ({ state, kind: 'bug', title: 't', files: [], at: `2026-01-0${day}T00:00:00.000Z`, ...more })
const sent = (ideas = {}, decisions = {}) => JSON.stringify({ version: 1, ideas, decisions })
const here = (ideas = {}, decisions = {}) => ({ ideas, decisions, looked: { product: { at: 'x' } } })

test('carry: new ideas are added, known ones and the sides stay', () => {
  const kept = here({ [A]: idea(A, { title: 'mine' }) })
  assert.deepEqual(carry(sent({ [A]: idea(A), [B]: idea(B) }), kept), { ideas: 1, answers: 0 })
  assert.deepEqual([kept.ideas[A].title, kept.ideas[B].title], ['mine', 'Cancel an order'])
  assert.deepEqual(kept.looked, { product: { at: 'x' } })
})
test('carry: of two answers the later one counts, and the same one twice is nothing new', () => {
  const kept = here({}, { [A]: answer('dismissed', 2), [B]: answer('blocked', 2) })
  const text = sent({}, { [A]: answer('done', 1), [B]: answer('done', 3) })
  assert.equal(carry(text, kept).answers, 1)
  assert.deepEqual([kept.decisions[A].state, kept.decisions[B].state], ['dismissed', 'done'])
  assert.equal(carry(text, kept).answers, 0)
})
test('carry: a file from elsewhere opens nothing that was closed or put off here', () => {
  const far = '2999-01-01'
  const tries = [answer('deferred', 9, { until: '2020-01-01' }), answer('deferred', 9, { until: far }), answer('blocked', 9), answer('done', 9), answer('deferred', 9, { until: '2020-01-01', at: '2099-01-01T00:00:00Z' })]
  for (const d of tries) { const kept = here({}, { [A]: answer('dismissed', 2) }); assert.equal(carry(sent({}, { [A]: d }), kept).answers, 0, JSON.stringify(d)); assert.equal(kept.decisions[A].state, 'dismissed') }
  const late = here({}, { [A]: answer('deferred', 2, { until: far }) })
  assert.equal(carry(sent({}, { [A]: answer('deferred', 9, { until: '2998-01-01' }) }), late).answers, 0)
  assert.equal(carry(sent({}, { [A]: answer('blocked', 9) }), late).answers, 0)
  assert.equal(carry(sent({}, { [B]: answer('dismissed', 9, { at: '2099-01-01T00:00:00Z' }) }), here()).answers, 0, 'a time that has not come')
  assert.equal(carry(sent({}, { [A]: answer('dismissed', 9) }), late).answers, 1, 'a no may still come in')
  const l = { mode: 'autonomous' }
  assert.match(barredCommand(['node', '.ai-kit/discover.mjs', 'import', 'x.json'], l), /not the run/)
  assert.match(barredCommand(['node', '.ai-kit/discover.mjs', '--json', 'accept', A], l), /not the run/)
})
test('carry: a rejected idea under another id is held back from a run', () => {
  const kept = here({ [A]: idea(A) }, { [A]: answer('dismissed', 2, { title: 'Cancel an order' }) })
  carry(sent({ [B]: idea(B), cccccccc: idea('cccccccc', { title: 'Print a parcel label', problem: 'labels are typed', solution: 'a printed label', files: ['src/b.js'] }) }), kept)
  assert.equal(kept.ideas[B].despite.id, A)
  assert.equal(kept.ideas.cccccccc.despite, undefined, 'another idea comes in as it is')
  const run = { limits: { mode: 'autonomous', kinds: ['*'], scope: ['**'], protect: [] }, accepted: [], tasks: [] }
  assert.match(ineligible({ id: B, idea: kept.ideas[B] }, run, DEFAULTS, []), /for the owner/)
})
test('carry: a yes is not taken over, and one given here stays', () => {
  const kept = here()
  assert.deepEqual(carry(sent({ [A]: idea(A) }, { [A]: answer('accepted', 9, { agreed: true }), [B]: answer('done', 1, { agreed: true }) }), kept), { ideas: 1, answers: 1 })
  assert.equal(kept.decisions[A], undefined)
  assert.equal(kept.decisions[B].state, 'done')
  assert.ok(!('agreed' in kept.decisions[B]))
  const mine = here({}, { [A]: answer('accepted', 1, { agreed: true }), [B]: answer('done', 1, { agreed: true }) })
  carry(sent({}, { [A]: answer('dismissed', 9), [B]: answer('dismissed', 9) }), mine)
  assert.deepEqual(mine.decisions[A], answer('accepted', 1, { agreed: true }))
  assert.deepEqual([mine.decisions[B].state, mine.decisions[B].agreed], ['dismissed', true])
})
test('carry: what is no export of version 1 is refused and changes nothing', () => {
  const bad = ['', '{', 'null', '[]', '{"version":2,"ideas":{},"decisions":{}}', '{"version":1,"ideas":{}}', '{"version":1,"ideas":[],"decisions":{}}',
    sent({ [B]: idea(B), [A]: idea(A, { evidence: undefined }) }), sent({ [B]: idea(A) }), sent({ 'x; rm y': idea('x; rm y') }), sent({ [B]: idea(B) }, { [A]: answer('approved', 1) }), sent({}, { [A]: answer('done', 1, { at: 'soon' }) })]
  for (const text of bad) {
    const kept = here()
    assert.throws(() => carry(text, kept), /no export of version 1/, text)
    assert.deepEqual(kept, here(), text)
  }
})
test('installed: a backlog moves to another clone', () => using({ 'src/a.js': 'export const a = 1\n' }, (from) => using({ 'src/a.js': 'export const a = 1\n' }, (to) => {
  for (const r of [from, to]) { r.kit('install', '--with', 'intelligence'); r.merged() }
  const d = (r, args, input) => r.node('.ai-kit/discover.mjs', args, input)
  const { id: _, ...entry } = idea(A, { evidence: [{ at: 'src/a.js:1', has: 'export const a = 1' }, { absent: 'cancel', in: 'src/**' }] })
  const added = d(from, ['propose', '-', '--looked', 'product'], JSON.stringify([entry]))
  const id = /added +(\w{8})/.exec(added.out)?.[1]
  assert.ok(id, added.out)
  assert.equal(d(from, ['accept', id]).code, 0)
  const out = d(from, ['export']).stdout
  assert.deepEqual(Object.keys(JSON.parse(out)), ['version', 'ideas', 'decisions'])
  assert.equal(JSON.parse(out).decisions[id].state, 'accepted')
  to.write('moved.json', out)
  assert.match(d(to, ['import', 'moved.json']).out, /1 ideas, 0 answers/)
  assert.equal(JSON.parse(d(to, ['next', '--json']).stdout)[0].needsOwner, true)
  const before = d(to, ['export']).stdout
  // The same entry, marked: nobody here has read its commands.
  assert.deepEqual(JSON.parse(before).ideas, { [id]: { ...JSON.parse(out).ideas[id], foreign: true } })
  for (const args of [['import', 'gone.json'], ['import', '-']]) {
    const refused = d(to, args, '{"version":2}')
    assert.equal(refused.code, 2)
    assert.ok(refused.out)
    assert.equal(d(to, ['export']).stdout, before)
  }
})))
