import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keyLines, outline, sections } from '../template/.ai-kit/where.mjs'

const text = (...lines) => lines.join('\n')

test('keyLines: nested keys get their full path, and a closed object does not leak into the next key', () => {
  const json = JSON.stringify({ title: 'Shop', cart: { empty: 'Nothing here', actions: { pay: 'Pay' }, total: 'Total' }, footer: 'Bye' }, null, 2)
  assert.deepEqual([...keyLines(json)], [['title', 2], ['cart', 3], ['cart.empty', 4], ['cart.actions', 5], ['cart.actions.pay', 6], ['cart.total', 8], ['footer', 10]])
})
test('keyLines: the same text and the same last name under several keys keep a line each', () => {
  const lines = keyLines(JSON.stringify({ save: 'Save', form: { save: 'Save' }, dialog: { save: 'Save' } }, null, 2))
  assert.deepEqual(['save', 'form.save', 'dialog.save'].map((k) => lines.get(k)), [2, 4, 7])
})
test('keyLines: braces and quotes inside a text do not change the nesting', () => {
  const lines = keyLines(text('{', '  "a": {', '    "open": "{",', '    "say": "\\"x\\": {",', '    "none": {},', '    "last": "}"', '  },', '  "b": "end"', '}'))
  assert.deepEqual([...lines], [['a', 2], ['a.open', 3], ['a.say', 4], ['a.none', 5], ['a.last', 6], ['b', 8]])
})

test('sections: only sections with the term, with their lines and number of matching lines', () => {
  const doc = text('intro order', '# One', 'order', 'order order', '## Two', 'nothing', '#### Order four', 'x')
  assert.deepEqual(sections(doc, (l) => /order/i.test(l)), [
    { title: '(top)', from: 1, hits: 1, to: 1 },
    { title: 'One', from: 2, hits: 2, to: 4 },
    { title: 'Order four', from: 7, hits: 1, to: 8 },
  ])
  assert.deepEqual(sections(doc, () => false), [])
})
test('sections: a heading inside a code block starts no section, one after the block does', () => {
  const doc = text('# Setup', '```sh', '# install', 'npm ci', '```', '- item', '  ```', '# indented block', '  ```', '# Next', 'end')
  assert.deepEqual(sections(doc, () => true).map((s) => [s.title, s.from, s.to]), [['Setup', 1, 9], ['Next', 10, 11]])
  assert.deepEqual(sections(doc, (l) => l === '# install').map((s) => s.title), ['Setup'])
})
test('sections: a block with ~~~ counts too, and only the marker that opened a block closes it', () => {
  const titles = (...lines) => sections(text(...lines), () => true).map((s) => [s.title, s.from, s.to])
  assert.deepEqual(titles('# A', '~~~md', '```', '# no', '```', '# no', '~~~', '# B'), [['A', 1, 7], ['B', 8, 8]])
  assert.deepEqual(titles('# A', '```', '~~~', '# no', '```', '# B'), [['A', 1, 5], ['B', 6, 6]])
})
test('sections: a fifth level and a hash without a space are ordinary lines', () => {
  assert.deepEqual(sections(text('# One', '##### Deep', '#tag', 'x'), () => true).map((s) => [s.title, s.to]), [['One', 4]])
})

test('outline: .js lists declarations and the functions of a component, each up to the next', () => {
  const js = text("import x from 'x'", '', 'export const LIMIT = 8', 'export default async function load() {', '  const local = 1', '  function inner() {}', '  const save = useCallback(() => {})', '  return local', '}', 'class Cart {', '}')
  assert.equal(outline('src/a.js', js), text(
    `src/a.js: 11 lines, ${js.length} characters`,
    '  3-3  export const LIMIT = 8',
    '  4-5  export default async function load() {',
    '  6-6    function inner() {}',
    '  7-9    const save = useCallback(() => {})',
    '  10-11  class Cart {'))
})
test('outline: .py lists classes, methods and functions, not calls or variables', () => {
  const py = text('import os', '', 'class Order:', '    def total(self):', '        return 1', '', 'async def read(id):', '    value = define(id)', '    return value')
  assert.equal(outline('app/a.py', py), text(
    `app/a.py: 9 lines, ${py.length} characters`,
    '  3-3  class Order:',
    '  4-6      def total(self):',
    '  7-9  async def read(id):'))
})
test('outline: .py decorators belong to the definition they stand on, and the text stays the definition', () => {
  const py = text('@dataclass', 'class Order:', '    @property', '    @cache', '    def total(self):', '        return 1', '@lost', '', 'def read():', '    pass')
  assert.equal(outline('app/a.py', py), text(
    `app/a.py: 10 lines, ${py.length} characters`,
    '  1-2  class Order:',
    '  3-8      def total(self):',
    '  9-10  def read():'))
})
test('outline: outside Python a line with @ above a definition stays in the range before', () => {
  const java = text('class A {', '  @Override', '  public class B {', '  }', '}')
  assert.equal(outline('src/A.java', java), text(`src/A.java: 5 lines, ${java.length} characters`, '  1-2  class A {', '  3-5    public class B {'))
})
test('outline: .md lists its sections without headings from code blocks', () => {
  const md = text('# Guide', 'text', '```', '# not a heading', '```', '## Use', 'more')
  assert.equal(outline('docs/a.md', md), text(`docs/a.md: 7 lines, ${md.length} characters`, '  1-5  Guide', '  6-7  Use'))
})
test('outline: a file that is neither source nor document has only its size', () => {
  assert.equal(outline('data/a.txt', text('function a() {}', '# b')), 'data/a.txt: 2 lines, 19 characters')
})
test('keyLines: a key with an escaped quote is found under the name it has', () => {
  assert.deepEqual([...keyLines('{\n  "say \\"hi\\"": "x"\n}')], [['say "hi"', 2]])
})
