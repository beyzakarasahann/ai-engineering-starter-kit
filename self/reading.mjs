// Measures how well a version of the kit names the files a change will need: node self/reading.mjs <folder of a version>
// Each past commit of this repository is a task: its subject is the question, the files it changed are the answer, the
// tree is the one before it. One case for each commit: the share of the changed files among the eight that were named.
// The commits end at a fixed one, so that every version is asked the same. The version runs in a process of its own: it
// is asked with subjects, files and what was earlier, and gives back lists; the counting is done here. The answers are out
// of sight and not out of reach: a version that reads the file of the tasks or the history cheats, and a review sees that.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const END = 'e3a399ec05ceed420f0277c45e7e59bf982a4765'
const SIZE = 8
const git = (args, more) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 29, ...more })
const code = (p) => /\.(mjs|js)$/.test(p) && !/^\.|(^|\/)(test|self)\/|\.test\./.test(p)

const past = git(['log', '--no-merges', '--no-renames', '--name-only', '--format=%x01%H%x00%s%x02', END, '--']).split('\x01').filter(Boolean).map((part) => {
  const [head, files = ''] = part.split('\x02')
  const [commit, subject] = head.split('\0')
  return { commit, subject, files: files.split('\n').filter(Boolean) }
})
const texts = {}
const tasks = []
for (const [i, x] of past.entries()) {
  const changed = x.files.filter(code)
  if (!changed.length || changed.length > 12 || i === past.length - 1) continue
  const tree = git(['ls-tree', '-r', '-z', `${x.commit}^`]).split('\0').filter(Boolean).map((l) => { const [meta, path] = l.split('\t'); return [path, meta.split(' ')[2]] }).filter(([p]) => code(p))
  const answer = changed.filter((p) => tree.some(([q]) => q === p))
  // With so few files any list is right.
  if (!answer.length || tree.length < SIZE * 2) continue
  for (const [, id] of tree) texts[id] ??= git(['cat-file', 'blob', id])
  tasks.push({ name: x.commit.slice(0, 7), answer, ask: { subject: x.subject, tree, from: i + 1 } })
}
const VERSION = `
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const { digest, rank } = await import(pathToFileURL(process.argv[2]))
const { texts, past, asks } = JSON.parse(readFileSync(process.argv[3], 'utf8'))
const known = {}
const lists = asks.map((a) => rank(a.subject, { files: new Map(a.tree.map(([p, id]) => [p, known[p + id] ??= digest(p, texts[id])])), commits: past.slice(a.from) }).slice(0, ${SIZE}).map((r) => r.path))
console.log(JSON.stringify(lists))
`
// By a file and not by a pipe: under load both sides once waited for each other for ever.
const dir = mkdtempSync(join(tmpdir(), 'ai-kit-reading-'))
const given = join(dir, 'tasks.json')
writeFileSync(given, JSON.stringify({ texts, past: past.map(({ subject, files }) => ({ subject, files })), asks: tasks.map((t) => t.ask) }))
const r = spawnSync(process.execPath, ['--input-type=module', '-e', VERSION, 'reading', join(resolve(process.argv[2]), 'template/.ai-kit/context.mjs'), given], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 1 << 26 })
rmSync(dir, { recursive: true, force: true })
if (r.status !== 0) { console.error(r.stderr); process.exit(1) }
const lists = JSON.parse(r.stdout.trim().split('\n').at(-1))
console.log(JSON.stringify({ cases: Object.fromEntries(tasks.map((t, i) => { const l = lists[i].slice(0, SIZE); return [t.name, t.answer.filter((p) => l.includes(p)).length / t.answer.length] })) }))
