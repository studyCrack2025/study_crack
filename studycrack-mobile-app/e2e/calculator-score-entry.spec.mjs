import { expect, test } from '@playwright/test';
import { calculatorAccessFixture, calculatorEmptyStorage, calculatorScoreFixture } from './support/calculator-fixture.mjs';

const path = '/2027-jungsi-consulting/calculator';
const box = (page, title, label) => page.getByRole('textbox', { name: `${title} ${label}`, exact: true });
const group = (page, title) => page.getByRole('group', { name: title, exact: true });
async function setup(page) {
  const state = { calls: [], mode: 'ready', pending: [], allowed: true };
  await page.addInitScript(() => { localStorage.setItem('userId', 'score-entry-student'); localStorage.setItem('userRole', 'student'); });
  await page.route('https://www.googletagmanager.com/**', route => route.abort());
  await page.route('**/js/config.js*', route => route.fulfill({ contentType: 'application/javascript', body: `window.IS_LOCAL=false;window.CONFIG={api:{analysis:'/__score-analysis',consulting:'/__score-core',auth:'/__score-auth'}};` }));
  await page.route('**/__score-auth', route => route.fulfill({ json: { success: true } }));
  await page.route('**/__score-core', route => route.fulfill({ json: calculatorEmptyStorage() }));
  await page.route('**/__score-analysis', async route => {
    const body = route.request().postDataJSON(); state.calls.push(body);
    if (body.type === 'get_calculator_access') return route.fulfill({ json: calculatorAccessFixture({ allowed: state.allowed }) });
    if (body.type === 'get_univ_list_only') return route.fulfill({ json: [{ univName: '예시대학교', majors: ['예시학과'] }] });
    expect(body.type).toBe('get_calculator_score_conversion');
    const response = calculatorScoreFixture(body.data.records);
    if (state.mode === 'error') return route.fulfill({ status: 503, json: { code: 'CALCULATOR_SCORE_UNAVAILABLE' } });
    if (state.mode === 'defer') await new Promise(resolve => state.pending.push(resolve));
    try { await route.fulfill({ json: response }); } catch (_) {}
  });
  await page.goto(path); return state;
}
async function korean(page, score = '130') {
  await page.getByRole('combobox', { name: '국어 선택과목', exact: true }).selectOption('언어와매체');
  await box(page, '국어', '표준점수').fill(score);
}

test('표준점수로 백분위·등급을 자동 표시한 뒤 후보 선택을 연다', async ({ page }, testInfo) => {
  const state = await setup(page);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /지원 후보/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: '계산기 자료 서버 저장', exact: true })).toHaveCount(0);
  await korean(page);
  await expect(box(page, '국어', '백분위')).toHaveValue('96');
  await expect(box(page, '국어', '등급')).toHaveValue('1');
  await expect(page.getByRole('textbox', { name: /원점수/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /가채점/ })).toHaveCount(0);
  await expect(page.locator('.jcalc-metrics input[readonly]')).toHaveCount(8);
  for (const [title, option] of [['수학', '미적분'], ['탐구 1', '사회·문화'], ['탐구 2', '생활과 윤리']]) {
    await page.getByRole('combobox', { name: `${title} 선택과목`, exact: true }).selectOption(option);
    await box(page, title, '표준점수').fill(title === '수학' ? '127' : '65');
  }
  await page.getByRole('combobox', { name: '영어 등급', exact: true }).selectOption('2');
  await page.getByRole('combobox', { name: '한국사 등급', exact: true }).selectOption('1');
  await expect(page.getByRole('button', { name: '이 성적으로 시작하기', exact: true })).toBeEnabled();
  await expect(box(page, '수학', '백분위')).toHaveValue('95');
  await expect(box(page, '수학', '등급')).toHaveValue('1');
  for (const width of [320, 375, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.screenshot({ path: testInfo.outputPath('official-scores.png'), fullPage: true });
  await page.getByRole('button', { name: '이 성적으로 시작하기', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: '대학명 검색', exact: true })).toBeVisible();
  expect(state.calls.filter(row => row.type === 'get_calculator_conversion')).toHaveLength(0);
});

test('백분위 0을 유지하고 미등록 점수·범위 오류와 중복 탐구는 진행을 막는다', async ({ page }) => {
  const state = await setup(page); await korean(page, '45');
  await expect(box(page, '국어', '백분위')).toHaveValue('0');
  await expect(box(page, '국어', '등급')).toHaveValue('9');
  expect(state.calls.find(row => row.type === 'get_calculator_score_conversion').data.records[0]).toEqual({ key: 'kor', opt: '언어와매체', std: 45 });
  await box(page, '국어', '표준점수').fill('138');
  await expect(group(page, '국어').getByRole('alert')).toContainText('성적표의 선택과목과 표준점수');
  await box(page, '국어', '표준점수').fill('201');
  await expect(box(page, '국어', '표준점수')).toHaveAttribute('aria-invalid', 'true');
  await expect(box(page, '국어', '백분위')).toHaveValue('');
  for (const title of ['탐구 1', '탐구 2']) { await page.getByRole('combobox', { name: `${title} 선택과목`, exact: true }).selectOption('사회·문화'); await box(page, title, '표준점수').fill('40'); }
  await expect(page.getByRole('combobox', { name: '탐구 2 선택과목', exact: true })).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button', { name: '이 성적으로 시작하기', exact: true })).toBeDisabled();
});

test('수정 과목의 이전 값은 즉시 숨기고 늦은 응답을 폐기하며 다른 과목은 유지한다', async ({ page }) => {
  const state = await setup(page); await korean(page); await expect(box(page, '국어', '백분위')).toHaveValue('96');
  await page.getByRole('combobox', { name: '탐구 1 선택과목', exact: true }).selectOption('사회·문화'); await box(page, '탐구 1', '표준점수').fill('44');
  await expect(box(page, '탐구 1', '백분위')).toHaveValue('29');
  state.mode = 'defer'; await box(page, '국어', '표준점수').fill('129');
  await expect.poll(() => state.pending.length).toBe(1);
  await box(page, '국어', '표준점수').fill('128');
  await expect(box(page, '국어', '백분위')).toHaveValue(''); await expect(box(page, '탐구 1', '백분위')).toHaveValue('29');
  state.mode = 'ready'; state.pending[0](); await expect(box(page, '국어', '백분위')).toHaveValue('93');
  const calls = state.calls.filter(row => row.type === 'get_calculator_score_conversion');
  expect(calls.at(-1).data.records.map(row => row.key)).toEqual(['kor']);
  await page.getByLabel('탐구 1 선택과목').selectOption('생활과 윤리');
  await expect(box(page, '탐구 1', '등급')).toHaveValue('');
  await expect(box(page, '탐구 1', '등급')).toHaveValue('6');
  await expect(box(page, '탐구 1', '백분위')).toHaveValue('31');
  expect(state.calls.at(-1).data.records).toEqual([{ key: 'inq1', name: '생활과 윤리', std: 44 }]);
});

test('조회 실패는 표준점수를 유지하고 과목 안에서 재시도할 수 있다', async ({ page }) => {
  const state = await setup(page); state.mode = 'error'; await korean(page);
  await expect(group(page, '국어')).toContainText('성적표를 조회하지 못했어요');
  await expect(box(page, '국어', '표준점수')).toHaveValue('130');
  state.mode = 'ready'; await group(page, '국어').getByRole('button', { name: '다시 확인', exact: true }).click();
  await expect(box(page, '국어', '백분위')).toHaveValue('96');
});
