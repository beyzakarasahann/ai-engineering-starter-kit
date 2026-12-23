import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { KIT, using } from './helpers.mjs'

const clean = (r) => r.run('status', '--porcelain', '--untracked-files=all')
const MINE = '{"permissions":{"allow":["Bash(ls)"]},"hooks":{"Stop":[{"hooks":[{"type":"command","command":"echo mine"}]}]}}'
const APP = { 'README.md': '# App\n', 'CLAUDE.md': '# App\nOur own rules.\n', '.claude/settings.json': MINE, 'package.json': { scripts: { test: 'node --test', lint: 'eslint .' } } }

test('dry run writes nothing', () => using(APP, (r) => {
  const { code, out } = r.kit('install', '--dry-run')
  assert.equal(code, 0, out)
  assert.match(out, /create\s+\.ai-kit\/lib\.mjs[\s\S]*Dry run/)
  assert.equal(clean(r), '')
}))
test('install keeps existing configuration; a second run changes nothing; uninstall gives everything back', () => using(APP, (r) => {
  assert.equal(r.kit('install').code, 0)
  const settings = JSON.parse(r.read('.claude/settings.json'))
  assert.deepEqual(settings.permissions, { allow: ['Bash(ls)'] })
  assert.equal(settings.hooks.Stop[0].hooks[0].command, 'echo mine')
  assert.deepEqual(Object.keys(settings.hooks).sort(), ['PreToolUse', 'SessionStart', 'Stop', 'SubagentStop'])
  assert.ok(r.read('CLAUDE.md').startsWith('# App\nOur own rules.\n'))
  const config = JSON.parse(r.read('.ai-kit/config.json'))
  assert.deepEqual(config.checks.map((c) => c.run), ['npm run lint', 'npm run test'])
  assert.equal(config.base, 'origin/main')
  const before = clean(r)
  assert.match(r.kit('install').out, /up to date/)
  assert.equal(clean(r), before)
  assert.match(r.kit('status').out, /as installed/)
  assert.equal(r.kit('uninstall').code, 0)
  assert.equal(clean(r), '', 'byte for byte as before')
}))
test('an empty repository gets its files and loses them again', () => using({ 'a.txt': 'x' }, (r) => {
  assert.equal(r.kit('install', '--with', 'ci,git-hooks').code, 0)
  assert.ok(r.read('.github/workflows/ai-kit.yml'))
  assert.equal(r.run('config', '--get', 'core.hooksPath').trim(), '.ai-kit/githooks')
  assert.equal(r.kit('uninstall').code, 0)
  assert.equal(clean(r), '')
  assert.throws(() => r.run('config', '--local', '--get', 'core.hooksPath'))
}))
test('a file in the way stops everything, or is kept on request', () => using({ ...APP, '.claude/agents/auditor.md': 'my auditor' }, (r) => {
  const { code, out } = r.kit('install')
  assert.equal(code, 1)
  assert.match(out, /conflict\s+\.claude\/agents\/auditor\.md/)
  assert.equal(clean(r), '', 'nothing was written')
  assert.equal(r.kit('install', '--skip-conflicts').code, 0)
  assert.equal(r.read('.claude/agents/auditor.md'), 'my auditor')
  assert.equal(r.kit('uninstall').code, 0)
  assert.equal(clean(r), '')
}))
test('settings that are not plain JSON are never rewritten', () => using({ '.claude/settings.json': '{ // a comment\n}' }, (r) => {
  assert.equal(r.kit('install').code, 1)
  const { code, out } = r.kit('install', '--skip-conflicts')
  assert.equal(code, 0)
  assert.match(out, /no hook is active until you add these/)
  assert.equal(r.read('.claude/settings.json'), '{ // a comment\n}')
}))
test('an update replaces kit files, and never a changed one or the configuration', () => using(APP, (r) => {
  r.kit('install')
  const own = { base: 'origin/main', checks: [] }
  r.write('.ai-kit/config.json', own)
  const manifest = JSON.parse(r.read('.ai-kit/manifest.json'))
  r.write('.ai-kit/where.mjs', 'other text')
  assert.match(r.kit('install').out, /keep\s+\.ai-kit\/where\.mjs\s+\(your version/)
  assert.equal(r.read('.ai-kit/where.mjs'), 'other text')
  // The same text, but installed by an older version of the kit.
  manifest.files['.ai-kit/where.mjs'] = createHash('sha256').update('other text').digest('hex')
  r.write('.ai-kit/manifest.json', manifest)
  assert.equal(r.kit('install').code, 0)
  assert.notEqual(r.read('.ai-kit/where.mjs'), 'other text')
  assert.deepEqual(JSON.parse(r.read('.ai-kit/config.json')), own)
  r.write('.ai-kit/verify.mjs', 'my version')
  const { out } = r.kit('uninstall')
  assert.match(out, /keep\s+\.ai-kit\/verify\.mjs/)
  assert.match(out, /keep\s+\.ai-kit\/config\.json/)
  assert.equal(r.read('.ai-kit/verify.mjs'), 'my version')
}))
test('components can be left out and are remembered; no audit is demanded without the auditor', () => using(APP, (r) => {
  r.kit('install', '--without', 'session,claude-md')
  assert.equal(r.read('.claude/agents/auditor.md'), null, 'the auditor needs the session hooks')
  assert.equal(JSON.parse(r.read('.ai-kit/config.json')).audit.required, false)
  assert.equal(r.read('CLAUDE.md'), APP['CLAUDE.md'])
  assert.match(r.kit('install').out, /up to date/)
  assert.equal(r.kit('install', '--without', 'guard').code, 0)
  assert.deepEqual(JSON.parse(r.read('.claude/settings.json')), JSON.parse(MINE))
  assert.equal(r.kit('install', '--without', 'nonsense').code, 2)
}))
test('existing git hooks are not replaced', () => using(APP, (r) => {
  r.run('config', 'core.hooksPath', '.husky')
  assert.match(r.kit('install', '--with', 'git-hooks').out, /conflict\s+git config core\.hooksPath/)
  assert.equal(r.run('config', '--get', 'core.hooksPath').trim(), '.husky')
}))
test('nothing is written through a link that leaves the repository', () => using({ 'a.txt': 'x' }, (r) => {
  const outside = realpathSync(mkdtempSync(join(tmpdir(), 'ai-kit-outside-')))
  try {
    symlinkSync(outside, join(r.dir, '.claude'))
    const { code, out } = r.kit('install')
    assert.equal(code, 1)
    assert.match(out, /leads outside the repository/)
  } finally { rmSync(outside, { recursive: true }) }
}))
test('the kit installs into its own repository only when asked, and works on its source without touching it', () => using({ 'a.txt': 'x' }, (r) => {
  for (const p of ['bin', 'template', 'package.json', 'CHANGELOG.md']) cpSync(join(KIT, p), join(r.dir, p), { recursive: true })
  r.merged()
  const own = (...args) => r.node('bin/ai-kit.mjs', args)
  const refused = own('install', '.')
  assert.equal(refused.code, 2)
  assert.match(refused.out, /starter kit itself[\s\S]*--self/)
  assert.equal(own('install', '.', '--self').code, 0)
  assert.equal(r.run('status', '--porcelain', '--', 'template', 'bin'), '')
  assert.ok(r.read('.ai-kit/lib.mjs'))
  assert.equal(own('uninstall', '.', '--self').code, 0)
  assert.equal(r.run('status', '--porcelain'), '', 'nothing is left')
}))
test('work on the kit with the kit can begin: its own copy is no repeated text, what somebody copies still is', () => using({ 'README.md': '# x\n' }, (r) => {
  for (const p of ['bin', 'template', 'package.json', 'CHANGELOG.md', 'ROADMAP.md']) cpSync(join(KIT, p), join(r.dir, p), { recursive: true })
  r.merged()
  r.run('checkout', '-q', '-b', 'self/first')
  assert.equal(r.node('bin/ai-kit.mjs', ['install', '.', '--self']).code, 0)
  const said = () => r.node('.ai-kit/docs.mjs').out
  assert.doesNotMatch(said(), /WRONG/)
  // Committed or not, the same answer.
  r.commit('the kit works here')
  assert.doesNotMatch(said(), /WRONG/)
  // A branch is no missing file, a name that is neither still is one.
  r.write('self/plan.md', 'The run works on `self/first`.\n')
  assert.doesNotMatch(said(), /WRONG/)
  r.write('self/plan.md', 'The run works on `self/second`.\n')
  assert.match(said(), /self\/second does not exist/)
  r.write('self/plan.md', 'See [the plan](first).\n')
  assert.match(said(), /self\/first does not exist/)
  r.write('self/plan.md', 'x\n')
  // Somebody's own copy is refused: in a new document, beside the block of the kit, and in a file of the kit that was edited.
  const readme = r.read('template/.ai-kit/README.md')
  const long = readme.split('\n').find((l) => l.length > 200)
  // Work on the source, after which the copy is older than it.
  r.write('template/.ai-kit/README.md', readme.replace(long, `${long} And more.`))
  assert.doesNotMatch(said(), /WRONG/)
  r.write('template/.ai-kit/README.md', readme)
  r.write('GUIDE.md', `${long}\n`)
  assert.match(said(), /WRONG +GUIDE\.md: repeats a passage/)
  r.run('clean', '-fdq', 'GUIDE.md')
  const claude = r.read('CLAUDE.md')
  r.write('CLAUDE.md', `${claude}\n${long}\n`)
  assert.match(said(), /WRONG +CLAUDE\.md: repeats a passage/)
  r.write('CLAUDE.md', claude)
  r.write('.claude/skills/remember/SKILL.md', `${r.read('.claude/skills/remember/SKILL.md')}\n${long}\n`)
  assert.match(said(), /WRONG +\.claude\/skills\/remember\/SKILL\.md: repeats a passage/)
}))
test('in a project: what the kit wrote is no source to copy from, and its markers hide nothing', () => using({ 'README.md': '# x\n' }, (r) => {
  assert.equal(r.kit('install').code, 0)
  r.merged()
  r.run('checkout', '-q', '-b', 'docs/guide')
  const said = () => r.node('.ai-kit/docs.mjs').out
  const claude = r.read('CLAUDE.md')
  const block = claude.slice(claude.indexOf('ai-kit:start'))
  r.write('GUIDE.md', `${r.read('.ai-kit/README.md').split('\n').find((l) => l.length > 200)}\n`)
  assert.match(said(), /WRONG +GUIDE\.md: repeats a passage/, 'copied from a file of the kit')
  r.write('GUIDE.md', `${block.split('\n').find((l) => l.length > 130)}\n`)
  assert.match(said(), /WRONG +GUIDE\.md: repeats a passage/, 'copied from the block of the kit')
  const mine = `${'The project says something long about itself here, and it goes on. '.repeat(3)}End.`
  r.write('GUIDE.md', `${mine}\n`)
  assert.doesNotMatch(said(), /WRONG/)
  r.write('CLAUDE.md', claude.replace('<!-- ai-kit:end -->', `${mine}\n<!-- ai-kit:end -->`))
  assert.match(said(), /WRONG +CLAUDE\.md: repeats a passage/, 'an own sentence between the markers')
}))
test('only the top folder of a git repository is accepted', () => using({ 'a/b.txt': 'x' }, (r) => {
  const plain = mkdtempSync(join(tmpdir(), 'ai-kit-plain-'))
  const cli = join(KIT, 'bin/ai-kit.mjs')
  try {
    assert.match(r.node(cli, ['install', join(r.dir, 'a')]).out, /use its top folder/)
    assert.match(r.node(cli, ['install', plain]).out, /not a git repository/)
    assert.match(r.node(cli, ['install', KIT]).out, /not a git repository|starter kit itself/)
  } finally { rmSync(plain, { recursive: true }) }
}))
