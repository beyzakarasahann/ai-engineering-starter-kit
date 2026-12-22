// The kit about itself: a broken installation is named with its repair, an update can be taken back, nothing is changed by advice.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import test from 'node:test'
import { migrate, plan } from '../bin/ai-kit.mjs'
import { CAN, advise, badSettings, unrunnable } from '../template/.ai-kit/kit.mjs'
import { DEFAULTS, merge } from '../template/.ai-kit/lib.mjs'
import { log, save } from '../template/.ai-kit/state.mjs'
import { KIT, using } from './helpers.mjs'

const APP = { 'package.json': { scripts: { test: 'node --test' } }, 'a.test.js': '' }
const ALL = ['--with', 'intelligence,trial']
const doctor = (r, ...a) => r.node('.ai-kit/kit.mjs', a)

test('a fresh installation has nothing broken, and each fault is named with its repair', () => using(APP, (r) => {
  r.kit('install', ...ALL)
  r.merged()
  const fine = doctor(r)
  assert.equal(fine.code, 0, fine.out)
  assert.doesNotMatch(fine.out, /BROKEN/)
  const settings = r.read('.claude/settings.json')
  const broken = (path, text, why) => { const old = r.read(path); r.write(path, text); const d = doctor(r); assert.equal(d.code, 1, path); assert.match(d.out, why); r.write(path, old) }
  broken('.claude/settings.json', { hooks: { ...JSON.parse(settings).hooks, PreToolUse: [] } }, /BROKEN +guard is installed, but no PreToolUse hook starts it/)
  broken('.claude/settings.json', '{ // no', /no hook runs/)
  broken('.ai-kit/config.json', '{', /not valid JSON, so every script stops/)
  broken('.ai-kit/config.json', { chekcs: [], audit: { requird: true }, base: 7 }, /"chekcs" is no setting; meant "checks"\?[\s\S]*"audit\.requird"[^\n]*meant "audit\.required"[\s\S]*"?base|chekcs/)
  broken('.ai-kit/config.json', { base: 'origin/gone', checks: [{ name: 'types', run: 'npm run typecheck' }] }, /origin\/gone, which does not exist[\s\S]*package\.json has no script "typecheck"/)
  broken('.ai-kit/config.json', { checks: [] }, /no check is configured/)
  broken('CLAUDE.md', '# mine\n', /no complete block/)
  broken('.ai-kit/manifest.json', 'x', /missing or damaged/)
  r.run('rm', '-q', '--cached', '.ai-kit/where.mjs'); r.node('-e', ["require('fs').rmSync('.ai-kit/where.mjs')"])
  assert.match(doctor(r).out, /missing: \.ai-kit\/where\.mjs/)
}))
test('a check that cannot run is seen without running it', () => using({ 'package.json': { scripts: { build: 'x' } }, 'app/package.json': { scripts: { test: 'x' } }, 'tool.sh': '' }, (r) => {
  assert.equal(unrunnable('npm run build', r.dir), null)
  assert.equal(unrunnable('npm test', r.dir, 'app'), null)
  assert.match(unrunnable('npm test', r.dir), /no script "test"/)
  assert.equal(unrunnable('CI=1 ./tool.sh --all', r.dir), null)
  assert.match(unrunnable('./gone.sh', r.dir), /does not exist/)
  assert.match(unrunnable('surely-not-installed-anywhere x', r.dir), /not installed/)
  for (const fine of ['npm run -w packages/w unit', 'npm run --silent lint', 'npm run lint; npm test', 'npm run lint&& npm test', 'npm run "lint"', '/bin/sh -c true', '$HOME/x/y', 'source .env', 'eval x', 'cd app && npm test', 'FOO="a b" npm test']) assert.equal(unrunnable(fine, r.dir), null, fine)
  for (const other of ['yarn run tsc', 'bun run index.ts']) assert.doesNotMatch(unrunnable(other, r.dir) ?? '', /no script/, 'these also run programs and files')
  assert.match(unrunnable('node gone.mjs', r.dir), /gone\.mjs does not exist/)
}))
test('all wrong settings are named at once', () => {
  assert.deepEqual(badSettings({ $help: 'x', checks: {}, verify: { paralel: 2 }, zzzzzzzz: 1 }), ['"checks" has the wrong type', '"verify.paralel" is no setting; meant "verify.parallel"?', '"zzzzzzzz" is no setting'])
  assert.deepEqual(badSettings(DEFAULTS), [])
})
test('what can be asked for exists, and what is not installed is said to be', () => using(APP, (r) => {
  for (const [what, , part, file] of CAN) assert.ok(existsSync(join(KIT, 'template', file.endsWith('.mjs') ? `.ai-kit/${file}` : `.claude/skills/${file}/SKILL.md`)), `${what}: ${file} of ${part}`)
  r.kit('install')
  assert.match(doctor(r, 'can').out, /\/finish-batch[\s\S]*Not installed \(--with intelligence,trial\):[\s\S]*Let it improve the project by itself/)
  r.kit('install', ...ALL)
  assert.doesNotMatch(doctor(r, 'can').out, /Not installed/)
}))
test('advice comes with its numbers, needs enough of them, and changes nothing', () => using(APP, (r) => {
  r.kit('install', ...ALL)
  const c = merge(DEFAULTS, { checks: [{ name: 'a', run: 'x' }, { name: 'b', run: 'y' }] })
  assert.deepEqual(advise(r.dir, c), [])
  for (let i = 0; i < 6; i++) log('runs', { failed: null, steps: [{ name: 'a', ok: true, seconds: 100 }, { name: 'b', ok: true, seconds: 90 }] }, r.dir)
  const before = r.read('.ai-kit/config.json')
  const [x] = advise(r.dir, c)
  assert.deepEqual([x.setting, x.to], ['verify.parallel', 2])
  assert.match(x.why, /6 runs waited 9 minutes/)
  save('opportunities', { ideas: {}, decisions: Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, { state: 'done', agreed: true }])) }, r.dir)
  assert.ok(advise(r.dir, c).some((y) => y.setting === 'autonomy.mode' && y.to === 'assisted'))
  log('attempts', { id: 'z', kind: 'bug', state: 'blocked', tries: [] }, r.dir)
  assert.ok(!advise(r.dir, c).some((y) => y.setting === 'autonomy.mode'), 'not after work that was given up')
  doctor(r, 'advise')
  assert.equal(r.read('.ai-kit/config.json'), before)
}))
test('an update can be taken back exactly, and not over later changes', () => using(APP, (r) => {
  assert.match(r.kit('rollback').out, /No install or update/)
  const first = r.kit('install', '--dry-run').out
  assert.match(first, /Recognised here: npm run test\. Changes are compared with origin\/main/)
  r.kit('install', '--with', 'git-hooks')
  r.merged()
  const state = () => r.run('ls-files', '-s') + r.run('status', '--porcelain')
  const before = state()
  assert.equal(r.kit('update', '--with', 'intelligence', '--without', 'progress,git-hooks').code, 0)
  assert.notEqual(state(), before)
  assert.equal(r.run('config', '--default', '', '--get', 'core.hooksPath').trim(), '')
  const own = r.read('.claude/skills/optimize/SKILL.md')
  r.write('.claude/skills/optimize/SKILL.md', 'mine')
  assert.match(r.kit('rollback').out, /conflict +\.claude\/skills\/optimize\/SKILL\.md[\s\S]*Nothing was taken back/)
  assert.ok(r.read('.claude/skills/plan-work/SKILL.md'))
  r.write('.claude/skills/optimize/SKILL.md', own)
  assert.match(r.kit('rollback', '--dry-run').out, /nothing was written/)
  assert.equal(r.kit('rollback').code, 0)
  assert.equal(state(), before)
  assert.equal(r.run('config', '--get', 'core.hooksPath').trim(), '.ai-kit/githooks')
  assert.match(r.kit('rollback').out, /No install or update/)
}))
test('the way back leaves alone what others set, leads nowhere outside, and survives a branch without the update', () => using({ ...APP, 'CLAUDE.md': '# Mine\n' }, (r) => {
  r.run('switch', '-qc', 'kit')
  r.kit('install', '--with', 'git-hooks')
  r.commit('kit')
  r.run('config', 'core.hooksPath', '.husky')
  assert.match(r.kit('rollback').out, /conflict +git config core\.hooksPath/)
  assert.equal(r.run('config', '--get', 'core.hooksPath').trim(), '.husky')
  r.run('config', 'core.hooksPath', '.ai-kit/githooks')
  const outside = join(r.dir, '..', `${basename(r.dir)}-outside.md`)
  try {
    renameSync(join(r.dir, 'CLAUDE.md'), outside); symlinkSync(outside, join(r.dir, 'CLAUDE.md'))
    const text = readFileSync(outside, 'utf8')
    assert.match(r.kit('rollback').out, /CLAUDE\.md +\(leads outside/)
    assert.equal(readFileSync(outside, 'utf8'), text)
  } finally { rmSync(outside, { force: true }) }
  r.run('checkout', '-q', '--', 'CLAUDE.md')
  r.run('switch', '-q', 'main')
  assert.match(r.kit('rollback').out, /Nothing to take back here/)
  r.run('switch', '-q', 'kit')
  assert.match(r.kit('rollback').out, /As before the installation/)
  for (const bad of ['', '{}', '{"files":[{"path":"../x","before":"y"}]}']) { writeFileSync(join(r.dir, '.git/ai-kit-before.json'), bad); assert.match(r.kit('rollback').out, /is damaged/) }
}))
test('taking back the first installation leaves the project as it was', () => using({ ...APP, 'CLAUDE.md': '# Mine\n', '.claude/settings.json': '{"model": "x"}' }, (r) => {
  r.kit('install', ...ALL)
  assert.equal(r.kit('rollback').code, 0)
  assert.equal(r.run('status', '--porcelain'), '')
}))
test('a removal keeps what was learned and says so; on request it goes too', () => using(APP, (r) => {
  r.kit('install', ...ALL)
  save('memory', { records: [] }, r.dir)
  const dir = join(r.dir, '.git/ai-kit-learning')
  assert.match(r.kit('uninstall').out, /still in \.git\/ai-kit-learning/)
  assert.ok(existsSync(dir) && !existsSync(join(r.dir, '.git/ai-kit-before.json')))
  assert.equal(r.kit('uninstall', '--records').code, 0)
  assert.ok(!existsSync(dir), 'also when the kit is gone already')
  save('memory', { records: [] }, r.dir)
  r.kit('install')
  assert.match(r.kit('uninstall', '--dry-run', '--records').out, /delete +\.git\/ai-kit-learning/)
  assert.ok(existsSync(dir))
  assert.equal(r.kit('uninstall', '--records').code, 0)
  assert.ok(!existsSync(dir))
  assert.match(r.kit('install', '--records').out, /unknown option/)
}))
test('a renamed setting is moved with its value and nothing else changes', () => using(APP, (r) => {
  assert.deepEqual(migrate({ a: { b: 1 }, c: 2 }, { 'a.b': 'verify.parallel' }), { next: { c: 2, verify: { parallel: 1 } }, said: ['a.b is now verify.parallel'] })
  assert.equal(migrate({ a: 1, base: 'x' }, { a: 'base' }), null, 'both are set: the owner decides')
  assert.equal(migrate({ c: 1 }, { a: 'base' }), null)
  r.kit('install')
  const own = JSON.parse(r.read('.ai-kit/config.json'))
  writeFileSync(join(r.dir, '.ai-kit/config.json'), JSON.stringify({ ...own, oldName: 3 }, null, 4))
  const components = JSON.parse(r.read('.ai-kit/manifest.json')).components
  const step = (moved) => plan(r.dir, { components, moved }).find((s) => s.path === '.ai-kit/config.json')
  assert.equal(step({}).do, 'conflict')
  const s = step({ oldName: 'verify.parallel' })
  assert.deepEqual([s.do, JSON.parse(s.text).verify, s.why], ['update', { parallel: 3 }, 'oldName is now verify.parallel'])
  assert.match(s.text, /^\{\n {4}"/)
  assert.ok(!('oldName' in JSON.parse(s.text)))
}))
