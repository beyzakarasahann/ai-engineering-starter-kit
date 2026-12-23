import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { MISJUDGED } from '../template/.ai-kit/backlog.mjs'
import { linkTo, server } from '../template/.ai-kit/dashboard.mjs'
import { SECTIONS, clean, proposed, section, shown, together } from '../template/.ai-kit/overview.mjs'
import { interpret } from '../template/.ai-kit/intent.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'
import { limitsOf } from '../template/.ai-kit/limits.mjs'
import { log, proofOf } from '../template/.ai-kit/state.mjs'
import { wish } from '../template/.ai-kit/time.mjs'
import { repo, using } from './helpers.mjs'

const APP = { 'package.json': '{"scripts":{"test":"node -e 0"}}', 'src/a.js': 'export const a = 1\n' }
/** Plain http, because fetch does not let anybody choose the host it names. */
const ask = (port, method, path, { body, ...headers } = {}) => new Promise((yes, no) => {
  const r = request({ host: '127.0.0.1', port, method, path, headers }, (res) => { let t = ''; res.setEncoding('utf8').on('data', (d) => { t += d }).on('end', () => yes({ code: res.statusCode, text: t, headers: res.headers, json: () => JSON.parse(t) })) })
  r.on('error', no)
  r.end(body && JSON.stringify(body))
})
async function up(dirs, work) {
  const s = server({ projects: dirs })
  await new Promise((r) => s.http.listen(0, '127.0.0.1', r))
  try { return await work(s, s.http.address().port, { 'x-kit-key': s.key }) } finally { s.http.closeAllConnections(); s.http.close() }
}

test('every part answers in a project without any record, and invents nothing', () => using(APP, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.merged()
  for (const name of Object.keys(SECTIONS).filter((x) => x !== 'spec')) assert.equal(section(name, r.dir).part, name)
  assert.throws(() => section('spec', r.dir, 'a1b2c3d4'), /no open entry/)
  const found = JSON.parse(r.node('.ai-kit/dashboard.mjs', ['data', 'discoveries']).stdout).data
  assert.deepEqual(found.list.filter((x) => x.about === 'product').map((x) => [x.kind, x.state, x.measured, x.work.length]), [['unused file', 'open', null, 0]], 'only what can be counted, and nothing measured')
  assert.deepEqual(section('tasks', r.dir).data.sessions, [])
  assert.throws(() => section('passwords', r.dir), /there is no part/)
  assert.throws(() => section('constructor', r.dir), /there is no part/)
  const a = section('analytics', r.dir).data
  assert.deepEqual([a.totals.tasks, a.weeks, a.kinds, a.used], [0, [], [], null])
  const all = section('capabilities', r.dir).data.list
  assert.equal(all.length, 22)
  assert.ok(all.every((c) => c.effect === null && c.state !== 'in use'), 'nothing was used here')
  assert.equal(all.find((c) => c.id === 'autopilot').state, 'limited')
  assert.equal(section('now', r.dir).data.run, null)
}))
test('the parts say what the records say; a component that is missing is no capability', () => using(APP, (r) => {
  r.kit('install')
  r.merged()
  log('attempts', { id: 'a', title: 'first', kind: 'bug', state: 'done', by: 'session', minutes: 10, expected: 20, tries: [{ did: 'x' }], files: [] }, r.dir)
  log('attempts', { id: 'b', title: 'second', kind: 'bug', state: 'blocked', why: 'no way', needs: 'your yes', minutes: 30, tries: [{ did: 'x', failed: 'y' }], files: [] }, r.dir)
  const a = section('analytics', r.dir).data
  assert.deepEqual(a.totals, { tasks: 2, done: 1, first: 1, rejected: 0, waited: 1 })
  assert.deepEqual([a.weeks.length, a.weeks[0].done, a.weeks[0].blocked, a.kinds[0].minutes], [1, 1, 1, 30])
  const state = (id) => section('capabilities', r.dir).data.list.find((c) => c.id === id)
  assert.equal(state('flow').state, 'not installed')
  assert.equal(state('flow').effect, null)
  assert.equal(state('memory').state, 'ready')
  r.write('.ai-kit/config.json', '{ broken')
  assert.ok(section('now', r.dir).data.health.some((x) => x.bad && /not valid JSON/.test(x.what)), 'the page still opens and says what is broken')
}))
test('no secret and no home folder leaves a part', () => using(APP, (r) => {
  r.kit('install')
  r.merged()
  const secret = ['ghp', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'].join('_')
  log('attempts', { id: 'a', title: `uses ${secret}`, kind: 'bug', state: 'done', minutes: 1, tries: [{ did: `${homedir()}/private` }], files: [] }, r.dir)
  const text = JSON.stringify(section('tasks', r.dir))
  assert.ok(!text.includes(secret) && !text.includes(homedir()))
  assert.match(text, /~\/private/)
  assert.ok(clean('x'.repeat(5000)).length <= 600)
}))
test('the server answers only to its own address, page and key', async () => {
  const r = repo(APP)
  try {
    r.kit('install')
    r.merged()
    await up([r.dir], async (s, port, key) => {
      const page = await ask(port, 'GET', '/')
      assert.equal(page.code, 200)
      assert.match(page.headers['content-security-policy'], /default-src 'none'.*frame-ancestors 'none'/)
      assert.ok(!page.text.includes(s.key))
      assert.equal((await ask(port, 'GET', '/', { host: 'evil.example' })).code, 421, 'another name that points here')
      assert.equal((await ask(port, 'GET', '/api/projects')).code, 401)
      assert.equal((await ask(port, 'GET', '/api/projects', { 'x-kit-key': 'guess' })).code, 401)
      assert.equal((await ask(port, 'POST', '/api/ticket', { ...key, origin: 'https://evil.example' })).code, 403)
      assert.equal((await ask(port, 'GET', '/../lib.mjs')).code, 404)
      const [p] = (await ask(port, 'GET', '/api/projects', key)).json()
      assert.deepEqual(Object.keys(p), ['id', 'name'])
      assert.equal((await ask(port, 'GET', `/api/data?part=now&project=${p.id}`, key)).json().part, 'now')
      assert.equal((await ask(port, 'GET', '/api/data?part=now&project=other', key)).code, 404)
      assert.equal((await ask(port, 'GET', `/api/data?part=--help&project=${p.id}`, key)).code, 400)
      for (const name of ['../attempts.jsonl', '..%2Fattempts.jsonl', '%2Fetc%2Fpasswd', 'x.svg']) assert.equal((await ask(port, 'GET', `/api/picture?project=${p.id}&name=${name}`, key)).code, 404, name)
      const ticket = (await ask(port, 'POST', '/api/ticket', key)).json().ticket
      const page2 = { 'x-kit-key': (await ask(port, 'POST', '/api/enter', { body: { ticket } })).json().key }
      assert.notEqual(page2['x-kit-key'], s.key)
      assert.equal((await ask(port, 'GET', '/api/projects', page2)).code, 200)
      // Scripts of a project are run: what adds one, or hands out tickets, is not for the page.
      for (const [path, body] of [['/api/projects', { path: r.dir }], ['/api/ticket', {}], ['/api/end', {}]]) assert.equal((await ask(port, 'POST', path, { ...page2, body })).code, 403, path)
      assert.equal((await ask(port, 'POST', '/api/enter', { body: { ticket } })).code, 401, 'a ticket works once')
      assert.equal((await ask(port, 'POST', '/api/enter', { body: { ticket: 'constructor' } })).code, 401)
      assert.throws(() => s.add(tmpdir()), /not installed there/)
    })
  } finally { r.done() }
})
test('the page can pause and stop a run, and can neither start nor resume one nor say yes', async () => {
  const r = repo(APP)
  try {
    r.kit('install', '--with', 'intelligence')
    r.merged()
    const started = r.node('.ai-kit/autopilot.mjs', ['start', '--say', 'Improve this project for 1 hour'])
    assert.equal(started.code, 0, started.out)
    await up([r.dir], async (s, port, key) => {
      const [{ id }] = (await ask(port, 'GET', '/api/projects', key)).json()
      const control = (action) => ask(port, 'POST', `/api/control?project=${id}`, { ...key, body: { action } })
      const now = async () => (await ask(port, 'GET', `/api/data?part=now&project=${id}`, key)).json().data.run
      assert.equal((await now()).state, 'working')
      assert.match((await control('pause')).json().said, /^paused/)
      assert.equal((await now()).state, 'paused')
      for (const action of ['resume', 'start', 'report', 'accept', '--help', undefined]) assert.equal((await control(action)).code, 400, String(action))
      assert.equal((await now()).state, 'paused')
      assert.equal((await control('halt')).code, 200)
      assert.equal((await now()).state, 'stopped')
    })
  } finally { r.done() }
})
test('the page can turn an idea down, put it off or put it last, and can neither accept nor prefer one', async () => {
  const r = repo({ ...APP, 'src/orders.js': 'export function add(list, order) {\n  return [...list, order]\n}\n', 'src/view.js': "import { add } from './orders.js'\nexport const page = (l) => add(l, 1)\n", 'src/main.js': "import { page } from './view.js'\npage([])\n" })
  try {
    r.kit('install', '--with', 'intelligence')
    r.merged()
    const idea = { title: 'Cancel an order', type: 'new feature', who: 'shops', problem: 'a wrong order cannot be taken back', solution: 'an order can be cancelled with a reason', instead: 'delete it by hand', value: 4, impact: 4, technical: 2, innovation: 2, effort: 2, risk: 'low', nothing: 'people phone', success: 'orders are cancelled without a call', mustNot: ['a paid order disappears'], evidence: [{ at: 'src/orders.js:2', has: 'return [...list, order]', says: 'orders are only added' }, { absent: 'cancel|refund', in: 'src/**', says: 'no way back' }], files: ['src/orders.js'], requirements: ['a reason is asked for'], notDoing: ['money back'], criteria: [{ text: 'a cancelled order keeps its reason', check: 'node --test' }] }
    const added = r.node('.ai-kit/discover.mjs', ['propose', '-'], JSON.stringify([idea]))
    const entry = /added +(\w{8})/.exec(added.out)?.[1]
    assert.ok(entry, added.out)
    await up([r.dir], async (s, port, key) => {
      const [{ id }] = (await ask(port, 'GET', '/api/projects', key)).json()
      const decide = (body) => ask(port, 'POST', `/api/decide?project=${id}`, { ...key, body: { id: entry, ...body } })
      const it = async () => (await ask(port, 'GET', `/api/data?part=discoveries&project=${id}`, key)).json().data.list.find((x) => x.id === entry)
      const first = await it()
      assert.deepEqual([first.state, first.about, first.grade, first.area, first.from.session, first.ratings.value], ['open', 'product', 'code-supported', 'Product opportunities', true, 4])
      assert.equal(first.measured, null, 'nothing was measured, and nothing is claimed')
      const questions = async () => (await ask(port, 'GET', `/api/data?part=discoveries&project=${id}`, key)).json().data.proposed.ask
      assert.deepEqual(await questions(), [entry])
      const { WORDS, yesTo } = await import('../template/.ai-kit/dashboard/words.js')
      for (const w of Object.values(WORDS)) assert.match(yesTo(w, first), new RegExp(`Cancel an order.*discover\\.mjs accept ${entry}.*flow\\.mjs begin ${entry}`), 'what is added has the yes on record first')
      assert.equal((await decide({ action: 'defer', why: 'later', until: '2020-01-01' })).code, 400, 'a day that is over puts nothing off')
      const spec = (await ask(port, 'GET', `/api/data?part=spec&id=${entry}&project=${id}`, key)).json().data.text
      assert.match(spec, /Cancel an order[\s\S]*a cancelled order keeps its reason[\s\S]*a paid order disappears|Cancel an order[\s\S]*a paid order disappears[\s\S]*a cancelled order keeps its reason/)
      for (const action of ['accept', 'prefer', 'high', 'done', 'constructor', undefined]) assert.equal((await decide({ action, why: 'x' })).code, 400, String(action))
      assert.equal((await decide({ action: 'dismiss' })).code, 400, 'a no has a reason')
      assert.equal((await decide({ action: 'dismiss', why: 'x', id: '--all' })).code, 400)
      assert.equal((await decide({ action: 'defer', why: 'x', until: '--x' })).code, 400)
      assert.equal((await it()).state, 'open')
      assert.equal((await decide({ action: 'low' })).code, 200)
      assert.equal((await it()).wanted, 'low')
      assert.equal((await decide({ action: 'defer', why: '--all of it later', until: '2999-01-01' })).code, 200)
      assert.deepEqual([(await it()).state, (await it()).until, (await it()).why], ['deferred', '2999-01-01', 'all of it later'])
      assert.equal((await decide({ action: 'dismiss', why: 'shops want to be phoned' })).code, 200)
      assert.deepEqual([(await it()).state, (await it()).why], ['dismissed', 'shops want to be phoned'], 'a rejected one stays in the list')
      assert.deepEqual(await questions(), [], 'and is not asked again')
    })
    assert.match(r.node('.ai-kit/discover.mjs', ['propose', '-'], JSON.stringify([{ ...idea, title: 'Order can be cancelled' }])).out, /said no: shops want/)
  } finally { r.done() }
})
test('the page shows what a sentence is taken for, and that begins nothing and leaves no record', async () => {
  const { ACTS } = await import('../template/.ai-kit/intent.mjs')
  const { WORDS } = await import('../template/.ai-kit/dashboard/words.js')
  for (const l of Object.keys(WORDS)) assert.deepEqual(Object.keys(WORDS[l].acts).sort(), [...ACTS].sort(), l)
  const r = repo(APP)
  try {
    r.kit('install')
    r.merged()
    await up([r.dir], async (s, port, key) => {
      const [{ id }] = (await ask(port, 'GET', '/api/projects', key)).json()
      const say = (text, head = key) => ask(port, 'POST', `/api/intent?project=${id}`, { ...head, body: { text } })
      assert.equal((await say('go on', {})).code, 401)
      for (const bad of ['', '  ', 'x'.repeat(601), undefined]) assert.equal((await say(bad)).code, 400)
      const m = (await say('fix the total and add a filter, but do not push')).json()
      assert.deepEqual([m.wishes.map((w) => w.act), m.yes, m.not, m.ask], [['bug', 'build'], [], ['push'], null])
      assert.equal((await say('--days')).code, 200, 'words are no options')
      assert.equal((await say('measure')).json().wishes.length, 1, 'words are no commands')
      assert.equal((await say('continue')).json().ask.why, 'what')
    })
    for (const f of ['intents.jsonl', 'work/main.json']) assert.equal(r.read(`.git/ai-kit-learning/${f}`), null)
  } finally { r.done() }
})
test('both languages say the same things, and the simple pages speak no jargon', async () => {
  const { DETAIL, WORDS } = await import('../template/.ai-kit/dashboard/words.js')
  const shape = (x, at = '') => Object.entries(x).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? shape(v, `${at}${k}.`) : [`${at}${k}:${typeof v}${Array.isArray(v) ? v.length : ''}`]))
  assert.deepEqual(shape(WORDS.tr), shape(WORDS.en))
  const flat = (x) => Object.values(x).flatMap((v) => (typeof v === 'string' ? [v] : typeof v === 'function' ? [String(v)] : flat(v)))
  const jargon = /\b(agents?|hooks?|skills?|orchestrat\w*|commits?|branch\w*|tokens?|repositor\w*|backlog|prompts?|ajan\w*|kanca\w*)\b/i
  for (const l of Object.keys(WORDS)) for (const t of flat(WORDS[l])) assert.doesNotMatch(t, jargon, l)
  const app = readFileSync(new URL('../template/.ai-kit/dashboard/app.js', import.meta.url), 'utf8')
  assert.equal(app.split('yesTo(say, x)').length, 3, 'Solve and Add it send this sentence')
  for (const [, k] of app.matchAll(/\bsay\.(\w+)/g)) assert.ok(k in WORDS.en, `say.${k} has no words`)
  assert.ok(Object.values(DETAIL).every((v) => typeof v === 'string' && v))
})
test('one server serves two projects, each through its own scripts, and ends when nobody looks', async () => {
  const [a, b] = [repo(APP), repo(APP)]
  const place = mkdtempSync(join(tmpdir(), 'ai-kit-dash-'))
  const run = (r, ...args) => { const x = spawnSync('node', ['.ai-kit/dashboard.mjs', ...args], { cwd: r.dir, encoding: 'utf8', env: { ...process.env, AI_KIT_DASHBOARD_DIR: place, AI_KIT_DASHBOARD_BROWSER: 'true', CLAUDE_PROJECT_DIR: a.dir } }); return x.stdout + x.stderr }
  try {
    for (const r of [a, b]) { r.kit('install'); r.merged() }
    assert.match(run(a, 'status'), /does not run/)
    assert.match(run(a, 'open'), /is open in your browser/)
    const first = JSON.parse(readFileSync(join(place, 'dashboard.json'), 'utf8'))
    if (process.platform !== 'win32') assert.equal(statSync(join(place, 'dashboard.json')).mode & 0o077, 0, 'the key is for this user only')
    assert.match(run(b, 'open'), /is open in your browser/)
    assert.match(run(b, 'open'), /is open in your browser/)
    assert.match(run(b, 'status'), /2 project\(s\)/)
    const s = JSON.parse(readFileSync(join(place, 'dashboard.json'), 'utf8'))
    assert.equal(s.pid, first.pid, 'reused')
    const key = { 'x-kit-key': s.key }
    const list = (await ask(s.port, 'GET', '/api/projects', key)).json()
    for (const [i, r] of [a, b].entries()) assert.equal((await ask(s.port, 'GET', `/api/data?part=now&project=${list[i].id}`, key)).json().data.project.name, r.dir.split('/').at(-1), 'its own state, whatever project the server was started from')
    assert.match(run(a, 'stop'), /ended/)
    await new Promise((r) => setTimeout(r, 300))
    assert.match(run(a, 'status'), /does not run/)
    assert.ok(!existsSync(join(place, 'dashboard.json')))
  } finally { run(a, 'stop'); a.done(); b.done(); rmSync(place, { recursive: true, force: true }) }
  const s = server({ idle: 40 })
  await new Promise((r) => s.http.listen(0, '127.0.0.1', r))
  await new Promise((r) => s.http.once('end', r))
  s.http.close()
})
test('the skill comes with every install, can be left out, and leaves nothing behind', () => using(APP, (r) => {
  const before = r.run('ls-files')
  r.kit('install')
  assert.match(r.read('.claude/skills/dashboard/SKILL.md'), /disable-model-invocation: true/)
  assert.ok(r.read('.ai-kit/dashboard/app.js'))
  assert.match(r.node('.ai-kit/kit.mjs', ['can']).out, /\/dashboard/)
  r.merged()
  assert.equal(r.kit('update', '--without', 'dashboard').code, 0)
  for (const p of ['.claude/skills/dashboard/SKILL.md', '.ai-kit/dashboard.mjs', '.ai-kit/overview.mjs', '.ai-kit/dashboard/app.js']) assert.equal(r.read(p), null, p)
  assert.equal(r.node('.ai-kit/kit.mjs').out.includes('missing:'), false)
  r.kit('update', '--with', 'dashboard')
  assert.ok(r.read('.ai-kit/dashboard/style.css'))
  r.kit('uninstall')
  assert.equal(existsSync(join(r.dir, '.ai-kit/dashboard')), false)
  assert.equal(existsSync(join(r.dir, '.claude/skills/dashboard')), false)
  assert.ok(before)
}))
test('the page loads nothing from elsewhere and builds no markup from text', () => {
  const dir = new URL('../template/.ai-kit/dashboard/', import.meta.url)
  for (const f of ['index.html', 'app.js', 'advanced.js', 'data.js', 'ui.js', 'words.js', 'charts.js', 'style.css']) {
    const text = readFileSync(new URL(f, dir), 'utf8')
    assert.doesNotMatch(text.replace("'http://www.w3.org/2000/svg'", ''), /https?:\/\/|innerHTML|insertAdjacentHTML|document\.write|\beval\(/, f)
  }
})
test('what was solved shows its proof, and what has none says so', () => using(APP, (r) => {
  r.kit('install')
  r.merged()
  const commit = (subject, files) => { for (const [f, t] of Object.entries(files)) r.write(f, t); r.run('add', '-A'); r.run('commit', '-qm', subject); return r.run('rev-parse', 'HEAD').trim() }
  commit('fix(cart): the sum of an empty cart\n\nIt was not a number.\n\nReviewed-by: somebody', { 'src/a.js': 'export const a = 2\n', 'test/a.test.js': "test('an empty cart costs nothing', () => {})\ntest(`it's kept`, () => {})\n" })
  commit('fix: a typo', { 'src/a.js': 'export const a = 3\n' })
  commit('feat: something new', { 'src/b.js': '1\n' })
  const known = commit('fix: known to a task', { 'src/a.js': 'export const a = 4\n', 'test/b.test.js': "it('works', () => {})\n" })
  commit('chore: tidy', { 'test/b.test.js': "it('works well', () => {})\n" })
  // Taken back, taken back and brought again, and given up: only the second is solved.
  const undo = (id) => { r.run('revert', '--no-edit', id); return r.run('rev-parse', 'HEAD').trim() }
  undo(commit('fix: taken back', { 'src/c.js': '1\n', 'test/c.test.js': "test('c', () => {})\n" }))
  undo(undo(commit('fix: brought again', { 'src/d.js': '1\n', 'test/ö two.test.js': "test('d', () => {})\n" })))
  const given = commit('fix: given up', { 'src/e.js': '1\n' })
  const back = commit('feat: of a task', { 'src/f.js': '1\n' }); undo(back)
  const task = (id, more) => log('attempts', { id, title: id, kind: 'bug', state: 'done', minutes: 1, tries: [{ did: 'x' }], files: [], ...more }, r.dir)
  task('t-known', { commits: [known] })
  task('t-quick', { checked: 'quick' })
  task('t-full', { checked: 'passed' })
  task('t-red', { red: true, checked: 'passed' })
  task('t-said', { criteria: [{ text: 'looks right', result: 'seen by the agent', how: 'looked' }], useful: { seen: false, text: 'later' }, came: null })
  task('t-worse', { measured: { goal: 'ms', from: 5, to: 9, gain: false } })
  task('t-gone', { commits: ['0123456789abcdef0123456789abcdef01234567'] })
  log('attempts', { id: 't-no', title: 'no', kind: 'bug', state: 'blocked', minutes: 1, tries: [], files: [], commits: [given] }, r.dir)
  task('t-back', { red: true, commits: [back] })
  const { list, counts } = section('solved', r.dir).data
  const of = (title) => list.find((x) => x.title === title)
  assert.deepEqual(Object.fromEntries(list.map((x) => [x.title, x.level])), { 'The sum of an empty cart': 'tested', 'A typo': 'none', 'Brought again': 'tested', 't-known': 'none', 't-quick': 'none', 't-full': 'tested', 't-red': 'shown', 't-said': 'none', 't-worse': 'none', 't-gone': 'none' }, 'the word of the builder is no proof, a repair is there once, and an idea given up is not solved')
  assert.deepEqual(counts, { shown: 1, tested: 3, none: 6 })
  const cart = of('The sum of an empty cart')
  assert.deepEqual([cart.was, cart.tests.map((t) => t.name), cart.files], ['It was not a number.', ['an empty cart costs nothing', "it's kept"], ['src/a.js']])
  assert.deepEqual(of('t-known').tests.map((t) => [t.name, t.still]), [['works', false]], 'a test that is gone is said to be gone')
}))
test('a project without a commit has nothing solved, and that is no error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ai-kit-test-'))
  try { spawnSync('git', ['init', '-q', dir]); assert.deepEqual(section('solved', dir).data.list, []) } finally { rmSync(dir, { recursive: true, force: true }) }
})
test('what showed that a task is done is kept: only a test that failed before counts as that', () => {
  const k = [{ text: 'a', result: 'proved', how: 'npm test', before: 'failed' }, { text: 'b' }]
  assert.deepEqual(proofOf(k, { result: 'passed', regressionProof: { result: 'proved' } }, true), { criteria: [{ text: 'a', result: 'proved', how: 'npm test' }], checked: 'passed', red: true })
  assert.deepEqual(proofOf(k.slice(1), { result: 'quick', regressionProof: { result: 'skipped' } }), { checked: 'quick' })
  assert.equal(proofOf(k, { result: 'passed', regressionProof: { result: 'proved' } }).red, undefined, 'another task on the branch may have brought that test')
  assert.deepEqual(proofOf(undefined, null), {})
})
test('Solve opens the app with the words typed in and begins nothing itself', async () => {
  const r = repo(APP)
  const dir = mkdtempSync(join(tmpdir(), 'ai-kit-test-'))
  const before = process.env.AI_KIT_DASHBOARD_APP
  const program = (code) => { writeFileSync(join(dir, 'app.sh'), `#!/bin/sh\nprintf '%s\\n' "$@" >> "${dir}/got"\nexit ${code}\n`, { mode: 0o755 }); process.env.AI_KIT_DASHBOARD_APP = join(dir, 'app.sh') }
  try {
    r.kit('install', '--with', 'intelligence')
    r.merged()
    await up([r.dir], async (s, port, key) => {
      const [{ id }] = (await ask(port, 'GET', '/api/projects', key)).json()
      const open = (text, more = key) => ask(port, 'POST', `/api/open?project=${id}`, { ...more, body: { text } })
      program(0)
      assert.equal((await open('x', {})).code, 401, 'without the key of the page')
      assert.equal((await open('x', { ...key, origin: 'https://evil.example' })).code, 403)
      for (const t of ['', '  ', 'x'.repeat(4001)]) assert.equal((await open(t)).code, 400)
      assert.equal(existsSync(join(dir, 'got')), false, 'nothing was opened for any of them')
      assert.equal((await open('Solve "a" & b\nnow; $(x)')).code, 200)
      const got = readFileSync(join(dir, 'got'), 'utf8').trim().split('\n')
      assert.equal(got.length, 1, 'one address, and no word of it reaches a shell')
      const url = new URL(got[0])
      assert.deepEqual([url.protocol, url.searchParams.get('folder'), url.searchParams.get('q')], ['claude:', realpathSync(r.dir), 'Solve "a" & b now; $(x)'])
      program(1)
      assert.equal((await open('x')).code, 502, 'the page then shows the sentence')
      assert.equal(JSON.parse((await ask(port, 'GET', `/api/data?part=now&project=${id}`, key)).text).data.run, null, 'nothing began')
    })
    assert.match(linkTo('/a b', 'c&folder=/x'), /folder=%2Fa%20b&q=c%26folder%3D%2Fx$/)
  } finally { if (before === undefined) delete process.env.AI_KIT_DASHBOARD_APP; else process.env.AI_KIT_DASHBOARD_APP = before; rmSync(dir, { recursive: true, force: true }); r.done() }
})
test('the sentence of Solve and Add is taken for a yes to one entry, and for no merge, push or publishing', async () => {
  const { WORDS } = await import('../template/.ai-kit/dashboard/words.js')
  for (const [name, w] of Object.entries(WORDS)) {
    assert.doesNotMatch(w.solveSay('x', 'a1b2c3d4', false), /accept/)
    assert.match(w.solveSay('x', 'a1b2c3d4', true), /discover\.mjs accept a1b2c3d4/, 'the question of the guard comes only where the kit needs the yes on record')
    const u = interpret(w.solveSay('Merge the two lists', 'a1b2c3d4', true), { open: [] })
    assert.deepEqual(u.yes, [], name)
    for (const k of ['merge', 'push', 'publish']) assert.ok(u.not.includes(k), `${name} ${k}`)
    assert.match(w.solveSay('x', 'a1b2c3d4'), /flow\.mjs begin a1b2c3d4/)
  }
})
test('of something finished the page says what was expected, what came of it, and never takes finished for worth it', () => using(APP, (r) => {
  r.kit('install', '--with', 'dashboard')
  r.merged()
  const idea = (id) => ({ id, type: 'automation', title: `Idea ${id}`, who: 'w', problem: 'p', solution: 's', instead: 'a list by hand', success: 'fewer calls', evidence: [], files: ['src/a.js'], criteria: [], requirements: [], value: 3, impact: 3, innovation: 1, technical: 1, effort: 2, risk: 'low' })
  const done = { state: 'done', kind: 'automation', title: 'x', at: '2020-01-01T00:00:00Z' }
  const kept = { ideas: { aaaaaaaa: idea('aaaaaaaa'), bbbbbbbb: idea('bbbbbbbb') }, decisions: { aaaaaaaa: done, bbbbbbbb: done }, came: { bbbbbbbb: { is: 'no', saw: 'nobody opened it', misjudged: 'nobody used it', kind: 'automation', title: 'x', at: '2020-02-01T00:00:00Z' } } }
  spawnSync('node', ['-e', `import('${r.dir}/.ai-kit/state.mjs').then((m) => m.save('opportunities', ${JSON.stringify(kept)}, '${r.dir}'))`], { cwd: r.dir })
  const { list, months } = JSON.parse(r.node('.ai-kit/dashboard.mjs', ['data', 'discoveries']).stdout).data
  const of = (id) => list.find((x) => x.id === id)
  assert.equal(of('aaaaaaaa').came, null)
  assert.deepEqual([of('aaaaaaaa').success, of('aaaaaaaa').instead], ['fewer calls', 'a list by hand'])
  assert.deepEqual([of('bbbbbbbb').came.is, of('bbbbbbbb').came.misjudged], ['no', 'nobody used it'])
  assert.equal(months.reduce((n, m) => n + m.seen, 0), 0)
}))
test('all at once: what only waits for a yes, in a time that is enough, and the owner still says it', async () => {
  const { WORDS } = await import('../template/.ai-kit/dashboard/words.js')
  const x = (id, more) => ({ id, about: 'product', spec: true, state: 'open', risk: 'low', ratings: { effort: 2 }, ...more })
  const a = DEFAULTS.autonomy
  const few = together([x('a'), x('b', { state: 'accepted' }), x('c', { state: 'dismissed' }), x('d', { state: 'deferred' }), x('e', { state: 'blocked' }), x('f', { about: 'kit' }), x('g', { spec: false }), x('h', { risk: 'high' })], [], a)
  assert.deepEqual(few, { ids: ['a', 'b', 'h'], hours: 2, fits: true, risky: 1, looksOnly: true })
  // Every one of them can be a task of that run, and its time is within what the owner allows.
  for (const n of [2, 7, 15]) { const t = together(Array.from({ length: n }, (_, i) => x(`i${i}`)), [], a); assert.ok(t.fits); assert.ok(limitsOf({ ...a, mode: 'assisted' }, { mode: 'assisted', for: `${t.hours}h` }).maxTasks >= n, String(n)) }
  const many = together(Array.from({ length: 200 }, (_, i) => x(`i${i}`, { ratings: { effort: 5 } })), [], a)
  assert.equal(many.fits, false)
  assert.equal(many.hours, Math.floor(a.maxSessionMinutes / 60))
  for (const [name, w] of Object.entries(WORDS)) {
    const said = w.doAllSay(3, 2, 'aaaaaaaa bbbbbbbb cccccccc')
    assert.match(said, /^\/improve .*: aaaaaaaa bbbbbbbb cccccccc$/, name)
    assert.equal(wish(said).minutes, 120, name)
  }
})
test('new features: only what is worth it is asked, three at a time, and nothing that was answered', async () => {
  const x = (id, more) => ({ id, about: 'product', spec: true, state: 'open', kind: 'new feature', grade: 'code-supported', wanted: null, ratings: { value: 4, impact: 3, effort: 2 }, ...more })
  const asked = (more) => proposed([x('a', more)]).ask.length === 1
  assert.ok(asked({}))
  assert.ok(asked({ kind: 'innovation', grade: 'inferred' }), 'made from parts that exist')
  for (const kind of ['bug', 'simplification', 'unused file', 'user experience', 'toString']) assert.ok(!asked({ kind }), `${kind} is no new feature`)
  for (const state of ['accepted', 'done', 'dismissed', 'deferred', 'blocked', 'outdated']) assert.ok(!asked({ state }), `${state} was answered`)
  assert.ok(!asked({ wanted: 'low' }))
  assert.ok(!asked({ about: 'kit' }))
  assert.ok(!asked({ ratings: null }))
  for (const [weak, more] of Object.entries({ bet: { grade: 'speculative' }, 'nice to have': { ratings: { value: 3, impact: 3, effort: 1 } }, 'reaches nobody': { ratings: { value: 5, impact: 2, effort: 1 } }, 'more work than use': { ratings: { value: 4, impact: 4, effort: 5 } } })) assert.deepEqual(proposed([x('a', more)]), { ask: [], more: 0, unasked: 1 }, weak)
  assert.deepEqual(proposed(['a', 'b', 'c', 'd', 'e'].map((id) => x(id))), { ask: ['a', 'b', 'c'], more: 2, unasked: 0 })
  const long = [...Array.from({ length: 400 }, (_, i) => x(`b${i}`, { kind: 'bug' })), x('a')]
  assert.deepEqual([shown(long, proposed(long).ask).length, shown(long, proposed(long).ask).at(-1).id], [301, 'a'], 'what is asked is there, however long the list')
})
test('every way to misjudge has its sentence in both languages', async () => {
  const { WORDS } = await import('../template/.ai-kit/dashboard/words.js')
  for (const [name, w] of Object.entries(WORDS)) assert.deepEqual(Object.keys(w.misjudged).sort(), Object.keys(MISJUDGED).sort(), name)
})
