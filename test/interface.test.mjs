// Whether what people see is measured in a real page, and whether work on it is refused when nobody looked.
import assert from 'node:assert/strict'
import { chmodSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { pathToFileURL } from 'node:url'
import { refusals } from '../template/.ai-kit/backlog.mjs'
import { browser, foreign, visit } from '../template/.ai-kit/browser.mjs'
import { difference, reading } from '../template/.ai-kit/interface.mjs'
import { barredHelper } from '../template/.ai-kit/limits.mjs'
import { leads, profile } from '../template/.ai-kit/perspectives.mjs'
import { KIT, using } from './helpers.mjs'

const PAGE = readFileSync(join(KIT, 'test/fixtures/page.html'), 'utf8')
const installed = browser()
const need = { skip: installed ? false : 'no browser is installed here' }
const project = (work, files = {}) => using({ 'README.md': '# x\n', 'page.html': PAGE, ...files }, (r) => {
  r.kit('install', '--with', 'intelligence')
  r.merged()
  const ui = (...args) => r.node('.ai-kit/interface.mjs', args)
  const url = pathToFileURL(join(r.dir, 'page.html')).href
  const change = (from, to) => r.write('page.html', r.read('page.html').replace(from, to))
  const enter = (d, ...args) => { writeFileSync(join(r.dir, '.git/d.json'), JSON.stringify(d)); return ui('enter', '.git/d.json', '--view', 'home', ...args) }
  return work({ r, ui, url, change, enter })
})
const seen = (problems, more = {}) => ({ version: 1, path: '/', width: 375, height: 800, problems, style: { fonts: { Georgia: 3 }, sizes: { 16: 4 } }, counts: { controls: 2, words: 30, long: 1 }, ...more })

test('measured in a real page: every fault that was put in is named, the good parts are not', need, () => project(({ ui, url, change }) => {
  const first = ui('look', url, '--view', 'orders')
  assert.equal(first.code, 0, first.out)
  for (const part of ['orders@375, before', 'orders@1280, before']) assert.ok(first.out.includes(part), first.out)
  for (const [fault, at] of [['wider than the window', 'div.row (1141px'], ['hard to read', 'p.pale'], ['lies under', '#pay'], ['without a name', '#nameless'], ['what belongs into it', '#mail'], ['without a text', 'img'], ['smaller than 24', '#nameless'], ['below 12', 'p.tiny'], ['cut off', 'p.cut'], ['do not follow', 'h4 after h2'], ['lacks something', 'no language']]) assert.match(first.out, new RegExp(`${fault}[^\\n]*${at.replace(/[.()]/g, '\\$&')}`), fault)
  for (const good of ['p.fine', '#close', '#name ', 'private words']) assert.ok(!first.out.includes(good), good)
  assert.match(first.out, /1 texts lie on a picture or gradient/)
  assert.match(ui('look', url, '--view', 'orders').out, /the code is the same as before/)

  change('width: 1500px', 'max-width: 100%')
  change('id="pay">Pay<', 'id="pay" style="z-index:2"><')
  const again = ui('look', url, '--view', 'orders')
  assert.match(again.out, /orders@375, after/)
  const c = ui('compare')
  assert.equal(c.code, 1, 'a new serious problem is no success')
  assert.match(c.out, /repaired[^\n]*sideways/)
  assert.match(c.out, /NEW, SERIOUS[^\n]*without a name[^\n]*#pay/)
}))
test('what cannot be opened from here is refused with the way to do it', () => {
  assert.match(foreign('https://example.com/', '/'), /not on this machine/)
  assert.match(foreign('file:///etc/hosts', KIT), /outside of this project/)
  assert.match(foreign('chrome://settings', KIT), /only http/)
  assert.equal(foreign('http://localhost:3000/a', KIT), null)
  assert.match(foreign('http://localhost.example.com/', KIT), /not on this machine/)
})
test('comparing: by kind and place, one repaired does not hide another', () => {
  const a = reading(seen([{ kind: 'contrast', at: 'p', what: '2.0' }, { kind: 'contrast', at: 'p', what: '2.1' }, { kind: 'small', at: 'b' }]))
  const b = reading(seen([{ kind: 'contrast', at: 'p', what: '2.3' }, { kind: 'cut', at: 'h1' }], { style: { fonts: { Inter: 1 } } }))
  const d = difference(a, b)
  assert.deepEqual([d.repaired.map((p) => p.kind), d.added.map((p) => p.kind), d.stayed, d.fonts], [['contrast', 'small'], ['cut'], 1, ['Inter']])
  assert.throws(() => reading({ version: 1, problems: [] }), /not what "measure" returns/)
  assert.deepEqual(reading(seen([{ kind: 'invented', at: 'x' }])).problems, [])
})
test('visible work is not finished before somebody looked at this content', () => project(({ r, change, enter, ui }) => {
  const flow = (...args) => r.node('.ai-kit/flow.mjs', args)
  const start = flow('begin', 'the order page is hard to read', '--kind', 'user experience', '--files', 'page.html')
  assert.equal(start.code, 0, start.out)
  assert.match(start.out, /before the first change look at it running/i)
  enter(seen([{ kind: 'contrast', at: 'p' }]))
  change('#b5b5b5', '#333')
  r.commit('darker')
  assert.match(flow('done', '--did', 'darker text').out, /nobody looked at the running interface/)
  enter(seen([]))
  assert.doesNotMatch(flow('done', '--did', 'darker text').out, /nobody looked at/)
  assert.match(r.node('.ai-kit/evaluate.mjs', []).out, /user experience[^\n]*1 problems before, 0 now/)
  change('#333', '#222')
  assert.match(ui().out, /but the code changed since/, 'an old look says nothing about new code')
}))
test('the judge does not learn which one is new, and the old one may win', () => project(({ r, change, enter, ui }) => {
  const png = (name, text) => { writeFileSync(join(r.dir, '.git', name), text); return ['--shot', `.git/${name}`] }
  enter(seen([]), ...png('one.png', 'first'))
  change('#b5b5b5', '#333')
  enter(seen([]), ...png('two.png', 'second'))
  const b = ui('blind', 'home')
  assert.match(b.out, /A: [\s\S]*B: /)
  assert.doesNotMatch(b.out, /before|after|new\b/)
  const old = /A: .*one\.png/.test(b.out) ? 'A' : 'B'
  const say = (d) => { writeFileSync(join(r.dir, '.git/j.json'), JSON.stringify({ because: 'the total is found at once', findings: [], ...d })); return ui('judged', '.git/j.json') }
  assert.match(say({ by: 'the author', better: old }).out, /does not judge it/)
  const said = say({ by: 'a reader', better: old })
  assert.equal(said.code, 1)
  assert.match(said.out, /THE OLD ONE IS BETTER/)
  assert.match(say({ by: 'a reader', better: old === 'A' ? 'B' : 'A' }).out, /the new one is better/)
}))
test('ideas may rest on what was seen, and only on that', () => project(({ r, enter }) => {
  enter(seen([{ kind: 'contrast', at: '#total', what: '2.1' }]))
  const idea = (e) => ({ evidence: [{ at: 'page.html', has: '<h2>Orders</h2>' }, e] })
  writeFileSync(join(r.dir, '.git/i.json'), JSON.stringify([{ type: 'accessibility', title: 'The total can be read by everybody', who: 'whoever opens the page', problem: 'pale', solution: 'darker', value: 3, impact: 3, innovation: 1, technical: 1, effort: 1, risk: 'low', files: ['page.html'], requirements: ['x'], criteria: [{ text: 'x', manual: 'look' }], ...idea({ seen: 'home@375', has: 'nothing like it' }) }]))
  assert.match(r.node('.ai-kit/discover.mjs', ['propose', '.git/i.json']).out, /was not measured in home@375/)
  writeFileSync(join(r.dir, '.git/i.json'), readFileSync(join(r.dir, '.git/i.json'), 'utf8').replace('nothing like it', '#total'))
  assert.match(r.node('.ai-kit/discover.mjs', ['propose', '.git/i.json']).out, /^added/m)
}))
test('identity, pages nobody links to, and who may write', () => {
  project(({ ui }) => assert.match(ui('identity').out, /--accent: #0a5c8f[\s\S]*Georgia/))
  const files = { 'src/pages/reports.tsx': 'export default 1', 'src/pages/orders.tsx': 'export default 1', 'src/nav.tsx': 'const a = "/orders"' }
  const fake = { paths: Object.keys(files), text: (p) => files[p] ?? '' }
  const at = leads(fake, profile(fake), { q: { hot: [], coupled: [] } }).product.get('exists, and no other file leads there')
  assert.deepEqual(at, ['src/pages/reports.tsx (/reports)'])
  assert.ok(Array.isArray(refusals({}, fake)))
  assert.ok(barredHelper(['node', '.ai-kit/interface.mjs', 'judged']))
  assert.ok(!barredHelper(['node', '.ai-kit/interface.mjs', 'identity'], { mode: 'full' }))
})
test('an error page, or one that leads to another machine, is no look; a dialog stops nothing', need, async () => {
  const server = createServer((q, a) => {
    if (q.url === '/away') return a.writeHead(302, { location: 'http://192.0.2.1/x' }).end()
    if (q.url === '/script') return a.writeHead(200, { 'content-type': 'text/html' }).end('<script>location.href = "http://192.0.2.1/x"</script>')
    if (q.url === '/hop') return a.writeHead(302, { location: '/ok' }).end()
    a.writeHead(q.url === '/ok' ? 200 : 404, { 'content-type': 'text/html' }).end('<script>alert(1)</script><p>x</p>')
  })
  await new Promise((y) => server.listen(0, '127.0.0.1', y))
  const go = (path) => visit(`http://127.0.0.1:${server.address().port}${path}`, [{ width: 400, height: 400 }], 'document.body.innerText', { path: installed, root: KIT, seconds: 60 })
  try {
    const [no, away, script, ok] = await Promise.all([go('/typo').catch((e) => e.message), go('/away').catch((e) => e.message), go('/script').catch((e) => e.message), go('/hop')])
    assert.match(no, /answers with 404/)
    assert.match(away, /leads to http:\/\/192\.0\.2\.1\/x: 192\.0\.2\.1 is not on this machine/)
    assert.match(script, /not on this machine/)
    assert.equal(ok[0].value, 'x')
  } finally { server.close(); server.closeAllConnections() }
})
test('a folder of the browser that cannot be removed does not hide what happened', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ai-kit-test-'))
  const fake = join(dir, 'fake.sh')
  writeFileSync(fake, `#!/bin/sh\nfor a in "$@"; do case "$a" in --user-data-dir=*) d="\${a#*=}";; esac; done\necho "$d" > "${dir}/where"\nmkdir "$d/x"; touch "$d/x/y"; chmod 500 "$d/x"\nexit 3\n`, { mode: 0o755 })
  await assert.rejects(visit('http://127.0.0.1:9/', [{ width: 400, height: 400 }], '1', { path: fake, seconds: 10 }), /the browser stopped \(3\)/)
  const left = readFileSync(join(dir, 'where'), 'utf8').trim()
  chmodSync(join(left, 'x'), 0o700); rmSync(left, { recursive: true })
  rmSync(dir, { recursive: true })
})
test('a new page that git does not know yet has to be looked at, also without a kind', () => project(({ r }) => {
  r.write('.ai-kit/config.json', { checks: [{ name: 'all', run: 'sh -c true' }], audit: { required: false } })
  r.merged(); r.run('switch', '-qc', 'feat/new')
  assert.equal(r.node('.ai-kit/flow.mjs', ['begin', 'add a second page']).code, 0)
  r.write('new.html', '<p>new</p>\n'); utimesSync(join(r.dir, 'new.html'), 1e9, 1e9)
  r.node('.ai-kit/verify.mjs', ['--quick'])
  assert.match(r.node('.ai-kit/flow.mjs', ['done', '--did', 'x']).out, /nobody looked at the running interface[^\n]*new\.html/)
}))
