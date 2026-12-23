// What integrity.mjs exports, with both sides of every limit. The command line is tested in a repository of its own.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { PRINTED, SECRETS, inspect, parseDiff, redact, run } from '../template/.ai-kit/integrity.mjs'
import { KIT, using } from './helpers.mjs'

// Keys, skips and suppressions are put together here, so that this file does not trip the check itself.
const x = (n) => 'x'.repeat(n)
const glue = (...parts) => parts.join('')
const SKIP = glue('it.', "skip('a', () => {")
const PEM = (kind) => glue('-----BEGIN ', kind, 'PRIVATE', ' KEY-----')
/** [what, the shortest text that counts, a text just below the limit] */
const KEYS = [
  ['private key', PEM(''), glue('-----BEGIN ', 'PUBLIC KEY-----')],
  ['private key', PEM('RSA '), PEM('rsa ')],
  ['AWS key', glue('AK', 'IA', 'A1'.repeat(8)), glue('AK', 'IA', 'A1'.repeat(7), 'A')],
  ['Google API key', glue('AI', 'za', x(35)), glue('AI', 'za', x(34))],
  ['LLM API key', glue('sk', '-', x(32)), glue('sk', '-', x(31))],
  ['LLM API key', glue('sk', '-ant-', x(32)), glue('sk', '-ant-', x(27))],
  ['LLM API key', glue('sk', '-proj-', x(32)), glue('sk', '-proj-', x(26))],
  ...[...'pousr'].map((kind) => ['GitHub token', glue('gh', kind, '_', x(36)), glue('gh', kind, '_', x(35))]),
  ['GitHub token', glue('ghp', '_', x(60)), glue('gha', '_', x(60))],
  ['GitLab token', glue('glpat', '-', x(20)), glue('glpat', '-', x(19))], ['npm token', glue('npm', '_', x(36)), glue('npm', '_', x(35))], ['Slack token', glue('xox', 'b-', x(10)), glue('xox', 'b-', x(9))],
]
const NONE = { blockers: [], weakened: [], notes: [] }
/** The verdict on one changed file. */
const look = (path, added, removed = []) => inspect([], { [path]: { added, removed } })
const weakened = (...change) => look(...change).weakened
const notes = (...change) => look(...change).notes

test('parseDiff: a name that git puts in quotes keeps its name', () => {
  const diff = parseDiff('diff --git "a/a\\"b.js" "b/a\\"b.js"\n--- "a/a\\"b.js"\n+++ "b/a\\"b.js"\n@@ -1 +1 @@\n-x\n+y\n')
  assert.deepEqual([...(diff.keys?.() ?? Object.keys(diff))].flatMap((k) => (typeof k === 'number' ? diff[k].path : k)), ['a"b.js'])
})
test('parseDiff: each file gets its own lines, without the marks and without context', () => {
  assert.deepEqual(parseDiff([
    'diff --git a/a.js b/a.js', 'index 1..2 100644', '--- a/a.js', '+++ b/a.js',
    '@@ -1,3 +1,3 @@ function f() {', ' same', '-old', '+new', '@@ -9 +9,2 @@', '+  more', '+', '\\ No newline at end of file',
    'diff --git a/my file.js b/my file.js', '--- a/my file.js\t', '+++ b/my file.js\t', '@@ -1 +1 @@', '-1', '+2', '',
  ].join('\n')), {
    'a.js': { added: ['new', '  more', ''], removed: ['old'] },
    'my file.js': { added: ['2'], removed: ['1'] },
  })
  assert.deepEqual(parseDiff(''), {})
})
test('parseDiff: new and deleted files keep their name; files without lines are left out', () => {
  assert.deepEqual(parseDiff([
    'diff --git a/new.js b/new.js', 'new file mode 100644', '--- /dev/null', '+++ b/new.js', '@@ -0,0 +1 @@', '+a',
    'diff --git a/old.js b/old.js', 'deleted file mode 100644', '--- a/old.js', '+++ /dev/null', '@@ -1 +0,0 @@', '-b',
    'diff --git a/run.sh b/run.sh', 'old mode 100644', 'new mode 100755',
    'diff --git a/x.png b/x.png', 'Binary files a/x.png and b/x.png differ', '',
  ].join('\n')), { 'new.js': { added: ['a'], removed: [] }, 'old.js': { added: [], removed: ['b'] } })
})
test('parseDiff: lines that look like a header are content inside a hunk', () => {
  assert.deepEqual(parseDiff('diff --git a/q.sql b/q.sql\n--- a/q.sql\n+++ b/q.sql\n@@ -1,2 +1,2 @@\n--- a/other\n+++ b/other\n-x\n+y\n'), {
    'q.sql': { added: ['++ b/other', 'y'], removed: ['-- a/other', 'x'] },
  })
})

test('secrets: every kind is blocked and removed from its shortest length on, and nothing shorter', () => {
  for (const [what, key, short] of KEYS) {
    assert.deepEqual(look('src/a.js', ['ok', `f("${key}")`]).blockers, [`src/a.js: looks like a ${what}`], key)
    assert.equal(redact(`f("${key}") g("${key}")`), 'f("***") g("***")', key)
    assert.deepEqual(look('src/a.js', [`f("${short}")`]), NONE, short)
    assert.equal(redact(`f("${short}")`), `f("${short}")`, short)
  }
  assert.deepEqual([...new Set(KEYS.map(([what]) => what))].sort(), SECRETS.map(([, what]) => what).sort(), 'a kind without a test')
})
test('secrets: a longer AWS or Google key is another word; taking a key out is fine; one kind is said once per file', () => {
  for (const at of [2, 3]) assert.deepEqual(look('a.js', [`${KEYS[at][1]}A`]), NONE)
  const aws = KEYS[2][1]
  assert.deepEqual(look('a.js', [], [aws]), NONE)
  assert.equal(look('a.js', [aws, aws]).blockers.length, 1)
  assert.equal(inspect([], { 'a.js': { added: [aws], removed: [] }, 'test/b.md': { added: [aws], removed: [] } }).blockers.length, 2)
})
test('files: private files and dumps are blocked unless they are deleted', () => {
  const blocked = (path, status = 'A') => inspect([{ path, status }], {}).blockers.length
  for (const path of ['.env', 'app/.env.local', 'data/a.sqlite3', 'certs/a.pem', 'a.key', 'db/all.dump', 'ALL.DUMP']) {
    assert.equal(blocked(path), 1, path)
    assert.equal(blocked(path, 'M'), 1, path)
    assert.equal(blocked(path, 'D'), 0, path)
  }
  for (const path of ['.env.example', '.envrc', 'src/dump.js', 'a.dump.js', 'src/key.js']) assert.equal(blocked(path), 0, path)
  assert.deepEqual(inspect([{ path: '.env', status: 'D' }, { path: 'b.pem', status: 'A' }], {}).blockers, ['b.pem: secrets, keys, databases and private files must not be committed'])
})

test('skips: each spelling weakens a test file, replacing one by another does not', () => {
  const said = ['a.test.js: adds a skipped, focused or expected-to-fail test']
  for (const line of [
    ...['it', 'test', 'describe'].flatMap((name) => ['skip', 'only', 'todo', 'fixme'].map((how) => glue(name, '.', how, '(name)'))),
    glue('@pytest.mark.x', 'fail'), glue('@pytest.mark.sk', 'ipif(old)'), glue('@pytest.mark.', 'skip'), glue('pytest.', 'skip(', '"later")'),
  ]) {
    assert.deepEqual(weakened('a.test.js', [line]), said, line)
    assert.deepEqual(weakened('a.test.js', [line], [SKIP]), [], line)
    assert.deepEqual(weakened('a.test.js', [line, line], [SKIP]), said, line)
    assert.deepEqual(weakened('src/a.js', [line]), [], line)
  }
  for (const line of ['list.skip(1)', 'it.skipped()', 'audit.only', 'unskip()']) assert.deepEqual(weakened('a.test.js', [line]), [], line)
})
test('test cases: fewer ones are counted over all test files, moved ones are not', () => {
  for (const line of ["test('a', () => {", '  it("a", () => {', 'it(`a`, f)', 'test( "a", f)', "it.each([1, 2])('a', f)", 'def test_a():', '    async def test_a(self):']) {
    assert.deepEqual(weakened('test/a.js', [], [line]), ['1 fewer test case(s) overall'], line)
    assert.deepEqual(weakened('test/a.js', [line], [line]), [], line)
    assert.deepEqual(weakened('src/a.js', [], [line]), [], line)
  }
  for (const line of ['def helper():', 'test(name)', "commit('a')", '# def test_a():']) assert.deepEqual(weakened('test/a.js', [], [line]), [], line)
  const cases = (n) => Array(n).fill("test('a', f)")
  const move = (gone, come) => inspect([], { 'test/a.js': { added: [], removed: cases(gone) }, 'test/b.js': { added: cases(come), removed: [] } }).weakened
  assert.deepEqual(move(3, 3), [])
  assert.deepEqual(move(3, 1), ['2 fewer test case(s) overall'])
  assert.deepEqual(move(1, 3), [])
})
test('assertions: fewer ones are a note, not a weakening', () => {
  for (const line of ['assert.ok(1)', 'assert a == 1', 'expect(a).toBe(1)', 'expect.soft(a).toBe(1)', 'with pytest.raises(E):']) {
    assert.deepEqual(look('test/a.js', [], [line, line]), { ...NONE, notes: ['2 fewer assertion(s) overall'] }, line)
    assert.deepEqual(look('test/a.js', [line], [line]), NONE, line)
    assert.deepEqual(look('src/a.js', [], [line]), NONE, line)
  }
  for (const line of ['expected(a)', 'assertion = 1']) assert.deepEqual(look('test/a.js', [], [line]), NONE, line)
})
test('suppressions: a note in code, not in other files and not in the kit', () => {
  for (const line of [glue('x  # no', 'qa'), glue('x  # type: ', 'ignore'), glue('x  # no', 'sec'), glue('// eslint-', 'disable-next-line'), ...['ignore', 'nocheck', 'expect-error'].map((how) => glue('// @', 'ts-', how)), glue('x  # pragma: no ', 'cover')]) {
    assert.deepEqual(look('src/a.ts', [line]), { ...NONE, notes: ['src/a.ts: adds a lint/type suppression'] }, line)
    assert.deepEqual(look('src/a.ts', [line], [line]), NONE, line)
  }
  const line = glue('// eslint-', 'disable')
  for (const path of ['a.py', 'a.js', 'a.jsx', 'a.tsx', 'a.mjs', 'a.cts']) assert.equal(notes(path, [line]).length, 1, path)
  for (const path of ['a.md', 'a.json', 'a.pyc']) assert.deepEqual(notes(path, [line]), [], path)
  assert.deepEqual(notes('.ai-kit/a.mjs', [line]), ['quality gate changed: .ai-kit/a.mjs'])
})
test('timeouts and retries: only a higher number than before, and only where tests are set up', () => {
  const said = (path) => [`${path}: raises a timeout or retry count`]
  for (const path of ['a.test.js', 'playwright.config.ts', 'vitest.config.js', 'jest.config.js', '.github/workflows/ci.yml']) {
    assert.deepEqual(weakened(path, ['timeout: 101'], ['timeout: 100']), said(path), path)
    assert.deepEqual(weakened(path, ['timeout: 100'], ['timeout: 100']), [], path)
    assert.deepEqual(weakened(path, ['timeout: 99'], ['timeout: 100']), [], path)
  }
  for (const [added, removed] of [['retries: 1', 'retries: 0'], ['timeout = 1_000', 'timeout = 999'], ['"timeout": 6', '"timeout": 5'], ['timeout-minutes: 9, timeoutMs: 6', 'timeoutMs: 5'], ['TIMEOUT=6', 'TIMEOUT=5']]) assert.deepEqual(weakened('a.test.js', [added], [removed]), said('a.test.js'), added)
  assert.deepEqual(weakened('a.test.js', ['timeout: 5', 'timeout: 7'], ['timeout: 1', 'timeout: 6']), said('a.test.js'))
  assert.deepEqual(weakened('a.test.js', ['timeout: 5', 'timeout: 6'], ['timeout: 1', 'timeout: 6']), [])
  assert.deepEqual(weakened('a.test.js', ['timeout: 9000']), [], 'the first timeout raises nothing')
  assert.deepEqual(weakened('a.test.js', [], ['timeout: 9000']), [])
  assert.deepEqual(weakened('src/a.js', ['timeout: 2'], ['timeout: 1']), [])
})
test('coverage: a lower or missing floor weakens, an equal, higher or new one does not', () => {
  const floors = [['pyproject.toml', 'coverage floor', (n) => `--cov-fail-under=${n}`], ...['branches', 'functions', 'lines', 'statements'].map((name) => ['vitest.config.ts', 'coverage threshold', (n) => `${name}: ${n},`]), ['package.json', 'coverage threshold', (n) => `"lines": ${n}`]]
  for (const [path, what, line] of floors) {
    assert.deepEqual(weakened(path, [line(79)], [line(80)]), [`${path}: ${what} 80 -> 79`])
    assert.deepEqual(weakened(path, [line(0)], [line(80)]), [`${path}: ${what} 80 -> 0`])
    assert.deepEqual(weakened(path, [], [line(80)]), [`${path}: ${what} 80 -> removed`])
    assert.deepEqual(weakened(path, [], [line(0)]), [`${path}: ${what} 0 -> removed`])
    for (const now of [80, 81, 100]) assert.deepEqual(weakened(path, [line(now)], [line(80)]), [], `${line(80)} to ${now}`)
    assert.deepEqual(weakened(path, [line(0)], [line(0)]), [])
    assert.deepEqual(weakened(path, [line(10)]), [])
  }
})
test('baselines: weakened by as many lines as they grow', () => {
  for (const path of ['mypy-baseline.txt', 'lint/baseline.json', 'baseline-2.txt']) {
    assert.deepEqual(weakened(path, ['a', 'b', 'c'], ['a']), [`${path}: baseline grows by 2`])
    assert.deepEqual(weakened(path, ['b'], ['a']), [], path)
    assert.deepEqual(weakened(path, [], ['a']), [], path)
  }
  for (const path of ['baseline.md', 'baseline/a.txt', 'src/baseline.js', 'baseline.json5']) assert.deepEqual(weakened(path, ['a', 'b']), [], path)
})
test('gates: every changed one is named in one note', () => {
  const line = { added: ['a'], removed: [] }
  assert.deepEqual(inspect([], { 'CLAUDE.md': line, 'src/a.js': line, '.github/workflows/ci.yml': line }), { ...NONE, notes: ['quality gate changed: CLAUDE.md, .github/workflows/ci.yml'] })
  assert.deepEqual(inspect([], {}), NONE)
})

const same = (texts) => { for (const text of texts) assert.equal(redact(text), text, text) }
const becomes = (pairs) => { for (const [text, clean] of pairs) assert.equal(redact(text), clean, text) }
test('redact: named values go, their names and the rest of the line stay', () => {
  for (const name of ['password', 'passwd', 'pwd', 'secret', 'token', 'apikey', 'api_key', 'api-key', 'api key', 'parola', 'DB_PASSWORD', 'tokenValue']) becomes([[`a ${name}=abc b`, `a ${name}=*** b`], [`${name} : abc b`, `${name} : *** b`]])
  becomes([
    ['password="a b" c', 'password=*** c'], ["password='a b' c", 'password=*** c'], ['password="a b', 'password=***'],
    [String.raw`{"token": "a\"b", "n": 1}`, '{"token": ***, "n": 1}'], [String.raw`{\"token\":\"a b\",\"n\":1}`, String.raw`{\"token\":***,\"n\":1}`],
    ['token=a\nn=1\ntoken=b', 'token=***\nn=1\ntoken=***'],
  ])
  same(['', 'the token is gone', 'password=', 'user=abc', 'passwort: abc', '3 passed, 1 failed'])
})
test('redact: PRINTED keeps the name and the sign in its groups, for callers that use it themselves', () => {
  assert.equal('a TOKEN = b c'.replace(PRINTED, '[$1][$2]'), 'a [TOKEN][ = ] c')
})
test('redact: authorization loses the whole value, bearer and basic only what looks like a key', () => {
  becomes([
    ['Authorization: Basic abc def\nHost: a', 'Authorization: ***\nHost: a'], ['proxy-authorization=abc', 'proxy-authorization=***'],
    ['{"Authorization": "Bearer abc", "n": 1}', '{"Authorization": ***, "n": 1}'], ["authorization: 'a b' c", 'authorization: *** c'],
    ['Bearer abcd12 a', 'Bearer *** a'], ['basic YWJjZDE2 a', 'basic *** a'], [`bearer ${x(20)} a`, 'bearer *** a'], [`bearer "${x(20)}"`, 'bearer "***"'],
  ])
  same(['Bearer abc12', `bearer ${x(19)}`, 'a bearer of good news', 'basic understanding', 'authorization is needed'])
})
test('redact: options of a command lose their value, with a space or a sign between', () => {
  for (const flag of ['--password', '--passwd', '--token', '--secret', '--api-key', '--apikey', '-token', '--TOKEN']) becomes([[`a ${flag} abc b`, `a ${flag} *** b`], [`a ${flag}=abc b`, `a ${flag}=*** b`], [`a ${flag} "b c" d`, `a ${flag} *** d`], [`a ${flag} 'b c' d`, `a ${flag} *** d`]])
  same(['a --token --verbose', 'a --token', 'a --tokens abc', 'a --user abc'])
})
test('redact: the login in an address goes, the host and other addresses stay', () => {
  becomes([['postgres://me:pw@host/db and https://abc@host', 'postgres://***@host/db and https://***@host']])
  same(['https://host/a@b', 'me@example.com', 'https://host a@b'])
})
test('redact: what is clean already stays as it is', () => {
  for (const text of ['token=abc', 'a --token abc b', 'Authorization: Basic abc', 'https://a:b@host', `Bearer ${x(30)}`, KEYS[2][1]]) {
    const once = redact(text)
    assert.notEqual(once, text)
    assert.equal(redact(once), once, text)
  }
})

const AWS = KEYS[2][1]
const START = { 'test/a.test.js': "test('a', () => {})\ntest('b', () => {})\n", 'src/a.js': 'a\n', 'vitest.config.ts': 'lines: 80\n' }
test('run: sees committed, staged, unstaged and untracked work since the base', () => using(START, (r) => {
  const now = () => run({ base: 'origin/main', cwd: r.dir })
  assert.deepEqual(now(), NONE)
  r.write('test/a.test.js', "test('a', () => {})\n"); r.commit('one test less')
  assert.deepEqual(now().weakened, ['1 fewer test case(s) overall'])
  r.write('test/ç.test.js', "test('b', () => {})\n")
  assert.deepEqual(now(), NONE, 'the new file has the test, though nobody added it yet')
  r.write('src/new.js', `${AWS}\n`)
  assert.deepEqual(now().blockers, ['src/new.js: looks like a AWS key'])
  r.write('src/new.js', 'a\n')
  r.write('vitest.config.ts', 'lines: 70\n')
  assert.deepEqual(now().weakened, ['vitest.config.ts: coverage threshold 80 -> 70'])
}))
test('run: a test file that is only moved out of the tests is seen, and names keep their letters', () => using(START, (r) => {
  r.run('mv', 'test/a.test.js', 'src/b.js'); r.commit('move')
  assert.deepEqual(run({ base: 'origin/main', cwd: r.dir }).weakened, ['2 fewer test case(s) overall'])
  r.write('src/ç d.js', `${AWS}\n`); r.run('add', '-A')
  for (const how of [{ base: 'origin/main' }, { staged: true }]) assert.deepEqual(run({ ...how, cwd: r.dir }).blockers, ['src/ç d.js: looks like a AWS key'])
}))
test('run: work on the base after the branch was made is not part of the change', () => using(START, (r) => {
  r.run('checkout', '-qb', 'work')
  r.write('src/a.js', 'b\n'); r.commit('work')
  r.run('checkout', '-q', 'main')
  r.write('test/c.test.js', "test('c', () => {})\n"); r.merged()
  r.run('checkout', '-q', 'work')
  assert.deepEqual(run({ base: 'origin/main', cwd: r.dir }), NONE)
  assert.throws(() => run({ base: 'origin/none', cwd: r.dir }), /"origin\/none" does not exist here/)
}))
test('run: private files count once they are staged; staged looks at nothing else', () => using(START, (r) => {
  const all = () => run({ base: 'origin/main', cwd: r.dir })
  const staged = () => run({ staged: true, cwd: r.dir })
  r.write('.env', 'A=1\n')
  assert.deepEqual(all(), NONE)
  assert.deepEqual(staged(), NONE)
  r.run('add', '.env')
  for (const verdict of [all(), staged()]) assert.deepEqual(verdict.blockers, ['.env: secrets, keys, databases and private files must not be committed'])
  r.run('rm', '-qf', '--cached', '.env')
  r.write('src/a.js', `${AWS}\n`)
  assert.deepEqual(staged(), NONE)
  assert.equal(all().blockers.length, 1)
  r.run('add', 'src/a.js')
  assert.deepEqual(staged().blockers, ['src/a.js: looks like a AWS key'])
  r.commit('key')
  assert.deepEqual(staged(), NONE)
}))
test('command: exit codes, and a declared reason of ten characters that only CI asks for', () => using({
  ...START, ...Object.fromEntries(['integrity.mjs', 'lib.mjs'].map((f) => [`.ai-kit/${f}`, readFileSync(join(KIT, 'template/.ai-kit', f), 'utf8')])),
}, (r) => {
  const check = (...args) => r.node('.ai-kit/integrity.mjs', args)
  const say = (text) => r.run('commit', '-q', '--allow-empty', '-m', 'x', '-m', text)
  assert.deepEqual(check('--ci'), { code: 0, out: 'integrity: ok\n', stdout: 'integrity: ok\n' })
  r.write('vitest.config.ts', 'lines: 70\n'); r.commit('lower')
  assert.equal(check().code, 0)
  assert.match(check().out, /^WEAKENED\? vitest\.config\.ts: coverage threshold 80 -> 70$/m)
  const refused = check('--ci')
  assert.equal(refused.code, 1)
  assert.match(refused.out, /Checks were weakened/)
  assert.doesNotMatch(refused.out, /integrity: ok/)
  assert.equal(check('--ci', '--base', 'HEAD').code, 0)
  say('Gate-change: 123456789')
  say('No Gate-change: 1234567890')
  assert.equal(check('--ci').code, 1)
  say('Gate-change: 1234567890')
  assert.equal(check('--ci').code, 0)
  assert.match(check('--ci').out, /^Declared gate change: 1234567890$/m)
  r.write('src/a.js', `${AWS}\n`)
  assert.equal(check('--staged').code, 0)
  r.run('add', 'src/a.js')
  for (const args of [[], ['--staged'], ['--ci']]) {
    const { code, out } = check(...args)
    assert.equal(code, 1, args.join())
    assert.match(out, /^BLOCKED {3}src\/a\.js: looks like a AWS key$/m)
  }
}))

test('redact: the body of a private key, a Turkish password and an @ in a password do not stay', () => {
  const body = 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASC'
  const [begin, end] = ['BEGIN', 'END'].map((w) => `-----${w} RSA PRIVATE ` + 'KEY-----')
  for (const [text, clean] of [[`a\n${begin}\n${body}\n${body}\nAb==\n${end}\nb`, 'a\n***\nb'], [`${begin}\n${body}\n${body}`, '***'], [`${begin} is the first line`, '*** is the first line']]) assert.equal(redact(text), clean)
  assert.deepEqual(['şifre: gizli', 'Şifre=gizli', 'ŞİFRE=gizli', 'db_şifre=gizli'].filter((t) => redact(t).includes('gizli')), [])
  assert.equal(redact('postgres://u:p@ss@host/x and https://host/a@b'), 'postgres://***@host/x and https://host/a@b')
})
test('inspect: a limit that stays high hides none that sinks, and testTimeout is a timeout', () => {
  const weak = (path, removed, added) => inspect([], { [path]: { removed, added } }).weakened
  assert.deepEqual(weak('vitest.config.ts', ['{ branches: 80, lines: 90 }'], ['{ branches: 10, lines: 90 }']), ['vitest.config.ts: coverage threshold 80 -> 10'])
  // The same name in two scopes: the legacy one rises or is only indented, the general one sinks.
  for (const legacy of ['lines: 50', '  lines: 55']) assert.deepEqual(weak('jest.config.js', ['lines: 90', 'lines: 50'], ['lines: 60', legacy]), ['jest.config.js: coverage threshold 90 -> 60'])
  assert.deepEqual(weak('jest.config.js', ['lines: 90'], ['lines: 60', 'lines: 95']), ['jest.config.js: coverage threshold 90 -> 60'])
  assert.deepEqual(weak('jest.config.js', ['lines: 90', 'lines: 50'], ['lines: 90']), ['jest.config.js: coverage threshold 50 -> removed'])
  assert.deepEqual(weak('jest.config.js', ['lines: 90', 'lines: 50'], ['lines: 90', 'lines: 50', 'lines: 70']), [])
  assert.deepEqual(weak('vitest.config.ts', ['branches: 80,', 'lines: 90,'], ['branches: 80,']), ['vitest.config.ts: coverage threshold 90 -> removed'])
  assert.deepEqual(weak('vitest.config.ts', ['{ branches: 80, lines: 90 }'], ['{ lines: 90, branches: 81 }']), [])
  assert.equal(weak('jest.config.js', ['testTimeout: 5'], ['testTimeout: 50']).length, 1)
})
