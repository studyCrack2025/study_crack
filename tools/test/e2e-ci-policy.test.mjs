import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { browserJobs, e2eSuiteSelection, smokeSpecs } from '../../studycrack-mobile-app/scripts/e2e-suite-policy.mjs';
import { summarizeResults } from '../../studycrack-mobile-app/scripts/summarize-e2e-results.mjs';

test('smoke and regression partition all files without an opt-out or unknown suite fallback', () => {
  assert.equal(smokeSpecs.length, 3);
  assert.deepEqual(e2eSuiteSelection(), { testMatch: '**/*.spec.mjs', testIgnore: [] });
  const smoke = e2eSuiteSelection('smoke'), regression = e2eSuiteSelection('regression');
  assert.deepEqual(smoke.testMatch, regression.testIgnore);
  assert.deepEqual(smoke.testIgnore, []);
  assert.equal(regression.testMatch, '**/*.spec.mjs');
  assert.throws(() => e2eSuiteSelection('typo'));
});

test('deployment runs calculator checks in their own job and retains the remaining coverage', () => {
  const jobs = browserJobs('all');
  const focus = jobs.filter(job => job.suite === 'calculator');
  assert.deepEqual(focus, [{ label: 'calculator', suite: 'calculator', shard: '1/1' }]);
  const general = jobs.filter(job => job.suite === 'without-calculator');
  assert.deepEqual(general.map(job => job.shard), ['1/6', '2/6', '3/6', '4/6', '5/6', '6/6']);
  assert.ok(general.every(job => job.workers === 2));
  assert.equal(new Set(jobs.map(job => job.label)).size, jobs.length);
  assert.equal(jobs.length, 7);
  const calculator = e2eSuiteSelection('calculator'), rest = e2eSuiteSelection('without-calculator');
  assert.deepEqual(calculator.testMatch, rest.testIgnore);
  assert.deepEqual(calculator.testIgnore, []);
  assert.equal(rest.testMatch, e2eSuiteSelection('all').testMatch);
  assert.deepEqual(browserJobs('web-css'), [{ label: '1', suite: 'web-css', shard: '1/1' }]);
  assert.throws(() => browserJobs('typo'));
});

test('parallel browser jobs preserve one final gate, scope, immutable bytes and failure propagation', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  const prepare = workflow.slice(workflow.indexOf('  prepare:'), workflow.indexOf('  e2e:'));
  const browser = workflow.slice(workflow.indexOf('  e2e:'), workflow.indexOf('  verify:'));
  const verify = workflow.slice(workflow.indexOf('  verify:'), workflow.indexOf('  rollback:'));
  assert.match(workflow, /pull_request:\n    branches: \[dev, main\]/);
  assert.doesNotMatch(workflow, /pull_request_target|continue-on-error/);
  assert.match(workflow, /^env:\n  CI_NODE_VERSION: '24'$/m);
  const runners = [...workflow.matchAll(/^    runs-on: (.+)$/gm)].map(([, runner]) => runner);
  const nodeVersions = [...workflow.matchAll(/^          node-version: (.+)$/gm)].map(([, version]) => version);
  assert.equal(nodeVersions.length, runners.length);
  assert.ok(nodeVersions.length > 0);
  assert.ok(runners.every(runner => runner === 'ubuntu-26.04'));
  assert.ok(nodeVersions.every(version => version === '${{ env.CI_NODE_VERSION }}'));
  assert.doesNotMatch(workflow, /check-latest: true/);
  assert.match(prepare, /github.event_name == 'push' \|\| github.event_name == 'pull_request'/);
  assert.match(prepare, /fetch-depth: 0/);
  assert.match(prepare, /node ..\/tools\/verification-scope.mjs/);
  for (const required of ['npm audit --omit=dev', 'npm run check', 'node --test ../tools/test/*.test.mjs', 'npm run build']) {
    assert.ok(prepare.includes(required), required);
  }
  assert.doesNotMatch(prepare, /test:e2e|playwright install/);
  assert.match(browser, /needs: prepare/);
  assert.match(browser, /fail-fast: false/);
  assert.ok(prepare.includes('browser-matrix: ${{ steps.scope.outputs.browser-matrix }}'));
  assert.ok(browser.includes('include: ${{ fromJSON(needs.prepare.outputs.browser-matrix) }}'));
  assert.ok(browser.includes('PLAYWRIGHT_SUITE: ${{ matrix.suite }}'));
  assert.ok(browser.includes('SHARD: ${{ matrix.shard }}'));
  assert.ok(browser.includes('PLAYWRIGHT_WORKERS: ${{ matrix.workers || 1 }}'));
  assert.ok(browser.includes('--shard="$SHARD" --workers="$PLAYWRIGHT_WORKERS" --retries=0'));
  const tests = browser.indexOf('- name: Test required browser coverage');
  assert.ok(browser.indexOf('- name: Verify candidate bytes before browser tests') < tests);
  assert.ok(browser.indexOf('- name: Verify candidate bytes remained unchanged during browser tests') > tests);
  assert.match(verify, /needs: \[prepare, e2e\]/);
  assert.match(verify, /always\(\) && !cancelled\(\)/);
  assert.match(verify, /PREPARE_RESULT: \$\{\{ needs.prepare.result \}\}/);
  assert.match(verify, /E2E_RESULT: \$\{\{ needs.e2e.result \}\}/);
  assert.ok(verify.includes('test "$PREPARE_RESULT" = success && test "$E2E_RESULT" = success'));
  assert.ok(verify.indexOf('Require every verification job to pass') < verify.indexOf('Seal verified artifact identity'));
  for (const job of [browser, verify]) {
    assert.match(job, /CANDIDATE_DIGEST: .*needs\.prepare\.outputs\.manifest-digest/);
    assert.match(job, /site-release\.mjs verify .*"\$GITHUB_SHA" "\$CANDIDATE_DIGEST"/);
    assert.doesNotMatch(job, /npm run build|site-release\.mjs build/);
  }
  assert.ok(verify.includes("Upload verified public artifact\n        if: github.event_name == 'push' && (github.ref == 'refs/heads/dev' || github.ref == 'refs/heads/main')"));
  assert.doesNotMatch(prepare + browser + verify, /configure-aws-credentials|id-token: write/);
  const config = await readFile(new URL('../../studycrack-mobile-app/playwright.config.mjs', import.meta.url), 'utf8');
  assert.match(config, /fullyParallel: Boolean\(process.env.CI\)/);
  assert.match(config, /retries: 0/);
});

test('pre-PR pushes use release verification without a deployment credential path', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  const deploy = workflow.slice(workflow.indexOf('  deploy:'));
  assert.match(workflow, /push:\n    branches:\n      - main\n      - dev\n      - 'preflight\/\*\*'\n      - dev-jungsi-update/);
  assert.ok(workflow.includes("VERIFICATION_PREFLIGHT: ${{ github.event_name == 'push' && (startsWith(github.ref, 'refs/heads/preflight/') || github.ref == 'refs/heads/dev-jungsi-update') }}"));
  assert.ok(workflow.includes("PLAYWRIGHT_WEBKIT: ${{ matrix.project == 'mobile-webkit' && '1' || '0' }}"));
  assert.ok(workflow.includes('--project="$PLAYWRIGHT_PROJECT"'));
  const condition = deploy.slice(0, deploy.indexOf('    runs-on:'));
  assert.ok(condition.includes("(github.ref == 'refs/heads/dev' || github.ref == 'refs/heads/main') &&"));
  assert.ok(deploy.indexOf('Verify downloaded bytes before obtaining deployment credentials') < deploy.indexOf('Configure AWS credentials'));
});

test('timing report includes nested cases, retries and failures instead of hiding them', () => {
  const report = { stats: { duration: 4000, expected: 1, unexpected: 1, flaky: 1, skipped: 0 }, suites: [{ specs: [{ file: 'one.mjs', tests: [{ status: 'flaky', results: [{ duration: 500 }, { duration: 1000 }] }] }], suites: [{ specs: [{ file: 'two.mjs', tests: [{ status: 'unexpected', results: [{ duration: 2000 }] }] }] }] }] };
  const summary = summarizeResults(report);
  assert.deepEqual(summary.stats, report.stats);
  assert.deepEqual(summary.files, [
    { file: 'two.mjs', tests: 1, duration: 2000, unexpected: 1, flaky: 0 },
    { file: 'one.mjs', tests: 1, duration: 1500, unexpected: 0, flaky: 1 }
  ]);
});

test('browser shards use a lockfile-matched immutable image without runtime downloads', async () => {
  const workflow = await readFile(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  const browser = workflow.slice(workflow.indexOf('  e2e:'), workflow.indexOf('  verify:'));
  const lock = JSON.parse(await readFile(new URL('../../studycrack-mobile-app/package-lock.json', import.meta.url), 'utf8'));
  const image = browser.match(/image: mcr\.microsoft\.com\/playwright:v(\d+\.\d+\.\d+)-noble@sha256:([a-f0-9]{64})\n/);
  assert.ok(image, 'Use an immutable official Playwright image');
  assert.equal(image[1], lock.packages['node_modules/@playwright/test'].version);
  assert.match(browser, /PLAYWRIGHT_BROWSERS_PATH: \/ms-playwright/);
  assert.match(browser, /PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: '1'/);
  assert.match(browser, /shell: bash/);
  assert.doesNotMatch(browser, /playwright install|apt-get|apt install|continue-on-error/);
  const runtime = browser.indexOf('- name: Verify preinstalled browser runtime');
  const tests = browser.indexOf('- name: Test required browser coverage');
  assert.ok(runtime >= 0 && tests > runtime);
  assert.match(browser.slice(runtime, tests), /timeout-minutes: 2\n        run: node scripts\/verify-ci-browser-runtime.mjs/);
  assert.match(browser, /timeout-minutes: 10/);
});

test('browser screenshot paths cannot depend on a developer machine or host filesystem', async () => {
  const root = new URL('../../studycrack-mobile-app/e2e/', import.meta.url);
  const specs = (await readdir(root, { recursive: true })).filter(file => file.endsWith('.spec.mjs'));
  assert.ok(specs.length > 0);
  for (const file of specs) {
    const source = await readFile(new URL(file, root), 'utf8');
    assert.ok(!/\.screenshot\(\s*\{[^}]*\bpath\s*:\s*['"`](?:\/|[A-Za-z]:[\\/])/.test(source), `${file}: save browser screenshots with testInfo.outputPath()`);
  }
});
