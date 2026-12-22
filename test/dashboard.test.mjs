import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { request } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { server } from '../template/.ai-kit/dashboard.mjs'
import { SECTIONS, clean, section } from '../template/.ai-kit/overview.mjs'
import { log } from '../template/.ai-kit/state.mjs'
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
  for (const name of Object.keys(SECTIONS)) assert.equal(section(name, r.dir).part, name)
  assert.throws(() => section('passwords', r.dir), /there is no part/)
  assert.throws(() => section('constructor', r.dir), /there is no part/)
  const a = section('analytics', r.dir).data
  assert.deepEqual([a.totals.tasks, a.weeks, a.kinds, a.used], [0, [], [], null])
  const all = section('capabilities', r.dir).data.list
  assert.equal(all.length, 20)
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
      assert.equal((await ask(port, 'POST', '/api/enter', { body: { ticket } })).json().key, s.key)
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
  for (const f of ['index.html', 'app.js', 'charts.js', 'style.css']) {
    const text = readFileSync(new URL(f, dir), 'utf8')
    assert.doesNotMatch(text.replace("'http://www.w3.org/2000/svg'", ''), /https?:\/\/|innerHTML|insertAdjacentHTML|document\.write|\beval\(/, f)
  }
})
