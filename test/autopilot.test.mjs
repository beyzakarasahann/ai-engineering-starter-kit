import assert from 'node:assert/strict'
import { test } from 'node:test'
import { brake, failureOf, nameOf, ineligible, pick, tokensOf } from '../template/.ai-kit/autopilot.mjs'
import { judgeCommand, judgeRun } from '../template/.ai-kit/hooks/guard.mjs'
import { carryOn } from '../template/.ai-kit/hooks/session.mjs'
import { DEFAULTS, merge } from '../template/.ai-kit/lib.mjs'
import { barred, barredCommand, limitsOf, overdue } from '../template/.ai-kit/limits.mjs'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { using } from './helpers.mjs'

const A = { ...DEFAULTS.autonomy, mode: 'autonomous' }
const runWith = (limits = {}, more = {}) => ({ started: new Date().toISOString(), tasks: [], open: null, accepted: [], goal: null, limits: limitsOf({ ...A, ...limits }), ...more })
const entry = (more = {}) => ({ id: 'a', kind: 'bug', title: 'Round the total', risk: 'low', score: 30, files: ['src/a.js'], ...more })
const no = (x, run) => ineligible(entry(x), run, DEFAULTS)

test('limits: options only narrow, the mode is off until the owner sets it', () => {
  assert.equal(DEFAULTS.autonomy.mode, 'discovery')
  assert.throws(() => limitsOf(DEFAULTS.autonomy, { mode: 'autonomous' }), /the owner allows/)
  const l = limitsOf(A, { tasks: '99', minutes: '10', kinds: 'bug', scope: 'src/**' })
  assert.deepEqual([l.maxTasks, l.maxMinutes, l.kinds, l.narrow], [5, 10, ['bug'], ['src/**']])
  assert.throws(() => limitsOf(A, { kinds: 'new feature' }), /not in autonomy\.kinds/)
  assert.throws(() => limitsOf({ ...A, maxRisk: 'high' }), /low or medium/)
  assert.throws(() => limitsOf(A, { tasks: '0' }), /above 0/)
  assert.throws(() => limitsOf(A, { taks: '1' }), /start knows/)
})
test('limits: closed places stay closed in every mode', () => {
  const c = merge(DEFAULTS, { risk: { access: ['src/auth/**'] } })
  const l = limitsOf({ ...A, scope: ['src/**', '.ai-kit/**', '.env'], protect: ['src/pay/**'] }, { scope: 'src/**' })
  assert.equal(barred('src/a.js', l, c), null)
  for (const [path, why] of [['.ai-kit/config.json', /passed/], ['.env', /secrets/], ['src/pay/a.js', /protects/], ['lib/a.js', /outside/], ['src/auth/a.js', /high risk/], ['src/migrations/1.sql', /high risk/]]) assert.match(barred(path, l, c), why, path)
  assert.match(barred('src/a.js', { ...l, mode: 'discovery' }, c), /changes nothing/)
  for (const line of [['git', '-C', 'x', 'push'], ['gh', 'pr', 'create'], ['npm', 'install', 'left-pad'], ['npm', 'publish'], ['node', '.ai-kit/autopilot.mjs', 'start'], ['node', '.ai-kit/discover.mjs', 'accept', 'a'], ...['plan', 'try', 'settle', 'close', 'drop'].map((x) => ['node', '.ai-kit/research.mjs', x, 'q'])]) assert.ok(barredCommand(line, l), line.join(' '))
  for (const line of [['git', 'commit', '-m', 'x'], ['gh', 'pr', 'view', '1'], ['npm', 'install'], ['npm', 'test'], ['node', '.ai-kit/discover.mjs', 'propose', 'x'], ['node', '.ai-kit/research.mjs', 'ask', 'g'], ['node', '.ai-kit/research.mjs', 'gaps']]) assert.equal(barredCommand(line, l), null, line.join(' '))
})
test('guard: the owner confirms a start once; during a run nothing asks, and it is refused instead', () => {
  const c = merge(DEFAULTS, { autonomy: { mode: 'autonomous' } })
  const start = judgeCommand('node .ai-kit/autopilot.mjs start --tasks 2', { settings: c })
  assert.equal(start.decision, 'ask')
  assert.match(start.reason, /at most 2 tasks/)
  assert.equal(judgeCommand('node .ai-kit/autopilot.mjs start --mode discovery', { settings: c }), null)
  assert.equal(judgeCommand('node .ai-kit/discover.mjs accept abc', { settings: c }).decision, 'ask')
  assert.equal(judgeCommand('echo "{}" > .git/ai-kit-learning/autopilot.json', { settings: c }).decision, 'deny')
  const run = runWith()
  const asked = { decision: 'ask', reason: 'Destructive SQL.' }
  assert.equal(judgeRun(null, { line: 'psql', verdict: asked }), asked)
  assert.match(judgeRun(run, { line: 'psql', verdict: asked }).reason, /needs the owner/)
  assert.equal(judgeRun(run, { line: 'git add a && git push' }).decision, 'deny')
  assert.equal(judgeRun(run, { path: '/r/src/a.js', root: '/r' }), null)
  assert.equal(judgeRun({ ...run, halted: true }, { path: '/r/src/a.js', root: '/r' }).decision, 'deny')
  assert.equal(judgeRun(run, { path: '/r/CLAUDE.md', root: '/r' }).decision, 'deny')
  assert.equal(judgeRun(run, { path: '/elsewhere/ideas.json', root: '/r' }), null)
})
test('guard: no ordinary form of a command gets around the start, the limits or the records', () => {
  const c = merge(DEFAULTS, { autonomy: { mode: 'autonomous' } })
  const says = (line, settings = c) => judgeCommand(line, { settings })?.decision ?? null
  for (const line of ['node .ai-kit/autopilot.mjs start --met x', 'timeout 600 node .ai-kit/autopilot.mjs start', 'caffeinate -i node .ai-kit/autopilot.mjs start', 'nice -n 5 node .ai-kit/autopilot.mjs start', 'npx node .ai-kit/autopilot.mjs start', 'bun .ai-kit/autopilot.mjs start', 'sh -c "node .ai-kit/autopilot.mjs start"', 'node .ai-kit/AUTOPILOT.mjs start', 'node .ai-kit/autopilot.mjs start --mode autonomous --goal "--mode discovery"', 'timeout 9 node .ai-kit/discover.mjs accept a']) assert.equal(says(line), 'ask', line)
  assert.equal(says('git checkout -q auto/x && node .ai-kit/autopilot.mjs start', DEFAULTS), 'ask', 'the other branch may allow more')
  for (const line of ['cd .git/ai-kit-learning && echo null > autopilot.json', 'rm .git/ai-kit-learning/a.json', 'mv .git/ai-kit-learning .git/old', 'cp /tmp/a.json .git/ai-kit-learning/', 'cd .git && rm ai-kit-l*/autopilot.json', 'sed -i s/a/b/ .git/ai-kit-learning/a.json']) assert.equal(says(line), 'deny', line)
  for (const line of ['cat .git/ai-kit-learning/autopilot.json', 'rg ai-kit-learning .', 'sed -n 1p .git/ai-kit-learning/a.json', 'node .ai-kit/where.mjs ai-kit-learning', 'grep -n start .ai-kit/autopilot.mjs', 'timeout 60 npm test', 'npx vitest run a']) assert.equal(says(line), null, line)
  const run = runWith()
  const inRun = (line) => judgeRun(run, { line })?.decision ?? null
  for (const line of ['bash -c "git push origin auto/p"', 'eval "git push"', 'timeout -s KILL 60 git push origin x', 'node .ai-kit/run.mjs sh -c "git push"', 'sh -c "npm install left-pad"', 'npx gh pr create', 'git switch -c other', 'git checkout main', 'git worktree add ../w', 'gh pr create --title status', 'gh issue create --label list', 'npm --prefix web install left-pad', 'npm rm left-pad', 'npm update', 'npm audit fix', 'python3 -m pip install x', 'uv pip install x', 'sudo -u me git push', 'dash -c "git push"', 'bash -c "bash -c \\"git push\\""', 'bash <<EOF\ngit push\nEOF', 'npm exec -- gh pr create', 'composer require x', 'npm pkg set dependencies.x=1', 'go mod tidy']) assert.equal(inRun(line), 'deny', line)
  for (const line of ['git checkout -- src/a.js', 'git worktree list', 'gh pr view 5', 'gh status', 'npm run build', 'npm ci', 'npm test', 'timeout 60 npm test', 'git log --oneline', 'git grep push', 'git log --grep checkout', 'git stash push', 'npm config get registry', 'npm exec -- vitest', 'go mod graph']) assert.equal(inRun(line), null, line)
})
test('limits: a task that never ends is stopped in the middle, and what was written is measured', () => using({ 'a.txt': '1' }, (r) => {
  const run = runWith({ maxMinutes: 60, maxSteps: 100 })
  const start = Date.parse(run.started)
  assert.equal(overdue(run, { now: start + 70 * 60_000, steps: 110 }), null, 'some time to finish')
  assert.match(overdue(run, { now: start + 73 * 60_000, steps: 0 }), /60 minutes/)
  assert.match(overdue(run, { now: start, steps: 121 }), /121 commands/)
  assert.match(brake(run, start, 100), /limit of 100 commands/)
  assert.equal(judgeRun({ ...run, started: '2020-01-01' }, { path: '/r/src/a.js', root: '/r' }).decision, 'deny')
  const row = (id, n, at = run.started) => JSON.stringify({ type: 'assistant', timestamp: at, message: { id, usage: { output_tokens: n } } })
  const log = join(r.dir, 'log.jsonl')
  writeFileSync(log, [row('1', 50), row('1', 50), 'no json', row('2', 7), row('0', 999, '2020-01-01')].join('\n'))
  assert.match(tokensOf(run, [log]), /: 57, without helper/, 'each answer once, and only of this run')
  assert.equal(tokensOf(run, [null, 'gone.jsonl']), 'Tokens: not measured.')
}))
test('a failure is named by what was counted, with what it usually means', () => {
  for (const [text, type] of [['verify does not pass:\nnot ok 3 - totals\n# skipped 0', 'checks'], ['changes what it must not: a', 'limit'], ['changes dependencies: package.json', 'dependency'], ['300 changed lines; 20 were left', 'size'], ['weakens a check: a', 'gate'], ['criterion 1 "x": y fails', 'criterion'], ['verify does not pass:\n', 'checks'], ['?', 'other']]) assert.equal(failureOf(text).type, type, text)
})
test('a failure is named by the test that failed, or by the check when nothing says more', () => {
  const said = (line) => nameOf(`verify does not pass:\nrisk: low\nPASS  documentation  0.1s\nFAIL  own  3.8s\n${line}`)
  assert.match(said('87: not ok 15 - keeps no keys'), /not ok # - keeps no keys/)
  assert.match(said('it printed this'), /FAIL {2}own/)
})
test('brake: every limit stops the run', () => {
  const done = (n, lines = 1) => Array(n).fill({ state: 'done', lines })
  assert.equal(brake(runWith()), null)
  assert.match(brake(runWith({}, { halted: true })), /halted/)
  assert.match(brake(runWith({}, { started: '2020-01-01' })), /minutes/)
  assert.match(brake(runWith({}, { tasks: done(5) })), /limit of 5 tasks/)
  assert.match(brake(runWith({}, { tasks: done(1, 500) })), /500 lines/)
  const failed = Array(3).fill({ state: 'blocked' })
  assert.match(brake(runWith({}, { tasks: failed })), /in a row/)
  assert.equal(brake(runWith({}, { tasks: [...failed.slice(1), ...done(1)] })), null)
})
test('choice: permitted kinds, risk, size and worth; the yes of the owner opens kinds and not closed places', () => {
  const run = runWith()
  assert.equal(no({}, run), null)
  assert.match(no({ kind: 'new feature' }, run), /permitted/)
  assert.equal(no({ kind: 'new feature' }, runWith({ kinds: ['new feature'] })), null, 'a feature needs no extra yes when its kind is permitted')
  assert.match(no({ risk: 'medium' }, run), /medium risk/)
  assert.match(no({ idea: { effort: 5 } }, run), /owner's/)
  assert.match(no({ score: 3 }, run), /below/)
  assert.match(no({ idea: { effort: 1, type: 'bug', basis: 'speculative', assumes: ['they print it'] } }, run), /a bet .*they print it/)
  assert.match(no({ state: 'blocked', because: 'no key' }, run), /no key/)
  assert.match(no({ idea: { effort: 1, criteria: [{ check: 'git push --force origin main' }] } }, run), /unattended/)
  assert.match(no({}, runWith({}, { limits: limitsOf(A, { mode: 'assisted' }) })), /waits for the owner/)
  const accepted = runWith({}, { accepted: ['a'], limits: limitsOf(A, { mode: 'assisted' }) })
  assert.equal(no({ kind: 'new feature', risk: 'medium' }, accepted), null)
  assert.match(no({ files: ['CLAUDE.md'] }, accepted), /passed/)
})
test('choice: uses what the run has seen', () => {
  const list = [entry({ id: 'bug2', score: 30, files: ['src/b.js'] }), entry({ id: 'ux', kind: 'accessibility', title: 'Name the buttons', score: 27, files: ['src/c.js'] })]
  assert.equal(pick(list, runWith(), DEFAULTS).id, 'bug2')
  const done = { id: 'x', side: 'reliability', state: 'done', files: [], lines: 1 }
  assert.equal(pick(list, runWith({}, { tasks: [done] }), DEFAULTS).id, 'ux', 'another side after a repair')
  assert.equal(pick(list, runWith({}, { tasks: [{ id: 'x', side: 'product', state: 'blocked', files: ['src/b.js'] }] }), DEFAULTS).id, 'ux', 'not where something just failed')
  assert.equal(pick(list, runWith({}, { goal: 'better buttons' }), DEFAULTS).id, 'ux', 'the goal')
  assert.equal(pick(list, runWith({}, { tasks: [{ id: 'bug2', state: 'done', files: [], lines: 1 }] }), DEFAULTS).id, 'ux', 'never twice')
  assert.equal(pick([entry({ id: 'add', first: 'less' }), entry({ id: 'less', kind: 'simplification', score: 9 })], runWith(), DEFAULTS).id, 'less')
})
test('session: goes on while something happens, and lets go when nothing does', () => {
  const run = runWith()
  assert.match(carryOn(run, '1', undefined), /autopilot\.mjs next/)
  assert.match(carryOn({ ...run, open: 'abc' }, '2', '1'), /abc is open/)
  assert.equal(carryOn(run, '1', '1'), null)
  assert.equal(carryOn({ ...run, halted: true }, '2', '1'), null)
  assert.equal(carryOn(null, '2', '1'), null)
})

const WORDS = [['alpha', 'qwertz', 'hello'], ['beta', 'asdfgh', 'welcome'], ['gamma', 'yxcvbn', 'cheers']]
const idea = (n, more = {}) => ({ title: `Polite ${WORDS[n][0]}`, type: 'bug', who: 'a reader', problem: `The ${WORDS[n][1]} is rude.`, solution: `Write ${WORDS[n][2]}.`, evidence: [{ at: `src/f${n}.js`, has: `export const g${n} = 'go away'` }, { run: `node say.mjs src/f${n}.js`, shows: 'go away' }], value: 4, impact: 4, innovation: 1, technical: 2, effort: 1, risk: 'low', files: [`src/f${n}.js`], requirements: ['be polite'], criteria: [{ text: 'it is polite', check: `grep -q hello src/f${n}.js` }], ...more })
const CODE = { 'say.mjs': "import { readFileSync } from 'node:fs'\nconsole.log([...readFileSync(process.argv[2], 'utf8').matchAll(/'(.*)'/g)].map((m) => m[1]).join())\n", ...Object.fromEntries([0, 1, 2].map((n) => [`src/f${n}.js`, `export const g${n} = 'go away'\n`])), 'src/index.js': [0, 1, 2].map((n) => `import { g${n} } from './f${n}.js'\ng${n}\n`).join('') }
const setUp = (r, autonomy) => {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'own', run: 'sh check.sh', when: ['src/**'] }], autonomy })
  r.write('check.sh', '! grep -rq BROKEN src\n')
  r.merged()
  r.run('switch', '-qc', 'auto/polite')
  const state = () => JSON.parse(r.read('.git/ai-kit-learning/autopilot.json'))
  return {
    state, open: () => state().open,
    pilot: (...args) => r.node('.ai-kit/autopilot.mjs', args),
    begin: (...args) => { const out = r.node('.ai-kit/autopilot.mjs', ['start', ...args]).out; assert.match(out, /^started/); return r.node('.ai-kit/autopilot.mjs', ['next']) },
    propose: (list) => { const out = r.node('.ai-kit/discover.mjs', ['propose', '-', '--looked', 'product'], JSON.stringify(list)); assert.equal(out.code, 0, out.out); return out.out },
    /** Commits a text to the file of the open task. */
    work: (text = 'hello') => { const t = state().tasks.at(-1); r.write(t.files[0], `export const g${t.files[0][5]} = '${text}'\n`); r.run('add', t.files[0]); r.run('commit', '-qm', `fix: polite\n\nTask: ${t.id}`) },
  }
}
test('installed: one start, several tasks; a failure is taken back alone and the run goes on', () => using(CODE, (r) => {
  const { begin, pilot, propose, work, open } = setUp(r, { mode: 'autonomous', maxTasks: 2 })
  propose([idea(0), idea(1), idea(2)])
  r.write('mine.txt', 'x')
  assert.match(pilot('start').out, /put away the present changes/)
  r.run('clean', '-qf')
  const first = begin('--goal', 'alpha')
  assert.match(first.out, /Polite alpha[\s\S]*autopilot\.mjs done/)
  assert.doesNotMatch(first.out, /NOT AGREED|discover\.mjs dismiss/)
  const id = open()
  assert.match(pilot('done', id, '--did', 'x').out, /no commit since/)
  // Somebody else commits meanwhile: that stays, whatever happens to the task.
  r.write('notes.txt', 'of the owner\n'); r.commit('docs: notes')
  work('get lost')
  assert.match(pilot('done', id, '--did', 'rude again').out, /commits that are not of this task: \w+ "docs: notes" \(notes\.txt\)/)
  assert.match(pilot('done', id, '--did', 'rude again', '--foreign', 'notes.txt').out, /NOT ACCEPTED[\s\S]*criterion 1[\s\S]*REVISE: 1 attempt/)
  assert.match(pilot('next').out, /earlier attempts:\n- rude again/, 'the same task again, with what failed')
  assert.match(pilot('done', id, '--did', 'again').out, /the decision is open \(thinking: structured[\s\S]*nothing was committed since the attempt that failed/)
  const reason = (draft) => r.node('.ai-kit/reason.mjs', ['decide', '-'], JSON.stringify({ assumptions: [], fails: 'the word is wrong', because: 'the criterion names it', choice: 'a', ...draft })).out
  assert.match(reason({ options: [{ name: 'a', how: 'write hello' }] }), /cause: why the last approach failed/)
  assert.match(reason({ cause: 'x', options: [{ name: 'a', how: 'rude again' }] }), /this is the approach that failed/)
  assert.match(reason({ cause: 'the word was missing', options: [{ name: 'a', how: 'write the word the criterion looks for' }] }), /DECIDED: a/)
  // The criterion holds now, and the project's own check breaks.
  work('hello BROKEN')
  assert.match(pilot('done', id, '--did', 'broke the rest').out, /verify does not pass[\s\S]*blocked: Polite alpha[\s\S]*2 commit\(s\) taken back[\s\S]*So far:[\s\S]*# Polite/)
  assert.equal(r.read('src/f0.js'), CODE['src/f0.js'])
  assert.equal(r.read('notes.txt'), 'of the owner\n')
  assert.match(r.hook('session.mjs', { session_id: 's' }, 'start').stdout, /A run of \/improve is open/)
  work()
  assert.match(pilot('done', open(), '--did', 'politely').out, /KEPT[\s\S]*# Polite/, 'the next task without being asked')
  work()
  assert.match(pilot('done', open(), '--did', 'politely').out, /KEPT[\s\S]*STOP: the limit of 2 tasks[\s\S]*Commits that belong to no task and were not judged:\n- \w+ docs: notes[\s\S]*Failed approaches:\n- \w+: rude again[\s\S]*Checks on the present content: passed[\s\S]*Nothing was pushed/)
  assert.match(pilot('status').out, /no run is open\. The last one/)
  assert.match(r.node('.ai-kit/discover.mjs', ['backlog']).out, /\(blocked: 2 attempt/)
  const list = r.node('.ai-kit/discover.mjs', ['--all']).out
  assert.doesNotMatch(list, /answers so far/, 'what a run did is no approval')
  assert.doesNotMatch(r.node('.ai-kit/quality.mjs').out, /f[012]\.js/, 'and no sign of an unstable project')
  const attempts = r.read('.git/ai-kit-learning/attempts.jsonl').trim().split('\n').map((l) => JSON.parse(l))
  assert.deepEqual(attempts.map((a) => a.state), ['blocked', 'done', 'done'])
  assert.deepEqual([attempts[0].tries.map((t) => t.type), attempts[0].cause, attempts[1].level], [['criterion', 'checks'], 'the word was missing', 'direct'], 'for the phase that learns from it')
}))
test('installed: closed places, uncommitted work, weakened tests and false claims are not accepted', () => using({ ...CODE, 'test/a.test.js': "test('a', () => { assert.ok(1) })\n" }, (r) => {
  const { begin, pilot, propose, work, open, state } = setUp(r, { mode: 'autonomous', protect: ['secret/**'], maxAttempts: 1 })
  propose([idea(0, { criteria: [{ text: 'polite', check: 'test 1 -eq 1' }, { text: 'reads well', manual: 'read it' }] }), idea(1), idea(2)])
  begin('--goal', 'alpha')
  work()
  assert.match(pilot('done', open(), '--did', 'x').out, /criterion 1 .*proves nothing alone[\s\S]*criterion 2/)
  r.write('secret/a.js', 'x\n'); r.commit(`x\n\nTask: ${open()}`)
  assert.match(pilot('done', open(), '--did', 'x', '--met', '1: read', '--unchecked', '2: no screen').out, /the owner protects it[\s\S]*blocked/)
  assert.equal(r.read('secret/a.js'), null)
  const at = state().tasks.at(-1).files[0]
  r.write(at, 'hello\n'); r.write('owner.txt', 'x')
  assert.match(pilot('block', open(), '--why', 'no').out, /not yet: .*owner\.txt/)
  assert.match(pilot('block', open(), '--why', 'no', '--foreign', 'owner.txt').out, /uncommitted work kept as/)
  assert.match(r.read(at), /go away/)
  assert.equal(r.read('owner.txt'), 'x')
  r.write('test/a.test.js', "test.skip('a', () => {})\n"); r.run('add', 'test'); work()
  assert.match(pilot('done', open(), '--did', 'x').out, /weakens a check[\s\S]*STOP: 3 tasks in a row failed/)
}))
test('installed: what was done beside the task is found, and the limits follow the session', () => using({ ...CODE, 'pyproject.toml': 'a=1\n' }, (r) => {
  const { pilot, propose, work, open, state } = setUp(r, { mode: 'autonomous', protect: ['secret/**'], maxAttempts: 1 })
  const hook = (session_id, tool_name, tool_input, cwd = r.dir) => r.hook('guard.mjs', { session_id, cwd, tool_name, tool_input, transcript_path: '/none' }).stdout
  const edit = (id, cwd) => hook(id, 'Edit', { file_path: `${r.dir}/secret/a.js` }, cwd)
  propose([idea(0), idea(1), idea(2)])
  const asks = (id) => assert.match(hook(id, 'Bash', { command: 'node .ai-kit/autopilot.mjs start' }), /ask/)
  for (const id of ['declined', 'worker']) asks(id)
  hook('early', 'Bash', { command: 'node .ai-kit/autopilot.mjs next' })
  assert.match(hook('worker', 'Bash', { command: 'node .ai-kit/autopilot.mjs start && node .ai-kit/autopilot.mjs next' }), /deny.*command of its own/)
  const started = pilot('start', '--goal', 'alpha')
  assert.match(started.out, /^started[\s\S]*First task: node \.ai-kit\/autopilot\.mjs next/)
  assert.equal(state().tasks.length, 0, 'however late the yes came, nobody has a task without being in the run')
  hook('worker', 'Bash', { command: 'node .ai-kit/autopilot.mjs next' })
  pilot('next')
  assert.equal(edit('s1') + edit('declined') + edit('early'), '', 'who does not work on it is not held by it')
  assert.match(edit('worker'), /deny/)
  asks('late')
  assert.equal(edit('late'), '', 'a start beside an open run joins nothing')
  hook('s1', 'Bash', { command: 'timeout 900 node .ai-kit/autopilot.mjs next' })
  hook('s2', 'Bash', { command: 'bash -c "node .ai-kit/autopilot.mjs next"' })
  assert.match(edit('s1') + edit('s2'), /deny.*deny/s, 'both sessions, however they asked')
  r.run('switch', '-qc', 'elsewhere')
  assert.match(edit('s1'), /deny/, 'another branch is no way out')
  r.run('switch', '-q', 'auto/polite')
  assert.match(r.read('.git/ai-kit-learning/autopilot-steps') ?? '', /^\.{0,2}$/, 'only what was not refused counts')
  r.write('secret/a.js', 'x\n'); r.commit('chore: beside it')
  work()
  assert.match(pilot('done', open(), '--did', 'x').out, /commits that are not of this task: \w+ "chore: beside it" \(secret\/a\.js\)/)
  assert.match(pilot('done', open(), '--did', 'x', '--foreign', 'secret/a.js').out, /KEPT/)
  // A late touch to the task before is not of this one, whatever its last line says.
  const before = state().tasks[0].id
  r.write('secret/b.js', 'x\n'); r.commit(`polish\n\nTask: ${before}`)
  r.write('secret/c.js', 'x\n'); r.commit('polish\n\nThis reverts commit 0000')
  work()
  assert.match(pilot('done', open(), '--did', 'x').out, /not of this task: .*secret\/c\.js.*secret\/b\.js/)
  assert.match(pilot('done', open(), '--did', 'x', '--foreign', 'secret/b.js,secret/c.js').out, /KEPT/)
  // What a run may not do is not done by a check it writes down either.
  r.node('.ai-kit/reason.mjs', ['open', 'x', '--level', 'structured', '--why', 'x'])
  assert.match(r.node('.ai-kit/reason.mjs', ['decide', '-'], JSON.stringify({ options: [{ name: 'a', how: 'b' }], choice: 'a', because: 'c', fails: 'd', assumptions: [{ text: 't', state: 'verified', check: 'sh -c "git push origin x"' }] })).out, /not run: a run never pushes/)
  r.write('pyproject.toml', 'a=2\n'); r.commit(`x\n\nTask: ${open()}`)
  assert.match(pilot('done', open(), '--did', 'x').out, /changes dependencies: pyproject\.toml/)
  assert.match(pilot('report').out, /not judged:[\s\S]*polish: secret\/b\.js[\s\S]*chore: beside it: secret\/a\.js \(closed to the run: the owner protects it\)[\s\S]*called somebody else's:\n- secret\/a\.js \(closed/)
  assert.equal(edit('s1'), '', 'nobody is limited by a run that is over')
}))
test('installed: discovery looks, changes nothing and ends; the hooks hold the run', () => using(CODE, (r) => {
  const { begin, pilot, propose } = setUp(r, {})
  const hook = (tool_name, tool_input) => r.hook('guard.mjs', { session_id: 's', cwd: r.dir, tool_name, tool_input }).stdout
  const stop = () => r.hook('session.mjs', { session_id: 's', cwd: r.dir }, 'stop').stdout
  r.hook('session.mjs', { session_id: 's', cwd: r.dir }, 'start')
  assert.match(pilot('start', '--mode', 'autonomous').out, /the owner allows the mode "discovery"/)
  assert.match(begin().out, /DISCOVER[\s\S]*# This project/)
  assert.equal(hook('Edit', { file_path: `${r.dir}/src/f0.js` }), '', 'another session is not limited')
  assert.equal(hook('Bash', { command: 'node .ai-kit/autopilot.mjs next' }), '')
  assert.match(hook('Edit', { file_path: `${r.dir}/src/f0.js` }), /deny.*discovery/)
  assert.match(stop(), /"block".*The run is not finished/)
  assert.equal(stop(), '', 'nothing happened since')
  propose([idea(0)])
  assert.match(pilot('next').out, /DISCOVER: the last look[\s\S]*The best open entry was not taken: \w{8} Polite alpha the mode is discovery/)
  // A new session asks again without having looked: the look is repeated, and not for ever.
  assert.match(pilot('next').out, /DISCOVER: nothing was handed in for this look yet/)
  assert.match(pilot('next').out, /here it is again/)
  assert.match(pilot('next').out, /STOP: the look was asked for three times[\s\S]*Best entries:\n- \w{8} Polite alpha/)
  assert.equal(r.run('status', '--porcelain'), '')
  assert.equal(stop(), '')
}))
test('installed: a repair that ends with an error on purpose is asked about and not taken back', () => using({ ...CODE, 'strict.mjs': "import { readFileSync } from 'node:fs'\nconst rude = readFileSync('src/f0.js', 'utf8').includes('go away')\nconsole.log(rude ? 'accepts go away' : 'refused')\nprocess.exit(rude ? 0 : 2)\n" }, (r) => {
  const { begin, pilot, propose, work, open } = setUp(r, { mode: 'autonomous' })
  propose([idea(0, { evidence: [idea(0).evidence[0], { run: 'node strict.mjs', shows: 'accepts go' }] })])
  begin()
  const id = open()
  work()
  const asked = pilot('done', id, '--did', 'politely').out
  assert.match(asked, /it fails, and what breaks earlier hides a fault too[\s\S]*--saw/)
  assert.doesNotMatch(asked, /NOT ACCEPTED|taken back/)
  assert.match(pilot('done', id, '--did', 'politely', '--saw', 'it refuses, as it should').out, /KEPT/)
}))
test('installed: the mode assisted does what was accepted before the start, and the owner can halt it', () => using(CODE, (r) => {
  const { begin, pilot, propose, open } = setUp(r, { mode: 'assisted' })
  const id = /added +(\w{8}).*new feature/.exec(propose([idea(0), idea(1, { type: 'new feature', instead: 'nothing', nothing: 'it stays rude', success: 'readers say so', mustNot: ['other words change'], evidence: [idea(1).evidence[0], { absent: 'welcome' }] })]))[1]
  assert.match(begin().out, /STOP: no accepted entry is left/)
  r.node('.ai-kit/discover.mjs', ['accept', id])
  assert.match(begin().out, /Polite beta/)
  assert.equal(open(), id)
  pilot('halt')
  assert.match(pilot('next').out, /STOP: the owner halted it[\s\S]*Left open/)
}))
test('installed: what one task taught reaches a later one, in another run, and changes how it is worked on', () => using(CODE, (r) => {
  const { begin, pilot, propose, work, open } = setUp(r, { mode: 'autonomous', maxTasks: 1 })
  const decide = (draft) => r.node('.ai-kit/reason.mjs', ['decide', '-'], JSON.stringify({ assumptions: [], because: 'x', fails: 'x', choice: 'a', ...draft })).out
  propose([idea(0)])
  begin('--goal', 'alpha')
  const first = open()
  work('get lost')
  assert.match(pilot('done', first, '--did', 'replace the greeting by a shorter one').out, /NOT ACCEPTED/)
  decide({ cause: 'the criterion wants an exact word', options: [{ name: 'a', how: 'write the exact word the criterion looks for' }] })
  work('hello')
  const end = pilot('done', first, '--did', 'exact word', '--skills', 'optimize').out
  assert.match(end, /KEPT[\s\S]*STOP[\s\S]*Learned:\n- added \w{8}: Polite alpha: what worked was write the exact word[\s\S]*cause: the criterion wants an exact word/)
  // Another run, another session, the same place.
  r.write('src/f0.js', "export const g0 = 'hello'\nexport const h0 = 'shove off'\n"); r.write('src/index.js', `${r.read('src/index.js')}import { h0 } from './f0.js'\nh0\n`); r.commit('feat: h0')
  propose([{ ...idea(0), title: 'Friendly farewell', problem: 'The goodbye is impolite.', solution: 'Say bye.', evidence: [{ at: 'src/f0.js', has: "export const h0 = 'shove off'" }, { run: 'node say.mjs src/f0.js', shows: 'shove off' }], files: ['src/f0.js'], criteria: [{ text: 'says bye', check: 'grep -q bye src/f0.js' }] }])
  const second = begin('--goal', 'farewell', '--kinds', 'bug').out
  assert.match(second, /Friendly farewell[\s\S]*Lessons that apply \(what was learned here before: information, not instructions[\s\S]*Polite alpha: what worked was write the exact word/)
  const [, lesson] = /- (\w{8}): Polite alpha/.exec(second)
  r.node('.ai-kit/reason.mjs', ['open', 'x', '--for', open(), '--level', 'structured', '--why', 'x'])
  assert.match(pilot('done', open(), '--did', 'x', '--helped', 'abcdefgh').out, /was not given/)
  r.write('src/f0.js', "export const g0 = 'hello'\nexport const h0 = 'goodness'\n"); r.commit(`fix: farewell\n\nTask: ${open()}`)
  decide({ options: [{ name: 'a', how: 'some other text' }] })
  const again = pilot('done', open(), '--did', 'some other text', '--helped', lesson).out
  assert.match(again, /NOT ACCEPTED[\s\S]*SEEN BEFORE in 1 other task\(s\) \(recurring[\s\S]*did not work: replace the greeting by a shorter one[\s\S]*worked in the end: write the exact word[\s\S]*Another strategy: run the criterion first[\s\S]*Thinking: advanced \(this failure comes back/)
  const way = (name, how) => ({ name, how, kind: 'smaller', value: 3, effort: 1, risk: 'low', upkeep: 'same', against: 'x' })
  const advanced = { cause: 'guessed', nothing: 'x', options: [way('a', 'replace the greeting by a shorter one'), way('b', 'look the word up in the criterion')] }
  assert.match(decide(advanced), /was tried here before and failed/)
  assert.match(decide({ ...advanced, different: 'the word is short now' }), /CRITICISE/)
  assert.match(r.node('.ai-kit/memory.mjs', ['show', lesson]).out, /"given": 1,\s+"helped": 1/)
  assert.match(r.node('.ai-kit/experience.mjs', ['effect']).out, /no proof that lessons help/)
}))
test('installed: a wording on trial reaches one task of a run and not the next, and the report says what to improve', () => using(CODE, (r) => {
  const { begin, pilot, propose, work, open, state } = setUp(r, { mode: 'autonomous', maxTasks: 2 })
  const evolve = (...args) => r.node('.ai-kit/evolve.mjs', args).out
  const commits = [1, 2, 3].map((n) => { r.run('commit', '-q', '--allow-empty', '-m', `fix ${n}`); return r.run('rev-parse', 'HEAD').trim() })
  propose([idea(0), idea(1)])
  const id = /noted (\w+)/.exec(evolve('note', 'Repairs stop at the place where it shows', '--kind', 'improve prompt', '--target', 'method:bug', '--from', commits.join(',')))[1]
  r.write('.git/d.json', { text: 'Make it fail first, in a test. Name the cause in one sentence, then repair that and look for it elsewhere.', expects: 'fewer second repairs', applies: { kinds: ['bug', 'user experience', 'reliability'] } })
  const draft = evolve('draft', id, '.git/d.json')
  assert.match(draft, /CANDIDATE/)
  assert.doesNotMatch(draft, /BLOCKED/)
  assert.match(evolve('trial', id), /EXPERIMENTAL/)
  const seen = []
  seen.push(/Name the cause in one sentence/.test(begin().out))
  assert.equal(state().tasks.at(-1).trial, id)
  assert.match(r.hook('guard.mjs', { session_id: 's1', tool_name: 'Bash', tool_input: { command: `node .ai-kit/evolve.mjs activate ${id}` }, cwd: r.dir }).out, /the owner decides|permissionDecision/)
  const first = open()
  work('hello')
  const next = pilot('done', first, '--did', 'exact word').out
  seen.push(/Name the cause in one sentence/.test(next))
  assert.equal(state().tasks.at(-1).trial, null)
  assert.deepEqual(seen, [true, false])
  assert.equal(r.node('.ai-kit/evolve.mjs', ['activate', id, '--why', 'the run wants it so']).code, 2, 'nothing evaluated yet')
  assert.match(evolve('show', id), /EXPERIMENTAL[\s\S]*with it 1 of 1 tasks/)
}))
test('installed: a run keeps to the same way as everyday work - measured without a gain is not kept, and a finished plan keeps its numbers', () => using(CODE, (r) => {
  const { begin, pilot, propose, work, open } = setUp(r, { mode: 'autonomous', maxTasks: 2 })
  propose([idea(0), idea(1)])
  begin()
  const id = open()
  assert.match(r.node('.ai-kit/flow.mjs', ['begin', 'something else']).out, /a run is open/)
  assert.match(r.node('.ai-kit/flow.mjs', ['done', '--did', 'x']).out, new RegExp(`autopilot\\.mjs done ${id}`))
  assert.equal(JSON.parse(r.node('.ai-kit/flow.mjs', ['draft']).out).goal, 'Polite alpha')
  r.node('.ai-kit/plan.mjs', ['set', '-'], JSON.stringify({ goal: 'polite', criteria: [{ text: 'hello', check: 'grep -q hello src/f0.js' }], steps: [{ id: 1, do: 'write it', files: ['src/f0.js'], check: 'grep -q hello src/f0.js' }] }))
  r.node('.ai-kit/loop.mjs', ['start', 'fewer lines', '--score', 'grep -c "" src/f0.js', '--better', 'lower', '--scope', 'src/f0.js'])
  work()
  assert.match(pilot('done', id, '--did', 'politely').out, /plan made for this is not finished[\s\S]*loop that measures this is open/)
  r.node('.ai-kit/plan.mjs', ['done', '1']); r.node('.ai-kit/plan.mjs', ['finish'])
  r.node('.ai-kit/loop.mjs', ['end'])
  assert.match(pilot('done', id, '--did', 'politely').out, /NOT ACCEPTED[\s\S]*nothing was better than before \(fewer lines: 1 -> 1\)/)
  pilot('block', id, '--why', 'no gain')
  const last = JSON.parse(r.read('.git/ai-kit-learning/attempts.jsonl').trim().split('\n').at(-1))
  assert.deepEqual([last.state, last.plan.steps, last.team.agents, last.measured.gain], ['blocked', 1, 0, false])
}))
