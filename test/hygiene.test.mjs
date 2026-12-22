import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hygiene } from '../template/.ai-kit/hygiene.mjs'
import { DEFAULTS } from '../template/.ai-kit/lib.mjs'

const scan = (files) => hygiene({ paths: Object.keys(files), text: (p) => files[p] ?? '' }, { c: DEFAULTS })
const has = (list, kind, what) => list.some((f) => f.kind === kind && (f.what + f.path).includes(what))
const BLOCK = Array.from({ length: 14 }, (_, i) => `  total += price[${i}] * rate`).join('\n')

test('hygiene: dead code is found by name, and used code is left alone', () => {
  const list = scan({
    'src/index.js': "import { used } from './tools.js'\nused()\n",
    'src/tools.js': 'export function used() {}\nexport function forgotten() {}\nexport const onlyTested = 1\n@app.get\n',
    'src/orphan.js': 'export const a1 = 1\n',
    'src/tools.test.js': "import { onlyTested } from './tools.js'\nit.skip('later', () => {})\nconst s = [`it.skip(1)`]\n",
    'app/routes.py': '@router.get("/x")\ndef read_x():\n    pass\n\n@router.post(\n    "/y",\n)\ndef write_y():\n    pass\n',
    'package.json': JSON.stringify({ scripts: { build: 'vite build' }, dependencies: { vite: '1', leftpad: '1' } }),
  })
  assert.ok(has(list, 'unused definition', 'forgotten'))
  assert.ok(has(list, 'unused file', 'orphan'))
  assert.ok(has(list, 'only tests use it', 'onlyTested'))
  assert.equal(list.filter((f) => f.kind === 'skipped test').length, 1)
  assert.ok(has(list, 'unused dependency', 'leftpad'))
  for (const fine of ['used is', 'read_x', 'write_y', 'vite', 'index']) assert.ok(!list.some((f) => f.what.includes(fine) && f.kind.startsWith('unused')), fine)
})
test('hygiene: one long repetition is one finding; markers keep their text; an id survives a moved line', () => {
  const files = { 'src/index.js': `function one() {\n${BLOCK}\n}\n// TODO: round the total\n`, 'src/main.js': `const x = 1\n${BLOCK}\n` }
  const list = scan(files)
  assert.equal(list.filter((f) => f.kind === 'duplicate').length, 1)
  assert.match(list.find((f) => f.kind === 'duplicate').evidence, /about 14/)
  const todo = list.find((f) => f.kind === 'marker')
  assert.equal(todo.what, 'TODO: round the total')
  assert.equal(scan({ ...files, 'src/index.js': `\n\n${files['src/index.js']}` }).find((f) => f.kind === 'marker').id, todo.id)
})
test('hygiene: a test skipped by an option, todo or fixme is seen; a skip that is not the call\'s own is not', () => {
  const skipped = (line) => scan({ 'src/a.test.js': `${line}\n` }).some((f) => f.kind === 'skipped test')
  for (const line of [
    "test('x', { skip: true }, () => {})",
    "  it('x', { skip: \"it's slow\" }, async () => {",
    "describe('x', { timeout: 5, tags: ['a', 'b'], env: { a: 1 }, skip: 'later' }, () => {",
    "await test('f(x) { y', { skip: true, timeout: 5 }, (t) => {})",
    "test({ name: 'x', skip: true }, () => {})",
    "test('x', () => { run() }, { skip: true })",
    "test.todo('y')", "it.fixme('y', () => {})", "describe.todo('y')",
  ]) assert.ok(skipped(line), line)
  for (const line of [
    "test('x', { skip: false }, () => {})",
    "test('x', { skip: '' }, () => {})",
    "test('x', { timeout: 5 }, () => {})",
    "test('x', { env: { skip: true } }, () => {})",
    "test('passes { skip: true } on', () => {})",
    "test('x, { skip: true }', () => {})",
    "test('x', () => { run('a', { skip: true }) })",
    "test('x', (t) => run('a', { skip: true }))",
    "test('x', () => ({ skip: true }))",
    "test('x', () => {}); run({ skip: true })",
    "run('x', { skip: true })",
    "const options = { skip: true }",
    "list.todo('y')",
  ]) assert.ok(!skipped(line), line)
})
test('hygiene: the text of a marker ends where its comment ends', () => {
  const text = (line) => scan({ 'src/index.jsx': `${line}\n` }).find((f) => f.kind === 'marker').what
  assert.equal(text('<a>{/* TODO: round the total */}</a>'), 'TODO: round the total')
  assert.equal(text('<a>{/* TODO: use {total} here */}</a>'), 'TODO: use {total} here')
  assert.equal(text('<!-- FIXME: close it --></p>'), 'FIXME: close it')
  assert.equal(text('/** TODO: name --> value */ run()'), 'TODO: name --> value')
  assert.equal(text('// TODO: return {} for src/*/index'), 'TODO: return {} for src/*/index')
  assert.equal(text('/* TODO */ run()'), 'TODO: (no text)')
})
