// Long output: the whole of it is kept, and what is printed names the failure and the end.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { condense } from '../template/.ai-kit/run.mjs'
import { KIT, using } from './helpers.mjs'

const RUN = join(KIT, 'template/.ai-kit/run.mjs')
const noise = (n) => Array.from({ length: n }, (_, i) => `ok ${i + 1} - handles error number ${i + 1}`)

test('condense: short output is untouched; a failure far from the end is still shown, harmless words are not', () => {
  assert.equal(condense('a\nb\n', false).text, 'a\nb')
  const long = ['# Subtest: error texts', ...noise(499), 'not ok 501 - total is wrong', '  expected: 6', ...noise(500), '# fail 1', '# done'].join('\n')
  const { text, lines, shown } = condense(long, false)
  assert.equal(lines, 1004)
  assert.ok(shown < 40, `${shown} lines shown`)
  assert.match(text, /501: not ok 501 - total is wrong\n502: +expected: 6/)
  assert.match(text, /1004: # done$/)
  assert.match(text, /\.\.\. 500 lines/)
  assert.doesNotMatch(text, /^7: /m)
  assert.ok(condense([...noise(500), '0 errors', 'done'].join('\n'), true).shown <= 8)
})
test('condense: thousands of failing lines stay bounded, and one endless line is cut', () => {
  assert.ok(condense(Array(9000).fill('error: x').join('\n'), false).shown <= 65)
  const started = Date.now()
  assert.ok(condense(`${'x'.repeat(1_000_000)}\n${'y\n'.repeat(100)}`, false).text.length < 600)
  assert.ok(Date.now() - started < 1000, 'a long line must not make it slow')
  assert.equal(condense('\u001b[31mred\u001b[0m', false).text, 'red')
  assert.equal(condense('10%\r50%\r100%\r\nnext\r\n', true).text, '100%\nnext')
})
test('condense: a long line keeps both ends and is never called complete', () => {
  const { text, complete } = condense(`{"a":"${'x'.repeat(7000)}"} the reason`, false)
  assert.equal(complete, false)
  assert.match(text, /^1: \{"a"[\s\S]* the reason$/)
  for (const line of ['Tests: 3 failed, 0 errors', 'AssertionError: no error was thrown']) assert.ok(condense([...noise(100), line, ...noise(100)].join('\n'), false).text.includes(line), line)
})
test('run: names the file when only a line was cut, and stops the command it started', async () => {
  const r = spawnSync('node', [RUN, 'node', '-e', "console.log('x'.repeat(7000) + ' reason'); process.exitCode = 1"], { encoding: 'utf8' })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /all of it: \S+[\s\S]* reason/)
  const child = spawn('node', [RUN, 'node', '-e', "console.log(process.pid); setTimeout(() => {}, 60000)"])
  let out = ''
  child.stdout.on('data', (d) => { out += d })
  await new Promise((go) => setTimeout(go, 1500))
  child.kill('SIGTERM')
  const code = await new Promise((done) => child.on('close', done))
  assert.equal(code, 143)
  assert.match(out, /stopped by SIGTERM/)
  assert.throws(() => process.kill(Number(/^(\d+)$/m.exec(out)[1]), 0), 'the command is gone')
})
test('run: output too large to search shows its end; logs nobody needs are deleted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ai-kit-logs-'))
  const run = (code) => spawnSync('node', [RUN, 'node', '-e', code], { encoding: 'utf8', env: { ...process.env, TMPDIR: dir } })
  try {
    assert.equal(run('console.log(1)').stdout.split('\n')[1], '1')
    assert.deepEqual(readdirSync(dir).filter((f) => f.startsWith('ai-kit-output')), [])
    const r = run("const b = 'x'.repeat(1023) + '\\n'; for (let i = 0; i < 66000; i++) require('fs').writeSync(1, b); console.log('the end')")
    assert.equal(r.status, 0)
    assert.match(r.stdout, /too large to search[\s\S]*the end\n$/)
    const [log] = readdirSync(dir).filter((f) => f.startsWith('ai-kit-output'))
    utimesSync(join(dir, log), 1, 1)
    run('console.log(1)')
    assert.ok(!existsSync(join(dir, log)))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
test('run: exit code of the command, complete file that only the owner can read, order of both streams', () => using({ 'a.mjs': "for (let i = 0; i < 300; i++) console.log('line ' + i)\nconsole.error('Error: broken')\nfor (let i = 0; i < 300; i++) console.log('after ' + i)\nprocess.exitCode = 3\n" }, (r) => {
  const { code, out } = r.node(RUN, ['node', 'a.mjs'])
  assert.equal(code, 3)
  assert.match(out, /^exit 3 .* 601 lines, \d+ shown; all of it: (\S+)/)
  assert.match(out, /301: Error: broken/)
  const path = /all of it: (\S+)/.exec(out)[1]
  assert.equal(readFileSync(path, 'utf8').trim().split('\n').length, 601)
  assert.equal(statSync(path).mode & 0o077, 0)
  assert.equal(r.node(RUN, ['no-such-command-here']).code, 127)
  assert.equal(r.node(RUN, ['node', '-e', '0']).code, 0)
  // No shell: these are words, not a second command.
  assert.match(r.node(RUN, ['echo', 'a;', 'echo', 'b']).out, /a; echo b/)
}))
test('verify: a failed check names the failing line and the file with everything', () => using({ 'src/a.js': '1\n' }, (r) => {
  r.kit('install')
  r.write('check.sh', 'echo "not ok - the reason"\nfor i in $(seq 1 400); do echo "line $i"; done\nexit 1\n')
  r.write('.ai-kit/config.json', { checks: [{ name: 'own', run: 'sh check.sh', when: ['src/**'] }] })
  r.merged()
  r.write('src/a.js', '2\n')
  const { code, out } = r.node('.ai-kit/verify.mjs')
  assert.equal(code, 1)
  assert.match(out, /of 401 lines; all of it: \S+/)
  assert.match(out, /1: not ok - the reason/)
}))
