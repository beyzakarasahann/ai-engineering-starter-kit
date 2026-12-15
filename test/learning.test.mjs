import assert from 'node:assert/strict'
import { test } from 'node:test'
import { brake, choose } from '../template/.ai-kit/autopilot.mjs'
import { brief, candidates, rank, top, trust } from '../template/.ai-kit/discover.mjs'
import { effect, proposals, signature } from '../template/.ai-kit/learn.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { lessons, main as memory, relevant } from '../template/.ai-kit/memory.mjs'
import { main as plan, problems } from '../template/.ai-kit/plan.mjs'
import { checks, quality } from '../template/.ai-kit/quality.mjs'
import { using } from './helpers.mjs'

const repo = (files) => ({ paths: Object.keys(files), text: (p) => files[p] ?? '' })
const commit = (subject, ...files) => ({ commit: 'abc1234', subject, repair: /^fix/.test(subject), files })
const CODE = { 'src/hot.js': 'if (a) {} else if (b && c) {}\n'.repeat(10), 'src/calm.js': 'x\n', 'api/far.js': 'y\n', 'test/calm.test.js': 'calm' }
const LOG = [...Array(5).fill(commit('fix: total', 'src/hot.js', 'api/far.js', 'test/hot_spec.test.js')), commit('feat: a', 'src/calm.js'), commit('feat: b', 'src/calm.js', 'test/calm.test.js')]
const Q = quality(repo(CODE), LOG, { c: DEFAULTS })

test('quality: hotspots, missing tests, distant files that change together', () => {
  assert.equal(Q.hot[0].path, 'src/hot.js')
  assert.equal(Q.hot[0].repairs, 5)
  assert.deepEqual(Q.hot[0].tests, [])
  assert.deepEqual(Q.hot.find((x) => x.path === 'src/calm.js').tests, ['test/calm.test.js'])
  assert.deepEqual(Q.coupled.map((p) => [p.a, p.b]), [['api/far.js', 'src/hot.js']])
})
const run = (id, day, failed, branch = 'a', text = 'TypeError: x is undefined') => ({ at: `2026-01-${day}T10:00:00Z`, id, branch, result: failed ? 'failed' : 'passed', ...(failed ? { failed: 'test', signature: signature('test', text) } : {}), steps: [{ name: 'test', ok: !failed, seconds: 2 }], files: ['src/hot.js'] })
test('quality: a check that fails and passes on equal code is named', () => {
  const r = checks([run('1', '01', true), run('1', '02', false), run('2', '03', false, 'b')])
  assert.deepEqual(r.flaky, ['test'])
  assert.equal(r.first, 0.5)
})
test('learn: equal failures are one, also with other numbers; ten runs of one state count once', () => {
  assert.equal(signature('t', 'ok\n/Users/a/x/src/a.js:12 Error: 5 of 7 deadbeef1'), signature('t', '/home/b/src/a.js:99 Error: 1 of 2 cafebabe2'))
  const one = proposals({ runs: Array(10).fill(run('1', '01', true)), audits: [], commits: [], known: [] })
  assert.deepEqual(one, [])
  const two = proposals({ runs: [run('1', '01', true), run('2', '02', true, 'b')], audits: [], commits: LOG, known: [] })
  assert.deepEqual(two.map((p) => p.kind), ['repeated failure', 'repaired again and again', 'repaired again and again'])
  assert.match(two[0].proposal, /--stops/)
  const audits = [1, 2].map((n) => ({ verdict: 'REJECT', findings: [`src/hot.js:${n} blocking`] }))
  assert.equal(proposals({ runs: [], audits, commits: [], known: [] })[0].kind, 'repeated review finding')
})
test('learn: a lesson is judged by what happened after it', () => {
  const lesson = { id: 'l', lesson: 'x', stops: 'TypeError', added: '2026-01-05' }
  const good = ['06', '07', '08', '09', '10'].map((d, i) => run(`n${i}`, d, false))
  assert.equal(effect([lesson], [run('1', '01', true), ...good])[0].word, 'stopped')
  assert.match(effect([lesson], [run('1', '01', true), ...good, run('9', '11', true)])[0].word, /DID NOT HELP/)
  assert.equal(effect([lesson], [run('1', '01', true)])[0].word, 'too early to say')
})
test('memory: needs a reason, joins what is known, fits by path and topic, expires, refuses keys', () => using({ 'src/orders/a.js': '1' }, (r) => {
  const m = (...args) => memory(args, r.dir, DEFAULTS)
  assert.throws(() => m('add', 'Store times in UTC'), /--when/)
  assert.match(m('add', 'Store order times in UTC', '--when', 'src/orders/**, time zone', '--why', 'PR 12: totals off by a day'), /added/)
  assert.match(m('add', 'Store all order times in UTC', '--when', 'src/new/**', '--why', 'again'), /now seen 2 times/)
  assert.throws(() => m('add', 'use it', '--when', 'x', '--why', `key sk-ant-${'a1B2'.repeat(10)}`), /key/i)
  const [l] = lessons(r.dir, DEFAULTS)
  assert.equal(relevant([l], { files: ['src/orders/a.js'], c: DEFAULTS }).length, 1)
  assert.equal(relevant([l], { text: 'which time zone is this', c: DEFAULTS }).length, 1)
  assert.equal(relevant([l], { files: ['src/other.js'], text: 'button colour', c: DEFAULTS }).length, 0)
  assert.match(m('check').text, /nothing matches src\/new/)
  r.write('LESSONS.md', r.read('LESSONS.md').replace(/checked: .*/, 'checked: 2020-01-01'))
  assert.match(m('find', 'src/orders/a.js'), /NOT CONFIRMED since 2020/)
  m('confirm', l.id)
  assert.doesNotMatch(m('find', 'src/orders/a.js'), /NOT CONFIRMED/)
  m('drop', l.id)
  assert.equal(m('list'), 'no lessons yet')
}))
const PLAN = { goal: 'g', criteria: [{ text: 'both', check: 'test -f a && test -f b' }], steps: [{ id: 1, do: 'make a', files: ['new:a'], check: 'test -f a' }, { id: 2, do: 'make b', check: 'test -f b', after: [1] }] }
test('plan: refuses what cannot be followed or checked', () => {
  assert.deepEqual(problems(PLAN, ['x']), [])
  assert.match(problems({ ...PLAN, criteria: [] }).join(), /no criteria/)
  assert.match(problems({ ...PLAN, steps: [{ id: 1, do: 'x' }] }).join(), /check command/)
  assert.match(problems({ ...PLAN, steps: [{ ...PLAN.steps[0], files: ['gone.js'] }] }, ['x']).join(), /gone\.js does not exist/)
  assert.match(problems({ ...PLAN, steps: [{ ...PLAN.steps[0], after: [2] }, PLAN.steps[1]] }).join(), /circle/)
})
test('plan: a step is done when its check passes, in order, and a revision keeps finished steps', () => using({ 'x.txt': '1' }, (r) => {
  const p = (...args) => { const out = plan(args, r.dir); return typeof out === 'string' ? out : out.text }
  r.write('plan.json', PLAN)
  p('set', 'plan.json')
  assert.match(p('done', '1'), /is not done/)
  assert.throws(() => p('done', '2'), /waits for 1/)
  r.write('a', '1')
  assert.match(p('done', '1'), /\[x\] 1/)
  assert.match(p('next'), /step 2: make b/)
  assert.throws(() => p('revise', 'plan.json'), /--why/)
  r.write('plan.json', { ...PLAN, steps: [...PLAN.steps, { id: 3, do: 'push', check: 'git push --force origin main', after: [2] }] })
  assert.match(p('revise', 'plan.json', '--why', 'a step was missing'), /\[x\] 1[\s\S]*\[ \] 3[\s\S]*revised 1/)
  r.write('b', '1')
  p('done', '2')
  assert.match(p('done', '3'), /not run: main and master/)
  r.write('plan.json', PLAN)
  p('revise', 'plan.json', '--why', 'pushing is not ours')
  assert.match(p('finish'), /PASS {2}both\nfinished; 2 revision/)
}))
const data = { findings: [{ kind: 'unused definition', path: 'src/hot.js', line: 1, what: 'a is unused', evidence: '' }, { kind: 'unused definition', path: 'src/hot.js', line: 2, what: 'b is unused', evidence: '' }, { kind: 'unused definition', path: 'src/calm.js', line: 1, what: 'c is unused', evidence: '' }], q: Q, repeated: [], stale: [], falseStatements: [] }
test('discover: one task per file and kind, busy files first, and answers change the order', () => {
  const list = rank(candidates(data), { q: Q, c: DEFAULTS })
  assert.equal(list[0].kind, 'untested hotspot')
  const dead = list.filter((x) => x.kind === 'unused definition')
  assert.deepEqual(dead.map((x) => [x.files[0], x.items.length]), [['src/hot.js', 2], ['src/calm.js', 1]])
  const no = (kind) => Object.fromEntries([1, 2, 3, 4, 5, 6].map((n) => [n, { kind, state: 'dismissed' }]))
  assert.ok(trust('x', no('x')) < 1 && trust('x', no('x')) > 0)
  assert.equal(trust('y', no('x')), 1)
  assert.ok(rank(candidates(data), { q: Q, c: DEFAULTS, decisions: no('untested hotspot') }).find((x) => x.kind === 'untested hotspot').score < list[0].score)
  assert.equal(rank(candidates(data), { q: Q, c: DEFAULTS, decisions: { [dead[0].id]: { kind: 'x', state: 'dismissed' } } }).length, list.length - 1)
})
test('discover: one kind cannot fill the list', () => {
  assert.deepEqual(top([...Array(9).fill({ kind: 'a' }), { kind: 'b' }]).map((x) => x.kind), ['a', 'a', 'a', 'b'])
})
test('brief: evidence, history, lessons, criteria, limits', () => {
  const [x] = rank(candidates(data), { q: Q, c: DEFAULTS })
  const text = brief(x, { q: Q, c: DEFAULTS, known: [{ id: 'l', lesson: 'mind the cache', when: ['src/hot.js'], why: 'PR 1', checked: new Date().toISOString(), seen: 1 }] })
  for (const part of [/# Untested hotspot: src\/hot\.js/, /5 changes, 5 of them repairs/, /changes together with: api\/far\.js/, /mind the cache/, /breaking the code on purpose/, /Change only src\/hot\.js/, /dismiss \w{8}/]) assert.match(text, part)
})
test('autopilot: every limit stops it, and only allowed low-risk kinds are handed out', () => {
  const a = { ...DEFAULTS.autonomy, enabled: true }
  const fresh = { started: new Date().toISOString(), tasks: [], open: null }
  const fine = { lines: 10, risk: 'low', verified: true, a }
  const task = (state) => ({ id: state, state })
  assert.equal(brake(fresh, fine), null)
  assert.match(brake({ ...fresh, halted: true }, fine), /halted/)
  assert.match(brake({ ...fresh, open: 'x' }, fine), /is open/)
  assert.match(brake({ ...fresh, tasks: Array(3).fill(task('done')) }, fine), /limit of 3 tasks/)
  assert.match(brake({ ...fresh, started: '2020-01-01' }, fine), /minutes/)
  assert.match(brake(fresh, { ...fine, lines: 500 }), /500 lines/)
  assert.match(brake(fresh, { ...fine, risk: 'high' }), /high risk/)
  assert.match(brake(fresh, { ...fine, verified: false }), /not verified/)
  assert.match(brake({ ...fresh, tasks: Array(2).fill(task('skipped')) }, fine), /in a row/)
  assert.equal(choose([{ id: '1', kind: 'duplicate', risk: 'low' }, { id: '2', kind: 'unused file', risk: 'high' }, { id: '3', kind: 'unused file', risk: 'low' }], fresh, a).id, '3')
})
test('installed: verify leaves a history, the session start shows plan and lessons, autopilot runs one task', () => using({ 'src/a.js': 'export const used = 1\nexport const dead = 2\n', 'src/index.js': "import { used } from './a.js'\nused\n", 'LESSONS.md': '# Lessons\n\n## aaaaaaaa: keep it small\n- when: src/**\n- why: PR 1\n- added: 2026-12-01\n- checked: 2026-12-01\n- seen: 1\n' }, (r) => {
  r.kit('install', '--with', 'intelligence')
  assert.ok(r.read('.claude/agents/advisor.md') && r.read('.claude/skills/autopilot/SKILL.md'))
  const check = { checks: [{ name: 'own', run: 'sh check.sh', when: ['src/**'] }], audit: { required: false } }
  r.write('.ai-kit/config.json', check)
  r.write('check.sh', 'echo "Error: broken 12"; exit 1\n')
  r.merged()
  r.run('switch', '-qc', 'chore/tidy')
  const pilot = (...args) => r.node('.ai-kit/autopilot.mjs', args)
  assert.match(pilot('start').out, /autonomous work is off/)
  r.write('src/a.js', 'export const used = 1\nexport const dead = 3\n')
  r.node('.ai-kit/verify.mjs')
  const [entry] = r.read('.git/ai-kit-learning/runs.jsonl').trim().split('\n').map(JSON.parse)
  assert.equal(entry.signature, 'own: Error: broken #')
  r.write('plan.json', { ...PLAN, goal: 'tidy up' })
  assert.equal(r.node('.ai-kit/plan.mjs', ['set', 'plan.json']).code, 0)
  const start = r.hook('session.mjs', { session_id: 's' }, 'start').stdout
  assert.match(start, /Plan on this branch: tidy up - 0 of 2/)
  assert.match(start, /keep it small/)
  r.run('checkout', '-q', '--', '.')
  r.run('clean', '-qf', 'plan.json')
  r.write('check.sh', 'exit 0\n')
  r.write('.ai-kit/config.json', { ...check, autonomy: { enabled: true, kinds: ['unused definition'], maxTasks: 1 } })
  r.merged()
  assert.match(pilot('start').out, /at most 1 tasks/)
  const next = pilot('next')
  assert.equal(next.code, 0, next.out)
  assert.match(next.out, /dead is defined and never named again/)
  const id = /dismiss (\w{8})/.exec(next.out)[1]
  assert.match(pilot('next').out, /STOP: task \w+ is open/)
  r.write('src/a.js', 'export const used = 1\n')
  assert.match(pilot('done', id).out, /commit the task/)
  r.commit('refactor: drop dead')
  assert.match(pilot('done', id).out, /no passed verify run/)
  assert.equal(r.node('.ai-kit/verify.mjs').code, 0)
  assert.equal(pilot('done', id).code, 0)
  assert.match(pilot('next').out, /STOP: the limit of 1 tasks/)
  assert.match(pilot('report').out, /done +unused definition: src\/a\.js[\s\S]*Nothing was pushed/)
  r.kit('uninstall')
  assert.equal(r.read('.claude/agents/advisor.md'), null)
}))
