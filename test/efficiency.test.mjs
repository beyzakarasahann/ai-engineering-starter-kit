// Whether time is saved only where nothing is lost: a check counts again for identical content, and for nothing else.
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { checkCost, habits, programOf, session, sessions, stalled } from '../template/.ai-kit/efficiency.mjs'
import { inputs, runSteps } from '../template/.ai-kit/verify.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { using } from './helpers.mjs'

const COUNT = "import { appendFileSync, readFileSync, existsSync } from 'node:fs'\nappendFileSync('.git/ran', process.argv[2] + '\\n')\nprocess.exit(existsSync('bad') ? 1 : 0)\n"
const project = (work, config = {}) => using({ 'src/a.js': 'export const a = 1\n', 'count.mjs': COUNT, 'notes.txt': 'x\n', '.gitignore': 'node_modules/\nlocal.db\ncoverage/\n' }, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.write('.ai-kit/config.json', { checks: [{ name: 'one', run: 'node count.mjs one' }, { name: 'two', run: 'node count.mjs two', reuse: false }], audit: { required: false }, ...config })
  r.merged()
  r.run('switch', '-qc', 'feat/x')
  r.write('src/a.js', 'export const a = 2\n')
  const ran = () => { const t = r.read('.git/ran') ?? ''; writeFileSync(join(r.dir, '.git/ran'), ''); return t.trim().split('\n').filter(Boolean).join() }
  return work({ r, ran, verify: (...args) => r.node('.ai-kit/verify.mjs', args) })
})
test('a check that passed counts again for identical content only', () => project(({ r, ran, verify }) => {
  assert.match(verify().out, /PASSED/)
  assert.equal(ran(), 'one,two')
  const again = verify()
  assert.match(again.out, /SAME {2}one[^\n]*identical content/)
  assert.match(again.out, /PASS {2}two/)
  assert.equal(ran(), 'two', '"reuse": false always runs')
  assert.match(verify('--status').out, /checks: passed \(one: passed shortly before/)
  r.commit('the same content, committed')
  verify(); assert.equal(ran(), 'two', 'a commit changes no file')
  verify('--fresh'); assert.equal(ran(), 'one,two')
  verify('--full'); assert.equal(ran(), 'one,two')
  // Everything that could change the answer ends it, also files that are no code and files git does not know.
  for (const [path, text] of [['notes.txt', 'y\n'], ['new.txt', 'z\n'], ['local.db', 'rows'], ['node_modules/p/index.js', '1']]) { r.write(path, text); verify(); assert.equal(ran(), 'one,two', path); verify(); assert.equal(ran(), 'two', path) }
  r.write('coverage/x', '1'); verify(); assert.equal(ran(), 'one,two', 'a check can read what another one wrote')
  r.write('.pytest_cache/x', '1'); r.write('.gitignore', `${r.read('.gitignore')}.pytest_cache/\n`); verify(); ran()
  r.write('.pytest_cache/x', '2'); verify(); assert.equal(ran(), 'two', 'a cache decides nothing')
}))
test('a failure is never taken over, and high risk always runs', () => project(({ r, ran, verify }) => {
  r.write('bad', '')
  assert.equal(verify().code, 1); assert.equal(verify().code, 1)
  assert.equal(ran(), 'one,one')
  r.run('clean', '-fq', 'bad')
  r.write('Dockerfile', 'FROM scratch\n')
  verify(); verify()
  assert.equal(ran(), 'one,two,one,two')
}))
test('0 minutes: nothing is taken over', () => project(({ ran, verify }) => { verify(); verify(); assert.equal(ran(), 'one,two,one,two') }, { verify: { reuseMinutes: 0 } }))
test('inputs: a removed file and a mode are seen', () => using({ 'a.sh': 'x\n', b: '1\n' }, (r) => {
  const seen = [inputs(r.dir, DEFAULTS)]
  chmodSync(join(r.dir, 'a.sh'), 0o755); seen.push(inputs(r.dir, DEFAULTS))
  r.run('rm', '-q', '--cached', 'b'); r.write('b', '2\n'); seen.push(inputs(r.dir, DEFAULTS))
  assert.equal(new Set(seen).size, 3)
}))
test('side by side: in order, a failure stops what has not begun, "alone" is alone', async () => {
  const step = (name, run, more) => ({ name, run, ...more })
  const seen = []
  const report = (s, r) => seen.push(`${s.name}:${r.ok}`)
  const t = Date.now()
  assert.equal(await runSteps([step('a', 'sleep 0.6'), step('b', 'sleep 0.5'), step('c', 'sleep 0.5')], { parallel: 3, report }), true)
  assert.ok(Date.now() - t < 1400)
  assert.deepEqual(seen.splice(0), ['a:true', 'b:true', 'c:true'])
  assert.equal(await runSteps([step('a', 'sleep 0.3'), step('b', 'exit 1'), step('c', 'true'), step('d', 'true', { alone: true })], { parallel: 2, report }), false)
  assert.ok(seen.includes('b:false') && seen.includes('a:true') && !seen.some((x) => x.startsWith('d')), seen.join())
  seen.length = 0
  assert.equal(await runSteps([step('a', 'true'), step('b', 'exit 1'), step('c', 'true')], { report }), false)
  assert.deepEqual(seen, ['a:true', 'b:false'], 'one after the other as before')
})
test('cost of the checks: late failures and what side by side would give', () => {
  const run = (fail) => ({ failed: fail ? 'lint' : undefined, steps: [{ name: 'tests', ok: true, seconds: 100 }, { name: 'lint', ok: !fail, seconds: 90 }] })
  const k = checkCost([run(true), run(true), run(false), run(false), run(false), run(false), { steps: [{ name: 'tests', ok: true, seconds: 0, reused: 100 }] }])
  assert.deepEqual([k.late, k.saved], [200, 100])
  assert.match(k.advice.join('\n'), /"lint" failed 2 times[\s\S]*verify\.parallel/)
  assert.deepEqual(checkCost([run(false)]).advice, [], 'one run is no pattern')
})
const at = (s) => new Date(Date.UTC(2020, 0, 1) + s * 1000).toISOString()
const use = (s, id, name, input) => ({ type: 'assistant', timestamp: at(s), message: { id: `m${id}`, usage: { output_tokens: 10 }, content: [{ type: 'tool_use', id, name, input }] } })
const result = (s, id, text, error) => ({ type: 'user', timestamp: at(s), message: { content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: error }] } })
const said = (s) => ({ type: 'user', timestamp: at(s), message: { content: 'secret words of the owner' } })
test('a session: time of the person, the tools and the model; overlapping tools count once', () => {
  const s = session([said(0), use(10, 'a', 'Bash', { command: 'npm test' }), use(10, 'b', 'Bash', { command: 'npm run lint' }), result(70, 'a', 'ok'), result(100, 'b', 'ok'), said(1000)], '/p')
  assert.deepEqual([s.wall, s.tools, s.person, s.model], [1_000_000, 90_000, 900_000, 10_000])
})
test('a session: read again only when nothing changed in between and nothing was summarised', () => {
  const long = 'x'.repeat(500)
  const read = (s, id, text) => [use(s, id, 'Read', { file_path: '/p/src/a.js' }), result(s + 1, id, text)]
  const s = session([...read(1, 'a', long), ...read(3, 'b', long), ...read(5, 'c', `${long}changed`), { type: 'system', subtype: 'compact_boundary', timestamp: at(8) }, ...read(9, 'd', long)], '/p')
  assert.deepEqual([s.again.times, s.again.files, s.summaries], [1, { 'src/a.js': 1 }, 1])
})
test('habits are named with what helps, and no word of a conversation comes out', () => using({ a: '1' }, (r) => {
  const dir = join(r.dir, 'records'); mkdirSync(dir)
  const events = [said(0), ...Array.from({ length: 6 }, (_, i) => [use(i * 10 + 1, `r${i}`, 'Read', { file_path: join(r.dir, 'big.js') }), result(i * 10 + 2, `r${i}`, 'y'.repeat(30_000)), use(i * 10 + 3, `p${i}`, 'Bash', { command: 'sleep 30 && gh pr checks' }), result(i * 10 + 4, `p${i}`, 'pending')]).flat()]
  writeFileSync(join(dir, 's.jsonl'), `${events.map((e) => JSON.stringify(e)).join('\n')}\n{broken`)
  const s = sessions(r.dir, 14, dir)
  assert.match(habits(s).join('\n'), /read again unchanged[^\n]*big\.js \(5\)/)
  assert.match(habits(s).join('\n'), /6 times somebody looked/)
  assert.ok(!JSON.stringify(s).includes('secret words'))
  assert.equal(sessions(r.dir, 14, join(r.dir, 'none')), null)
}))
test('left lying: named after days, with whether its branch still exists', () => project(({ r }) => {
  r.node('.ai-kit/flow.mjs', ['begin', 'something'])
  assert.equal(stalled(r.dir).length, 0)
  const file = join(r.dir, '.git/ai-kit-learning/work/feat-x.json')
  const old = Date.now() / 1000 - 5 * 86_400
  utimesSync(file, old, old)
  assert.match(r.node('.ai-kit/efficiency.mjs', ['stalled']).out, /work, 5 days untouched, on feat-x: something\n {2}flow\.mjs drop/)
  r.run('switch', '-q', 'main'); r.run('branch', '-D', 'feat/x')
  assert.match(stalled(r.dir)[0].next, /branch is gone/)
}))
test('built output, a local file, the environment, and what changed meanwhile decide as well', () => using({ '.gitignore': 'local/\ndist/\n', 'src/a.js': 'x\n', 'docs/x.md': 'bad\n' }, (r) => {
  r.kit('install')
  const set = (run) => r.write('.ai-kit/config.json', { checks: [{ name: 't', run }], audit: { required: false } })
  set('grep -q good local/conf.json dist/deep/out.js')
  r.merged(); r.run('switch', '-qc', 'x'); r.write('src/a.js', 'y\n')
  r.write('local/conf.json', 'good'); r.write('dist/deep/out.js', 'good')
  const v = () => r.node('.ai-kit/verify.mjs').out
  assert.match(v(), /PASS {2}t/); assert.match(v(), /SAME {2}t/)
  const dist = join(r.dir, 'dist/deep/out.js')
  r.write('local/conf.json', 'bad!'); writeFileSync(dist, 'bad!')
  assert.match(v(), /FAIL {2}t/)
  set('test "$MODE" != bad')
  r.merged(); r.write('src/a.js', 'z\n')
  assert.match(v(), /PASS {2}t/)
  process.env.MODE = 'bad'
  try { const before = inputs(r.dir); process.env.MODE = 'good'; assert.notEqual(inputs(r.dir), before) } finally { delete process.env.MODE }
  // The document turns good while the check runs, and bad again afterwards.
  set('echo good > docs/x.md; grep -q good docs/x.md')
  r.merged(); r.write('docs/x.md', 'bad\n'); r.write('src/a.js', 'w\n')
  assert.match(v(), /PASS {2}t/)
  r.write('docs/x.md', 'bad\n')
  assert.doesNotMatch(v(), /SAME {2}t/)
}))
test('of a command only the program is shown', () => {
  for (const [c, shown] of [['curl -u bob:hunter2 https://x.y', 'curl'], ['mysql -phunter2 db', 'mysql'], ['echo "her private story"', 'echo'], ['TOKEN=abc npm run build -- --key=1', 'npm run build'], ['git commit -m "x y"', 'git commit'], ['node .ai-kit/verify.mjs --quick', 'node .ai-kit/verify.mjs'], ['node -e "secret"', 'node'], ['cd /a/b && git status', 'git status'], ['"$X" y', '(shell)'], ['PASSWORD="correct horse battery" psql db', 'psql'], ['A=$(cat my secret) b', '(shell)'], ["A='x y' B=2 ls", 'ls'], ['git Hunter2', 'git']]) assert.equal(programOf(c), shown)
})
test('what cannot be read is not the same; packages and what a link stands for are seen', { skip: process.getuid?.() === 0 }, () => using({ '.gitignore': 'data/\nnode_modules\n.venv/\n.env\n', 'a.js': '1\n' }, (r) => {
  const outside = mkdtempSync(join(tmpdir(), 'ai-kit-test-'))
  try {
    const now = () => inputs(r.dir, DEFAULTS)
    const seen = [now()]
    const fresh = (what) => { const x = now(); assert.ok(x && !seen.includes(x), what); assert.equal(now(), x, 'and nothing changes by looking'); seen.push(x) }
    r.write('.venv/lib/python3/site-packages/dep-1.dist-info/RECORD', 'x'); fresh('a virtual environment')
    r.write('.venv/lib/python3/site-packages/dep-2.dist-info/RECORD', 'x'); fresh('an upgraded package')
    mkdirSync(join(outside, 'nm')); writeFileSync(join(outside, 'nm/.package-lock.json'), '1')
    symlinkSync(join(outside, 'nm'), join(r.dir, 'node_modules')); fresh('shared packages')
    writeFileSync(join(outside, 'nm/.package-lock.json'), '12'); fresh('shared packages that changed')
    writeFileSync(join(outside, 'env'), 'A=1'); symlinkSync(join(outside, 'env'), join(r.dir, '.env')); fresh('a link')
    writeFileSync(join(outside, 'env'), 'A=2'); fresh('what the link stands for')
    r.write('data/x', '1'); chmodSync(join(r.dir, 'data'), 0)
    try { assert.equal(now(), null) } finally { chmodSync(join(r.dir, 'data'), 0o755) }
  } finally { rmSync(outside, { recursive: true, force: true }) }
}))
