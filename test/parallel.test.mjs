// parallel.mjs --json: what other programs read about the checkouts.
import assert from 'node:assert/strict'
import { realpathSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { using } from './helpers.mjs'

test('parallel --json: checkouts, only pairs that share files, and claimed paths', () => using({ 'src/a.ts': '1\n', 'src/b.ts': '1\n' }, (r) => {
  assert.equal(r.kit('install').code, 0)
  r.merged()
  const [b, c, d] = ['b', 'c', 'd'].map((n) => `${r.dir}-${n}`)
  const json = (...args) => { const { code, out, stdout } = r.node('.ai-kit/parallel.mjs', args); assert.equal(code, 0, out); return JSON.parse(stdout) }
  try {
    for (const [dir, name] of [[b, 'b'], [c, 'c']]) r.run('worktree', 'add', '-q', '-b', `feat/${name}`, dir)
    r.run('worktree', 'add', '-q', '--detach', d)
    const [main, pb, pc, pd] = [r.dir, b, c, d].map((dir) => realpathSync(dir))
    assert.deepEqual(json('--json').pairs, [])
    for (const [dir, text] of [[b, 'B\n'], [c, 'C\n']]) { writeFileSync(join(dir, 'src/a.ts'), text); r.run('-C', dir, 'commit', '-qam', 'x') }
    for (const dir of [c, d]) writeFileSync(join(dir, 'src/b.ts'), 'not committed\n')
    const all = json('--json')
    assert.deepEqual(Object.keys(all), ['version', 'checkouts', 'pairs'])
    assert.equal(all.version, 1)
    const byPath = (x, y) => (x.path < y.path ? -1 : 1)
    assert.deepEqual(all.checkouts.sort(byPath), [
      { branch: 'main', path: main, files: [], uncommitted: [] },
      { branch: 'feat/b', path: pb, files: ['src/a.ts'], uncommitted: [] },
      { branch: 'feat/c', path: pc, files: ['src/a.ts', 'src/b.ts'], uncommitted: ['src/b.ts'] },
      { branch: null, path: pd, files: ['src/b.ts'], uncommitted: ['src/b.ts'] },
    ].sort(byPath))
    const pairs = all.pairs.map(({ a, b: other, ...rest }) => ({ ends: [a, other].sort(), ...rest })).sort((x, y) => (x.ends.join() < y.ends.join() ? -1 : 1))
    assert.deepEqual(pairs, [
      { ends: [pb, pc], shared: ['src/a.ts'], conflicts: ['src/a.ts'] },
      { ends: [pc, pd], shared: ['src/b.ts'], conflicts: [] },
    ])
    const claimed = { version: 1, claimed: [{ branch: 'feat/b', files: ['src/a.ts'] }, { branch: 'feat/c', files: ['src/a.ts'] }] }
    for (const args of [['--json', 'src/a.ts'], ['src/a.ts', '--json']]) {
      const found = json(...args)
      found.claimed.sort((x, y) => (x.branch < y.branch ? -1 : 1))
      assert.deepEqual(found, claimed)
    }
    assert.deepEqual(json('lib', '--json'), { version: 1, claimed: [] })
    writeFileSync(join(r.dir, 'src/a.ts'), 'mine\n')
    assert.equal(json('src/a.ts', '--json').claimed.length, 2, 'the own checkout claims nothing')
    assert.match(r.node('.ai-kit/parallel.mjs', ['lib']).out, /^free: /, 'text without --json')
  } finally { for (const dir of [b, c, d]) rmSync(dir, { recursive: true, force: true }) }
}))
