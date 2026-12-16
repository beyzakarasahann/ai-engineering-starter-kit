import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const KIT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
// The variables a CI run or this test run sets must not reach the projects under test.
// Tests are run by people, by CI and by agents; what only the owner may do is tested where it is meant.
delete process.env.CLAUDECODE
const env = { ...process.env }
for (const name of ['GITHUB_HEAD_REF', 'GITHUB_BASE_REF', 'NODE_TEST_CONTEXT']) delete env[name]

/** A throwaway repository whose first commit is also origin/main. */
export function repo(files) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'ai-kit-test-')))
  const run = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] })
  const write = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), typeof text === 'string' ? text : JSON.stringify(text, null, 2) + '\n')
  }
  const read = (path) => (existsSync(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : null)
  const commit = (message) => { run('add', '-A'); run('commit', '-qm', message) }
  const node = (script, args = [], input = '') => {
    const r = spawnSync('node', [script, ...args], { cwd: dir, input, encoding: 'utf8', env })
    return { code: r.status, out: r.stdout + r.stderr, stdout: r.stdout }
  }
  run('init', '-q', '-b', 'main')
  run('config', 'user.name', 't')
  run('config', 'user.email', 't@example.com')
  for (const [path, text] of Object.entries(files)) write(path, text)
  commit('base')
  run('update-ref', 'refs/remotes/origin/main', 'HEAD')
  return {
    dir, run, write, read, commit, node,
    kit: (command, ...args) => node(join(KIT, 'bin/ai-kit.mjs'), [command, dir, ...args]),
    /** Makes the present state the base, as after a merge. */
    merged: () => { commit('merged'); run('update-ref', 'refs/remotes/origin/main', 'HEAD') },
    hook: (script, input, ...args) => node(`.ai-kit/hooks/${script}`, args, typeof input === 'string' ? input : JSON.stringify(input)),
    done: () => rmSync(dir, { recursive: true, force: true }),
  }
}
export const using = (files, work) => { const r = repo(files); try { return work(r) } finally { r.done() } }
