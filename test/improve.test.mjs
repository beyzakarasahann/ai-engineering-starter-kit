// Whether the engine sees what goes wrong, tries only what was allowed, takes back what does harm, and ends.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import test from 'node:test'
import { depth, lessonEffect, lookBack, outcomes, permitted, resting, weaknesses } from '../template/.ai-kit/improve.mjs'
import { main, report, tend, tuned } from '../template/.ai-kit/evolve.mjs'
import { experienceWith } from '../template/.ai-kit/experience.mjs'
import { DEFAULTS, merge } from '../template/.ai-kit/lib.mjs'
import { lessons, put } from '../template/.ai-kit/memory.mjs'
import { assess } from '../template/.ai-kit/reason.mjs'
import { load, log, readLog, save } from '../template/.ai-kit/state.mjs'
import { KIT, repo, using } from './helpers.mjs'

const C = DEFAULTS
let clock = Date.parse('2026-01-01T00:00:00Z')
const next = () => new Date(clock += 60_000).toISOString()
const good = [{ did: 'changed it' }]
const bad = [{ did: 'guessed the format', failed: 'the total is wrong', type: 'criterion' }, { did: 'read the format first' }]
const task = (id, more) => ({ id, title: `Task ${id}`, kind: 'bug', files: [`src/${id}.js`], state: 'done', at: next(), minutes: 10, lines: 30, level: 'structured', tries: good, ...more })
const many = (n, name, more) => Array.from({ length: n }, (_, i) => task(`${name}${i}`, typeof more === 'function' ? more(i) : more))
const wide = { reading: { listed: 8, changed: 2, hit: 2, missed: [] } }
const narrow = { reading: { listed: 8, changed: 4, hit: 1, missed: ['src/z.js'] } }
const allow = (r, what) => { const own = { evolution: { allow: what } }; r.write('.ai-kit/config.json', own); r.merged(); return merge(C, own) }
const settings = (r) => Object.values(load('evolution', { items: {} }, r.dir).items).filter((x) => x.kind === 'tune setting')
const attempts = (r, list) => { for (const a of list) log('attempts', a, r.dir) }

test('looking back: what the record shows, and nothing else', () => {
  assert.deepEqual(lookBack(task('a', { level: 'direct' })).cost, [])
  const l = { id: 'L1', lesson: 'x', when: ['kind:bug'], pattern: 'criterion' }
  const say = (more, known = []) => lookBack(task('x', more), many(6, 'u'), known).cost.join('\n')
  assert.match(say({ level: 'advanced', lines: 3 }), /advanced thinking for 3 changed lines that worked at once/)
  assert.match(say({ level: 'direct', tries: bad }), /begun directly, and 1 approach/)
  assert.match(say(narrow), /missed 3 of 4 changed files: src\/z\.js/)
  assert.match(say({ minutes: 90 }), /90 minutes, where work of this kind usually takes 10/)
  assert.match(say({ assumptions: [{ text: 'the date is in UTC', matters: true, state: 'contradicted' }] }), /not true: the date is in UTC/)
  assert.match(say({ tries: bad }, [l]), /as lesson L1 describes, which was not handed out/)
  assert.match(say({ tries: bad, lessons: ['L1'] }, [l]), /although it was handed out/)
  assert.doesNotMatch(say({ tries: bad }, [{ ...l, when: ['kind:performance'] }]), /L1/, 'a lesson about something else')
})
test('how deep to think follows from what happened, and never below what is hard to undo', () => {
  const shallow = [...many(4, 'd', { level: 'direct', tries: bad }), ...many(4, 's')]
  assert.equal(depth('bug', shallow).say, 'more')
  assert.equal(depth('performance', shallow), null)
  assert.equal(depth('bug', [...many(4, 'd', { level: 'direct', tries: bad }), ...many(4, 's', { tries: bad })]), null, 'thinking first did not help either')
  const f = { kind: 'bug', files: [], effort: 2, risk: 'low' }
  assert.equal(assess(f).level, 'direct')
  assert.equal(assess({ ...f, ...experienceWith(f, shallow) }).level, 'structured')
  const idle = many(6, 'i', { level: 'advanced', lines: 4 })
  assert.equal(depth('bug', idle).say, 'less')
  assert.equal(assess({ ...f, risk: 'high', ...experienceWith(f, idle) }).level, 'advanced')
})
test('a lesson is judged by whether its failure came back', () => {
  const l = { id: 'L', lesson: 'x', when: ['kind:bug'], pattern: 'criterion', auto: true }
  const had = (tries, n = 3) => many(n, `h${tries.length}`, { lessons: ['L'], tries })
  assert.equal(lessonEffect(l, [...many(3, 'w', { tries: bad }), ...had(good)]).word, 'fewer since')
  assert.equal(lessonEffect(l, [...many(3, 'w'), ...had(bad)]).word, 'did not help')
  assert.equal(lessonEffect(l, [...many(3, 'w', { tries: bad }), ...had(bad, 2)]).word, 'not known', 'two tasks say nothing')
  assert.equal(lessonEffect({ ...l, pattern: undefined }, had(bad)).word, 'not known', 'a lesson that names no failure cannot be judged by one')
  const seen = (known, list) => weaknesses({ attempts: list, known }, C)
  const [drop] = seen([l], [...many(3, 'w'), ...had(bad)])
  assert.deepEqual([drop.kind, drop.target, drop.owner], ['drop lesson', 'L', undefined])
  assert.match(seen([{ ...l, auto: false }], [...many(3, 'w'), ...had(bad)])[0].owner, /retire L/, 'what a person wrote is theirs')
})
test('weaknesses nobody asked about: from separate tasks, and a third of those that could show them', () => {
  const kinds = (list, more = {}) => weaknesses({ attempts: list, skills: ['plan-work', 'weigh-options'], ...more }, C).map((w) => `${w.kind} ${w.target ?? w.key}${w.value ? ` ${w.value}` : ''}`)
  assert.deepEqual(kinds(many(3, 'n', narrow)), ['tune setting setting:context.maxFiles 10'])
  assert.deepEqual(kinds(many(3, 'n', { reading: { ...narrow.reading, listed: 5 } })), [], 'a list that was not full did not lack room')
  assert.deepEqual(kinds(many(2, 'n', narrow)), [])
  assert.deepEqual(kinds([...many(3, 'n', narrow), ...many(7, 'w', { reading: { listed: 4, changed: 2, hit: 2 } })]), [], 'three of ten')
  assert.deepEqual(kinds(many(4, 'w', wide)), ['tune setting setting:context.maxFiles 6'])
  assert.deepEqual(kinds(many(3, 'p', { plan: { steps: 4, revisions: 2 } })), ['improve skill plan-work'])
  assert.deepEqual(kinds(many(3, 'a', { assumptions: [{ text: 'x', matters: true, state: 'contradicted' }] })), ['improve skill weigh-options'])
  assert.deepEqual(kinds(many(3, 'c', { probe: { tried: 5, caught: 1 } })), ['add check probe'])
  assert.deepEqual(kinds([], { habits: { polling: { sessions: 3, of: 4, text: 'x' }, once: { sessions: 1, of: 4, text: 'y' } } }), ['simplify workflow habit polling'])
  const given = (helped) => [{ id: 'L', lesson: 'x', when: ['*'], usage: { given: 30, helped, misled: 3 } }]
  assert.deepEqual(kinds(many(6, 'g', { lessons: ['L'] }), { known: given(0) }), ['tune setting setting:memory.limit 4'])
  assert.deepEqual(kinds(many(6, 'g', { lessons: ['L'] }), { known: given(9) }), [])
  assert.deepEqual(kinds(many(6, 'g', { lessons: ['L'] }), { known: [{ ...given(0)[0], usage: { given: 30, helped: 0, misled: 0 } }] }), [], 'silence is no answer')
})
test('what may be tried: only settings from the fixed list, within limits, and only once it is merged', () => using({ a: '1' }, (r) => {
  const own = (what) => merge(C, { evolution: { allow: what } })
  const range = { 'context.maxFiles': [4, 14] }
  assert.deepEqual(permitted(r.dir, own(range)), {}, 'written on this branch only')
  allow(r, range)
  assert.deepEqual(permitted(r.dir, own(range)), range)
  assert.deepEqual(permitted(r.dir, own({ 'context.maxFiles': [1, 99] })), range, 'widened on this branch')
  // A branch that names itself as the place changes are merged into has asked nobody.
  r.run('switch', '-qc', 'feat/x')
  for (const base of ['HEAD', 'feat/x', 'origin/x']) {
    const mine = { base, evolution: { allow: { 'memory.limit': [1, 12] } } }
    r.write('.ai-kit/config.json', mine); r.commit(`base ${base}`)
    r.run('update-ref', 'refs/remotes/origin/x', 'HEAD')
    assert.deepEqual(permitted(r.dir, merge(C, mine)), {}, base)
  }
  r.run('switch', '-q', 'main')
  allow(r, { 'context.maxFiles': [0, 500], 'evolution.minTasks': [1, 3], 'audit.required': [0, 1], 'autonomy.maxTasks': [1, 99], constructor: [1, 2], lessons: 'yes', 'memory.limit': [5, 2] })
  assert.deepEqual(permitted(r.dir, own({ 'context.maxFiles': [0, 500], 'evolution.minTasks': [1, 3], 'audit.required': [0, 1], 'autonomy.maxTasks': [1, 99], constructor: [1, 2], lessons: 'yes', 'memory.limit': [5, 2] })), { 'context.maxFiles': [2, 20] })
}))
test('without permission nothing is tried, and the list says what to allow', () => using({ a: '1' }, (r) => {
  attempts(r, many(5, 'w', wide))
  assert.deepEqual(tend(r.dir, C), [])
  assert.deepEqual(settings(r), [])
  assert.equal(tuned({ id: 'n', kind: 'bug' }, r.dir, C).c, C)
  const text = main(['backlog'], r.dir, C)
  assert.match(text, /DISCOVERED \d{4}-\d\d-\d\d {2}tune setting: setting:context\.maxFiles 8 -> 6\n {2}weakness: in 5 of 5 tasks[\s\S]*supposed cause: [\s\S]*how it is tested: [\s\S]*confidence: it comes back; the cause is not tested[\s\S]*"allow": \{"context\.maxFiles": \[6, 8\]\}/)
}))

/** Finishes n tasks the way the scripts do: settings asked for before, looked after afterwards. */
const work = (r, c, n, name, how) => Array.from({ length: n }, (_, i) => {
  const id = `${name}${i}`
  const t = tuned({ id, kind: 'bug' }, r.dir, c, next(), () => true)
  log('attempts', task(id, { reading: { listed: t.c.context.maxFiles, changed: 2, hit: 2, missed: [] }, ...how?.(!!t.tried) }), r.dir)
  return { files: t.c.context.maxFiles, news: tend(r.dir, c, next()) }
})
test('one whole circle: found, tried on every other task, kept, watched, and taken back when it does worse', () => using({ a: '1' }, (r) => {
  const c = allow(r, { 'context.maxFiles': [6, 14] })
  attempts(r, many(4, 'w', wide))
  assert.match(tend(r.dir, c, next()).join(), /setting:context\.maxFiles 8 -> 6: on trial for every other task/)
  assert.deepEqual(tend(r.dir, c, next()), [], 'one at a time')
  const seen = work(r, c, 38, 't')
  assert.equal(settings(r)[0].state, 'experimental', 'nineteen on each side')
  seen.push(...work(r, c, 2, 'u'))
  assert.deepEqual(seen.slice(0, 4).map((x) => x.files), [6, 8, 6, 8])
  assert.match(seen.flatMap((x) => x.news).join(), /kept; improved[^,]*[\s\S]*allowed beforehand/)
  assert.equal(settings(r)[0].state, 'active')
  assert.equal(work(r, c, 1, 'k')[0].files, 6, 'now for every task')
  assert.match(main(['backlog'], r.dir, c), /ACTIVE, WATCHED[^\n]*tune setting: setting:context\.maxFiles 8 -> 6[\s\S]*back: node/)
  // The owner sets another value: what was found out about the old one no longer counts.
  const other = merge(c, { context: { maxFiles: 12 }, evolution: { allow: c.evolution.allow } })
  assert.equal(tuned({ id: 'o', kind: 'bug' }, r.dir, other).c.context.maxFiles, 12)
  const worse = work(r, c, 14, 'b', () => ({ state: 'blocked', tries: bad.slice(0, 1) }))
  assert.match(worse.flatMap((x) => x.news).join(), /taken back; worse than before/)
  assert.equal(settings(r)[0].state, 'deprecated')
  assert.equal(tuned({ id: 'z', kind: 'bug' }, r.dir, c).c.context.maxFiles, 8)
}))
test('a value that does harm on trial is dropped, and is not tried again on the same evidence', () => using({ a: '1' }, (r) => {
  const c = allow(r, { 'context.maxFiles': [6, 14] })
  attempts(r, many(4, 'w', wide))
  tend(r.dir, c, next())
  const news = work(r, c, 14, 't', (tried) => (tried ? { state: 'blocked', tries: bad.slice(0, 1) } : {})).flatMap((x) => x.news)
  assert.match(news.join(), /dropped; not better: worse/)
  assert.equal(settings(r)[0].state, 'rejected')
  assert.doesNotMatch(news.slice(news.findIndex((n) => /dropped/.test(n)) + 1).join(), /on trial/)
}))
test('taking the permission away ends it at once', () => using({ a: '1' }, (r) => {
  const c = allow(r, { 'context.maxFiles': [6, 14] })
  attempts(r, many(4, 'w', wide)); tend(r.dir, c, next()); work(r, c, 40, 't')
  assert.equal(settings(r)[0].state, 'active')
  assert.equal(tuned({ id: 'q', kind: 'bug' }, r.dir, C).c.context.maxFiles, 8)
  // A branch from before the permission, or with another value, ends nothing for the others.
  for (const other of [C, merge(c, { context: { maxFiles: 12 } })]) assert.deepEqual(tend(r.dir, other, next()), [])
  assert.equal(tuned({ id: 'q', kind: 'bug' }, r.dir, c).c.context.maxFiles, 6)
  assert.match(tend(r.dir, allow(r, {}), next()).join(), /taken back; no longer allowed/)
}))
test('a lesson that a script wrote and that did not help is dropped where that is allowed; others stay', () => using({ a: '1' }, (r) => {
  const own = put({ lesson: 'Run the criterion before the first change to it', when: ['kind:bug'], why: 'x', source: 'task p', pattern: 'criterion', auto: true }, { cwd: r.dir, c: C })
  const hand = put({ lesson: 'Read both calendars before two dates are compared', when: ['kind:bug'], why: 'x', source: 'task q', pattern: 'criterion' }, { cwd: r.dir, c: C })
  attempts(r, many(4, 'h', { lessons: [own.id, hand.id], tries: bad }))
  assert.deepEqual(tend(r.dir, C), [])
  assert.equal(lessons(r.dir, C).length, 2)
  assert.equal(weaknesses({ attempts: readLog('attempts', r.dir), known: lessons(r.dir, C).map((l) => ({ ...l, confirmed: true })) }, C).filter((w) => !w.owner).length, 0, 'what somebody confirmed is no longer only the script\'s')
  assert.match(tend(r.dir, allow(r, { lessons: true })).join(), new RegExp(`lesson ${own.id} is no longer handed out`))
  assert.deepEqual(lessons(r.dir, C).map((l) => l.id), [hand.id])
}))
test('it ends: three in a row without a gain, and work goes first', () => using({ a: '1' }, (r) => {
  const at = (n) => `2026-02-0${n}T00:00:00Z`
  const exp = (n, verdict) => ({ at: at(n), id: `e${n}`, name: `n${n}`, verdict, metrics: [] })
  const bads = [exp(1, 'worse'), exp(2, 'inconclusive'), exp(3, 'equivalent')]
  assert.equal(resting(outcomes([], bads), [], C), 10)
  assert.equal(resting(outcomes([], [...bads, exp(4, 'improved')]), [], C), 0)
  assert.equal(resting(outcomes([], bads), Array.from({ length: 10 }, (_, i) => ({ ...task(`x${i}`), at: at(4) })), C), 0)
  for (const e of bads) log('experiments', e, r.dir)
  const c = allow(r, { 'context.maxFiles': [6, 14] })
  attempts(r, many(4, 'w', wide))
  assert.deepEqual(tend(r.dir, c, next()), [], 'nothing new is tried')
  assert.match(report(r.dir, c).join(), /last three changes brought nothing/)
  assert.match(main(['engine'], r.dir, c), /3 change\(s\) were tried to the end: 0 did better\. The latest: n1, worse; n2, no answer; n3, no difference[\s\S]*RESTING/)
}))
test('a candidate that says the same as one that failed is not taken, nor a fourth that waits', () => using({ a: '1' }, (r) => {
  attempts(r, many(4, 'c', { tries: bad }))
  const run = (...a) => { const o = main(a, r.dir, C); return typeof o === 'string' ? o : o.text }
  const id = JSON.parse(run('--json')).opportunities.find((o) => o.target === 'method:bug').id
  const file = `${r.dir}/d.json`
  const draft = (text) => { r.write('d.json', { text, expects: 'fewer second attempts', unknown: ['x'] }); return run('draft', id, file) }
  const words = 'Reproduce the failure with the smallest input first. Then name the line that makes it wrong before anything is changed.'
  draft(words)
  assert.equal(load('evolution', null, r.dir).items[id].aims.type, 'criterion')
  run('reject', id, '--why', 'it changed nothing in three tasks')
  attempts(r, many(8, 'e', { tries: bad }))
  assert.throws(() => draft(words.replace('smallest', 'shortest')), /nearly the same was turned down already/)
  const s = load('evolution', null, r.dir)
  save('evolution', { ...s, items: { ...s.items, ...Object.fromEntries([1, 2, 3].map((n) => [`w${n}`, { ...s.items[id], id: `w${n}`, name: `w${n}`, state: 'candidate' }])) } }, r.dir)
  assert.throws(() => draft('Look at the last change to the place first, and ask what it assumed about the data that is wrong now.'), /3 candidates wait already/)
}))
test('in daily work: closing a task looks back, and a list of allowed size is handed out', () => using(Object.fromEntries(['total', ...'abcdefghij'].map((n) => [`src/${n}.js`, `// print the total\nexport const ${n} = (total) => total\n`])), (r) => {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'all', run: 'sh -c true', when: ['**'] }], audit: { required: false }, evolution: { allow: { 'context.maxFiles': [6, 14] } } })
  r.merged(); r.run('switch', '-qc', 'feat/x')
  attempts(r, many(4, 'w', wide))
  const flow = (...a) => r.node('.ai-kit/flow.mjs', a).out
  flow('begin', 'round the total', '--kind', 'bug', '--files', 'src/total.js')
  r.write('src/total.js', 'export const total = (a) => Math.round(a)\n')
  r.node('.ai-kit/verify.mjs', ['--quick'])
  assert.match(flow('done', '--did', 'rounded it'), /This went well: done at the first try without a written decision[\s\S]*way of working: setting:context\.maxFiles 8 -> 6: on trial/)
  // No file named: ten files fit equally well, so six or eight makes a difference.
  flow('begin', 'print the total', '--kind', 'bug')
  assert.equal(settings(r)[0].trials.length, 1)
  assert.equal(readLog('attempts', r.dir).length, 5)
}))
test('a branch cannot loosen the measure, and what the owner took back stays back', () => using({ a: '1' }, (r) => {
  const c = allow(r, { 'context.maxFiles': [6, 14] })
  const loose = merge(C, { evolution: { ...c.evolution, minTasks: 1, minTrials: 1 }, experiments: { maxChance: 1, minPairs: 1 } })
  attempts(r, many(1, 'w', wide))
  assert.deepEqual(tend(r.dir, loose, next()), [], 'one task is no pattern')
  attempts(r, many(3, 'v', wide)); tend(r.dir, loose, next())
  assert.deepEqual([settings(r)[0].yardstick.minTrials, settings(r)[0].yardstick.maxChance], [3, 0.1])
  work(r, c, 40, 't')
  assert.equal(settings(r)[0].state, 'active')
  main(['rollback', settings(r)[0].id, '--why', 'we want eight files here'], r.dir, c)
  assert.doesNotMatch(work(r, c, 14, 'z').flatMap((x) => x.news).join(), /on trial/)
}))
test('only tasks to which it makes a difference are counted, and a fault does not stop the work', () => using({ a: '1' }, (r) => {
  const c = allow(r, { 'context.maxFiles': [6, 14] })
  attempts(r, many(4, 'w', wide)); tend(r.dir, c, next())
  assert.equal(tuned({ id: 'same', kind: 'bug' }, r.dir, c, next(), () => false).tried, null)
  assert.equal(settings(r)[0].trials.length, 0)
  const s = load('evolution', null, r.dir)
  save('evolution', { ...s, items: { ...s.items, old: { id: 'old', kind: 'new skill', name: 'old', state: 'experimental' } } }, r.dir)
  assert.ok(tuned({ id: 'n', kind: 'bug' }, r.dir, c, next(), () => true).tried)
  assert.equal(tuned({ id: 'm', kind: 'bug' }, r.dir, c, next(), () => { throw new Error('x') }).c, c)
}))
test('two commands at once lose nothing', async () => { const r = repo({ a: '1' }); try {
  const c = allow(r, { 'context.maxFiles': [6, 14] })
  attempts(r, many(4, 'w', wide)); tend(r.dir, c, next())
  const go = (body) => new Promise((done) => spawn(process.execPath, ['--input-type=module', '-e', `import { tuned, report, settle } from ${JSON.stringify(join(KIT, 'template/.ai-kit/evolve.mjs'))}; import { config } from ${JSON.stringify(join(KIT, 'template/.ai-kit/lib.mjs'))}; const d = ${JSON.stringify(r.dir)}; const c = config(d); for (let i = 0; i < 15; i++) { ${body} }`], { stdio: 'inherit' }).on('close', done))
  await Promise.all([go("tuned({ id: 'p' + i, kind: 'bug' }, d, c, undefined, () => true)"), go("report(d, c); tuned({ id: 'q' + i, kind: 'bug' }, d, c, undefined, () => true)")])
  assert.equal(settings(r)[0].trials.length, 30)
} finally { r.done() } })
