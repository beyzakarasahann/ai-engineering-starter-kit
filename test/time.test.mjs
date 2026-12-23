import assert from 'node:assert/strict'
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { brake, ineligible } from '../template/.ai-kit/autopilot.mjs'
import { judgeCommand } from '../template/.ai-kit/hooks/guard.mjs'
import { carryOn } from '../template/.ai-kit/hooks/session.mjs'
import { DEFAULTS, merge } from '../template/.ai-kit/lib.mjs'
import { clock, lapsed, limitsOf, overdue, step, worked } from '../template/.ai-kit/limits.mjs'
import { expected, focusOf, minutesIn, wish } from '../template/.ai-kit/time.mjs'
import { using } from './helpers.mjs'

const A = { ...DEFAULTS.autonomy, mode: 'autonomous' }
const MIN = 60_000
const ago = (minutes, now = Date.now()) => new Date(now - minutes * MIN).toISOString()
const runWith = (options = {}, more = {}) => ({ branch: 'auto/x', started: new Date().toISOString(), tasks: [], open: null, accepted: [], goal: null, pauses: [], limits: limitsOf(A, options), ...more })

test('a wish in plain words becomes a duration, a goal and a side', () => {
  assert.deepEqual(wish('Improve this project for 5 hours.'), { minutes: 300, goal: 'Improve this project', focus: null })
  assert.deepEqual(wish('Improve the user interface for 3 hours.'), { minutes: 180, goal: 'Improve the user interface', focus: 'experience' })
  assert.deepEqual(wish('Discover and implement valuable features for 6 hours'), { minutes: 360, goal: 'Discover and implement valuable features', focus: 'features' })
  assert.deepEqual(wish('Improve your own engineering effectiveness for 4 hours.'), { minutes: 240, goal: 'Improve your own engineering effectiveness', focus: 'self' })
  for (const t of ['Improve your engineering intelligence for 3 hours', '3 saat boyunca mühendislik zekânı geliştir']) assert.deepEqual([wish(t).minutes, wish(t).focus], [180, 'self'], t)
  assert.deepEqual(wish('Arayüzü 3 saat boyunca geliştir'), { minutes: 180, goal: 'Arayüzü geliştir', focus: 'experience' })
  for (const [text, n] of [['5h', 300], ['90 minutes', 90], ['1 hour 30 minutes', 90], ['half an hour', 30], ['1.5 hours', 90], ['iki saat', 120], ['3 tasks', null], ['make 5 hmm', null], ['', null]]) assert.equal(minutesIn(text), n, text)
  for (const [text, n] of [['two and a half hours', 150], ['an hour and a half', 90], ['iki buçuk saat', 150], ['iki bucuk saat', 150], ['1h30', 90], ['1h30m', 90], ['uc saat', 180], ['yarim saat', 30], ['İki saat', 120], ['ten hours', 600], ['yedi saat', 420], ['2 saat 15 dakika', 135]]) assert.equal(minutesIn(text), n, text)
  assert.equal(focusOf('fix what is broken'), null)
})
test('a time the wish speaks of is not how long to work, and two durations are refused', () => {
  assert.deepEqual(wish('make the export faster than 5 minutes, 2h'), { minutes: 120, goal: 'make the export faster than 5 minutes', focus: 'performance' })
  assert.equal(wish('the 24h view is broken, 2h').minutes, 120)
  assert.equal(minutesIn('fix the 2 hour delay in the work queue'), null)
  assert.deepEqual(wish('improve the checkout for two and a half hours'), { minutes: 150, goal: 'improve the checkout', focus: null })
  assert.throws(() => wish('improve the checkout for 3 hours for 1 hour'), /two durations are named \(180 and 60/)
  assert.throws(() => limitsOf(A, { say: 'the export 3h, the import 1h' }), /--for 2h/)
  assert.equal(limitsOf(A, { say: 'the export 3h, the import 1h', for: '2h' }).maxMinutes, 120, 'the answer to that is heard')
})
test('more ways to say how long, and none that is silently wrong', () => {
  for (const [text, n] of [['on beş dakika', 15], ['kırk beş dakika', 45], ['for forty five minutes', 45], ['forty-five minutes', 45], ['twenty minutes', 20], ['yirmi dakika', 20], ['1:30 hours', 90], ['three quarters of an hour', 45], ['a quarter of an hour', 15], ['start a 3 hour run', 180], ['do a 2 hour session on the search', 120], ['an 8 hour run', 480], ['add a 3 hour session timeout', null], ['add a 24h view', null], ['son 24 saat görünümü ekle', null]]) assert.equal(minutesIn(text), n, text)
  assert.throws(() => minutesIn('for 3 hours but stop after 2 hours'), /two durations/)
})
test('to work by itself is not to work on itself', () => {
  for (const text of ['work by yourself on the checkout', 'on your own', 'kendi kendine çalış, ödeme sayfasını iyileştir', 'kendin çalış', 'kendine güven']) assert.notEqual(focusOf(text), 'self', text)
  for (const text of ['improve yourself', 'your own way of working', 'kendini geliştir', 'kendi çalışma biçimini iyileştir']) assert.equal(focusOf(text), 'self', text)
})
test('a duration may go beyond the usual time, never beyond what the owner allows, and the question names it', () => {
  const l = limitsOf(A, { say: 'Improve this project for 3 hours' })
  assert.deepEqual([l.maxMinutes, l.maxTasks, l.maxLines, l.maxSteps, l.maxRisk, l.mode], [180, 10, 800, 1000, 'low', 'autonomous'])
  assert.equal(limitsOf(A, { for: '3h', tasks: '2' }).maxTasks, 2)
  assert.equal(limitsOf(A, { for: '30 minutes' }).maxTasks, A.maxTasks, 'shorter: the time is the limit')
  assert.equal(limitsOf(A, { minutes: '999' }).maxMinutes, 90, 'the old option allows no more than before')
  assert.throws(() => limitsOf(A, { for: '9 hours' }), /at most 360/)
  assert.throws(() => limitsOf(A, { for: 'long' }), /duration/)
  assert.throws(() => limitsOf(DEFAULTS.autonomy, { say: 'Improve this for 3 hours', mode: 'autonomous' }), /the owner allows the mode "discovery"/)
  assert.equal(limitsOf(DEFAULTS.autonomy, { say: 'Improve this for 3 hours' }).mode, 'discovery', 'time opens nothing else')
  const asked = judgeCommand('node .ai-kit/autopilot.mjs start --say "Improve this project for 3 hours" --awake', { settings: merge(DEFAULTS, { autonomy: { mode: 'autonomous' } }) })
  assert.equal(asked.decision, 'ask')
  assert.match(asked.reason, /10 tasks, 180 minutes, 800 changed lines[\s\S]*3 hours without anybody watching[\s\S]*Keeps the computer awake/)
})
test('the time a task takes is learned from how long tasks took here', () => {
  assert.deepEqual(expected(3), { minutes: 40, from: 0 })
  const took = (effort, minutes, n = 3) => Array(n).fill({ effort, minutes, state: 'done' })
  assert.equal(expected(3, took(3, 20)).minutes, 20)
  assert.equal(expected(4, took(2, 40)).minutes, 150, 'twice as slow with small ones')
  assert.equal(expected(3, [...took(2, 40), ...took(3, 40)]).minutes, 40, 'its own kind first')
  // Two tasks of a real run took 3 minutes each where 10 and 20 were expected. The best entry was then refused for one minute.
  const quick = [{ effort: 1, minutes: 3, state: 'done' }, { effort: 2, minutes: 3, state: 'done' }]
  assert.ok(expected(2, quick).minutes < 19 && expected(2, quick).minutes > 3, 'two move the guess and do not decide it')
  assert.ok(expected(3, took(3, 20, 1)).minutes > expected(3, took(3, 20, 2)).minutes, 'each one more counts for more')
  assert.ok(expected(3, took(3, 80, 2)).minutes > 40, 'and in both directions')
})
test('a run for named entries builds these and no other, and an old no is not taken up again by itself', () => {
  const x = (id, more) => ({ id, kind: 'bug', title: 't', score: 90, risk: 'low', files: [], idea: { effort: 1, criteria: [], ...more } })
  const run = runWith({ mode: 'assisted', only: 'aaaaaaaa' }, { accepted: ['aaaaaaaa', 'bbbbbbbb'] })
  assert.equal(ineligible(x('aaaaaaaa'), run, DEFAULTS, []), null)
  assert.match(ineligible(x('bbbbbbbb'), run, DEFAULTS, []), /not among the entries this run was started for/)
  assert.match(judgeCommand('node .ai-kit/autopilot.mjs start --mode assisted --only aaaaaaaa', { settings: merge(DEFAULTS, { autonomy: { mode: 'assisted' } }) }).reason, /only these entries: aaaaaaaa/)
  assert.throws(() => limitsOf(A, { only: 'all' }), /--only: the ids/)
  const despite = { despite: { id: 'cccccccc', because: 'x' } }
  assert.match(ineligible(x('dddddddd', despite), runWith(), DEFAULTS, []), /for the owner/)
  assert.equal(ineligible(x('dddddddd', despite), runWith({}, { accepted: ['dddddddd'] }), DEFAULTS, []), null)
})
test('nothing is begun that cannot be finished, and the closing keeps its share', () => {
  const x = (effort) => ({ id: 'a', kind: 'bug', title: 't', score: 90, risk: 'low', files: [], idea: { effort, criteria: [] } })
  const late = runWith({ for: '3h' }, { started: ago(110) })
  assert.equal(ineligible(x(3), late, DEFAULTS, []), null)
  assert.match(ineligible(x(4), late, DEFAULTS, []) ?? '', /owner's/)
  assert.match(ineligible(x(3), runWith({ for: '3h' }, { started: ago(130) }), DEFAULTS, []), /needs about 40 minutes, and 32 are left/)
  assert.equal(brake(late, Date.now(), 0), null)
  assert.match(brake(runWith({ for: '3h' }, { started: ago(155) }), Date.now(), 0), /25 min are left, which belong to the closing/)
  const tried = (more) => ({ state: 'blocked', files: [], ...more })
  assert.match(brake(runWith({}, { tasks: [tried(), tried(), tried()] }), Date.now(), 0), /in a row/)
  assert.equal(brake(runWith({}, { tasks: [tried({ needs: 'a key' }), tried({ needs: 'a key' }), tried({ needs: 'a key' })] }), Date.now(), 0), null, 'waiting for the owner is no failure')
})
test('pauses and silences are no work, and a yes does not last for days', () => using({ a: '1' }, (r) => {
  const now = Date.now()
  const run = runWith({ for: '3h' }, { started: ago(600, now) })
  assert.equal(clock(run, { now, cwd: r.dir }).active, 600, 'without a guard every minute counts')
  const steps = join(r.dir, '.git/ai-kit-learning/autopilot-steps')
  r.write('.git/ai-kit-learning/autopilot-steps', '.')
  const at = (minutes) => utimesSync(steps, new Date(now - minutes * MIN), new Date(now - minutes * MIN))
  // Worked for an hour, closed the computer for eight, and came back an hour ago.
  at(540); step(r.dir, now - 60 * MIN); at(1)
  assert.deepEqual(clock(run, { now, cwd: r.dir }), { wall: 600, active: 135, last: 1 })
  assert.equal(clock({ ...run, pauses: [{ from: ago(50, now), to: ago(20, now) }] }, { now, cwd: r.dir }).active, 105)
  assert.equal(clock({ ...run, pauses: [{ from: ago(500, now), to: ago(20, now) }] }, { now, cwd: r.dir }).active, 95, 'what overlaps is taken off once')
  assert.equal(lapsed(run, now), false)
  assert.match(overdue({ ...run, started: ago(25 * 60, now) }, { now, steps: 0 }), /too old/)
}))
test('a run of hours puts aside what does not move; the owner\'s pause ends the turn', () => {
  const run = runWith({ for: '3h' }, { open: 'abc' })
  assert.match(carryOn(run, '1', '1', 0), /block abc .*--needs/)
  assert.equal(carryOn(run, '1', '1', 2), null, 'not for ever')
  assert.equal(carryOn({ ...run, pauses: [{ from: ago(1) }] }, '2', '1'), null)
  assert.equal(carryOn(runWith({}, { open: 'abc' }), '1', '1', 0), null, 'a short run as before')
})

const CODE = { 'say.mjs': "import { readFileSync } from 'node:fs'\nconsole.log(/'(.*)'/.exec(readFileSync(process.argv[2], 'utf8'))?.[1])\n", 'src/a.js': "export const a = 'go away'\n", 'src/index.js': "import { a } from './a.js'\na\n" }
const IDEA = { title: 'Polite alpha', type: 'bug', who: 'a reader', problem: 'The word is rude.', solution: 'Write hello.', evidence: [{ at: 'src/a.js', has: "export const a = 'go away'" }, { run: 'node say.mjs src/a.js', shows: 'go away' }], value: 4, impact: 4, innovation: 1, technical: 2, effort: 1, risk: 'low', files: ['src/a.js'], requirements: ['polite'], criteria: [{ text: 'polite', check: 'grep -q hello src/a.js' }] }
const install = (r, autonomy = { mode: 'autonomous' }) => {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'own', run: 'sh -c true', when: ['src/**'] }], autonomy })
  r.merged(); r.run('switch', '-qc', 'auto/x')
  return (...args) => r.node('.ai-kit/autopilot.mjs', args)
}
const state = (r) => JSON.parse(r.read('.git/ai-kit-learning/autopilot.json'))

test('installed: one sentence starts it; it pauses, resumes, waits for the owner and reports', () => using(CODE, (r) => {
  const pilot = install(r)
  assert.equal(r.node('.ai-kit/discover.mjs', ['propose', '-', '--looked', 'product'], JSON.stringify([IDEA])).code, 0)
  assert.match(pilot('start', '--say', 'Discover and implement valuable features for 2 hours').out, /^started[\s\S]*120 minutes[\s\S]*New features will be found and written down, not built[\s\S]*keep it awake/)
  assert.equal(state(r).goal, 'Discover and implement valuable features')
  assert.match(pilot('next').out, /10[0-9] minutes for work.*should take about 10 minutes/)
  assert.match(pilot('pause').out, /the time stands still/)
  const hook = (command) => r.hook('guard.mjs', { tool_name: 'Bash', session_id: 's', tool_input: { command } }).stdout
  assert.match(pilot('next').out, /PAUSED/)
  assert.match(pilot('status').out, /PAUSED[\s\S]*resume/)
  r.write('.git/ai-kit-learning/autopilot-session.json', { ids: [{ id: 's' }] })
  assert.match(r.hook('guard.mjs', { tool_name: 'Edit', session_id: 's', tool_input: { file_path: join(r.dir, 'src/a.js') } }).stdout, /deny.*paused this run/)
  assert.match(hook('node .ai-kit/autopilot.mjs resume'), /"ask"/)
  assert.match(hook('node .ai-kit/autopilot.mjs resume && git push origin x'), /deny/)
  assert.match(pilot('resume').out, /goes on/)
  assert.match(hook('node .ai-kit/autopilot.mjs resume'), /deny/, 'a run that is not paused gives itself nothing')
  const id = state(r).open
  const out = pilot('block', id, '--why', 'needs the old wording', '--needs', 'your yes to another wording').out
  assert.match(out, /blocked: Polite alpha/)
  const report = pilot('report').out
  assert.match(report, /Worked \d+ min of 2 h 0 min[\s\S]*Waits for you:\n- \w+ Polite alpha: your yes to another wording/)
  const [kept] = r.read('.git/ai-kit-learning/attempts.jsonl').trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual([kept.effort, kept.expected, kept.needs], [1, 10, 'your yes to another wording'])
}))
test('installed: settings that only look say so, and "your own way of working" changes no file', () => using(CODE, (r) => {
  const pilot = install(r, {})
  assert.match(pilot('start', '--say', 'Improve this project for 2 hours').out, /mode discovery[\s\S]*allow a run only to look/)
  pilot('report')
  assert.match(pilot('start', '--say', 'Improve your own engineering effectiveness for 4 hours').out, /^started. mode discovery[\s\S]*It only looks, because the words are taken to mean how the AI itself works/)
  assert.match(pilot('next').out, /IMPROVE THE WAY OF WORKING[\s\S]*Abilities:[\s\S]*an empty result is a good one/)
  assert.match(pilot('next').out, /STOP: nothing more to improve[\s\S]*Nothing was pushed/, 'it does not fill four hours')
}))
test('"3h" alone is enough, and an update leaves one entry, not two', () => using({ 'package.json': '{"scripts":{"test":"node -e 0"}}' }, (r) => {
  assert.deepEqual([wish('3h').minutes, wish('3h').goal, wish('the checkout, 2h').minutes], [180, null, 120])
  r.kit('install')
  assert.equal(r.read('.claude/skills/improve/SKILL.md'), null, 'only with intelligence')
  r.kit('update', '--with', 'intelligence')
  assert.match(r.read('.claude/skills/improve/SKILL.md'), /name: improve\n[\s\S]*Never ask twice/)
  assert.equal(r.read('.claude/skills/autopilot/SKILL.md'), null)
  r.merged()
  assert.match(r.node('.ai-kit/autopilot.mjs', ['start', '--say', '3h', '--mode', 'discovery']).out, /^started/)
}))
test('a long command is work, a closed computer is not', () => using(CODE, (r) => {
  install(r, {})
  const now = Date.now()
  const at = (m) => new Date(now - m * MIN)
  const steps = join(r.dir, '.git/ai-kit-learning/autopilot-steps')
  mkdirSync(dirname(steps), { recursive: true })
  const run = { started: at(60).toISOString(), pauses: [] }
  writeFileSync(steps, '.')
  utimesSync(steps, at(60), at(60))
  assert.ok(clock(run, { now, cwd: r.dir }).active <= 16, 'nobody worked')
  worked(now - 60 * MIN, r.dir)
  step(r.dir, now)
  assert.ok(clock(run, { now, cwd: r.dir }).active >= 59, 'the command ran all the time')
}))
test('the page does not let a finished run grow older', () => using(CODE, (r) => {
  const pilot = install(r, {})
  pilot('start', '--say', 'Improve this project for 2 hours')
  pilot('report')
  const last = JSON.parse(r.read('.git/ai-kit-learning/autopilot-last.json'))
  assert.equal(last.minutes, 0)
  const { minutes, ...old } = last
  r.write('.git/ai-kit-learning/autopilot-last.json', { ...old, started: ago(72 * 60), ended: ago(71 * 60) })
  assert.equal(JSON.parse(r.node('.ai-kit/dashboard.mjs', ['data', 'now']).stdout).data.last.minutes, 60)
}))
test('a night stays a night, although a command runs after it', () => using(CODE, (r) => {
  install(r, {})
  const now = Date.now()
  const steps = join(r.dir, '.git/ai-kit-learning/autopilot-steps')
  mkdirSync(dirname(steps), { recursive: true })
  writeFileSync(steps, '.')
  utimesSync(steps, new Date(now - 600 * MIN), new Date(now - 600 * MIN))
  worked(now - MIN, r.dir)
  assert.ok(clock({ started: ago(600, now), pauses: [] }, { now, cwd: r.dir }).active <= 17)
}))
