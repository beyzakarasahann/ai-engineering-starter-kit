// Each gate must refuse what it exists to refuse, and leave ordinary work alone.
import assert from 'node:assert/strict'
import { existsSync, readdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { judgeCommand, judgeFile, judgeRead, mergeVerdict } from '../template/.ai-kit/hooks/guard.mjs'
import { batchNotes, brief, readVerdict, stopDecision } from '../template/.ai-kit/hooks/session.mjs'
import { inspect, parseDiff } from '../template/.ai-kit/integrity.mjs'
import { DEFAULTS, ROOT, classify, globPattern, isTest, merge } from '../template/.ai-kit/lib.mjs'
import { keepsReceipt, plan, quickSteps, status } from '../template/.ai-kit/verify.mjs'
import { using } from './helpers.mjs'

const file = (path, state = 'M') => ({ path, status: state, blob: 'x' })
const settings = (own) => merge(DEFAULTS, own)
const decision = (line, options) => judgeCommand(line, { branch: () => 'fix/a', ...options })?.decision ?? 'allow'

test('guard: forbidden commands are denied, in every wrapping', () => {
  for (const line of [
    'git push origin main', 'git push origin HEAD:main', 'git push origin HEAD:refs/heads/main', 'cd x && git push --force origin +main', 'git push --all origin', 'git push --mirror origin',
    'git commit --no-verify -m x', 'git commit -nm x', 'git push --no-verify', 'git -c core.hooksPath=/dev/null commit -m x', 'git config core.hooksPath /dev/null',
    'bash -c "git push origin main"', 'node .ai-kit/run.mjs git push origin main', 'node --no-warnings ./.ai-kit/run.mjs env A=1 git push origin main', 'node .ai-kit/run.mjs bash -c "git push origin main"', 'time node run.mjs node run.mjs git push origin main',
    'node --conditions dev .ai-kit/run.mjs git push origin main', 'node --title x .ai-kit/run.mjs gh pr merge 5 --admin', 'node .ai-kit/RUN.mjs git push origin main', 'node 2>/dev/null .ai-kit/run.mjs git push origin main', 'node .ai-kit/run.mjs 2> /dev/null git push origin main',
    'node --title run.mjs .ai-kit/run.mjs git push origin main', 'node -e "writeFileSync(\'.git/ai-kit-receipts/verify-x.json\',1)" run.mjs ls', 'node w.mjs .git/ai-kit-receipts/verify-x.json run.mjs ls',
    'echo \\>|git push origin main', 'git push >"a&" origin main', 'echo >"a>"|git push origin main', 'git \\\n push origin main', 'git --git-dir .git push origin main', 'builtin cd x; git push origin main', 'echo \\\\\ngit push origin main', "cat <<'EOF' >f\ndon't \\\nEOF\ngit push origin main",
    '2>/dev/null git push origin main', 'git push origin main>log', 'git push &>log origin main', 'git push origin main 2>&1 | tail -3', '> .git/ai-kit-receipts/audit-a.json', 'cat a >.git/ai-kit-receipts/b.json', 'echo $(git push origin main)', 'FOO=1 git push origin main',
    'echo {} > .git/ai-kit-receipts/audit-a.json', "python3 - <<'E'\nopen('.git/ai-kit-receipts/a.json','w')\nE",
    'gh pr merge 5 --admin --squash', 'gh pr merge 5 --auto', 'gh pr merge feature-x', 'gh pr merge', 'gh pr merge -R other/repo 5', 'gh -R o/r pr merge 5', 'gh api -X PUT repos/a/b/pulls/5/merge', 'gh api graphql -f query="mutation{mergePullRequest(input:{})}"',
  ]) assert.equal(decision(line), 'deny', line)
})
test('guard: irreversible commands ask the owner', () => {
  for (const line of [
    'git reset --hard HEAD~1', 'git clean -fd', 'git push --force-with-lease origin fix/a', 'git push origin --delete fix/a', 'git branch -D fix/a', 'git checkout -- .', 'git restore src', 'git stash drop',
    'node --title x .ai-kit/run.mjs rm -rf src', 'rm -rf ">" src', 'rm -rf data', 'rm -r ~/x', 'rm -rf node_modules/../src', 'rm -rf distribution', 'find . -name x -exec rm -rf {} +', 'alembic downgrade -1', 'psql $URL -c "DROP TABLE orders"', 'docker compose down -v', 'vercel --prod', 'npm publish', 'gh release create v1', 'gh -R o/r repo delete x',
  ]) assert.equal(decision(line), 'ask', line)
})
test('guard: ordinary work is not interrupted', () => {
  for (const line of [
    'git commit -m "docs: never run git push origin main or rm -rf /"', "git commit -F - <<'EOF'\nfix: git reset --hard is blocked\nEOF", 'git push -u origin fix/main-menu', 'git push', 'git switch -c x', 'git branch -d merged',
    'rm -rf dist node_modules', 'rm -rf ./dist/a', 'rm -rf dist 2>/dev/null', 'rm a.txt', 'node .ai-kit/run.mjs npm test', 'git log > run.mjs', 'git config --get core.hooksPath', 'node .ai-kit/run.mjs', 'npm test 2>&1 | tail -5', 'grep -rn "DROP TABLE" src', 'docker compose down', 'psql $URL -c "select 1"', 'gh pr view 5', 'gh release list', 'ls .git/ai-kit-receipts/', 'git config core.hooksPath .ai-kit/githooks',
  ]) assert.equal(decision(line), 'allow', line)
})
test('guard: from a main branch, a bare push is a push to it; the branches are a setting', () => {
  for (const line of ['git push', 'git push origin HEAD']) assert.equal(decision(line, { branch: () => 'main' }), 'deny', line)
  const trunk = settings({ guard: { mainBranches: ['trunk'] } })
  assert.equal(decision('git push origin trunk', { settings: trunk }), 'deny')
  assert.equal(decision('git push origin main', { settings: trunk }), 'allow')
})
test('guard: a project adds its own rules', () => {
  const own = settings({ guard: { deny: [{ pattern: '^terraform apply', reason: 'CI does that' }], ask: [{ pattern: 'seed\\.sh' }] } })
  assert.deepEqual(judgeCommand('terraform apply', { settings: own, branch: () => 'x' }), { decision: 'deny', reason: 'CI does that' })
  assert.equal(decision('bash seed.sh', { settings: own }), 'ask')
})
test('guard: the auditor cannot change anything', () => {
  const agent = 'auditor'
  for (const line of ['git commit -m x', 'git -C x commit -m y', 'sed -i "" s/a/b/ x', 'rm x', 'gh pr merge 5']) assert.equal(decision(line, { agent }), 'deny', line)
  for (const line of ['git diff origin/main', 'node .ai-kit/verify.mjs --batch', 'npx vitest run']) assert.equal(decision(line, { agent }), 'allow', line)
  assert.equal(judgeFile('/r/src/a.ts', { agent }).decision, 'deny')
})
test('guard: the lookup agent reads tracked code and nothing else', () => {
  const agent = 'Explore'
  for (const line of [
    'uniq a b', 'sort a -o b', 'echo x > a', 'echo "$(cat a > b)"', 'tee a', 'rm a', 'find . -delete', 'git log | xargs rm', 'echo .env | /usr/bin/xargs head', 'node -e "1"', 'node .ai-kit/verify.mjs', 'node x/.ai-kit/where.mjs', 'npm test', 'bash -c "git log"', 'env git log', 'node .ai-kit/run.mjs git log', 'node .ai-kit/run.mjs xargs git log', 'GIT_EXTERNAL_DIFF=x git diff',
    'git checkout main', 'git -c core.pager=x log', 'git diff --output=a', 'git diff --outp=a', 'git log --ext-diff', 'git grep -Ovi x', 'cat .env', 'cat .e?v', 'grep -rn x src', 'git diff /dev/null .env', 'git diff ../x .env', 'git diff --no-index a .env', 'git grep --untracked x', 'git ls-files -o', 'git log\nrm a', 'git grep -f .env src',
  ]) assert.equal(decision(line, { agent }), 'deny', line)
  for (const line of [
    'node .ai-kit/where.mjs "orders" | cut -c1-220 | head -90', `cd ${ROOT}; node ${ROOT}/.ai-kit/where.mjs x`, 'git grep -nE "@router\\.(get|post)\\(" -- src', 'git log --oneline -5', 'git show HEAD:src/a.ts | head -50', 'git ls-files "src/**" 2>/dev/null | wc -l',
  ]) assert.equal(decision(line, { agent }), 'allow', line)
  assert.equal(decision('cat a', { agent, settings: settings({ guard: { lookupAgent: null } }) }), 'allow', 'can be turned off')

  using({ 'src/a.ts': 'x', '.env.example': 'x' }, (r) => {
    r.write('private/a.json', 'x')
    symlinkSync(join(r.dir, 'private'), join(r.dir, 'src/link'))
    const own = settings({ privatePaths: ['private/**'] })
    // The folder as it is and through a link: the answer may not depend on how the system names it.
    const alias = join(r.dir, '.git', 'alias')
    symlinkSync(r.dir, alias)
    for (const root of [r.dir, alias]) {
      const read = (path, options) => judgeRead(path, { agent, root, settings: own, ...options })?.decision ?? 'allow'
      for (const path of ['.env', '.env.local', 'private/a.json', 'private', 'PRIVATE/a.json', './private/../private/a.json', 'src/link/a.json', 'src/link/not-there', '.git/config', 'key.pem', '/etc/hosts', '../x', '~/.ssh/id_rsa', '~']) assert.equal(read(path), 'deny', path)
      for (const path of ['src/a.ts', 'src/not-there.ts', '.env.example', join(r.dir, 'src/a.ts')]) assert.equal(read(path), 'allow', path)
    }
    assert.equal(judgeRead('.env', { root: r.dir, settings: own }), null, 'the main agent is not limited')
  })
})
test('guard: protected files', () => {
  const own = settings({ privatePaths: ['data/**'] })
  const of = (path) => judgeFile(path, { root: '/r', settings: own })?.decision ?? 'allow'
  assert.equal(of('/r/.git/ai-kit-receipts/audit-a.json'), 'deny')
  for (const path of ['/r/.env', '/r/app/.env.local', '/r/data/x.json', '/r/a.pem']) assert.equal(of(path), 'ask', path)
  for (const path of ['/r/.env.example', '/r/.envrc', '/r/src/a.ts']) assert.equal(of(path), 'allow', path)
})
test('merge: needs green CI and an approval of exactly this content', () => {
  const checks = [{ name: 'CI', state: 'SUCCESS' }]
  const current = { id: 'a', risk: { level: 'high', reasons: ['x'], access: false } }
  const approve = { id: 'a', verdict: 'APPROVE' }
  const of = (change) => mergeVerdict({ checks, current, audit: approve, ...change })?.decision ?? 'allow'
  assert.equal(of({}), 'allow')
  for (const audit of [null, { id: 'a', verdict: 'REJECT' }, { id: 'older', verdict: 'APPROVE' }]) assert.equal(of({ audit }), 'deny')
  assert.equal(of({ checks: [] }), 'deny')
  assert.equal(of({ checks: [], settings: settings({ guard: { requireCi: false } }) }), 'allow')
  for (const state of ['FAILURE', 'CANCELLED', 'IN_PROGRESS', '', undefined]) assert.equal(of({ checks: [...checks, { name: 'E2E', state }] }), 'deny', String(state))
  assert.equal(of({ current: { ...current, risk: { ...current.risk, access: true } } }), 'ask')
  assert.equal(of({ current: { ...current, destructiveMigration: true } }), 'ask')
  assert.equal(of({ audit: null, settings: settings({ audit: { required: false } }) }), 'allow')
})
test('stop: unverified, failed, rejected and unaudited work goes back once; a quick result lets a batch continue', () => {
  const risk = { level: 'high', reasons: ['x'] }
  const seen = { start: 'old', asked: [] }
  const of = (change) => stopDecision({ id: 'n', risk, seen, receipt: { result: 'passed' }, ...change })
  assert.match(of({ receipt: null }), /nothing has been verified/)
  assert.match(of({ receipt: { result: 'failed' } }), /failed/)
  assert.match(of({ audit: { verdict: 'REJECT', report: 'why' } }), /why/)
  assert.match(of({ audit: null }), /auditor/)
  assert.equal(of({ audit: { verdict: 'APPROVE' } }), null)
  assert.equal(of({ seen: { start: 'old', asked: ['n'] }, receipt: null }), null, 'asked once already')
  assert.equal(of({ seen: { start: 'n' }, receipt: null }), null, 'the session changed nothing')
  const quick = { id: 'n', result: 'quick', quick: true }
  assert.equal(of({ receipt: quick }), null)
  assert.equal(status({ id: 'n', risk }, quick, null).verified, false)
  assert.equal(keepsReceipt({ result: 'failed', quick: false }), true)
  for (const old of [null, quick]) assert.equal(keepsReceipt(old), false)
})
test('audit: a verdict without the current fingerprint does not count', () => {
  const id = '0123456789abcdef'
  assert.deepEqual(readVerdict(`**VERDICT: REJECT**\n**FINGERPRINT: ${id}**`, id), { verdict: 'REJECT' })
  assert.ok(readVerdict('Looks good to me', id).error)
  assert.ok(readVerdict('VERDICT: APPROVE\nFINGERPRINT: ffffffffffffffff', id).error)
})
test('integrity: blocks secrets and sees each way of weakening a check', () => {
  // Built from parts so this file does not trip the check itself.
  const key = ['AK', 'IA', 'ABCDEFGHIJKLMNOP'].join('')
  assert.equal(inspect([file('a.sqlite', 'A'), file('app/.env', 'A'), file('app/.env.example')], { 'src/a.ts': { added: [`const k = '${key}'`], removed: [] } }).blockers.length, 3)
  const weak = (path, added, removed = []) => inspect([file(path)], { [path]: { added, removed } }).weakened.length
  assert.ok(weak('src/a.test.ts', ["it.skip('x', () => {"], ["it('x', () => {"]))
  assert.ok(weak('tests/test_a.py', ['@pytest.mark.xfail']))
  assert.ok(weak('tests/test_a.py', [], ['def test_a():']))
  assert.ok(weak('e2e/a.spec.ts', ['timeout: 60_000'], ['timeout: 5_000']))
  assert.ok(weak('vitest.config.ts', ['lines: 50'], ['lines: 80']))
  assert.ok(weak('mypy-baseline.txt', ['new error']))
  assert.equal(weak('src/a.test.ts', ["it('y', () => {", 'expect(a).toBe(1)']), 0)
  const diff = parseDiff('diff --git a/q.sql b/q.sql\n--- a/q.sql\n+++ b/q.sql\n@@ -1 +1 @@\n--- old comment\n+++ new\n')
  assert.deepEqual(diff, { 'q.sql': { added: ['++ new'], removed: ['-- old comment'] } })
})
test('config: mistakes are named, not ignored', () => {
  assert.throws(() => settings({ chekcs: [] }), /unknown setting "chekcs"/)
  assert.throws(() => settings({ risk: { hihg: [] } }), /unknown setting "risk\.hihg"/)
  assert.throws(() => settings({ checks: {} }), /wrong type/)
  assert.deepEqual(settings({ risk: { high: ['a'] } }).risk.medium, [])
})
test('risk follows the configured paths', () => {
  const c = settings({ risk: { high: ['pay/**'], medium: ['lib/**'], access: ['auth/**'] } })
  const level = (path, lines = 10) => classify([file(path)], lines, c).level
  for (const path of ['pay/a.ts', 'auth/a.ts', '.ai-kit/config.json', '.claude/settings.json', '.github/workflows/ci.yml', 'CLAUDE.md']) assert.equal(level(path), 'high', path)
  assert.equal(level('lib/a.ts'), 'medium')
  assert.equal(level('src/a.ts'), 'low')
  assert.equal(level('src/a.ts', 500), 'medium')
  assert.equal(level('pay/a.test.ts'), 'low')
  assert.equal(level('docs/a.md'), 'none')
  assert.equal(classify([file('auth/a.ts')], 1, c).access, true)
  for (const path of ['tests/a.py', 'a_test.go', 'src/a.spec.ts', 'src/test_a.py', 'ATest.java']) assert.ok(isTest(path), path)
  assert.ok(globPattern('src/**/*.{ts,tsx}').test('src/a.ts') && !globPattern('src/*.ts').test('src/b/a.ts'))
})
test('plan: checks follow the files, and what nothing covers is named', () => {
  const c = settings({ checks: [{ name: 'types', run: 'a', when: ['src/**'], quick: true }, { name: 'browser', run: 'b', when: ['src/**'], minRisk: 'medium' }], changedTests: [{ match: ['app/**/*.test.ts'], run: 't {files}', cwd: 'app' }] })
  const names = (files, level, options) => plan(files.map((p) => file(p)), { level }, { c, ...options }).steps.map((s) => s.name)
  assert.deepEqual(names(['src/a.ts'], 'low'), ['documentation', 'types'])
  assert.deepEqual(names(['src/a.ts'], 'high'), ['documentation', 'types', 'browser'])
  assert.deepEqual(names(['src/a.ts'], 'high', { skip: ['browser'] }), ['documentation', 'types'])
  const open = plan([file('other/a.py')], { level: 'low' }, { c })
  assert.match(open.missing.join(), /no configured check covers: other\/a\.py/)
  assert.equal(open.proves, false)
  const files = [file("app/x/it's.test.ts"), file('src/a.ts')]
  assert.deepEqual(quickSteps(files, plan(files, { level: 'low' }, { c }).steps, c).map((s) => s.run), ['node .ai-kit/docs.mjs', 'a', "t 'x/it'\\''s.test.ts'"])
})
test('start summary: only facts of this branch', () => {
  const progress = '# P\n\n## Current batch: `feat/a`\nGoal: x\n\n## Other\ny\n'
  assert.equal(batchNotes(progress, 'feat/a'), 'Goal: x')
  assert.equal(batchNotes(progress, 'feat/b'), '')
  const risk = { level: 'low', reasons: [] }
  assert.equal(brief({ branch: 'main', commits: [], files: [], risk }), '')
  assert.match(brief({ branch: 'feat/a', commits: ['1 a'], files: [file('src/a.ts')], risk, notes: 'Goal: x' }), /feat\/a: 1 commit\(s\) ahead of origin\/main[\s\S]*Goal: x/)
})

// ---------------------------------------------------------------- installed, as processes

const APP = {
  'package.json': { type: 'module', scripts: { test: 'node --test' } },
  'README.md': '# App\nThe sum is in `src/sum.mjs`. An old mistake: `src/gone.mjs`.\n',
  'src/sum.mjs': 'export const sum = (a, b) => a - b\n',
  'src/api.mjs': "import { app } from './app.mjs'\napp.get('/orders/:id', show)\n",
  'src/app.mjs': 'export const app = { get() {} }\n',
  'en.json': '{\n  "cart": {\n    "pay": "Place your order"\n  }\n}\n',
  'src/cart.mjs': "export const label = t('cart.pay')\n",
}
const installed = (work, files = APP) => using(files, (r) => {
  assert.equal(r.kit('install', '--with', 'ci,git-hooks').code, 0)
  r.merged()
  work(r)
})
const TEST = "import assert from 'node:assert/strict'\nimport { test } from 'node:test'\nimport { sum } from './sum.mjs'\ntest('sum', () => assert.equal(sum(1, 2), 3))\n"

test('a change from edit to approval: hooks, checks, regression proof, receipt, verdict', () => installed((r) => {
  const session = (event, extra = {}) => { const { code, out, stdout } = r.hook('session.mjs', { session_id: 's1', ...extra }, event); assert.equal(code, 0, out); return stdout ? JSON.parse(stdout) : null }
  assert.equal(session('start'), null, 'silent on an untouched main')
  r.run('switch', '-qc', 'fix/sum')
  r.write('src/sum.mjs', 'export const sum = (a, b) => a + b\n')
  assert.match(session('stop').reason, /nothing has been verified/)
  assert.equal(session('stop'), null, 'only once')
  // A test that proves nothing does not pass a fix.
  r.write('src/sum.test.mjs', TEST.replace('sum(1, 2), 3', '1, 1'))
  const weak = r.node('.ai-kit/verify.mjs')
  assert.equal(weak.code, 1, weak.out)
  assert.match(weak.out, /not proved/)
  r.write('src/sum.test.mjs', TEST)
  const good = r.node('.ai-kit/verify.mjs')
  assert.equal(good.code, 0, good.out)
  assert.match(good.out, /PASS {2}test[\s\S]*regression proof: proved[\s\S]*PASSED/)
  assert.equal(r.run('worktree', 'list').trim().split('\n').length, 1, 'the temporary checkout is gone')
  r.commit('fix: sum')
  assert.match(r.node('.ai-kit/verify.mjs', ['--batch']).out, /checks: passed[\s\S]*fix: sum/, 'a commit keeps the result')
  assert.match(session('start').hookSpecificOutput.additionalContext, /Branch fix\/sum: 1 commit/)
  const id = r.node('.ai-kit/verify.mjs', ['--status']).out.match(/fingerprint (\w+)/)[1]
  assert.equal(session('audit', { last_assistant_message: 'All good' }).decision, 'block')
  assert.equal(session('audit', { last_assistant_message: `VERDICT: APPROVE\nFINGERPRINT: ${id}` }), null)
  assert.ok(existsSync(join(r.dir, '.git/ai-kit-receipts', `audit-${id}.json`)))
  r.write('src/sum.mjs', 'export const sum = (a, b) => b + a\n')
  assert.match(r.node('.ai-kit/verify.mjs', ['--status']).out, /not run on this content/, 'an edit voids it')
}))
test('verify never says passed when no check of the project covers the change', () => installed((r) => {
  r.write('tool.lua', 'x\n')
  const { out } = r.node('.ai-kit/verify.mjs')
  assert.match(out, /no configured check covers: tool\.lua[\s\S]*PARTIAL/)
}))
test('guard, as a process: answers in the documented format, fails closed, stays repairable', () => installed((r) => {
  const call = (input) => r.hook('guard.mjs', input)
  const bash = (command, more = {}) => ({ tool_name: 'Bash', tool_input: { command }, ...more })
  const answer = JSON.parse(call(bash('git push origin main')).stdout).hookSpecificOutput
  assert.deepEqual([answer.hookEventName, answer.permissionDecision], ['PreToolUse', 'deny'])
  assert.equal(call(bash('ls')).stdout, '')
  assert.match(call({ tool_name: 'Read', tool_input: { file_path: '.env' }, agent_type: 'Explore', cwd: r.dir }).stdout, /deny/)
  for (const broken of ['not json', '{}', '{"tool_name":"Bash"}']) assert.equal(call(broken).code, 2, broken)
  r.write('.ai-kit/config.json', '{ broken')
  assert.equal(call(bash('ls')).code, 2)
  assert.equal(call({ tool_name: 'Edit', tool_input: { file_path: join(r.dir, 'src/sum.mjs') } }).code, 2)
  assert.equal(call({ tool_name: 'Edit', tool_input: { file_path: join(r.dir, '.ai-kit/config.json') } }).code, 0)
}))
test('git hooks: secrets stay out, and main is not pushed to', () => installed((r) => {
  r.write('.env', 'A=1\n')
  assert.throws(() => r.commit('x'), /must not be committed/)
  r.run('rm', '-q', '--cached', '.env')
  const push = (ref) => r.hook('pre-push.mjs', `refs/heads/a 1 ${ref} 2\n`).code
  assert.equal(push('refs/heads/main'), 1)
  assert.equal(push('refs/heads/fix/main'), 0)
}))
test('integrity in CI: a weakened test needs a declared reason', () => installed((r) => {
  r.write('src/sum.test.mjs', TEST); r.merged()
  r.write('src/sum.test.mjs', TEST.replace("test('sum'", "test.skip('sum'")); r.commit('skip')
  assert.equal(r.node('.ai-kit/integrity.mjs', ['--ci']).code, 1)
  r.run('commit', '-q', '--allow-empty', '-m', 'x', '-m', 'Gate-change: the sum moves to another package')
  assert.equal(r.node('.ai-kit/integrity.mjs', ['--ci']).code, 0)
}))
test('docs: new false statements fail, old ones are counted, declared changes pass', () => installed((r) => {
  const docs = (...args) => r.node('.ai-kit/docs.mjs', args)
  const first = docs()
  assert.equal(first.code, 0, first.out)
  assert.match(first.out, /1 statement\(s\) were already wrong/)
  assert.match(docs('--all').out, /OLD .*src\/gone\.mjs/)
  r.write('README.md', r.read('README.md') + 'Run `npm run nothing`, see [x](docs/x.md).\n')
  const bad = docs()
  assert.equal(bad.code, 1)
  assert.match(bad.out, /no script "nothing"[\s\S]*docs\/x\.md does not exist/)
  r.run('checkout', 'README.md')
  // Deleting a file makes the sentence about it false.
  r.run('rm', '-q', 'src/sum.mjs')
  assert.match(docs().out, /WRONG .*src\/sum\.mjs does not exist/)
  r.run('reset', '-q', '--hard')

  r.write('.ai-kit/config.json', { ...JSON.parse(r.read('.ai-kit/config.json')), docs: { impact: [{ when: ['src/api.mjs'], update: ['README.md'], what: 'API changed' }], settings: { pattern: '\\bAPP_[A-Z]+\\b', code: ['src/**'], documentedIn: ['.env.example'] } } })
  r.merged()
  r.write('src/api.mjs', 'export const limit = process.env.APP_LIMIT\n')
  const open = docs()
  assert.equal(open.code, 1)
  assert.match(open.out, /APP_LIMIT is in no document/)
  assert.match(open.out, /DECIDE {2}API changed/)
  r.write('.env.example', 'APP_LIMIT=1\n')
  r.commit('x\n\nDocs-impact: none - the path stays the same')
  assert.equal(docs().code, 0, docs().out)
}))
test('rules: a pattern that matches nothing, and a rule that always loads, are errors', () => installed((r) => {
  r.write('.claude/rules/a.md', '---\npaths:\n  - "server/**"\n---\nx\n')
  r.write('.claude/rules/b.md', 'x\n')
  const { out } = r.node('.ai-kit/docs.mjs')
  assert.match(out, /"server\/\*\*" matches no file/)
  assert.match(out, /b\.md: needs a "paths:" list/)
}))
test('where: definition, endpoint, screen text and document section', () => installed((r) => {
  r.write('.ai-kit/config.json', { ...JSON.parse(r.read('.ai-kit/config.json')), where: { text: ['en.json'] } })
  const where = (term) => r.node('.ai-kit/where.mjs', [term]).out
  assert.match(where('sum'), /definition:\n {2}src\/sum\.mjs:1/)
  assert.match(where('/orders/{order_id}'), /endpoint:\n {2}src\/api\.mjs:2 {2}GET \/orders\/:id/)
  assert.match(where('place your'), /en\.json:3 {2}cart\.pay[\s\S]*text used in:\n {2}src\/cart\.mjs:1/)
  assert.match(where('old mistake'), /document:\n {2}README\.md:1-/)
  assert.match(where('qqqq'), /nothing named/)
}))
test('a fresh installation passes its own checks', () => using(APP, (r) => {
  assert.equal(r.kit('install').code, 0)
  const { code, out } = r.node('.ai-kit/verify.mjs')
  assert.equal(code, 0, out)
  assert.match(out, /PASSED/)
  assert.ok(readdirSync(join(r.dir, '.git/ai-kit-receipts')).some((f) => f.startsWith('verify-')))
}))
