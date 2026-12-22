import assert from 'node:assert/strict'
import test from 'node:test'
import { judged, lacking, lenses, understanding, QUESTIONS } from '../template/.ai-kit/judgement.mjs'
import { weaknesses } from '../template/.ai-kit/improve.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { assess, instructions } from '../template/.ai-kit/reason.mjs'
import { using } from './helpers.mjs'

const names = (f) => lenses(f).map((l) => l.split(':')[0])
test('ways of thinking follow from the problem, and a small task gets none', () => {
  assert.deepEqual(names({ kind: 'bug' }), ['cause, not coincidence'])
  assert.deepEqual(names({ kind: 'new feature', adds: true, effort: 2 }), ['without it'])
  assert.deepEqual(names({ kind: 'user experience', proof: 0.5 }), ['the way of a person', 'what you have not seen'])
  assert.equal(names({ kind: 'bug', failures: 2, adds: true, users: 9, structural: true, proof: 0.1 }).length, 3, 'never all of them')
  assert.deepEqual(assess({ kind: 'bug', effort: 1 }, DEFAULTS).lenses, [])
  const a = assess({ kind: 'architecture', effort: 4, structural: true, risk: 'medium' }, DEFAULTS)
  assert.match(instructions({ key: 'x', failures: [], ...a }, DEFAULTS), /Ask here above all:\n- the second consequence: [\s\S]*- the whole: /)
})
test('what is known about the product, and what has to be asked again', () => {
  const u = understanding([{ question: QUESTIONS.purpose, answer: 'a', state: 'holds' }, { question: QUESTIONS.limits, answer: 'b', state: 'outdated' }])
  assert.deepEqual([u.known.map((x) => x.key), u.open.length, u.open.find((x) => x.key === 'limits').outdated], [['purpose'], 5, true])
})
test('the judgement is judged by what became of the tasks', () => {
  assert.deepEqual(judged([{ id: 'a', state: 'done' }]), [])
  const t = (id, more) => ({ id, idea: true, state: 'done', kind: 'bug', tries: [{}], ...more })
  const all = [t('a', { large: true, useful: { seen: true }, minutes: 20, expected: 10 }), t('b', { large: true, useful: { seen: false }, minutes: 30, expected: 10 }), t('c', { minutes: 20, expected: 10, missing: { part: 'places', what: 'the route' } }), t('d', { state: 'rejected', why: 'it existed' })]
  const said = judged(all).join('\n')
  for (const part of [/4 ideas were taken up: 3 built, 1 turned out/, /more than 200% of what was expected/, /lacked something in 1 of 4: places 1/, /worth it, was seen in 1 of 2 larger ones; of the rest nobody knows/]) assert.match(said, part)
  const found = (list) => weaknesses({ attempts: list, skills: ['improve-codebase'] }, DEFAULTS).map((w) => w.key)
  assert.deepEqual(found(all), [], 'one is no pattern')
  const lacks = ['e', 'f', 'g'].map((id) => t(id, { missing: { part: 'places', what: 'the route' } }))
  assert.deepEqual(found([...all, ...lacks]), ['task texts, places'])
  assert.deepEqual(found(['h', 'i', 'j'].map((id) => t(id, { state: 'rejected', why: 'existed' }))), ['discovery'])
  assert.deepEqual(lacking('Places: the route'), { part: 'places', what: 'the route' })
  assert.throws(() => lacking('the route'), /part is one of/)
})
test('installed: a larger task is not closed before somebody says whether it was worth it', () => using({ 'src/a.js': "export const orders = 'list'\n", 'src/index.js': "import { orders } from './a.js'\norders\n" }, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'own', run: 'sh -c true', when: ['src/**'] }], autonomy: { mode: 'autonomous', kinds: ['*'] } })
  r.merged(); r.run('switch', '-qc', 'auto/x')
  const idea = { title: 'Cancel an order', type: 'missing functionality', who: 'a customer', problem: 'Nothing takes an order back.', solution: 'A cancel action.', instead: 'a phone call', nothing: 'they phone', success: 'nobody phones for it', mustNot: ['a sent order stays'], evidence: [{ at: 'src/a.js', has: "export const orders = 'list'" }, { absent: 'cancel' }], value: 5, impact: 5, innovation: 2, technical: 2, effort: 2, risk: 'low', files: ['src/a.js'], requirements: ['cancel'], criteria: [{ text: 'cancels', check: 'grep -q cancel src/a.js' }] }
  const put = r.node('.ai-kit/discover.mjs', ['propose', '-'], JSON.stringify([idea]))
  assert.equal(put.code, 0, put.out)
  const pilot = (...a) => r.node('.ai-kit/autopilot.mjs', a).out
  pilot('start')
  const task = pilot('next')
  assert.match(task, /Worth it when[\s\S]*Ask here above all:\n- without it: [\s\S]*--useful/)
  const id = JSON.parse(r.read('.git/ai-kit-learning/autopilot.json')).open
  r.node('.ai-kit/reason.mjs', ['decide', '-'], JSON.stringify({ options: [{ name: 'a', how: 'add cancel' }], choice: 'a', because: 'small', fails: 'sent orders', assumptions: [] }))
  r.write('src/a.js', "export const orders = 'list'\nexport const cancel = 1\n"); r.commit(`feat: cancel\n\nTask: ${id}`)
  assert.match(pilot('done', id, '--did', 'added cancel'), /not judged yet:\n- --useful: this was to be worth it when "nobody phones for it"/)
  assert.match(pilot('done', id, '--did', 'added cancel', '--useful', 'later: when shops used it for a month', '--missing', 'limits: which orders were sent'), /KEPT/)
  assert.match(pilot('report'), /What it was good for:\n- \w+: NOT KNOWN YET \(later: when shops/)
  const kept = JSON.parse(r.read('.git/ai-kit-learning/attempts.jsonl').trim().split('\n').at(-1))
  assert.deepEqual([kept.idea, kept.large, kept.useful.seen, kept.missing.part], [true, true, false, 'limits'])
}))
