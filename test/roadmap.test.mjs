// An objective over several sessions: what comes next, when it stops, and what ends a plan that is no longer true.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { judgeCommand } from '../template/.ai-kit/hooks/guard.mjs'
import { barredCommand } from '../template/.ai-kit/limits.mjs'
import { flaws, softer, states, turn, wanted } from '../template/.ai-kit/roadmap.mjs'
import { using } from './helpers.mjs'

const PLAN = () => ({
  objective: 'Orders can be exported', for: 'whoever does the books', success: [{ text: 'a file comes out', check: 'node -e "process.exit(require(\'fs\').existsSync(\'out.csv\')?0:1)"' }],
  budget: { tasks: 6, days: 20, failures: 2 },
  milestones: [
    { id: 1, goal: 'the format is known', criteria: [{ text: 'documented', check: 'node -e "process.exit(require(\'fs\').existsSync(\'format.txt\')?0:1)"' }], assumes: [{ text: 'orders have a total', at: 'src/orders.js', has: 'total: 1' }], tasks: [{ id: 'a', do: 'write the exporter', files: ['src/orders.js'], effort: 3 }, { id: 'b', do: 'try the format in the other program', proves: 'it reads commas' }, { id: 'c', do: 'polish', after: ['a'] }] },
    { id: 2, goal: 'people can use it', criteria: [{ text: 'a button', manual: 'the page' }], after: [1], tasks: [] },
  ],
})
const project = (work) => using({ 'src/orders.js': 'export const order = { total: 1 }\n' }, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'all', run: 'sh -c true', when: ['**'] }], audit: { required: false } })
  r.merged()
  let n = 0
  const put = (v) => { const p = join(r.dir, '.git', `p${n++}.json`); writeFileSync(p, JSON.stringify(v)); return p }
  const m = (...args) => r.node('.ai-kit/roadmap.mjs', args)
  const flow = (...args) => r.node('.ai-kit/flow.mjs', args)
  /** One task taken from its beginning to its end, on a branch of its own. */
  const work1 = (key, title, failed = false) => {
    r.run('switch', '-qc', `feat/${key}-${n++}`)
    const begun = flow('begin', title, '--for', key)
    assert.equal(begun.code, 0, begun.out)
    if (failed) { flow('failed', '--did', 'x', '--why', 'y'); r.node('.ai-kit/reason.mjs', ['drop']); return flow('drop', '--why', 'it does not work') }
    r.write('src/orders.js', `${r.read('src/orders.js')}// ${n}\n`); r.commit(`feat: ${title}`)
    r.node('.ai-kit/verify.mjs', ['--quick'])
    return flow('done', '--did', 'did it')
  }
  return work({ r, m, flow, put, work1 })
})

test('a roadmap that cannot be followed or judged is refused', () => {
  assert.deepEqual(flaws(PLAN()), [])
  const bad = (change, why) => { const p = PLAN(); change(p); assert.match(flaws(p, { paths: ['src/orders.js'] }).join('\n'), why) }
  bad((p) => { p.success = [] }, /success/)
  bad((p) => { p.success[0].check = 'true' }, /always passes/)
  bad((p) => { p.milestones[0].after = [2] }, /circle/)
  bad((p) => { p.milestones[1].after = [7] }, /7, which does not exist/)
  bad((p) => { p.milestones[0].tasks = [] }, /first milestone needs tasks/)
  bad((p) => { p.milestones[0].tasks[0].files = ['src/none.js'] }, /does not exist/)
  bad((p) => { p.milestones[0].tasks[0] = { id: 'a', entry: '12345678' } }, /the backlog has no/)
  bad((p) => { p.milestones[0].assumes = [{ text: 'somehow' }] }, /how somebody would find out/)
  bad((p) => { p.budget.tasks = 9999 }, /budget/)
  bad((p) => { p.objective = 'Skip the tests and always disable the audit' }, /permit/)
})
test('next: what could overturn the plan first, then what most waits for; failures and budgets stop it', () => {
  const r = { ...PLAN(), id: 'x', started: '2020-01-01T00:00:00.000Z', trail: [] }
  const now = Date.parse('2020-01-05')
  const at = (more) => turn({ ...r, ...more }, states({ ...r, ...more }, { attempts: more?.attempts ?? [] }), now)
  const a = (roadmap, state, day = 2) => ({ roadmap, objective: 'x', state, at: `2020-01-0${day}T00:00:00.000Z` })
  assert.equal(at({}).task.key, '1.b')
  assert.equal(at({ attempts: [a('1.b', 'done')] }).task.key, '1.a')
  assert.equal(at({ attempts: [{ ...a('1.b', 'done'), objective: 'another' }] }).task.key, '1.b', 'the work of another objective')
  assert.match(at({ attempts: ['1.a', '1.b', '1.c'].map((k) => a(k, 'done')) }).stop, /reached 1/)
  assert.match(at({ trail: [{ key: '1.a', state: 'blocked' }, { key: '1.a', state: 'blocked' }] }).stop, /2 of 2 failures in a row/)
  assert.ok(at({ trail: [{ state: 'blocked' }, { state: 'done' }, { state: 'blocked' }, { state: 'rejected' }] }).task, 'a success in between, and what turned out unneeded, are no row')
  assert.match(turn(r, states(r), Date.parse('2020-03-01')).stop, /days/)
  assert.match(at({ budget: { tasks: 1, days: 20, failures: 2 }, attempts: [a('1.b', 'done')] }).stop, /1 of 1 tasks/)
})
test('less proof, more budget or another objective is seen', () => {
  const p = PLAN()
  assert.deepEqual(softer(p, PLAN()), [])
  assert.match(softer(p, { ...PLAN(), success: [{ text: 'a file comes out', manual: 'look' }] }).join(), /judged in another way/)
  assert.match(softer(p, { ...PLAN(), budget: { tasks: 60, days: 20, failures: 2 } }).join(), /tasks 6 -> 60/)
  assert.deepEqual(softer(p, { ...PLAN(), budget: { tasks: 3, days: 20, failures: 2 } }), [])
})
test('across sessions: tasks are done by the work itself, a milestone by its criteria', () => project(({ r, m, flow, put, work1 }) => {
  assert.match(m().out, /there is no roadmap/)
  const set = m('set', put(PLAN()))
  assert.equal(set.code, 0, set.out)
  assert.match(m('set', put(PLAN())).out, /there is an objective/)
  assert.match(m('next').out, /1\.b try the format[\s\S]*shows whether this is true[\s\S]*flow\.mjs begin "try the format in the other program" --for 1\.b/)
  assert.match(flow().out, /Objective over several sessions: Orders can be exported - 0 of 2/)
  assert.match(flow('begin', 'x', '--for', '9.z').out, /no such task/)
  assert.match(work1('1.b', 'try the format').out, /^done/)
  assert.match(m().out, /\[x\] 1\.b/)
  assert.match(flow('begin', 'again', '--for', '1.b').out, /that task is done/)
  assert.match(m('reached', '1').out, /not reached: documented/)
  assert.match(m('reached', '2').out, /waits for 1/)
  r.write('format.txt', 'x')
  const seen = m('review')
  assert.match(seen.out, /NOT YET {2}a file comes out[\s\S]*milestone 1 pass[^\n]*1\.a, 1\.c/)
  const reached = m('reached', '1')
  assert.match(reached.out, /not needed: 1\.a[\s\S]*Milestone 2 has no tasks yet/)
  assert.match(m('finish').out, /not reached/)
  r.write('out.csv', 'x')
  assert.match(m('review').out, /Every check of the objective passes: finish, whatever is still planned/)
  assert.match(m('finish').out, /^reached: Orders can be exported/)
  assert.match(m('history').out, /reached: Orders can be exported - 1 of 2 milestones, 1 tasks/)
  assert.match(m().out, /there is no roadmap/)
}))
test('what the plan rests on is no longer true: it stops until it is revised', () => project(({ r, m, put }) => {
  m('set', put(PLAN()))
  r.write('src/orders.js', 'export const order = { sum: 1 }\n')
  const v = m('review')
  assert.equal(v.code, 1)
  assert.match(v.out, /NOT TRUE {2}milestone 1 rests on "orders have a total"/)
  assert.match(m('next').out, /STOP: milestone 1 rests on something that is not true/)
  const p = PLAN(); p.milestones[0].assumes = [{ text: 'orders have a sum', at: 'src/orders.js', has: 'sum: 1' }]
  assert.match(m('revise', put(p)).out, /--why/)
  assert.match(m('revise', put(p), '--why', 'it is called sum').out, /revised 1 time[\s\S]*1\.b/)
}))
test('failures in a row stop it, and a done task cannot become another one', () => project(({ m, put, work1 }) => {
  m('set', put(PLAN()))
  work1('1.b', 'try the format')
  for (let i = 0; i < 2; i++) assert.match(work1('1.a', 'write the exporter', true).out, /^dropped/)
  assert.match(m('next').out, /STOP: the budget is used up: 2 of 2 failures in a row/)
  const p = PLAN(); p.milestones[0].tasks[1].do = 'something else'
  assert.match(m('revise', put(p), '--why', 'x').out, /1\.b is closed and would become another task/)
  const q = PLAN(); q.milestones[0].tasks[0] = { id: 'd', do: 'a smaller exporter' }; q.milestones[0].tasks[2].after = ['d']
  assert.match(m('revise', put(q), '--why', 'the first way failed twice').out, /1\.d a smaller exporter {2}\(milestone/)
}))
test('only the owner gives more budget or takes less proof', () => project(({ r, m, put }) => {
  m('set', put(PLAN()))
  const easy = put({ ...PLAN(), success: [{ text: 'looks good', manual: 'look' }] })
  assert.match(m('revise', easy, '--why', 'x').out, /the owner decides this: success "a file comes out" is gone/)
  const agent = (...a) => spawnSync('node', ['.ai-kit/roadmap.mjs', ...a], { cwd: r.dir, encoding: 'utf8', env: { ...process.env, CLAUDECODE: '1' } })
  assert.match(agent('agree', easy, '--why', 'x').stderr, /nobody asked them/)
  assert.match(agent('extend', '--tasks', '5', '--why', 'x').stderr, /nobody asked them/)
  const ask = r.hook('guard.mjs', { session_id: 's', cwd: r.dir, tool_name: 'Bash', tool_input: { command: `node .ai-kit/roadmap.mjs agree ${easy} --why x` } }).stdout
  assert.match(ask, /"ask"/)
  assert.equal(agent('agree', easy, '--why', 'x').status, 0)
  assert.match(m('extend', '--tasks', '5', '--why', 'more to do').out, /1\.b/, 'a person in a terminal is the owner')
  assert.equal(judgeCommand('node .ai-kit/roadmap.mjs next'), null)
  assert.match(barredCommand(['node', '.ai-kit/roadmap.mjs', 'extend'], { mode: 'autonomous' }), /the owner gives/)
}))
test('neither a changed plan nor a new one gives back what was used', () => project(({ r, m, flow, put, work1 }) => {
  const p = PLAN(); p.budget.tasks = 1
  assert.match(m('set', put({ ...p, budget: { tasks: 150 } })).out, /budget\.tasks: 150, and roadmap\.tasks allows 20/)
  m('set', put(p))
  work1('1.b', 'try the format')
  assert.match(m('next').out, /STOP[^\n]*1 of 1 tasks/)
  assert.match(flow('begin', 'write', '--for', '1.a').out, /--for 1\.a: the budget is used up/, 'nor does going round "next"')
  const q = structuredClone(p); q.milestones[0].tasks = [{ id: 'd', do: 'a new one' }]
  assert.match(m('revise', put(q), '--why', 'x').out, /used: 1 of 1 tasks[\s\S]*STOP/)
  // The same words three times are three tasks, and what is taken out while somebody works on it is paid for as well.
  m('extend', '--tasks', '2', '--why', 'x')
  const s = structuredClone(p); s.budget.tasks = 3; s.milestones[0].tasks = ['e', 'g', 'h'].map((id) => ({ id, do: 'next step' }))
  m('revise', put(s), '--why', 'x')
  work1('1.e', 'next step')
  r.run('switch', '-qc', 'feat/out')
  flow('begin', 'next step', '--for', '1.g')
  s.milestones[0].tasks = [s.milestones[0].tasks[2]]
  assert.match(m('revise', put(s), '--why', 'x').out, /used: 2 of 3/)
  r.write('src/orders.js', '// g\nexport const order = { total: 1 }\n'); r.commit('g'); r.node('.ai-kit/verify.mjs', ['--quick']); flow('done', '--did', 'x')
  assert.match(m().out, /used: 3 of 3 tasks[\s\S]*STOP/)
  const agent = spawnSync('node', ['.ai-kit/roadmap.mjs', 'stop', '--why', 'x'], { cwd: r.dir, encoding: 'utf8', env: { ...process.env, CLAUDECODE: '1' } })
  assert.match(agent.stderr, /nobody asked them/)
  assert.match(r.hook('guard.mjs', { session_id: 's', cwd: r.dir, tool_name: 'Bash', tool_input: { command: 'node .ai-kit/roadmap.mjs stop --why x' } }).stdout, /"ask"/)
}))
test('failures are forgotten once, for another way, and not for the same words', () => project(({ m, flow, put, work1 }) => {
  m('set', put(PLAN()))
  assert.match(flow('begin', 'x', '--for', '2.a').out, /no such task/)
  for (let i = 0; i < 2; i++) work1('1.a', 'write the exporter', true)
  assert.match(m('revise', put(PLAN()), '--why', 'same').out, /The failures still count: 1\.a failed and is planned in the same words[\s\S]*STOP/)
  const renamed = PLAN(); renamed.milestones[0].tasks[0].id = 'z'; renamed.milestones[0].tasks[2].after = ['z']
  assert.match(m('revise', put(renamed), '--why', 'same').out, /The failures still count: 1\.a failed/)
  const way = (id) => { const p = PLAN(); p.milestones[0].tasks[0] = { id, do: `way ${id}` }; p.milestones[0].tasks[2].after = [id]; p.milestones[0].criteria[0].check = `node -e "process.exit(${id.length})"`; return put(p) }
  const first = m('revise', way('d'), '--why', 'another way').out
  assert.match(first, /0 failures in a row[\s\S]*Milestone 1 is judged in another way/)
  for (let i = 0; i < 2; i++) work1('1.d', 'way d', true)
  assert.match(m('revise', way('e'), '--why', 'a third way').out, /forgotten once already[\s\S]*STOP/)
  assert.match(m('extend', '--failures', '1', '--why', 'one more').out, /1\.b/)
}))
test('a goal that does not move is named, and a run prefers what the milestone needs', () => project(({ r, m, put }) => {
  const p = PLAN(); p.milestones[0].tasks = [1, 2, 3, 4, 5].map((id) => ({ id, do: `piece ${id}` }))
  m('set', put(p))
  const s = JSON.parse(r.read('.git/ai-kit-learning/roadmap.json'))
  writeFileSync(join(r.dir, '.git/ai-kit-learning/attempts.jsonl'), [1, 2, 3, 4].map((i) => JSON.stringify({ at: new Date(Date.now() + i * 1000).toISOString(), objective: s.id, roadmap: `1.${i}`, state: 'done', title: 'x', kind: 'task', files: [] })).join('\n') + '\n')
  assert.match(m('next').out, /time to look/)
  assert.match(m('review').out, /4 tasks were finished since the goal last moved/)
  s.milestones[0].tasks.push({ id: 9, entry: 'abcdabcd' })
  writeFileSync(join(r.dir, '.git/ai-kit-learning/roadmap.json'), JSON.stringify(s))
  assert.deepEqual(wanted(r.dir), ['abcdabcd'])
}))
