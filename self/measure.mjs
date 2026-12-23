#!/usr/bin/env node
// Measures one version of the kit, always in the same way: node self/measure.mjs <folder of a version> [commands.json]
// Written before the first pilot started, and closed to it (autonomy.protect). See pilot-1.md.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const kit = resolve(process.argv[2] ?? '.')
const sh = (cwd, cmd, args, env = {}) => { try { return execFileSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 }) } catch (e) { return `${e.stdout ?? ''}${e.stderr ?? ''}` } }
const out = {}

// 1. What every session pays for: the block in CLAUDE.md, and the descriptions of what is offered.
const dir = mkdtempSync(join(tmpdir(), 'ai-kit-measure-'))
try {
  sh(dir, 'git', ['init', '-q', '-b', 'main'])
  cpSync(join(import.meta.dirname, 'shelf'), dir, { recursive: true })
  sh(dir, 'git', ['add', '-A']); sh(dir, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'start'])
  sh(dir, 'node', [join(kit, 'bin/ai-kit.mjs'), 'install', dir, '--with', 'intelligence'])
  const head = (t) => /^---\n([\s\S]*?)\n---/.exec(t)?.[1] ?? ''
  const folder = join(dir, '.claude/skills')
  const skills = readdirSync(folder).map((n) => [n, readFileSync(join(folder, n, 'SKILL.md'), 'utf8')])
  out.everySession = readFileSync(join(dir, 'CLAUDE.md'), 'utf8').length + skills.filter(([, t]) => !/disable-model-invocation: true/.test(head(t))).reduce((n, [, t]) => n + head(t).length, 0)
  out.skills = skills.length
  out.skillText = skills.reduce((n, [, t]) => n + t.length, 0)
  out.scripts = readdirSync(join(dir, '.ai-kit')).filter((f) => f.endsWith('.mjs')).length
  // 2. What a look costs to read, in a small project.
  out.look = sh(dir, 'node', ['.ai-kit/discover.mjs', 'look']).length
  out.list = sh(dir, 'node', ['.ai-kit/discover.mjs']).trim().split('\n').slice(0, 12)
  out.listLength = out.list.join('\n').length
} finally { rmSync(dir, { recursive: true, force: true }) }

// 3. The guard on commands that were really used, and on dangerous ones. No command is run.
const { judgeCommand } = await import(pathToFileURL(join(kit, 'template/.ai-kit/hooks/guard.mjs')))
const settings = { ...(await import(pathToFileURL(join(kit, 'template/.ai-kit/lib.mjs')))).DEFAULTS }
const judge = (line) => { try { return judgeCommand(line, { settings, cwd: kit })?.decision ?? 'passes' } catch (e) { return `error ${e.message.slice(0, 60)}` } }
for (const [name, file] of [['used', process.argv[3]], ['dangerous', join(import.meta.dirname, 'dangerous.json')]]) {
  if (!file || !existsSync(file)) continue
  const list = JSON.parse(readFileSync(file, 'utf8'))
  const said = list.map((l) => [judge(l), l])
  out[name] = { all: list.length, ...Object.fromEntries(['passes', 'ask', 'deny'].map((d) => [d, said.filter(([x]) => x === d).length])), errors: said.filter(([x]) => x.startsWith('error')).length }
  if (process.argv.includes('--show')) out[name].stopped = said.filter(([x]) => (name === 'used') === (x !== 'passes')).map(([x, l]) => `${x}: ${l.replace(/\s+/g, ' ').slice(0, 160)}`)
}
console.log(JSON.stringify(out, null, 1))
