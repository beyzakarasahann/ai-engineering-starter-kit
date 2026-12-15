#!/usr/bin/env node
// Runs one command, keeps its whole output in a file and prints the part that matters.
//   node .ai-kit/run.mjs npm test
// No shell is started: for pipes or &&, name one yourself (bash -c "..."). The exit code is the command's own.
import { spawnSync } from 'node:child_process'
import { closeSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isMain } from './lib.mjs'

const SHORT = { lines: 60, chars: 6000 }
const FAILURE = /\b(fail(ed|ure|ures|ing|s)?|error(s|ed)?|\w*(Error|Exception)|panic(ked)?|not ok|traceback|fatal|unresolved|undefined reference)\b|[✖✗✘×]|^E\s{2,}/i
// "0 failed", "fail 0", "errors: 0", and a passing test that only talks about errors.
const HARMLESS = /\b(0|no) (fail\w*|errors?)\b|\b(fail\w*|errors?)\W{1,3}0\b|^\s*(ok \d|✓|✔|PASS\b|# Subtest)/i
/** Without colours; a progress line that rewrote itself counts as its last state. */
const clean = (text) => text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').split('\n').map((line) => { const l = line.replace(/\r$/, ''); return l.slice(l.lastIndexOf('\r') + 1) }).join('\n').trimEnd()
const cut = (line) => (line.length > 300 ? `${line.slice(0, 300)} ... (${line.length} characters)` : line)

/**
 * Short output whole; of long output the end, and for a failure the lines that name it, with numbers.
 * It is a search for usual words, so the file stays the truth and the caller always names it.
 */
export function condense(output, ok) {
  const text = clean(output)
  const lines = text ? text.split('\n') : []
  if (lines.length <= SHORT.lines && text.length <= SHORT.chars) return { lines: lines.length, shown: lines.length, text }
  const from = Math.max(0, lines.length - (ok ? 8 : 15))
  const picked = new Set()
  if (!ok) {
    for (let i = 0; i < from && picked.size < 45; i++) {
      // A line of a minified file can have a million characters; the start is enough to judge it.
      const start = lines[i].slice(0, 500)
      if (FAILURE.test(start) && !HARMLESS.test(start)) for (let j = i; j < Math.min(i + 4, from); j++) picked.add(j)
    }
  }
  const out = []
  let last = -1
  for (const i of [...[...picked].sort((a, b) => a - b), ...lines.slice(from).map((_, n) => from + n)]) {
    if (i > last + 1) out.push(`... ${i - last - 1} lines`)
    out.push(`${i + 1}: ${cut(lines[i])}`)
    last = i
  }
  return { lines: lines.length, shown: picked.size + lines.length - from, text: out.join('\n') }
}
/** A folder only this user can open, because output may hold private values. The system clears it. */
const logFile = () => join(mkdtempSync(join(tmpdir(), 'ai-kit-output-')), 'output.log')
export function keepOutput(text) {
  const path = logFile()
  writeFileSync(path, text, { mode: 0o600 })
  return path
}

function main([command, ...args]) {
  if (!command) { console.error('usage: node .ai-kit/run.mjs <command> [arguments]'); return 2 }
  const path = logFile()
  const fd = openSync(path, 'w', 0o600)
  const started = Date.now()
  // Written while it runs: a command that is stopped from outside leaves what it printed so far.
  const r = spawnSync(command, args, { stdio: ['inherit', fd, fd] })
  closeSync(fd)
  const ok = r.status === 0
  const output = readFileSync(path, 'utf8')
  const { text, lines, shown } = condense(output, ok)
  const how = r.error ? `could not run: ${r.error.message}` : r.signal ? `stopped by ${r.signal}` : `exit ${r.status}`
  console.log(`${how}  ${((Date.now() - started) / 1000).toFixed(1)}s  ${lines} lines${shown < lines ? `, ${shown} shown; all of it: ${path}` : ''}`)
  if (text) console.log(text)
  return r.error ? 127 : r.status ?? 1
}
if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2))
