import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { sharing } from '../template/.ai-kit/learn.mjs'
import { DEFAULTS, merge } from '../template/.ai-kit/lib.mjs'
import { barredHelper, limitsOf } from '../template/.ai-kit/limits.mjs'
import { problems } from '../template/.ai-kit/plan.mjs'
import { ask, main as reason } from '../template/.ai-kit/reason.mjs'
import { brief, modelFor, roleOf } from '../template/.ai-kit/roles.mjs'
import { conflict, contradictions, criticalPath, fail, overlap, resultOf, opinions, schedule, size, slips, stays, summary, tokensPerAgent } from '../template/.ai-kit/team.mjs'
import { KIT, repo, using } from './helpers.mjs'

const FILES = { 'src/a.js': "import { c } from './c.js'\n", 'src/b.js': 'b\n', 'src/c.js': 'c\n', 'src/d.js': 'd\n', 'package.json': '{}', 'src/auth/x.js': 'x' }
const f = (more = {}) => ({ repo: { paths: Object.keys(FILES), text: (p) => FILES[p] ?? '' }, run: null, c: DEFAULTS, coupled: [], pieces: [], experiments: [], ...more })
const step = (id, file, more = {}) => ({ id, do: `build ${id}`, files: [file], check: `test ${id}`, effort: 4, ...more })

test('team: two places are the same when nobody can rule it out', () => {
  for (const [a, b] of [['src/a.js', 'src/a.js'], ['src', 'src/a.js'], ['src/**', 'src/x/a.js'], ['src/*.js', 'src/**'], ['**/*.css', 'src/a.js/**']]) { assert.ok(overlap(a, b), `${a} ${b}`); assert.ok(overlap(b, a), `${b} ${a}`) }
  for (const [a, b] of [['src/a.js', 'src/ab.js'], ['src/a/**', 'src/b/**'], ['src/*.js', 'src/x/a.js']]) assert.ok(!overlap(a, b), `${a} ${b}`)
})
test('team: shared files, contracts, resources and habits keep steps apart', () => {
  assert.match(conflict(step(1, 'src/b.js'), step(2, 'src/**'), f()), /both change/)
  assert.match(conflict(step(1, 'src/a.js'), step(2, 'src/c.js'), f()), /src\/a\.js uses src\/c\.js/)
  assert.match(conflict(step(1, 'src/b.js', { uses: ['database'] }), step(2, 'src/d.js', { uses: ['database'] }), f()), /both use database/)
  assert.match(conflict(step(1, 'src/b.js'), step(2, 'src/d.js'), f({ coupled: [{ a: 'src/b.js', b: 'src/d.js' }] })), /usually change together/)
  assert.equal(conflict(step(1, 'src/b.js'), step(2, 'src/d.js'), f()), null)
})
test('team: what stays with the coordinator', () => {
  const c = merge(DEFAULTS, { risk: { access: ['src/auth/**'] } })
  const why = (s, more) => stays(s, f({ c, ...more }))
  assert.equal(why(step(1, 'src/b.js')), null)
  assert.match(why(step(1, 'package.json')), /one writer/)
  assert.match(why(step(1, 'LESSONS.md')), /one writer/)
  assert.match(why(step(1, 'src/auth/x.js')), /high risk/)
  assert.match(why(step(1, '.env')), /not for a delegated agent/)
  assert.match(why(step(1, 'src/b.js', { effort: 1 })), /faster/)
  assert.match(why(step(1, 'src/b.js', { check: undefined, manual: 'look' })), /no command/)
  assert.match(why(step(1, 'src/b.js'), { run: { limits: limitsOf({ ...DEFAULTS.autonomy, mode: 'autonomous' }, { scope: 'lib/**' }) } }), /outside the scope/)
  assert.equal(why({ id: 1, do: 'where are times stored', manual: 'answered' }), null, 'a question needs no files')
})
test('team: alone unless together is clearly shorter; the smallest team that is worth it', () => {
  const of = (steps, more, plan) => size({ steps, ...plan }, f(more))
  assert.match(of([step(1, 'src/b.js')]).why, /one step/)
  assert.match(of([step(1, 'src/b.js', { effort: 2 }), step(2, 'src/d.js', { effort: 2 })]).why, /saves less/)
  assert.match(of([step(1, 'src/b.js'), step(2, 'src/d.js', { after: [1] })]).why, /each other's results/)
  assert.match(of([step(1, 'src/b.js'), step(2, 'src/**')]).why, /both change/)
  const two = [step(1, 'src/b.js'), step(2, 'src/d.js')]
  assert.equal(of(two).agents, 1, 'two pieces need one agent beside the coordinator')
  assert.equal(of([...two, step(3, 'src/new.js'), step(4, 'src/last.js', { effort: 1, after: [1, 2, 3] })], {}, { urgency: 'high' }).agents, 2)
  assert.equal(of(two, { c: merge(DEFAULTS, { team: { maxAgents: 0 } }) }).agents, 0)
  const bad = Array(3).fill({ result: 'failed', tries: 1 })
  assert.match(size({ steps: [step(1, 'src/b.js', { effort: 3 }), step(2, 'src/d.js', { effort: 3 })], urgency: 'high' }, f({ pieces: bad, c: merge(DEFAULTS, { team: { minGain: 0.1 } }) })).why, /only 0 of the last 3/)
  assert.match(of(two, { experiments: [{ kind: 'workflow', name: 'team', verdict: 'worse', why: 'slower' }] }).why, /found working together worse/)
  // One good comparison adds nobody: the size still follows from the plan.
  assert.equal(of([step(1, 'src/b.js')], { experiments: [{ kind: 'workflow', name: 'team', verdict: 'improved' }] }).agents, 0)
})
test('team: shorter has to be worth its tokens, and how much follows from who is waiting', () => {
  const plan = (effort, more) => ({ steps: [step(1, 'src/b.js', { effort }), step(2, 'src/d.js', { effort })], ...more })
  // The size that was measured: about a third shorter for half as many tokens again.
  const measured = size(plan(3), f())
  assert.equal(measured.agents, 0)
  assert.match(measured.why, /^about 3\d% shorter for about 5\d% more tokens is not worth it at urgency "normal"/)
  assert.equal(size(plan(3, { urgency: 'high' }), f()).agents, 1)
  assert.equal(size(plan(4), f()).agents, 1, 'larger steps spread the reading in over more work')
  assert.equal(size(plan(5, { urgency: 'low' }), f()).agents, 0, 'nobody waits, so no token is spent on time')
  const capped = merge(DEFAULTS, { team: { maxTokens: 50_000 } })
  assert.match(size(plan(5, { urgency: 'high' }), f({ c: capped })).why, /team\.maxTokens leaves 50000/)
  // What this project reported replaces the start value.
  const said = (tokens, n = 5, more) => Array.from({ length: n }, () => ({ role: 'implementation engineer', effort: 3, result: 'accepted', tries: 0, tokens, ...more }))
  assert.equal(tokensPerAgent(said(35_200, 4)), 52_000)
  assert.equal(tokensPerAgent(said(35_200)), 10_000)
  assert.equal(size(plan(3), f({ pieces: said(35_200) })).agents, 1)
  assert.equal(size(plan(4), f({ pieces: said(150_000) })).agents, 0)
  // Failures and risk are repaired by somebody, and that is counted too.
  assert.ok(slips(step(1, 'src/b.js'), f({ pieces: said(1, 5, { result: 'failed' }) })) > slips(step(1, 'src/b.js'), f()))
  assert.ok(size(plan(4), f({ pieces: said(undefined, 2, { result: 'failed' }) })).together > size(plan(4), f()).together)
})
test('team: a second mind is for expensive questions, not for speed', () => {
  const c = merge(DEFAULTS, { risk: { access: ['src/auth/**'] } })
  const of = (s, more) => opinions({ steps: [s] }, f({ c, ...more })).map((x) => x.ask)
  assert.deepEqual(of(step(1, 'src/b.js', { effort: 5 })), [], 'large alone is no reason')
  assert.deepEqual(of(step(1, 'src/auth/x.js')), [true])
  assert.deepEqual(of(step(1, 'src/b.js', { tries: [{}, {}] })), [true])
  assert.deepEqual(of(step(1, 'src/auth/x.js'), { c: merge(c, { reasoning: { maxAdvisers: 0 } }) }), [false])
  // One expensive step: no team, but a second opinion.
  assert.equal(size({ steps: [step(1, 'src/auth/x.js')] }, f({ c })).agents, 0)
})
test('team: the longest way first, and nobody waits for what could begin', () => {
  const steps = [step(1, 'src/b.js', { effort: 2 }), step(2, 'src/d.js', { effort: 3 }), step(3, 'src/e.js', { after: [1] }), step(4, 'package.json')]
  assert.deepEqual(criticalPath(steps).map((s) => s.id), [1, 3])
  const n = schedule({ steps }, f(), 1)
  assert.equal(n.here.id, 4, 'the coordinator does what only it can do')
  assert.deepEqual(n.hand.map((s) => s.id), [1])
  assert.deepEqual(n.wait.map((w) => [w.id, w.why]), [[3, 'needs 1'], [2, '1 agent(s) at a time']])
  steps[0].work = { state: 'out' }
  assert.deepEqual(schedule({ steps }, f(), 1).hand, [])
  assert.match(schedule({ steps: [{ ...step(1, 'src/b.js'), work: { state: 'out' } }, step(2, 'src/b.js')] }, f(), 2).wait[0].why, /after 1: both change/)
})
test('roles: from files and words; the light model only for small, checked, low-risk work that went well', () => {
  const role = (text, ...files) => roleOf({ do: text, files })
  assert.equal(role('cover the edge', 'test/a.test.js'), 'evaluation specialist')
  assert.equal(role('make the import faster', 'src/a.js'), 'performance engineer')
  assert.equal(role('show an empty list', 'src/List.tsx'), 'UI/UX specialist')
  assert.equal(role('remove the second parser', 'src/a.js'), 'simplification specialist')
  assert.equal(role('round the total', 'src/a.js'), 'implementation engineer')
  assert.equal(role('which permission check can be passed by'), 'security reviewer')
  const small = { do: 'round the total', files: ['src/a.js'], effort: 2 }
  assert.equal(modelFor(small).model, 'haiku')
  assert.equal(modelFor({ ...small, effort: 3 }).model, null)
  assert.equal(modelFor(small, { risk: 'medium' }).model, null)
  assert.match(modelFor(small, { tries: 1 }).why, /attempt failed/)
  const history = Array(3).fill({ role: 'implementation engineer', model: 'haiku', result: 'failed', tries: 1 })
  assert.match(modelFor(small, { history }).why, /0 of 3/)
  assert.equal(modelFor(small, { c: merge(DEFAULTS, { team: { models: { light: null } } }) }).model, null)
})
test('brief: the task, what others found, no private file, no secret, and a size', () => {
  const key = `sk-ant-${'a1B2'.repeat(10)}`
  const p = { goal: 'orders', steps: [{ id: 1, do: 'x', files: ['src/c.js'], result: resultOf({ did: 'moved rounding', decisions: ['amounts are integers'], found: [`the key is ${key}`] }) }, step(2, 'src/b.js', { after: [1], needs: 'totals come from c' })] }
  const repo = { paths: ['src/b.js', '.env'], text: () => 'export function total() {}\n'.repeat(400) }
  const text = brief(p, p.steps[1], { root: KIT, repo, folder: '/w', token: 'aaaaaaaa', port: 4310 })
  for (const part of [/Handed out: aaaaaaaa/, /moved rounding/, /decided: amounts are integers/, /totals come from c/, /cd \/w &&/, /port 4310/, /`test 2`/, /src\/b\.js: 401 lines/, /"blocked"/]) assert.match(text, part)
  assert.doesNotMatch(text, /sk-ant-a1B2/)
  assert.doesNotMatch(text, /\.env/)
  assert.ok(text.length <= DEFAULTS.team.maxBriefChars)
})
test('team: who tries again, and who does not', () => {
  const bad = (type, ...before) => { const s = { work: {}, tries: before.map((t) => ({ type: t, did: 'x' })) }; return { ...fail({}, s, { did: 'y' }, { type, text: 'z' }, DEFAULTS), here: !!s.here } }
  assert.equal(bad('check').again, true)
  assert.deepEqual([bad('check', 'scope').again, bad('check', 'scope').here], [false, true])
  for (const type of ['conflict', 'combination', 'environment', 'limit', 'gate']) assert.equal(bad(type).again, false, type)
})
test('team: decisions that say the opposite are named', () => {
  const p = { steps: [{ id: 1, result: resultOf({ decisions: ['Store order times in UTC'] }) }, { id: 2 }] }
  assert.match(contradictions(p, p.steps[1], resultOf({ decisions: ['Never store order times in UTC'] })).join(), /step 1 decided/)
  assert.deepEqual(contradictions(p, p.steps[1], resultOf({ decisions: ['Show totals in bold'] })), [])
})
test('plan: roles, efforts and lists are checked; the same question is asked once', () => {
  const p = (...steps) => problems({ goal: 'g', criteria: [{ text: 't', manual: 'm' }], steps }).join('\n')
  assert.match(p({ id: 1, do: 'x', check: 'y', role: 'wizard' }), /role is one of/)
  assert.match(p({ id: 1, do: 'x', check: 'y', effort: 9 }), /effort is 1 to 5/)
  assert.match(problems({ goal: 'g', urgency: 'now', criteria: [], steps: [] }).join(), /urgency is one of/)
  assert.match(p({ id: 1, do: 'x', check: 'y', uses: 'db' }), /"uses" is a list/)
  assert.match(p({ id: 1, do: 'where are order times stored', manual: 'a' }, { id: 2, do: 'where are the order times stored', manual: 'a' }), /look for the same thing/)
})
test('learn: a failure in several plans is about the way work is handed out', () => {
  const x = (plan) => ({ plan, result: 'failed', type: 'scope' })
  assert.deepEqual(sharing([x('a'), x('a')]), [])
  assert.match(sharing([x('a'), x('b')])[0], /not known when it was written/)
})
test('guard: a delegated agent neither coordinates nor pushes', () => {
  const l = limitsOf({ ...DEFAULTS.autonomy, mode: 'autonomous' })
  const no = (line) => barredHelper(line.split(' '), l)
  assert.match(no('node .ai-kit/team.mjs collect 1'), /one writer/)
  assert.match(no('node .ai-kit/autopilot.mjs report'), /one writer/)
  assert.match(no('node .ai-kit/memory.mjs add x'), /one writer/)
  assert.match(no('git push'), /never pushes/)
  for (const fine of ['node .ai-kit/memory.mjs find orders', 'node .ai-kit/where.mjs total', 'git commit -m x']) assert.equal(no(fine), null, fine)
})
test('reason: independent proposals come before a draft, need a place, and are answered, not counted', () => using({ 'src/a.js': '1\n2\n' }, (r) => {
  const run = (...args) => { const out = reason(args, r.dir); return typeof out === 'string' ? out : out.text }
  const file = (v) => { r.write('x.json', v); return join(r.dir, 'x.json') }
  run('open', 'which store for orders', '--effort', '1')
  assert.throws(() => run('ask'), /one mind is enough/)
  run('open', 'which store for all the orders we keep', '--risk', 'high', '--files', 'src/a.js')
  const words = run('ask')
  assert.equal(words.match(/^--- adviser-/gm).length, 2)
  assert.match(words, /Assume the obvious way is wrong/)
  const view = { by: 'adviser-1', how: 'keep one table and add an index', because: 'x', source: 'src/a.js:1', breaks: 'many writers' }
  assert.throws(() => run('view', file({ ...view, source: 'src/a.js:9' })), /no line 9/)
  run('view', file(view))
  assert.match(run('view', file({ ...view, by: 'adviser-2' })), /adviser-1 says the same; that counts once/)
  assert.throws(() => run('view', file({ ...view, by: 'adviser-3' })), /maxAdvisers/)
  const option = (name, how) => ({ name, how, kind: 'new', value: 3, effort: 3, risk: 'low', upkeep: 'same', against: 'z' })
  const draft = { options: [option('files', 'write every order into its own file'), option('queue', 'send orders to a queue')], assumptions: [], choice: 'files', because: 'b', fails: 'f', nothing: 'n' }
  assert.match(run('decide', file(draft)), /adviser-1 proposes[\s\S]*adviser-2 proposes/)
  const answers = ['adviser-1', 'adviser-2'].map((to) => ({ to, because: 'two adviser agree' }))
  assert.match(run('decide', file({ ...draft, answers })), /a majority does not/)
  assert.match(run('decide', file({ ...draft, answers: answers.map((a) => ({ ...a, because: 'writes block', source: 'src/a.js:2' })) })), /CRITICISE/)
  assert.throws(() => run('ask'), /a draft already/)
}))

const PLAN = {
  goal: 'three parts', urgency: 'high', criteria: [{ text: 'all there', check: 'sh all.sh' }],
  steps: ['one', 'two', 'three'].map((n) => ({ id: n, do: `write ${n}`, files: [`src/${n}.txt`], check: `grep -q ready src/${n}.txt`, effort: 4 })),
}
const BASE = { 'src/one.txt': '-\n', 'src/two.txt': '-\n', 'src/three.txt': '-\n', 'src/other.txt': '-\n', 'all.sh': 'grep -q ready src/one.txt && grep -q ready src/two.txt && grep -q ready src/three.txt\n' }
/** An installed project with a plan, and stand-ins for the agents: they do what an agent would do in its checkout. */
function project(r, plan = PLAN, config = {}) {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'all', run: 'sh -c true', when: ['**'] }], audit: { required: false }, ...config })
  r.merged()
  r.run('switch', '-qc', 'feat/parts')
  const out = join(r.dir, '.git', 'x.json')
  const team = (...args) => r.node('.ai-kit/team.mjs', args)
  const put = (v) => { writeFileSync(out, JSON.stringify(v)); return out }
  const set = r.node('.ai-kit/plan.mjs', ['set', put(plan)])
  return {
    set, team, put,
    /** Hands the step out and returns its folder, token and the words for the agent. */
    hand: (id, ...more) => { const h = team('hand', id, ...more); return { ...h, folder: /In your own checkout: (\S+)\. Every/.exec(h.out)?.[1], token: /Handed out: (\w+)/.exec(h.out)?.[1] } },
    work: (folder, files, message = 'work') => { for (const [p, t] of Object.entries(files)) writeFileSync(join(folder, p), t); r.run('-C', folder, 'add', '-A'); r.run('-C', folder, 'commit', '-qm', message) },
    collect: (id, v = { did: `wrote ${id}` }, ...more) => team('collect', id, put(v), ...more),
    plan: () => JSON.parse(r.read('.git/ai-kit-learning/plans/feat-parts.json')),
  }
}
test('team: handed out, joined one commit per step, verified together, and nothing left over', () => using(BASE, (r) => {
  const t = project(r)
  assert.match(t.set.out, /TOGETHER, with 2 agent/)
  assert.match(t.team('next').out, /HAND OUT two[\s\S]*HAND OUT three[\s\S]*YOURS one/)
  const [two, three] = [t.hand('two'), t.hand('three')]
  assert.equal(r.run('status', '--porcelain'), '', 'the checkouts are nobody\'s change')
  assert.match(three.out, /Others are changing at this moment[^\n]*src\/two\.txt/)
  assert.match(t.hand('two').out, /is out already/)
  t.work(two.folder, { 'src/two.txt': 'ready\n' })
  assert.match(r.node('.ai-kit/plan.mjs', ['done', 'two']).out, /is with an agent/)
  assert.match(t.collect('two', { did: 'wrote two', found: ['the first line counts'], uncertain: ['long files'] }, '--tokens', '900').out, /ACCEPTED: step two[\s\S]*found: the first line counts[\s\S]*NOT CHECKED: long files/)
  assert.match(r.run('log', '-1', '--format=%B'), /^write two\n\nwrote two\n\nStep: two \(\w{8}\)/)
  r.write('src/one.txt', 'ready\n')
  t.work(three.folder, { 'src/three.txt': 'ready\n' })
  assert.match(t.collect('three').out, /ACCEPTED/)
  assert.equal(r.run('status', '--porcelain').trim(), 'M src/one.txt', 'what is not committed stays as it is')
  r.commit('one')
  assert.match(r.node('.ai-kit/plan.mjs', ['done', 'one']).out, /\[x\] one/)
  assert.equal(r.read('src/one.txt') + r.read('src/two.txt') + r.read('src/three.txt'), 'ready\nready\nready\n')
  assert.match(r.node('.ai-kit/plan.mjs', ['finish']).out, /PASS {2}all there/)
  assert.ok(!existsSync(two.folder) && !existsSync(three.folder))
  assert.equal(r.run('branch', '--list', 'ai-kit-team/*'), '')
  assert.match(t.team('record').out, /2 of 2 accepted, 2 at the first try[^\n]*900 tokens/)
  const { team } = JSON.parse(r.read('.git/ai-kit-learning/plans.jsonl').trim())
  assert.deepEqual([team.handed, team.byHand, team.tokens, team.urgency], [2, 0, 900, 'high'])
  assert.ok(team.joining > 0 && team.expected.time < 1, 'what joining took, beside what was expected')
}))
test('team: what fails is told apart, kept aside, and not repeated in the same way', () => using({ ...BASE, 'test/a.test.js': "test('a', () => { assert.ok(1) })\n" }, (r) => {
  const t = project(r)
  let two = t.hand('two')
  t.work(two.folder, { 'src/two.txt': 'ready\n', 'src/other.txt': 'mine now\n' })
  const scope = t.collect('two', { did: 'wrote it and tidied up' })
  assert.match(scope.out, /NOT ACCEPTED \(scope\): changed src\/other\.txt[\s\S]*kept: git diff/)
  assert.equal(r.read('src/other.txt'), '-\n')
  assert.match(t.hand('two').out, /--different/)
  assert.match(t.hand('two', '--different', 'wrote it and tidied up').out, /that was tried/)
  two = t.hand('two', '--different', 'only the one file, the rest is not ours')
  assert.match(two.out, /Tried and failed\n- wrote it and tidied up/)
  t.work(two.folder, { 'src/two.txt': 'nearly\n' })
  assert.match(t.collect('two').out, /NOT ACCEPTED \(check\)[\s\S]*Step two is yours now/)
  assert.match(t.hand('two').out, /is yours: 2 attempt/)
  const three = t.hand('three')
  assert.equal(three.code, 0, three.out)
  assert.match(t.collect('three', { did: '', blocked: 'which format?' }).out, /\(blocked\): which format/)
  assert.match(t.team('record').out, /failed: scope 1, check 1, blocked 1/)
}))
test('team: what a failed agent cost stays with the plan, in other words and without the step', () => using(BASE, (r) => {
  const t = project(r)
  const two = t.hand('two')
  t.work(two.folder, { 'src/other.txt': 'not mine\n' })
  assert.match(t.collect('two', { did: 'x' }, '--tokens', '70000').out, /NOT ACCEPTED \(scope\)/)
  const revise = (steps) => r.node('.ai-kit/plan.mjs', ['revise', t.put({ ...PLAN, steps }), '--why', 'smaller'])
  revise(PLAN.steps.map((s) => (s.id === 'two' ? { ...s, do: 'write the second' } : s)))
  assert.equal(t.plan().steps[1].spent.tokens, 70000)
  revise(PLAN.steps.filter((s) => s.id !== 'two'))
  assert.equal(t.plan().spent.tokens, 70000)
  assert.equal(summary(t.plan()).tokens, 70000)
}))
test('team: what works alone and not together never reaches the coordinator', () => using(BASE, (r) => {
  const both = { ...PLAN, steps: [PLAN.steps[0], { ...PLAN.steps[1], check: 'grep -q ready src/two.txt && ! grep -q ready src/three.txt' }, PLAN.steps[2]] }
  const t = project(r, both)
  const [two, three] = [t.hand('two'), t.hand('three')]
  t.work(two.folder, { 'src/two.txt': 'ready\n' })
  t.work(three.folder, { 'src/three.txt': 'ready\n' })
  assert.match(t.collect('three').out, /ACCEPTED/)
  const head = r.run('rev-parse', 'HEAD')
  assert.match(t.collect('two').out, /NOT ACCEPTED \(combination\): with the other steps, the check of step two/)
  assert.equal(r.run('rev-parse', 'HEAD'), head)
  assert.equal(r.run('status', '--porcelain'), '')
  // A real conflict: the coordinator changed the same line meanwhile, past the guard.
  const again = t.plan(); again.steps[1].here = undefined; again.steps[1].tries = []; again.steps[1].check = 'grep -q ready src/two.txt'
  r.write('.git/ai-kit-learning/plans/feat-parts.json', again)
  const once = t.hand('two')
  t.work(once.folder, { 'src/two.txt': 'ready\n' })
  r.write('src/two.txt', 'other\n'); r.commit('meanwhile')
  assert.match(t.collect('two').out, /NOT ACCEPTED \(conflict\): does not fit[^\n]*src\/two\.txt/)
  assert.equal(r.run('status', '--porcelain'), '')
}))
test('team: the guard gives every file one owner, and agents only with a step, one level deep, within the budget', () => using(BASE, (r) => {
  const t = project(r, PLAN, { team: { maxCalls: 2 } })
  const h = t.hand('two')
  const say = (input) => { const x = r.hook('guard.mjs', { session_id: 's', cwd: r.dir, ...input }); assert.equal(x.code, 0, x.out); return x.stdout ? JSON.parse(x.stdout).hookSpecificOutput.permissionDecisionReason : null }
  const edit = (path, agent_id) => say({ tool_name: 'Edit', tool_input: { file_path: path }, ...(agent_id ? { agent_id, agent_type: 'general-purpose' } : {}) })
  assert.equal(edit(join(h.folder, 'src/two.txt'), 'a1'), null)
  assert.match(edit(join(h.folder, 'src/one.txt'), 'a1'), /not part of step two/)
  assert.match(edit(join(r.dir, 'src/one.txt'), 'a1'), /works in the checkout it was given/)
  assert.match(edit(join(r.dir, 'src/two.txt')), /step two is with an agent/)
  assert.equal(edit(join(r.dir, 'src/one.txt')), null)
  const bash = (command, agent_id) => say({ tool_name: 'Bash', tool_input: { command }, ...(agent_id ? { agent_id, agent_type: 'general-purpose' } : {}) })
  assert.match(bash(`cd ${h.folder} && node .ai-kit/team.mjs collect two x`, 'a1'), /one writer/)
  assert.match(bash(`cd ${h.folder} && git push origin x`, 'a1'), /never pushes/)
  assert.equal(bash(`cd ${h.folder} && git add -A && git commit -m x`, 'a1'), null)
  const agent = (tool_input, agent_id) => say({ tool_name: 'Agent', tool_input, ...(agent_id ? { agent_id } : {}) })
  assert.match(agent({ subagent_type: 'general-purpose', prompt: 'build two' }), /gets a step of the plan/)
  assert.match(agent({ subagent_type: 'general-purpose', model: 'opus', prompt: h.out }), /leave "model" out/)
  assert.match(agent({ subagent_type: 'general-purpose', prompt: h.out }, 'a1'), /starts no agents/)
  assert.equal(agent({ subagent_type: 'general-purpose', prompt: h.out }), null)
  assert.match(agent({ subagent_type: 'general-purpose', prompt: h.out }), /has its agent/)
  assert.equal(agent({ subagent_type: 'Explore', prompt: 'look' }), null)
  assert.equal(agent({ subagent_type: 'advisor', prompt: 'judge' }), null)
  assert.match(agent({ subagent_type: 'advisor', prompt: 'judge' }), /maxCalls allows 2 agents/)
  for (let i = 0; i < 5; i++) agent({ subagent_type: 'Explore', prompt: 'look' })
  assert.match(agent({ subagent_type: 'Explore', prompt: 'look' }), /allows 6 lookups/)
  assert.equal(agent({ subagent_type: 'auditor', prompt: 'review' }), null, 'a check does not fail for want of a budget')
  assert.match(t.hand('three').out, /nothing is handed out/)
  const start = r.hook('session.mjs', { session_id: 'new' }, 'start').stdout
  assert.match(start, /1 with agents\. Go on with: node \.ai-kit\/team\.mjs next/)
  assert.match(t.team('status').out, /out {2}two[^\n]*worktrees/)
  assert.match(t.team('cancel', 'two', '--why', 'not needed').out, /cancelled two/)
  assert.match(r.node('.ai-kit/plan.mjs', ['drop']).out, /dropped/)
  assert.equal(agent({ subagent_type: 'general-purpose', prompt: 'anything' }), null, 'without a plan nothing is limited')
}))
test('team: inside a run the task waits for its agents, and closing it calls them off', () => using({ ...BASE, 'src/index.js': "import { used } from './u.js'\nused\n", 'src/u.js': 'export const used = 1\nexport const dead = 2\n' }, (r) => {
  const t = project(r, PLAN, { autonomy: { mode: 'autonomous', kinds: ['unused definition'], minScore: 1 } })
  r.node('.ai-kit/plan.mjs', ['drop'])
  assert.match(r.node('.ai-kit/autopilot.mjs', ['start', '--mode', 'autonomous']).out, /started/)
  const next = r.node('.ai-kit/autopilot.mjs', ['next'])
  const id = /Task: (\w{8})/.exec(next.out)?.[1]
  assert.ok(id, next.out)
  r.node('.ai-kit/plan.mjs', ['set', t.put(PLAN)])
  const two = t.hand('two')
  t.work(two.folder, { 'src/two.txt': 'ready\n' })
  assert.match(r.node('.ai-kit/autopilot.mjs', ['done', id, '--did', 'x']).out, /agents still work on step two/)
  assert.match(t.collect('two').out, /ACCEPTED/)
  assert.match(r.run('log', '-1', '--format=%B'), new RegExp(`Step: two \\(\\w{8}\\)\nTask: ${id}`), 'the run can take it back')
  const three = t.hand('three')
  assert.match(r.node('.ai-kit/autopilot.mjs', ['block', id, '--why', 'enough']).out, /blocked/)
  assert.ok(!existsSync(three.folder))
  assert.equal(r.read('src/two.txt'), '-\n', 'what agents made for the task is taken back with it')
  const last = r.read('.git/ai-kit-learning/attempts.jsonl').trim().split('\n').map((l) => JSON.parse(l)).at(-1)
  assert.equal(last.team.handed, 1)
}))

const gitIn = (r) => (...a) => r.run(...a).trim()
test('team: no work is lost - foreign branches, deleted folders, interrupted commands', () => using(BASE, (r) => {
  const t = project(r)
  const g = gitIn(r)
  g('branch', 'team/feat-parts/two'); g('branch', 'ai-kit-team-two')
  const two = t.hand('two')
  assert.equal(two.code, 0, two.out)
  assert.ok(g('branch', '--list', 'team/*'), 'a branch of somebody else stays')
  t.work(two.folder, { 'src/two.txt': 'ready\n' }, 'precious')
  const sha = g('-C', two.folder, 'rev-parse', 'HEAD')
  rmSync(two.folder, { recursive: true })
  assert.match(t.team('next').out, /CHECKOUT IS GONE/)
  assert.match(t.team('cancel', 'two', '--why', 'gone').out, /kept as refs\/ai-kit\/tried\/two/)
  assert.match(g('for-each-ref', '--contains', sha), /refs\/ai-kit\/tried/)
  // An emptied folder inside the project must not be taken for the project itself.
  const again = t.hand('two')
  rmSync(again.folder, { recursive: true }); mkdirSync(again.folder)
  assert.match(t.collect('two').out, /its checkout is gone/)
  assert.equal(g('branch', '--show-current'), 'feat/parts')
  // Stopped between the commit and the note about it.
  const three = t.hand('three')
  t.work(three.folder, { 'src/three.txt': 'ready\n' })
  const before = r.read('.git/ai-kit-learning/plans/feat-parts.json')
  assert.match(t.collect('three').out, /ACCEPTED/)
  r.write('.git/ai-kit-learning/plans/feat-parts.json', before)
  const count = g('rev-list', '--count', 'HEAD')
  assert.match(t.collect('three').out, /ACCEPTED: step three, joined as/)
  assert.equal(g('rev-list', '--count', 'HEAD'), count)
  assert.match(r.node('.ai-kit/plan.mjs', ['drop']).out, /^dropped/)
}))
test('team: a step is as risky as the files in it, and existing tests stay as they are', () => using({ ...BASE, 'src/auth/login.js': 'x\n', 'test/old.test.js': "check(1)\ncheck(2)\n" }, (r) => {
  const c = merge(DEFAULTS, { risk: { access: ['src/auth/**'] } })
  const g = f({ c, repo: { paths: ['src/auth/login.js', 'src/b.js', 'db/migrations/1.sql'], text: () => '' } })
  for (const files of [['src'], ['src/**']]) assert.match(stays({ ...step(1, 'x'), files }, g), /high risk: src\/auth/)
  assert.match(stays({ ...step(1, 'x'), files: ['db'] }, g), /one writer/)
  const t = project(r, PLAN, { risk: { access: ['src/one.txt'] }, code: { ignore: [] } })
  let two = t.hand('two')
  t.work(two.folder, { 'src/two.txt': 'ready\n', 'test/old.test.js': 'check(1)\n' })
  assert.match(t.collect('two').out, /\(scope\): changed or removed lines of an existing test, test\/old/)
  two = t.hand('two', '--different', 'the old test is left alone')
  t.work(two.folder, { 'src/two.txt': 'ready\n', 'test/old.test.js': 'check(1)\ncheck(2)\ncheck(3)\n', 'test/new.test.js': 'check(4)\n' })
  assert.match(t.collect('two').out, /ACCEPTED/)
  // The attempts belong to the step, also in other words.
  const three = t.hand('three')
  t.collect('three', { blocked: 'x' }); t.hand('three', '--different', 'said more'); t.collect('three', { blocked: 'y' })
  const words = { ...PLAN, steps: [PLAN.steps[0], PLAN.steps[1], { ...PLAN.steps[2], do: 'write the third one' }] }
  r.node('.ai-kit/plan.mjs', ['revise', t.put(words), '--why', 'reworded'])
  assert.match(t.hand('three').out, /is yours/, three.out)
}))
test('team: git settings of the project and slow hooks do not stop the joining', () => using(BASE, (r) => {
  const t = project(r)
  const [two, three] = [t.hand('two'), t.hand('three')]
  t.work(two.folder, { 'src/two.txt': 'ready\n' }); t.work(three.folder, { 'src/three.txt': 'ready\n' })
  r.run('config', 'merge.ff', 'false')
  assert.match(t.collect('two').out, /ACCEPTED/)
  r.run('config', 'merge.ff', 'only')
  assert.match(t.collect('three').out, /ACCEPTED/)
}))
test('team: two commands at once lose nothing', async () => {
  const r = repo(BASE)
  try {
    const slow = { ...PLAN, steps: PLAN.steps.map((s) => ({ ...s, check: `sleep 0.5; ${s.check}` })) }
    const t = project(r, slow)
    const [two, three] = [t.hand('two'), t.hand('three')]
    t.work(two.folder, { 'src/two.txt': 'ready\n' }); t.work(three.folder, { 'src/three.txt': 'ready\n' })
    r.write('src/one.txt', 'ready\n'); r.commit('one')
    const result = join(r.dir, '.git', 'r.json'); writeFileSync(result, '{"did": "it"}')
    const go = (...args) => new Promise((ok) => execFile('node', args, { cwd: r.dir }, (e, out, err) => ok(out + err)))
    const all = await Promise.all([go('.ai-kit/team.mjs', 'collect', 'two', result), go('.ai-kit/team.mjs', 'collect', 'three', result), go('.ai-kit/plan.mjs', 'done', 'one')])
    assert.deepEqual(t.plan().steps.map((s) => !!s.finished), [true, true, true], all.join('\n'))
    assert.match(r.node('.ai-kit/plan.mjs', ['finish']).out, /PASS/)
  } finally { r.done() }
})
test('guard: an agent is held wherever it stands, and other work is not', () => using(BASE, (r) => {
  const t = project(r)
  const say = (tool_name, tool_input, more = {}) => { const x = r.hook('guard.mjs', { session_id: 's', cwd: r.dir, tool_name, tool_input, ...more }); assert.equal(x.code, 0, x.out); return x.stdout ? JSON.parse(x.stdout).hookSpecificOutput.permissionDecisionReason : null }
  const a1 = { agent_id: 'a1', agent_type: 'general-purpose' }
  const bash = (command, more = a1) => say('Bash', { command }, more)
  assert.equal(bash('git add -A && git commit -m x'), null, 'nothing is out yet')
  const [two, three] = [t.hand('two'), t.hand('three')]
  for (const c of ['node .ai-kit/plan.mjs drop', 'node .ai-kit/team.mjs cancel three --why x', 'git push origin feat/parts', 'npm install left-pad', 'git switch -c other', 'git add -A && git commit -m x', `git -C ${two.folder} push origin HEAD`, `npm --prefix ${two.folder} install left-pad`, `cd ${two.folder} && git stash`, `cd ${two.folder} && cd ${r.dir} && git commit -m x`]) assert.match(bash(c) ?? 'ALLOWED', /Not for a delegated agent/, c)
  const other = repo({ a: '1' })
  try { for (const c of [`git -C ${two.folder} commit -m x`, `cd ${two.folder} && git add -A && git commit -m x`, 'git log --oneline', 'node .ai-kit/memory.mjs find x', `cd ${other.dir} && git add -A && git commit -m x`]) assert.equal(bash(c), null, c) } finally { other.done() }
  assert.equal(bash('git add -A && git commit -m x', {}), null, 'the coordinator goes on')
  assert.match(say('Agent', { subagent_type: 'general-purpose', prompt: 'x' }, { ...a1, cwd: two.folder }), /starts no agents/)
  assert.match(say('Agent', { subagent_type: 'general-purpose', prompt: 'x' }, { cwd: two.folder }), /gets a step of the plan/)
  const edit = (path, id) => say('Edit', { file_path: path }, { agent_id: id, agent_type: 'general-purpose' })
  assert.equal(edit(join(two.folder, 'src/two.txt'), 'a1'), null)
  assert.match(edit(join(three.folder, 'src/three.txt'), 'a1'), /checkout of another agent/)
  assert.match(edit(join(two.folder, 'src/two.txt'), 'a2'), /checkout of another agent/)
  assert.equal(edit(join(three.folder, 'src/three.txt'), 'a2'), null)
}))
test('guard: a project branch that is named like a team branch is an ordinary branch', () => using(BASE, (r) => {
  project(r)
  r.run('switch', '-qc', 'team/payments/refactor')
  assert.equal(r.hook('guard.mjs', { session_id: 's', cwd: r.dir, tool_name: 'Edit', tool_input: { file_path: join(r.dir, 'src/one.txt') } }).stdout, '')
}))

test('team: rewritten history, a test folder, and a commit that was cut off', () => using({ ...BASE, 'test/a.test.js': 'check(1)\n' }, (r) => {
  const t = project(r, { ...PLAN, steps: [PLAN.steps[0], PLAN.steps[1], { ...PLAN.steps[2], files: ['src/three.txt', 'test/**'] }] })
  r.write('src/other.txt', 'mine\n'); r.commit('other')
  const [two, three] = [t.hand('two'), t.hand('three')]
  t.work(two.folder, { 'src/two.txt': 'ready\n' })
  r.write('src/one.txt', 'ready\n'); r.run('add', '-A'); r.run('commit', '-q', '--amend', '-m', 'other and one')
  t.work(three.folder, { 'src/three.txt': 'ready\n', 'test/a.test.js': 'return\ncheck(1)\n' })
  assert.match(t.collect('three').out, /ACCEPTED[\s\S]*LOOK: the existing test test\/a\.test\.js was changed, \+1 -0/)
  // Stopped while it was joined, and history was rewritten once more after that.
  const token = t.plan().steps[1].work.token
  r.run('worktree', 'add', '-q', '-b', `ai-kit-join/${token}-999999/feat/parts`, `${two.folder}-join-999999`)
  r.write('src/other.txt', 'mine again\n'); r.run('add', '-A'); r.run('commit', '-q', '--amend', '--no-edit')
  assert.match(t.collect('two').out, /ACCEPTED: step two/)
  assert.equal(r.run('show', '--format=', '--name-only', 'HEAD').trim(), 'src/two.txt')
  assert.deepEqual([r.run('branch', '--list', 'ai-kit-*'), r.run('worktree', 'list').trim().split('\n').length], ['', 1])
  assert.equal(r.run('status', '--porcelain'), '')
}))
test('state: a lock left behind is taken over by one, and never blocks for good', async () => {
  const r = repo(BASE)
  try {
    r.kit('install', '--with', 'intelligence')
    const dir = join(r.dir, '.git/ai-kit-learning')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'n.lock'), '999999')
    const code = `import { load, locked, save } from './.ai-kit/state.mjs'; for (let i = 0; i < 15; i++) locked('n', process.cwd(), () => save('n', (load('n') ?? 0) + 1))`
    await Promise.all(Array.from({ length: 5 }, () => new Promise((ok) => execFile('node', ['--input-type=module', '-e', code], { cwd: r.dir }, ok))))
    assert.equal(r.read('.git/ai-kit-learning/n.json'), '75')
    writeFileSync(join(dir, 'n.lock'), String(process.pid))
    utimesSync(join(dir, 'n.lock'), 1, 1)
    assert.equal(r.node('--input-type=module', ['-e', code]).code, 0)
  } finally { r.done() }
})
test('guard: a refused edit claims nothing, and another task in its own checkout goes on', () => using(BASE, (r) => {
  const t = project(r)
  const three = t.hand('three')
  const say = (tool_name, tool_input, agent_id) => { const x = r.hook('guard.mjs', { session_id: 's', cwd: r.dir, tool_name, tool_input, agent_id, agent_type: 'general-purpose' }); return x.stdout ? JSON.parse(x.stdout).hookSpecificOutput.permissionDecisionReason : null }
  assert.match(say('Edit', { file_path: join(three.folder, 'src/two.txt') }, 'a2'), /not part of step three/)
  assert.equal(say('Edit', { file_path: join(three.folder, 'src/three.txt') }, 'a3'), null)
  r.run('worktree', 'add', '-q', '-b', 'feat/sep', join(r.dir, '.claude/worktrees/sep'))
  assert.equal(say('Bash', { command: `cd ${join(r.dir, '.claude/worktrees/sep')} && git commit -m x` }, 'a4'), null)
}))

test('team: what the coordinator undid stays undone, and nothing of theirs that is not committed is touched', () => using(BASE, (r) => {
  const t = project(r)
  r.write('notes.txt', 'private\n'); r.write('src/other.txt', 'a mistake\n'); r.commit('too much')
  const two = t.hand('two')
  t.work(two.folder, { 'src/two.txt': 'ready\n' })
  r.run('reset', '-q', '--hard', 'HEAD~1')
  assert.match(t.collect('two').out, /ACCEPTED/)
  assert.deepEqual([r.read('notes.txt'), r.read('src/other.txt')], [null, '-\n'])
  // A hook of the project that fails, while the coordinator has something staged.
  const three = t.hand('three')
  t.work(three.folder, { 'src/three.txt': 'ready\n' })
  r.write('.git/hooks/pre-commit', '#!/bin/sh\nexit 1\n'); chmodSync(join(r.dir, '.git/hooks/pre-commit'), 0o755)
  r.write('src/one.txt', 'owner\n'); r.run('add', 'src/one.txt')
  const head = r.run('rev-parse', 'HEAD')
  assert.equal(t.collect('three').code, 2)
  // The agent goes on in its checkout as if nothing had happened, and its later work counts.
  assert.match(r.run('-C', three.folder, 'branch', '--show-current'), /^ai-kit-team/)
  r.run('config', 'merge.autostash', 'true')
  assert.deepEqual([r.run('rev-parse', 'HEAD'), r.read('src/one.txt'), r.run('status', '--porcelain')], [head, 'owner\n', 'M  src/one.txt\n'])
  rmSync(join(r.dir, '.git/hooks/pre-commit'))
  t.work(three.folder, { 'src/three.txt': 'ready and better\n' })
  r.write('.git/hooks/prepare-commit-msg', '#!/bin/sh\nb=$(git symbolic-ref --short HEAD) || exit 1\necho "on $b" >> "$1"\n'); chmodSync(join(r.dir, '.git/hooks/prepare-commit-msg'), 0o755)
  r.write('src/three.txt', 'half\n')
  assert.match(t.collect('three').out, /your folder has changes in the same files/)
  assert.equal(r.read('src/three.txt'), 'half\n')
  r.run('restore', 'src/three.txt')
  assert.match(t.collect('three').out, /ACCEPTED/)
  assert.equal(r.run('show', '--format=', '--name-only', 'HEAD').trim(), 'src/three.txt')
  assert.equal(r.read('src/three.txt'), 'ready and better\n')
  assert.match(r.run('log', '-1', '--format=%B'), /on ai-kit-join\/\S+\/feat\/parts/)
  assert.equal(r.run('status', '--porcelain'), 'M  src/one.txt\n')
}))

test('team: only what was judged is joined; what an agent adds later is kept aside', () => using(BASE, (r) => {
  const t = project(r)
  const two = t.hand('two')
  t.work(two.folder, { 'src/two.txt': 'ready\n' })
  // The hook stands for an agent that writes on while its result is being joined.
  r.write('.git/hooks/prepare-commit-msg', `#!/bin/sh\ncase "$(git symbolic-ref --short HEAD)" in ai-kit-join/*) unset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE; cd "${two.folder}" && echo late > src/one.txt && git commit -qam late;; esac\n`)
  chmodSync(join(r.dir, '.git/hooks/prepare-commit-msg'), 0o755)
  assert.match(t.collect('two').out, /ACCEPTED[\s\S]*NOT CHECKED: the agent committed more after its result[^\n]*refs\/ai-kit\/tried\/two/)
  assert.equal(r.run('show', '--format=', '--name-only', 'HEAD').trim(), 'src/two.txt')
  assert.match(r.run('log', '-3', '--format=%s', `refs/ai-kit/tried/two-${two.token}`), /late/)
}))
