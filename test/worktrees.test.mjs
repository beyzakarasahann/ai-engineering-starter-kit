// Several checkouts of one repository: hooks judge the one the work is in, and conflicts are seen before a merge.
import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkoutOf } from '../template/.ai-kit/lib.mjs'
import { claimed, conflicts, overview } from '../template/.ai-kit/parallel.mjs'
import { outline } from '../template/.ai-kit/where.mjs'
import { using } from './helpers.mjs'

/** Runs `work` with one more checkout per name, each on the branch feat/<name>. */
const withTrees = (r, names, work) => {
  const dirs = names.map((n) => `${r.dir}-${n}`)
  try {
    dirs.forEach((dir, i) => r.run('worktree', 'add', '-q', '-b', `feat/${names[i]}`, dir))
    return work(...dirs)
  } finally { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }) }
}
const installed = (files, work) => using(files, (r) => {
  assert.equal(r.kit('install').code, 0)
  r.write('.ai-kit/config.json', { privatePaths: ['private/**'] })
  r.merged()
  work(r)
})
const session = (r, event, extra) => {
  const { code, out, stdout } = r.hook('session.mjs', { session_id: 's', ...extra }, event)
  assert.equal(code, 0, out)
  return stdout ? JSON.parse(stdout) : null
}

test('a hook finds the checkout from its input; another folder is not ours', () => using({ 'a.txt': '1\n' }, (r) => withTrees(r, ['b'], (tree) => {
  assert.equal(checkoutOf(tree, r.dir), tree)
  for (const other of [tmpdir(), '/does/not/exist', undefined]) assert.equal(checkoutOf(other, r.dir), r.dir)
})))
test('guard: branch and private files are those of the checkout, also from the main folder', () => installed({ 'src/a.ts': '1\n' }, (r) => {
  r.run('switch', '-qc', 'feat/main-folder')
  withTrees(r, ['b'], (tree) => {
    const answer = (input) => { const { code, out, stdout } = r.hook('guard.mjs', input); assert.equal(code, 0, out); return stdout ? JSON.parse(stdout).hookSpecificOutput.permissionDecision : 'allow' }
    const push = (cwd) => answer({ tool_name: 'Bash', tool_input: { command: 'git push' }, cwd })
    assert.equal(push(r.dir), 'allow')
    r.run('-C', tree, 'switch', '-q', 'main')
    assert.equal(push(tree), 'deny', 'the worktree is on main')
    assert.equal(push(r.dir), 'allow')
    for (const cwd of [r.dir, tree]) {
      const at = (path) => ({ tool_input: { file_path: join(tree, path) }, cwd })
      assert.equal(answer({ tool_name: 'Edit', ...at('private/a.json') }), 'ask', cwd)
      assert.equal(answer({ tool_name: 'Read', agent_type: 'Explore', ...at('private/a.json') }), 'deny', cwd)
      assert.equal(answer({ tool_name: 'Read', agent_type: 'Explore', ...at('src/a.ts') }), 'allow', cwd)
    }
    assert.equal(answer({ tool_name: 'Read', tool_input: { file_path: '/etc/hosts' }, agent_type: 'Explore', cwd: tree }), 'deny')
  })
}))
test('guard: a push is judged by the checkout it runs in, not by the one the session is in', () => installed({ 'src/a.ts': '1\n' }, (r) => withTrees(r, ['b'], (tree) => {
  const push = (command, cwd) => { const { stdout } = r.hook('guard.mjs', { tool_name: 'Bash', cwd, tool_input: { command } }); return stdout ? JSON.parse(stdout).hookSpecificOutput.permissionDecision : 'allow' }
  for (const command of [`git -C ${r.dir} push`, `cd ${r.dir} && git push`, `cd ${r.dir} && git push origin HEAD`, `bash -c "cd ${r.dir} && git push"`, 'cd $SOMEWHERE && git push']) assert.equal(push(command, tree), 'deny', command)
  for (const command of ['git push', 'cd src && git push']) assert.equal(push(command, tree), 'allow', command)
  for (const command of [`git --git-dir=${r.dir}/.git push`, `git --git-dir ${r.dir}/.git push`, `GIT_DIR=${r.dir}/.git git push`]) assert.equal(push(command, tree), 'deny', command)
  for (const command of [`(cd ${tree} && npm test); git push`, `x=$(cd ${tree} && pwd); git push`, `pushd ${tree}; popd; git push`, `cd ${tree} | true; git push`, `false && cd ${tree}; git push`, `cd ${tree} && cd - && git push`, `cd ${tree} && npm run dev & git push`, `cd ${tree} && npm test &\ngit push`]) assert.equal(push(command, r.dir), 'deny', command)
  for (const command of [`git -C ${tree} push`, `cd ${tree} && npm test && git push 2>&1 | tail -3`]) assert.equal(push(command, r.dir), 'allow', command)
  assert.equal(push('git push', r.dir), 'deny')
})))
test('session: work in a worktree is sent back, and its audit counts only while the content is there', () => installed({ 'src/a.ts': '1\n' }, (r) => withTrees(r, ['b'], (tree) => {
  const edit = (text) => writeFileSync(join(tree, 'src/a.ts'), text)
  session(r, 'start', { cwd: tree })
  edit('2\n')
  assert.equal(session(r, 'stop', { cwd: r.dir }), null, 'nothing changed in the main folder')
  assert.match(session(r, 'stop', { cwd: tree }).reason, /nothing has been verified/)

  const id = r.node(join(tree, '.ai-kit/verify.mjs'), ['--status']).out.match(/fingerprint (\w+)/)[1]
  const verdict = { last_assistant_message: `VERDICT: APPROVE\nFINGERPRINT: ${id}`, cwd: r.dir }
  edit('3\n')
  session(r, 'audit', verdict)
  const receipt = join(r.dir, '.git/ai-kit-receipts', `audit-${id}.json`)
  assert.equal(existsSync(receipt), false, 'no checkout holds that content')
  edit('2\n')
  session(r, 'audit', verdict)
  assert.equal(JSON.parse(readFileSync(receipt, 'utf8')).verdict, 'APPROVE')
})))
test('start summary: uncommitted files, other checkouts, and a hint when the branch has no notes', () => installed({ 'src/a.ts': '1\n' }, (r) => withTrees(r, ['b'], () => {
  r.run('switch', '-qc', 'feat/a')
  r.write('src/a.ts', '2\n')
  const text = () => session(r, 'start', { cwd: r.dir }).hookSpecificOutput.additionalContext
  assert.match(text(), /Not committed: src\/a\.ts\n.*feat\/b[\s\S]*No notes for this branch[\s\S]*Current batch: `feat\/a`/)
  rmSync(join(r.dir, 'PROGRESS.md'))
  assert.doesNotMatch(text(), /No notes/, 'a project without a progress file is not asked for one')
})))
test('parallel: shared files, real conflicts and claimed paths', () => using({ 'src/a.ts': '1\n2\n3\n4\n5\n6\n7\n8\n9\n', 'src/b.ts': 'x\n' }, (r) => withTrees(r, ['b', 'c', 'd'], (b, c, d) => {
  const commit = (dir, text) => { writeFileSync(join(dir, 'src/a.ts'), text); r.run('-C', dir, 'commit', '-qam', 'x') }
  commit(b, 'B\n2\n3\n4\n5\n6\n7\n8\n9\n')
  commit(c, '1\n2\n3\n4\n5\n6\n7\n8\nC\n')
  commit(d, 'D\n2\n3\n4\n5\n6\n7\n8\n9\n')
  writeFileSync(join(d, 'src/b.ts'), 'not committed\n')
  const { trees, pairs } = overview(r.dir, 'origin/main')
  const pair = (x, y) => pairs.find((p) => p.a.branch === x && p.b.branch === y)
  assert.deepEqual([pair('feat/b', 'feat/c').shared, pair('feat/b', 'feat/c').conflicts], [['src/a.ts'], []])
  assert.deepEqual(pair('feat/b', 'feat/d').conflicts, ['src/a.ts'])
  assert.deepEqual(pair('main', 'feat/b').shared, [])
  assert.deepEqual(claimed(['src/b.ts'], trees), [{ branch: 'feat/d', files: ['src/b.ts'] }])
  assert.deepEqual(claimed(['src/bb'], trees), [])
  assert.match(conflicts('main', 'no-such-commit', r.dir).join(), /unknown/, 'a failure is not "clean"')
})))
test('parallel, installed: names who already changes a path', () => installed({ 'src/a.ts': '1\n' }, (r) => withTrees(r, ['b'], (tree) => {
  writeFileSync(join(tree, 'src/a.ts'), '2\n')
  assert.match(r.node('.ai-kit/parallel.mjs', ['src']).out, /feat\/b already changes src\/a\.ts/)
  assert.match(r.node('.ai-kit/parallel.mjs', ['lib']).out, /free/)
  assert.match(r.node('.ai-kit/parallel.mjs').out, /no shared files/)
})))

test('outline: line ranges of the parts of a file', () => {
  assert.match(outline('a.py', 'import x\n\ndef one():\n    pass\n\nclass Two:\n    async def three(self):\n        def inner():\n            pass\n'), /3-5 {2}def one[\s\S]*6-6 {2}class Two[\s\S]*7-10 {2}.*async def three/)
  assert.match(outline('a.tsx', 'export function A() {\n  const go = useCallback(() => {}, [])\n  const n = 1\n}\n'), /1-1 {2}export function A\(\) \{\n {2}2-5 {4}const go/)
  assert.match(outline('a.md', '# A\ntext\n## B\n'), /1-2 {2}A\n {2}3-4 {2}B/)
  assert.match(outline('a.go', 'package a\n\nfunc (s *S) Run() {\n}\ntype S struct {\n}\n'), /3-4 {2}func \(s \*S\) Run[\s\S]*5-7 {2}type S struct/)
  assert.match(outline('a.rs', 'impl S {\n    pub fn run(&self) {}\n}\n'), /1-1 {2}impl S[\s\S]*2-4 .*pub fn run/)
  assert.equal(outline('a.json', '{}\n').split('\n').length, 1)
})
test('where: a path prints the outline, a private one does not', () => installed({ 'src/a.ts': 'export const one = 1\n' }, (r) => {
  assert.match(r.node('.ai-kit/where.mjs', ['./src/a.ts']).out, /src\/a\.ts: 2 lines[\s\S]*1-2 {2}export const one/)
  r.write('private/a.ts', 'export const secret = 1\n')
  assert.doesNotMatch(r.node('.ai-kit/where.mjs', ['private/a.ts']).out, /secret/)
}))

const PKG = { 'package.json': { scripts: {} } }
test('worktree-links: adds the configured folders, never touches a setting of the project, and goes again', () => {
  const links = (r) => JSON.parse(r.read('.claude/settings.json') ?? '{}').worktree
  using(PKG, (r) => {
    r.kit('install')
    assert.equal(links(r), undefined, 'only when asked for')
    r.kit('install', '--with', 'worktree-links')
    assert.deepEqual(links(r), { symlinkDirectories: ['node_modules'] })
    assert.match(r.kit('install').out, /up to date/)
    r.kit('uninstall')
    assert.equal(r.run('status', '--porcelain', '--untracked-files=all'), '')
  })
  using({ ...PKG, '.claude/settings.json': { worktree: { symlinkDirectories: ['vendor'] } } }, (r) => {
    r.kit('install', '--with', 'worktree-links')
    assert.deepEqual(links(r), { symlinkDirectories: ['vendor'] })
    r.kit('install', '--without', 'worktree-links')
    assert.deepEqual(links(r), { symlinkDirectories: ['vendor'] })
  })
})
test('trial: off by default; on request the skill, the model rules and the compaction hook; gone again without it', () => using(PKG, (r) => {
  const state = () => [r.read('.claude/skills/parallel-work/SKILL.md') !== null, /Choosing how to work/.test(r.read('CLAUDE.md')), 'PreCompact' in JSON.parse(r.read('.claude/settings.json')).hooks]
  r.kit('install')
  assert.deepEqual(state(), [false, false, false])
  assert.equal(r.kit('install', '--with', 'trial').code, 0)
  assert.deepEqual(state(), [true, true, true])
  assert.equal(r.node('.ai-kit/verify.mjs').code, 0, 'within its own size limit')
  const { code, out } = r.hook('session.mjs', '', 'compact')
  assert.equal(code, 0, out)
  for (const part of [/approval/, /failed/, /file:line/, /verified/, /next/, /PROGRESS\.md/]) assert.match(out, part)
  r.kit('install', '--without', 'trial')
  assert.deepEqual(state(), [false, false, false])
}))
