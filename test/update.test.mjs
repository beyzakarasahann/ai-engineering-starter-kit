// Updates between versions: a copy of the kit plays the older or newer release.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { compare } from '../bin/ai-kit.mjs'
import { KIT, using } from './helpers.mjs'

const APP = { 'a.txt': 'x', 'package.json': { scripts: { test: 'node --test' } } }
/** A copy of this kit with another version and other files. */
const release = (version, change, work) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ai-kit-release-')))
  try {
    for (const part of ['bin', 'template', 'package.json', 'CHANGELOG.md']) cpSync(join(KIT, part), join(dir, part), { recursive: true })
    const edit = (path, f) => writeFileSync(join(dir, path), f(readFileSync(join(dir, path), 'utf8')))
    edit('package.json', (t) => JSON.stringify({ ...JSON.parse(t), version }))
    change(edit, dir)
    return work((r, command, ...args) => r.node(join(dir, 'bin/ai-kit.mjs'), [command, r.dir, ...args]))
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
const addLine = (t) => `${t}// another release\n`
const clean = (r) => r.run('status', '--porcelain', '--untracked-files=all')

test('versions compare by number', () => {
  assert.ok(compare('0.9.0', '0.10.0') < 0)
  assert.ok(compare('1.0.0', '0.10.9') > 0)
  assert.equal(compare('0.2.0', '0.2.0'), 0)
  assert.equal(compare(undefined, '0.2.0'), 0)
})
test('update: new kit files arrive, old ones go, the project keeps its own, and it says what is new', () => using(APP, (r) => {
  release('0.1.0', (edit, dir) => { edit('template/.ai-kit/where.mjs', addLine); writeFileSync(join(dir, 'template/.ai-kit/gone.mjs'), '// old\n') }, (old) => {
    assert.equal(old(r, 'install').code, 0)
    const manifest = JSON.parse(r.read('.ai-kit/manifest.json'))
    assert.equal(manifest.version, '0.1.0')
    delete manifest.offered // as 0.1.0 really wrote it
    r.write('.ai-kit/manifest.json', manifest)
  })
  const own = '{\n  "base": "origin/main",\n  "checks": []\n}\n'
  r.write('.ai-kit/config.json', own)
  r.write('PROGRESS.md', 'my notes\n')
  r.write('.ai-kit/verify.mjs', 'my verify')
  r.commit('kit 0.1.0')
  assert.match(r.kit('status').out, /update available: 0\.1\.0 -> /)
  const dry = r.kit('update', '--dry-run')
  assert.equal(clean(r), '')
  assert.match(dry.out, /delete\s+\.ai-kit\/gone\.mjs/)
  const { code, out } = r.kit('update')
  assert.equal(code, 0, out)
  assert.match(out, /## 0\.2\.0/)
  assert.doesNotMatch(out, /## 0\.1\.0/)
  assert.match(out, /New components[\s\S]*worktree-links[\s\S]*trial/)
  assert.equal(r.read('.ai-kit/gone.mjs'), null)
  assert.doesNotMatch(r.read('.ai-kit/where.mjs'), /another release/)
  assert.equal(r.read('.ai-kit/config.json'), own)
  assert.equal(r.read('PROGRESS.md'), 'my notes\n')
  assert.equal(r.read('.ai-kit/verify.mjs'), 'my verify', 'the kit did not change it, so it is no conflict')
  const again = r.kit('update').out
  assert.match(again, /up to date/)
  assert.doesNotMatch(again, /New components/, 'said once')
}))
test('update: a file both sides changed is a conflict with a diff; once kept, it is one again only after the next change', () => using(APP, (r) => {
  release('0.1.0', (edit) => edit('template/.ai-kit/where.mjs', addLine), (old) => old(r, 'install'))
  const mine = `${r.read('.ai-kit/where.mjs')}// mine\n`
  r.write('.ai-kit/where.mjs', mine)
  r.commit('kit')
  const { code, out } = r.kit('update', '--diff')
  assert.equal(code, 1)
  assert.match(out, /conflict\s+\.ai-kit\/where\.mjs/)
  assert.match(out, /^-\/\/ mine$/m)
  assert.equal(clean(r), '', 'nothing was written')
  assert.equal(r.kit('update', '--skip-conflicts').code, 0)
  assert.equal(r.read('.ai-kit/where.mjs'), mine)
  assert.equal(r.kit('update').code, 0, 'settled for this version')
  release('9.0.0', (edit) => edit('template/.ai-kit/where.mjs', (t) => `${t}// nine\n`), (next) => assert.match(next(r, 'update').out, /conflict\s+\.ai-kit\/where\.mjs/))
  assert.match(r.kit('uninstall').out, /keep\s+\.ai-kit\/where\.mjs/)
  assert.equal(r.read('.ai-kit/where.mjs'), mine)
}))
test('update: an older kit does not replace a newer one unless asked, and needs an installation', () => using(APP, (r) => {
  assert.match(r.kit('update').out, /not installed/)
  release('9.0.0', () => {}, (next) => next(r, 'install'))
  const before = r.read('.ai-kit/manifest.json')
  const { code, out } = r.kit('update')
  assert.equal(code, 2)
  assert.match(out, /9\.0\.0 is installed/)
  assert.equal(r.read('.ai-kit/manifest.json'), before)
  assert.equal(r.kit('update', '--allow-downgrade').code, 0)
  assert.notEqual(JSON.parse(r.read('.ai-kit/manifest.json')).version, '9.0.0')
}))
test('a step that fails puts everything back', { skip: process.getuid?.() === 0 }, () => using({ ...APP, '.claude/note.txt': 'x' }, (r) => {
  mkdirSync(join(r.dir, '.ai-kit/hooks'), { recursive: true, mode: 0o700 })
  chmodSync(join(r.dir, '.claude'), 0o555)
  try {
    const { code, out } = r.kit('install')
    assert.equal(code, 2)
    assert.match(out, /Everything was put back/)
    assert.equal(clean(r), '')
    assert.equal(statSync(join(r.dir, '.ai-kit/hooks')).mode & 0o777, 0o700, 'an empty folder of the project stays')
  } finally { chmodSync(join(r.dir, '.claude'), 0o755) }
}))
test('a removal that fails halfway puts folders back too', { skip: process.getuid?.() === 0 }, () => using(APP, (r) => {
  r.kit('install', '--with', 'ci')
  r.commit('kit')
  chmodSync(r.dir, 0o555)
  try { assert.match(r.kit('uninstall').out, /Everything was put back/) } finally { chmodSync(r.dir, 0o755) }
  assert.equal(clean(r), '')
}))
test('a link to a missing file outside the repository is not written through', () => using(APP, (r) => {
  const outside = mkdtempSync(join(tmpdir(), 'ai-kit-outside-'))
  try {
    symlinkSync(join(outside, 'CLAUDE.md'), join(r.dir, 'CLAUDE.md'))
    const { code, out } = r.kit('install')
    assert.equal(code, 1)
    assert.match(out, /conflict\s+CLAUDE\.md\s+\(leads outside/)
    assert.ok(!existsSync(join(outside, 'CLAUDE.md')))
  } finally { rmSync(outside, { recursive: true }) }
}))
test('a removal that meets a conflict removes nothing and can be finished later', () => using(APP, (r) => {
  r.kit('install')
  const settings = r.read('.claude/settings.json')
  r.write('.claude/settings.json', `// note\n${settings}`)
  assert.equal(r.kit('uninstall').code, 1)
  assert.ok(r.read('.ai-kit/hooks/guard.mjs'))
  r.write('.claude/settings.json', settings)
  assert.equal(r.kit('uninstall').code, 0)
  assert.equal(clean(r), '')
}))
test('a lost record is made again; a damaged one is refused', () => using(APP, (r) => {
  r.kit('install')
  rmSync(join(r.dir, '.ai-kit/manifest.json'))
  assert.equal(r.kit('install').code, 0)
  r.kit('uninstall')
  assert.equal(r.read('.ai-kit/lib.mjs'), null)
  assert.ok(r.read('.claude/agents/auditor.md'), 'it could have been there before the kit')
  r.kit('install')
  r.write('.ai-kit/manifest.json', '{}')
  for (const command of ['status', 'update', 'uninstall']) assert.match(r.kit(command).out, /not the record of an installation/, command)
}))
test('a record broken by a merge is named, not guessed around', () => using(APP, (r) => {
  r.kit('install')
  r.write('.ai-kit/manifest.json', '<<<<<<< HEAD\n{}\n')
  const { code, out } = r.kit('update')
  assert.equal(code, 2)
  assert.match(out, /manifest\.json is not valid JSON/)
}))
test('the package npm builds from this repository holds every file of the template', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ai-kit-pack-'))
  try {
    const [pack] = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json', '--cache', dir], { cwd: KIT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
    const packed = new Set(pack.files.map((f) => f.path))
    const wanted = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'template', 'bin', 'CHANGELOG.md'], { cwd: KIT, encoding: 'utf8' }).trim().split('\n')
    assert.deepEqual(wanted.filter((f) => !packed.has(f)), [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
