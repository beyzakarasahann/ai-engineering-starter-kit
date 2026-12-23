#!/usr/bin/env node
// Installs, updates and removes the kit in another repository. Plans everything first; with a
// conflict or --dry-run nothing is written.
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, rmdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { merge, DEFAULTS } from '../template/.ai-kit/lib.mjs'

const KIT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATE = join(KIT, 'template')
const VERSION = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version
const MANIFEST = '.ai-kit/manifest.json'
const SETTINGS = '.claude/settings.json'
const START = '<!-- ai-kit:start (managed by the starter kit; edit outside these markers) -->'
const END = '<!-- ai-kit:end -->'

/** Settings that got another name: {'old.name': 'new.name'}. An update moves the value along; nothing else in the configuration is touched. */
const MOVED = {}

const COMPONENTS = {
  guard: 'hook that refuses or asks about dangerous commands, and merges without checks',
  session: 'hooks for the start summary, unverified work and audit verdicts',
  auditor: 'independent review agent; needs session',
  skills: 'finish-batch and investigate',
  rules: 'path-scoped rule for the kit itself',
  'claude-md': 'working method, as a marked block in CLAUDE.md',
  progress: 'PROGRESS.md, if there is none',
  ci: 'GitHub workflow with the integrity and documentation gates (off unless asked for)',
  'worktree-links': 'worktrees share the folders of proofLinks, such as node_modules (off unless asked for)',
  trial: 'not proven yet: model choice, parallel-work skill, instructions for compaction (off unless asked for)',
  dashboard: 'the skill /dashboard: a local page that shows sessions, tasks, skills, memory and experiments of this project',
  intelligence: 'new, not proven yet: hard questions, improvement loops, discovery, planning, work shared between agents and bounded autonomous work (off unless asked for)',
  'git-hooks': 'pre-commit and pre-push for everyone in this clone (off unless asked for)',
}
const OPTIONAL = ['ci', 'git-hooks', 'worktree-links', 'trial', 'intelligence']
const FILES = [
  ['dashboard', /^\.ai-kit\/(dashboard|overview)|^\.claude\/skills\/dashboard\//], [null, /^\.ai-kit\//], ['intelligence', /^\.claude\/(agents\/advisor|skills\/(hard-question|optimize|improve-codebase|plan-work|improve|remember|weigh-options|evolve-skills|design-interface)\/)/], ['auditor', /^\.claude\/agents\//], ['trial', /^\.claude\/skills\/parallel-work\//], ['skills', /^\.claude\/skills\//], ['rules', /^\.claude\/rules\//], ['ci', /^\.github\//],
]
const NODE = (script, ...args) => ({ type: 'command', command: 'node', args: [`\${CLAUDE_PROJECT_DIR}/.ai-kit/hooks/${script}`, ...args] })
const HOOKS = {
  guard: [
    ['PreToolUse', { matcher: 'Bash|Monitor|Edit|Write|NotebookEdit', hooks: [{ ...NODE('guard.mjs'), timeout: 120, onFailure: 'block' }] }],
    ['PreToolUse', { matcher: 'Agent|Task', hooks: [{ ...NODE('guard.mjs'), timeout: 20 }] }],
    ['PreToolUse', { matcher: 'Read|Grep|Glob', hooks: [{ ...NODE('guard.mjs'), timeout: 10 }] }],
  ],
  session: [
    ['SessionStart', { hooks: [{ ...NODE('session.mjs', 'start'), timeout: 20 }] }],
    ['Stop', { hooks: [{ ...NODE('session.mjs', 'stop'), timeout: 20 }] }],
  ],
  trial: [['PreCompact', { hooks: [{ ...NODE('session.mjs', 'compact'), timeout: 10 }] }]],
  auditor: [['SubagentStop', { matcher: 'auditor', hooks: [{ ...NODE('session.mjs', 'audit'), timeout: 20 }] }]],
}

const sha = (text) => createHash('sha256').update(text).digest('hex')
const json = (value, indent = 2) => JSON.stringify(value, null, indent) + '\n'
const git = (root, ...args) => { try { return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { return '' } }
const read = (root, path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null)
const list = (dir, at = '') => readdirSync(join(dir, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? list(dir, join(at, e.name)) : [join(at, e.name).split(sep).join('/')]))

/** The files this selection of components brings, as {path: content}. */
function payload(on) {
  const out = {}
  for (const path of list(TEMPLATE)) {
    const owner = FILES.find(([, re]) => re.test(path))
    if (owner && (!owner[0] || on.includes(owner[0]))) out[path] = readFileSync(join(TEMPLATE, path), 'utf8')
  }
  return out
}

/** A first configuration from what the project obviously uses. The project owns it afterwards. */
export function detect(root, on) {
  const out = { checks: [], changedTests: [] }
  const remote = git(root, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD')
  const known = ['origin/main', 'origin/master', 'main', 'master'].find((ref) => git(root, 'rev-parse', '--verify', '--quiet', ref))
  out.base = remote || known || (git(root, 'remote') ? 'origin/main' : git(root, 'branch', '--show-current') || 'main')
  const name = out.base.replace(/^origin\//, '')
  if (!['main', 'master'].includes(name)) out.guard = { mainBranches: [name, 'main', 'master'] }
  const links = []
  let pkg = null
  try { pkg = JSON.parse(read(root, 'package.json') ?? 'null') } catch { /* left to the project */ }
  if (pkg) {
    const pm = read(root, 'pnpm-lock.yaml') !== null ? 'pnpm' : read(root, 'yarn.lock') !== null ? 'yarn' : read(root, 'bun.lock') !== null ? 'bun' : 'npm'
    const when = ['**/*.{js,jsx,ts,tsx,mjs,cjs,mts,cts,vue,svelte,css,html,json}']
    for (const script of ['typecheck', 'lint', 'test', 'build']) {
      const command = pkg.scripts?.[script]
      if (command && !/no test specified/.test(command)) out.checks.push({ name: script, run: `${pm} run ${script}`, when, ...(script === 'typecheck' ? { quick: true } : {}) })
    }
    const deps = { ...pkg.dependencies, ...pkg.devDependencies }
    const match = ['**/*.{test,spec}.{js,jsx,ts,tsx,mjs,cjs}']
    if (deps.vitest) out.changedTests.push({ match, run: 'npx --no-install vitest run {files}' })
    else if (deps.jest) out.changedTests.push({ match, run: 'npx --no-install jest {files}' })
    else if (/\bnode\b.*--test/.test(pkg.scripts?.test ?? '')) out.changedTests.push({ match, run: 'node --test {files}' })
    links.push('node_modules')
  }
  const python = ['pyproject.toml', 'setup.cfg', 'pytest.ini', 'requirements.txt', 'requirements-dev.txt'].map((f) => read(root, f) ?? '').join('\n')
  const bin = existsSync(join(root, '.venv/bin/python')) ? '.venv/bin/python' : 'python3'
  if (/\bruff\b/.test(python)) out.checks.push({ name: 'ruff', run: `${bin} -m ruff check .`, when: ['**/*.py'], quick: true })
  if (/\bpytest\b/.test(python)) {
    out.checks.push({ name: 'pytest', run: `${bin} -m pytest -q`, when: ['**/*.py', '**/{pyproject.toml,requirements*.txt}'] })
    out.changedTests.push({ match: ['**/test_*.py', '**/*_test.py'], run: `${bin} -m pytest -q {files}` })
    if (bin !== 'python3') links.push('.venv')
  }
  if (read(root, 'go.mod') !== null) out.checks.push({ name: 'go vet', run: 'go vet ./...', when: ['**/*.go', 'go.mod'], quick: true }, { name: 'go test', run: 'go test ./...', when: ['**/*.go', 'go.mod'] })
  if (read(root, 'Cargo.toml') !== null) out.checks.push({ name: 'cargo check', run: 'cargo check', when: ['**/*.rs', '**/Cargo.toml'], quick: true }, { name: 'cargo test', run: 'cargo test', when: ['**/*.rs', '**/Cargo.toml'] })
  if (links.length) out.proofLinks = links
  if (!on.includes('auditor')) out.audit = { required: false }
  const always = withBlock(read(root, 'CLAUDE.md') ?? '', on).length
  if (always > DEFAULTS.docs.alwaysLoadedLimit) out.docs = { alwaysLoadedLimit: Math.ceil(always / 500) * 500 }
  return { $help: 'Every setting is explained in .ai-kit/README.md. Lists here replace the default lists.', ...out }
}

/** The configuration with renamed settings under their new name: {next, said}, or null when there is nothing to move. */
export function migrate(own, moved = MOVED) {
  const next = structuredClone(own)
  const said = []
  for (const [from, to] of Object.entries(moved)) {
    const [a, b] = [from.split('.'), to.split('.')]
    const holder = (parts, make) => parts.slice(0, -1).reduce((o, k) => (o && typeof o === 'object' ? (make ? (o[k] ??= {}) : o[k]) : undefined), next)
    const old = holder(a)
    if (!old || typeof old !== 'object' || !(a.at(-1) in old)) continue
    const there = holder(b)
    // Both are set: which one is meant, only the owner knows.
    if (there && b.at(-1) in there) continue
    const value = old[a.at(-1)]
    delete old[a.at(-1)]
    holder(b, true)[b.at(-1)] = value
    if (a.length > 1 && !Object.keys(old).length && !(b[0] === a[0] && b.length === a.length)) delete next[a[0]]
    said.push(`${from} is now ${to}`)
  }
  return said.length ? { next, said } : null
}

function withoutBlock(text) {
  const from = text.indexOf(START)
  const to = text.indexOf(END)
  if (from < 0 || to < from) return text
  const before = text.slice(0, from).replace(/\n\n$/, '\n')
  return before + text.slice(to + END.length).replace(/^\n/, '')
}
function withBlock(text, on) {
  if (!on.includes('claude-md')) return withoutBlock(text)
  const parts = ['claude-md.md', ...(on.includes('intelligence') ? ['claude-md-intelligence.md'] : []), ...(on.includes('trial') ? ['claude-md-trial.md'] : [])].map((f) => readFileSync(join(TEMPLATE, f), 'utf8'))
  const block = `${START}\n${parts.join('\n')}${END}\n`
  const from = text.indexOf(START)
  const to = text.indexOf(END)
  if (from >= 0 && to > from) return text.slice(0, from) + block + text.slice(to + END.length).replace(/^\n/, '')
  return text ? `${text}${text.endsWith('\n') ? '' : '\n'}\n${block}` : block
}
const ours = (hook) => [hook.command, ...(hook.args ?? [])].some((a) => String(a).includes('/.ai-kit/hooks/'))
/** The settings with our hooks exactly once; everything else stays as it is. */
export function withHooks(settings, on) {
  const hooks = {}
  for (const [event, entries] of Object.entries(settings.hooks ?? {})) {
    // An entry that held only our hooks goes; one that was already empty is not ours to judge.
    const left = entries.map((e) => (e.hooks?.some(ours) ? { ...e, hooks: e.hooks.filter((h) => !ours(h)) } : e)).filter((e, i) => e.hooks?.length || !entries[i].hooks?.some(ours))
    if (left.length || !entries.length) hooks[event] = left
  }
  for (const name of on) for (const [event, entry] of HOOKS[name] ?? []) (hooks[event] ??= []).push(entry)
  const out = { ...settings, hooks }
  if (!Object.keys(hooks).length && !(settings.hooks && !Object.keys(settings.hooks).length)) delete out.hooks
  return out
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** Adds the shared folders only where the project has no such setting, and takes back only its own value. */
function withLinks(settings, on, created, folders) {
  const now = settings.worktree?.symlinkDirectories
  const mine = created.links && same(now, created.links)
  if (on.includes('worktree-links')) {
    if (now !== undefined || !folders.length) return settings
    created.links = folders
    return { ...settings, worktree: { ...settings.worktree, symlinkDirectories: folders } }
  }
  delete created.links
  if (!mine) return settings
  const { symlinkDirectories, ...others } = settings.worktree
  const { worktree, ...rest } = settings
  return Object.keys(others).length ? { ...rest, worktree: others } : rest
}
const indentOf = (text) => text?.match(/^\{\r?\n([ \t]+)/)?.[1] ?? 2

/** True when writing there would end outside of the repository. */
function leadsOut(root, path) {
  const real = realpathSync(root)
  let at = join(root, path)
  while (!lstatSync(at, { throwIfNoEntry: false })) at = dirname(at)
  let there
  // A link to nothing would be followed when the file is written.
  try { there = realpathSync(at) } catch { return true }
  return there !== real && !there.startsWith(real + sep)
}

/** @returns steps: {do: create|update|delete|conflict|keep|run, path, text?, why?} - nothing is written here. */
export function plan(root, { components, remove = false, moved = MOVED } = {}) {
  const manifest = JSON.parse(read(root, MANIFEST) ?? 'null')
  const on = remove ? [] : components
  const steps = []
  const step = (kind, path, extra = {}) => steps.push({ do: kind, path, ...extra })
  const outside = (path) => leadsOut(root, path)
  const put = (path, text, why) => {
    const now = read(root, path)
    if (outside(path)) step('conflict', path, { why: 'leads outside the repository through a link' })
    else if (now === text) return
    else step(now === null ? 'create' : 'update', path, { text, why })
  }

  const wanted = remove ? {} : payload(on)
  const files = {}
  // The kit's own folder without its record: the record was lost. Elsewhere an identical file may be the project's.
  const lost = !manifest && wanted['.ai-kit/lib.mjs'] !== undefined && read(root, '.ai-kit/lib.mjs') === wanted['.ai-kit/lib.mjs']
  for (const [path, text] of Object.entries(wanted)) {
    const now = read(root, path)
    const known = manifest?.files[path]
    // Theirs is changed and ours is not: there is nothing to merge, so it must not stop an update.
    if (now !== null && now !== text && known === sha(text)) { step('keep', path, { why: 'your version; the kit has not changed this file since' }); files[path] = known; continue }
    if (now !== null && now !== text && sha(now) !== known) { step('conflict', path, { why: known ? 'changed here, and the kit has a new version' : 'exists and is not from the kit', theirs: text }); files[path] = sha(text); continue }
    // An identical file that was there before us stays theirs.
    if (now === text && !known && !(lost && path.startsWith('.ai-kit/'))) { step('keep', path, { why: 'already there, identical' }); continue }
    files[path] = sha(text)
    put(path, text)
  }
  for (const [path, known] of Object.entries(manifest?.files ?? {})) {
    if (path in wanted || read(root, path) === null) continue
    if (outside(path)) step('keep', path, { why: 'leads outside the repository' })
    else if (sha(read(root, path)) === known) step('delete', path)
    else step('keep', path, { why: 'changed here since it was installed; delete it yourself if it is not needed' })
  }

  const created = { ...manifest?.created }
  const settings = read(root, SETTINGS)
  let parsed = {}
  try { parsed = JSON.parse(settings ?? '{}') } catch { parsed = null }
  const wellFormed = parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.values(parsed.hooks ?? {}).every(Array.isArray)
  const wantsHooks = on.some((c) => HOOKS[c]) || on.includes('worktree-links')
  if (!wellFormed) { if (wantsHooks || /\.ai-kit\/hooks\//.test(settings)) step('conflict', SETTINGS, { why: 'is not plain JSON in the expected form, so the hooks cannot be changed safely' }) }
  else {
    let folders = []
    if (on.includes('worktree-links')) {
      let own = null
      try { own = JSON.parse(read(root, '.ai-kit/config.json') ?? 'null') } catch { /* named as a conflict below */ }
      folders = (own ?? detect(root, on)).proofLinks ?? DEFAULTS.proofLinks
    }
    const next = withLinks(withHooks(parsed, on), on, created, folders)
    if (remove && created.settings && settings !== null && !Object.keys(next).length) step('delete', SETTINGS)
    else if (json(next) !== json(parsed)) put(SETTINGS, remove && created.settingsText && json(JSON.parse(created.settingsText)) === json(next) ? created.settingsText : json(next, indentOf(settings)), settings === null ? undefined : 'only what the kit added changes; existing settings stay')
    if (settings === null && wantsHooks) created.settings = true
    // Kept to give back the owner's own formatting when the kit leaves.
    if (settings !== null && !manifest && json(next) !== json(parsed)) created.settingsText = settings
  }

  const claude = read(root, 'CLAUDE.md')
  const block = claude ?? ''
  if (block.includes(START) !== block.includes(END)) step('conflict', 'CLAUDE.md', { why: 'has only one of the two ai-kit markers' })
  else if (on.includes('claude-md') || block.includes(START)) {
    const next = withBlock(block, on)
    if (!next.trim() && created.claudeMd) step('delete', 'CLAUDE.md')
    else if (next !== claude) put('CLAUDE.md', next, claude === null ? undefined : 'only the marked block changes')
    if (claude === null) created.claudeMd = true
  }

  // These belong to the project from the first day: written once, removed only while untouched.
  const own = { '.ai-kit/config.json': () => json(detect(root, on)), 'PROGRESS.md': () => readFileSync(join(TEMPLATE, 'progress.md'), 'utf8') }
  created.own ??= {}
  for (const [path, text] of Object.entries(own)) {
    const now = read(root, path)
    if (!remove) {
      if (now !== null || (path === 'PROGRESS.md' && !on.includes('progress'))) continue
      const first = text()
      created.own = { ...created.own, [path]: sha(first) }
      put(path, first, path.endsWith('config.json') ? 'a first version for this project; check the commands in it' : undefined)
    } else if (now !== null && created.own[path]) {
      if (sha(now) === created.own[path]) step('delete', path)
      else step('keep', path, { why: 'has your own content' })
    }
  }
  if (!remove && read(root, '.ai-kit/config.json') !== null) try {
    const text = read(root, '.ai-kit/config.json')
    const change = migrate(JSON.parse(text), moved)
    if (change) {
      const next = json(change.next, indentOf(text))
      if (created.own['.ai-kit/config.json'] === sha(text)) created.own = { ...created.own, '.ai-kit/config.json': sha(next) }
      put('.ai-kit/config.json', next, change.said.join('; '))
    } else merge(DEFAULTS, JSON.parse(text))
  } catch (error) { step('conflict', '.ai-kit/config.json', { why: error.message }) }

  const hooksPath = git(root, 'config', '--local', '--get', 'core.hooksPath')
  const mine = '.ai-kit/githooks'
  if (on.includes('git-hooks') && hooksPath !== mine) {
    const dir = resolve(root, git(root, 'rev-parse', '--git-common-dir'), 'hooks')
    const active = existsSync(dir) ? readdirSync(dir).filter((f) => !f.endsWith('.sample')) : []
    if (hooksPath || active.length) step('conflict', 'git config core.hooksPath', { why: `this clone already has git hooks (${hooksPath || active.join(', ')}); call .ai-kit/githooks/* from them and leave out git-hooks` })
    else step('run', `git config core.hooksPath ${mine}`, { args: ['config', 'core.hooksPath', mine] })
  }
  if (!on.includes('git-hooks') && hooksPath === mine) step('run', 'git config --unset core.hooksPath', { args: ['config', '--unset', 'core.hooksPath'] })

  if (remove) { if (manifest) step('delete', MANIFEST) } else {
    for (const s of steps) if (s.do === 'conflict' && created.own[s.path] && read(root, s.path) === null) delete created.own[s.path]
    // As in the files: what the block looked like when it was written, so that docs.mjs knows whether it still does.
    const text = on.includes('claude-md') ? withBlock(claude ?? '', on) : ''
    const from = text.indexOf(START)
    put(MANIFEST, json({ kit: 'ai-engineering-starter-kit', version: VERSION, components: on, offered: Object.keys(COMPONENTS), files, ...(from >= 0 ? { block: sha(text.slice(from, text.indexOf(END) + END.length)) } : {}), created }))
  }
  return steps
}

/** All of it or nothing: when a step fails, the files written so far get their old content back. */
export function apply(root, steps) {
  const undo = []
  try { write(root, steps, undo) } catch (error) {
    const left = []
    for (const back of undo.reverse()) try { back() } catch (e) { left.push(e.message) }
    throw new Error(`${error.message}\n${left.length ? `Not everything could be put back: ${left.join('; ')}` : 'Everything was put back as it was.'}`)
  }
}
/** Removes folders that are now empty, up to `last`. `gone` gets what is needed to make them again, outermost first. */
function removeEmpty(dir, last, gone = []) {
  for (; dir !== last && existsSync(dir) && !readdirSync(dir).length; dir = dirname(dir)) { gone.unshift({ dir, mode: statSync(dir).mode }); rmdirSync(dir) }
}
function write(root, steps, undo) {
  for (const s of steps) {
    const path = join(root, s.path)
    let made
    const gone = []
    if (['create', 'update', 'delete'].includes(s.do)) {
      const before = existsSync(path) ? { bytes: readFileSync(path), mode: statSync(path).mode } : null
      undo.push(() => {
        if (!before) { rmSync(path, { force: true }); if (made) removeEmpty(dirname(path), dirname(made)); return }
        for (const { dir, mode } of gone) { mkdirSync(dir, { recursive: true }); chmodSync(dir, mode) }
        writeFileSync(path, before.bytes)
        chmodSync(path, before.mode)
      })
    }
    if (s.do === 'create' || s.do === 'update') {
      made = mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, s.text)
      if (s.path.startsWith('.ai-kit/githooks/')) chmodSync(path, 0o755)
    }
    if (s.do === 'delete') {
      rmSync(path)
      // Folders that are now empty, never the repository itself.
      removeEmpty(dirname(path), root, gone)
    }
    if (s.do === 'run') {
      const before = git(root, 'config', '--local', '--get', 'core.hooksPath')
      undo.push(() => { git(root, 'config', ...(before ? ['core.hooksPath', before] : ['--unset', 'core.hooksPath'])) })
      execFileSync('git', s.args, { cwd: root })
    }
  }
}

const commonDir = (root) => resolve(root, git(root, 'rev-parse', '--git-common-dir'))
const BEFORE = (root) => join(commonDir(root), 'ai-kit-before.json')
/** What the files were before these steps, so that one update can be taken back. In .git: it is nobody else's business. */
function remember(root, steps, from) {
  const files = steps.filter((s) => ['create', 'update', 'delete'].includes(s.do)).map((s) => ({ path: s.path, before: read(root, s.path), after: s.do === 'delete' ? null : sha(s.text) }))
  const run = steps.find((s) => s.do === 'run')
  const hooks = run ? { before: git(root, 'config', '--local', '--get', 'core.hooksPath'), after: run.args[0] === 'config' && run.args[1] !== '--unset' ? run.args[2] : '' } : null
  return { from: from ?? null, to: VERSION, at: new Date().toISOString(), files, hooks }
}
/** The way back as steps. A file that was changed since is a conflict: then nothing is taken back. */
export function backward(root, b) {
  const steps = b.files.flatMap(({ path, before, after }) => {
    if (leadsOut(root, path)) return [{ do: 'conflict', path, why: 'leads outside the repository through a link' }]
    const now = read(root, path)
    if (now === before) return []
    if ((now === null ? null : sha(now)) !== after) return [{ do: 'conflict', path, why: 'was changed since' }]
    if (before === null) return [{ do: 'delete', path }]
    return [{ do: now === null ? 'create' : 'update', path, text: before }]
  })
  // Another branch, without the update: its hooks belong to the branch that has it.
  if (!steps.length && b.files.length) return []
  const hooks = b.hooks && git(root, 'config', '--local', '--get', 'core.hooksPath')
  if (b.hooks && hooks !== b.hooks.before) steps.push(hooks !== b.hooks.after ? { do: 'conflict', path: 'git config core.hooksPath', why: 'was changed since' } : { do: 'run', path: 'git config core.hooksPath', args: b.hooks.before ? ['config', 'core.hooksPath', b.hooks.before] : ['config', '--unset', 'core.hooksPath'] })
  return steps
}

/** <0 when a is older. A version that is not three numbers counts as equal, so it never blocks. */
export function compare(a, b) {
  const [x, y] = [a, b].map((v) => /^(\d+)\.(\d+)\.(\d+)/.exec(v ?? '')?.slice(1).map(Number))
  if (!x || !y) return 0
  const at = x.findIndex((n, i) => n !== y[i])
  return at < 0 ? 0 : x[at] - y[at]
}
/** What an owner should know before an update: release notes since their version, and components they never saw. */
function news(manifest, components) {
  const notes = compare(manifest.version, VERSION) < 0
    ? readFileSync(join(KIT, 'CHANGELOG.md'), 'utf8').split(/^(?=## )/m).filter((part) => { const v = /^## (\d+\.\d+\.\d+)/.exec(part)?.[1]; return v && compare(v, manifest.version) > 0 && compare(v, VERSION) <= 0 }).join('').trim() : ''
  // Installations before 0.2 did not record what they were offered.
  const offered = manifest.offered ?? ['guard', 'session', 'auditor', 'skills', 'rules', 'claude-md', 'progress', 'ci', 'git-hooks']
  const unseen = Object.keys(COMPONENTS).filter((c) => !offered.includes(c) && !components.includes(c))
  return [notes && `Update ${manifest.version} -> ${VERSION}\n\n${notes}`, unseen.length && `New components, not installed unless you add --with:\n${unseen.map((c) => `  ${c}: ${COMPONENTS[c]}`).join('\n')}`].filter(Boolean).join('\n\n')
}
function difference(root, { path, theirs }) {
  const r = spawnSync('git', ['diff', '--no-index', '--no-color', '--no-ext-diff', '--', path, '-'], { cwd: root, input: theirs, encoding: 'utf8' })
  return `${path}: - yours, + the kit's\n${r.stdout.split('\n').slice(4).join('\n').trimEnd() || r.stderr.trim()}`
}

const USAGE = `ai-kit ${VERSION}
  node bin/ai-kit.mjs install   <repository> [--dry-run] [--diff] [--without a,b] [--with a,b] [--skip-conflicts]
  node bin/ai-kit.mjs update    <repository> [the same options]
  node bin/ai-kit.mjs rollback  <repository> [--dry-run]      takes the last install or update back
  node bin/ai-kit.mjs uninstall <repository> [--dry-run] [--records]
  node bin/ai-kit.mjs status    <repository>

update is install for a repository that already has the kit. Both remember the components of the last time.
--diff shows, for each conflict, what separates your file from the kit's.
--skip-conflicts keeps every file that is in the way and installs the rest. A file you kept is a conflict
again only when the kit's version of it changes.
--records removes also what was learned and planned there (.git/ai-kit-learning). It cannot be brought back.
--allow-downgrade installs an older version over a newer one.
--self allows the kit's own repository: the installed copy works, template/ is what is worked on, and a change
there takes effect only with the next update --self.

Components:
${Object.entries(COMPONENTS).map(([name, what]) => `  ${name.padEnd(10)} ${what}`).join('\n')}`

export function selection(previous, { without = [], including = [] }) {
  const unknown = [...without, ...including].filter((c) => !(c in COMPONENTS))
  if (unknown.length) throw new Error(`unknown component: ${unknown.join(', ')} (known: ${Object.keys(COMPONENTS).join(', ')})`)
  const start = previous ?? Object.keys(COMPONENTS).filter((c) => !OPTIONAL.includes(c))
  const on = Object.keys(COMPONENTS).filter((c) => (start.includes(c) || including.includes(c)) && !without.includes(c))
  // Without the session hooks nobody files the verdict, so a required audit could never pass.
  return on.includes('session') ? on : on.filter((c) => c !== 'auditor')
}

function main(argv) {
  const [command, target, ...rest] = argv
  const options = { without: [], including: [], dry: false, skip: false, diff: false, down: false, records: false }
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--dry-run') options.dry = true
    else if (rest[i] === '--skip-conflicts') options.skip = true
    else if (rest[i] === '--diff') options.diff = true
    else if (rest[i] === '--records' && command === 'uninstall') options.records = true
    else if (rest[i] === '--allow-downgrade') options.down = true
    else if (rest[i] === '--self') options.self = true
    else if (['--without', '--with'].includes(rest[i]) && rest[i + 1]) options[rest[i] === '--with' ? 'including' : 'without'].push(...rest[++i].split(',').filter(Boolean))
    else throw new Error(`unknown option: ${rest[i]}\n\n${USAGE}`)
  }
  if (!['install', 'update', 'rollback', 'uninstall', 'status'].includes(command) || !target || target.startsWith('-')) { console.log(USAGE); return command && command !== '--help' ? 2 : 0 }
  const root = resolve(target)
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`${root} is not a folder`)
  const top = git(root, 'rev-parse', '--show-toplevel')
  if (!top) throw new Error(`${root} is not a git repository; run "git init" there first`)
  if (realpathSync(top) !== realpathSync(root)) throw new Error(`${root} is inside a repository; use its top folder: ${top}`)
  if (realpathSync(root) === realpathSync(KIT) && !options.self) throw new Error('This is the starter kit itself. Name the repository to install into, or add --self to work on the kit with the kit.')
  let manifest
  // A merge can leave conflict markers in it; guessing would lose track of what is whose.
  try { manifest = JSON.parse(read(root, MANIFEST) ?? 'null') } catch { throw new Error(`${MANIFEST} is not valid JSON. Restore it from git (either side of a merge will do), then run this again.`) }
  if (manifest !== null && !(manifest.files && typeof manifest.files === 'object' && Array.isArray(manifest.components))) throw new Error(`${MANIFEST} is not the record of an installation. Restore it from git, or delete it and install again.`)

  if (command === 'status') {
    if (!manifest) { console.log('not installed'); return 1 }
    const changed = Object.entries(manifest.files).filter(([p, id]) => read(root, p) === null || sha(read(root, p)) !== id).map(([p]) => p)
    console.log(`ai-kit ${manifest.version} (this copy of the kit: ${VERSION})\ncomponents: ${manifest.components.join(', ')}\n${changed.length ? `changed or missing: ${changed.join(', ')}` : 'all kit files are as installed'}`)
    const order = compare(manifest.version, VERSION)
    if (order) console.log(order < 0 ? `update available: ${manifest.version} -> ${VERSION}` : 'this copy of the kit is older than the installed one')
    const off = Object.keys(COMPONENTS).filter((c) => !manifest.components.includes(c))
    if (off.length) console.log(`not installed: ${off.join(', ')}`)
    return 0
  }
  if (command === 'rollback') {
    if (!existsSync(BEFORE(root))) throw new Error('No install or update of this clone is recorded that could be taken back. Its commit can: git revert.')
    let b = null
    try { b = JSON.parse(readFileSync(BEFORE(root), 'utf8')) } catch { /* said below */ }
    if (!Array.isArray(b?.files) || !b.files.every((f) => typeof f?.path === 'string' && !f.path.split('/').includes('..') && (f.before === null || typeof f.before === 'string'))) throw new Error('The record of the last update (.git/ai-kit-before.json) is damaged, so it cannot be taken back with this. Its commit can: git revert.')
    const steps = backward(root, b)
    for (const s of steps) console.log(`${s.do.padEnd(8)}  ${s.path}${s.why ? `  (${s.why})` : ''}`)
    if (steps.some((s) => s.do === 'conflict')) { console.error('\nNothing was taken back. Commit or undo your changes to these files first; the commit of the update can be reverted with git.'); return 1 }
    if (!steps.length) { console.log('Nothing to take back here: the files are as they were before. The record stays, for the branch or worktree that has the update.'); return 0 }
    if (options.dry) { console.log('\nDry run: nothing was written.'); return 0 }
    apply(root, steps)
    rmSync(BEFORE(root), { force: true })
    console.log(`\n${b.from ? `Back at ${b.from}` : 'As before the installation'}. Records of the work were not touched.`)
    return 0
  }
  const remove = command === 'uninstall'
  if (remove && !manifest && options.records && existsSync(join(commonDir(root), 'ai-kit-learning'))) {
    console.log('delete    .git/ai-kit-learning  (what was learned and planned, for good)')
    if (options.dry) { console.log('\nDry run: nothing was written.'); return 0 }
    rmSync(join(commonDir(root), 'ai-kit-learning'), { recursive: true, force: true })
    return 0
  }
  if (remove && !manifest) { console.log('not installed; nothing to remove'); return 0 }
  if (command === 'update' && !manifest) throw new Error('The kit is not installed there. Use install.')
  if (!remove && manifest && compare(manifest.version, VERSION) > 0 && !options.down) throw new Error(`${manifest.version} is installed and this copy of the kit is ${VERSION}. Update this copy first, or use --allow-downgrade.`)
  const components = remove ? [] : selection(manifest?.components, options)
  const steps = plan(root, { components, remove })
  const conflicts = steps.filter((s) => s.do === 'conflict')
  for (const s of steps) if (s.path !== MANIFEST) console.log(`${s.do.padEnd(8)}  ${s.path}${s.why ? `  (${s.why})` : ''}`)
  if (options.diff) for (const s of conflicts) if (s.theirs !== undefined) console.log(`\n${difference(root, s)}`)
  const fresh = manifest && !remove ? news(manifest, components) : ''
  if (fresh) console.log(`\n${fresh}`)
  // Half a removal would leave hooks without their scripts, and no record to finish with.
  if (conflicts.length && remove) { console.error(`\n${conflicts.length} conflict(s); nothing was removed. Repair what is named above, then run this again.`); return 1 }
  if (conflicts.length && !options.skip) {
    console.error(`\n${conflicts.length} conflict(s); nothing was written. Compare them with --diff and take over what you want. Then use --skip-conflicts to keep yours and install the rest, or leave the component out with --without.`)
    return 1
  }
  const learned = join(commonDir(root), 'ai-kit-learning')
  const kept = existsSync(learned) ? list(learned).length : 0
  if (!remove && !manifest) {
    const found = JSON.parse(steps.find((s) => s.path === '.ai-kit/config.json' && s.text)?.text ?? 'null')
    if (found) console.log(`\nRecognised here: ${found.checks.length ? found.checks.map((x) => x.run).join(', ') : 'no tests or build; name them in "checks" of .ai-kit/config.json'}. Changes are compared with ${found.base}.`)
    if (git(root, 'status', '--porcelain')) console.log('Note: there are uncommitted changes. Commit them first, so that the kit is a commit of its own.')
  }
  if (remove && options.records && kept) console.log(`delete    .git/ai-kit-learning  (${kept} files of records, for good)`)
  if (options.dry) { console.log('\nDry run: nothing was written.'); return 0 }
  const before = remember(root, steps, manifest?.version)
  apply(root, steps)
  if (!remove && before.files.length + (before.hooks ? 1 : 0)) writeFileSync(BEFORE(root), json(before))
  if (remove) {
    rmSync(join(commonDir(root), 'ai-kit-receipts'), { recursive: true, force: true })
    rmSync(BEFORE(root), { force: true })
    if (options.records) rmSync(learned, { recursive: true, force: true })
    console.log(`\nRemoved.${kept && !options.records ? ` What was learned and planned is still in .git/ai-kit-learning (${kept} files): a new installation finds it again, --records removes it.` : ''}`)
    return 0
  }
  if (!steps.some((s) => ['create', 'update', 'delete', 'run'].includes(s.do))) { console.log('Already up to date.'); return 0 }
  console.log(`\nInstalled: ${components.join(', ')}`)
  const hidden = ['.ai-kit/lib.mjs', SETTINGS].filter((p) => git(root, 'check-ignore', p))
  if (hidden.length) console.log(`Note: .gitignore hides ${hidden.join(', ')}, so other clones will not get it.`)
  if (conflicts.some((s) => s.path === SETTINGS)) console.log(`Note: no hook is active until you add these to ${SETTINGS}:\n${json(withHooks({}, components))}`)
  const skipped = conflicts.filter((s) => s.path.startsWith('.ai-kit/')).map((s) => s.path)
  if (skipped.length) console.log(`Note: kept your version of ${skipped.join(', ')}; it may not fit this version of the kit.`)
  console.log('Next: check the commands in .ai-kit/config.json, run "node .ai-kit/verify.mjs", commit, and start a new Claude Code session.\nDoes it work here: node .ai-kit/kit.mjs   What can I ask for: node .ai-kit/kit.mjs can')
  return 0
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try { process.exitCode = main(process.argv.slice(2)) } catch (error) { console.error(error.message); process.exitCode = 2 }
}
