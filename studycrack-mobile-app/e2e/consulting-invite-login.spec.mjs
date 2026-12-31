import { calculatorAccessFixture, calculatorEmptyStorage } from './support/calculator-fixture.mjs';
import { expectCalculatorScoreEntry } from './support/calculator-score-entry.mjs';
import { expect, test } from '@playwright/test';
import { runInNewContext } from 'node:vm';

const startPath = '/2027-jungsi-consulting/start';
const inviteKey = 'sc_jungsi_invite_v1';
const applicationId = 'APP_123e4567-e89b-12d3-a456-426614174000';
const inviteUrl = `${startPath}#app=${applicationId}&invite=${'A'.repeat(43)}`;
const codeInput = page => page.getByLabel('이메일로 받은 10자리 인증코드');
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64');
const fixtureToken = encode({ alg: 'none' }) + '.' + encode({ sub: 'fixture-student', exp: 4070908800 }) + '.synthetic';
const fixtureTokens = { accessToken: fixtureToken, idToken: fixtureToken, userId: 'fixture-student' };

async function prepare(page, { productType, returning = false } = {}) {
  const api = { active: false, claimed: false, calls: [] };
  const response = await page.request.get('/js/config.js');
  expect(response.ok()).toBe(true);
  const settings = { window: { location: { hostname: 'dev.studycrack.co.kr' } } };
  runInNewContext(await response.text(), settings);
  await page.addInitScript(({ accessToken: token }) => {
    class Pool {
      constructor(options) { this.storage = options.Storage; }
      getCurrentUser() { return null; }
    }
    class User {
      authenticateUser(_details, callbacks) {
        queueMicrotask(() => callbacks.onSuccess({
          getAccessToken: () => ({ getJwtToken: () => token }),
          getIdToken: () => ({ getJwtToken: () => token, payload: { sub: 'fixture-student' } }),
          getRefreshToken: () => ({ getToken: () => 'synthetic-refresh' })
        }));
      }
      signOut() {}
    }
    window.AmazonCognitoIdentity = { CognitoUserPool: Pool, CognitoUser: User,
      AuthenticationDetails: class { constructor(value) { Object.assign(this, value); } } };
  }, fixtureTokens);
  await page.route(/https:\/\/(?:www\.googletagmanager\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|cdnjs\.cloudflare\.com)\//, route => route.abort());
  await page.route('https://cdn.jsdelivr.net/npm/amazon-cognito-identity-js@*/dist/amazon-cognito-identity.min.js', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('**/js/config.js*', route => {
    const origin = new URL(route.request().url()).origin;
    return route.fulfill({ contentType: 'application/javascript', body: `window.IS_LOCAL = false; window.CONFIG = ${JSON.stringify({
      autoTutorialEnabled: settings.window.CONFIG.autoTutorialEnabled,
      api: { analysis: origin + '/synthetic/analysis', auth: origin + '/synthetic/auth', user: origin + '/synthetic/user', noti: origin + '/synthetic/noti', consulting: origin + '/synthetic/consulting', consultingPublic: origin + '/synthetic/consulting-public' },
      cognito: { userPoolId: 'synthetic_pool', clientId: 'synthetic-client' },
      social: { callbackUrl: origin + '/social-callback', google: { clientId: 'synthetic-google' }, naver: { clientId: 'synthetic-naver' } }
    })};` });
  });
  for (const authorize of ['https://accounts.google.com/o/oauth2/v2/auth*', 'https://nid.naver.com/oauth2.0/authorize*']) {
    await page.route(authorize, route => {
      const request = new URL(route.request().url());
      const callback = new URL(request.searchParams.get('redirect_uri'));
      callback.search = new URLSearchParams({ code: 'synthetic-code', state: request.searchParams.get('state') }).toString();
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><script>location.replace(' + JSON.stringify(callback.href) + ')</script>' });
    });
  }
  await page.route('**/synthetic/**', async route => {
    const body = route.request().postDataJSON();
    api.calls.push({ type: body.type, data: body.data });
    const reply = json => route.fulfill({ json });
    if (returning && ['send_pw_reset_code', 'reset_password'].includes(body.type)) {
      expect(body.email).toBe('student@example.invalid');
      return reply({ success: true });
    }
    if (body.type === 'register_login_cookies' || body.type === 'social_callback') {
      api.active = true;
      return reply({ success: true, ...fixtureTokens, isNewUser: false });
    }
    if (body.type === 'logout') { api.active = false; return reply({ success: true }); }
    if (body.type === 'get_user_reviews') return reply([]);
    if (body.type === 'public_preflight_v2_consulting_invite') {
      return reply({ success: true, data: { ...(productType ? { productType } : {}), maskedEmail: 's***@example.invalid', maskedPhone: '010-****-0000', expiresAt: '2099-01-01T00:00:00.000Z' } });
    }
    if (!api.active) return route.fulfill({ status: 401, json: { success: false, code: 'AUTH_SESSION_EXPIRED' } });
    if (body.type === 'silent_refresh') return reply({ success: true, ...fixtureTokens });
    if (body.type === 'get_login_profile') return reply({ role: 'student', name: '합성 학생', computedTier: returning ? 'free' : 'standard', tutorialRewardClaimed: !returning });
    if (body.type === 'student_get_notifications') return reply({ notifications: [] });
    if (returning && body.type === 'student_get_v2_consulting_home') {
      expect(body.data).toEqual({});
      const steps = ['onboarding', 'survey', 'materials', 'written_consultation', 'report', 'final_call'];
      return reply({ success: true, data: {
        available: true, workflowState: 'WRITTEN_SESSION_COMPLETED', nextAction: 'WAIT_FOR_REPORT', nextDueAt: null,
        writtenHistoryAvailable: true, session: null, report: null, alerts: [],
        progress: steps.map((step, i) => ({ step, status: i < 4 ? 'completed' : i === 4 ? 'current' : 'upcoming' }))
      } });
    }
    if (returning && body.type === 'student_get_report_reference_id') return reply({ success: true, data: { caseId: 'CASE_synthetic', loginId: null, version: null } });
    if (body.type === 'student_get_v2_consulting_invite_status') {
      expect(body.data.applicationId).toBe(applicationId);
      return reply({ success: true, data: { ...(productType ? { productType } : {}), linked: api.claimed, maskedEmail: 's***@example.invalid', maskedPhone: '010-****-0000', expiresAt: '2099-01-01T00:00:00.000Z' } });
    }
    if (body.type === 'student_claim_v2_consulting_invite' && productType === 'calculator') {
      expect(body.data.applicationId).toBe(applicationId); expect(body.data.code).toBe('0000000042'); api.claimed = true;
      return reply({ success: true, data: { productType: 'calculator', caseId: null, applicationId } });
    }
    if (body.type === 'get_calculator_access' && productType === 'calculator') return reply(calculatorAccessFixture({ allowed: api.claimed, applicationId }));
    if (body.type === 'student_get_calculator_input' && productType === 'calculator') return reply(calculatorEmptyStorage(applicationId));
    if (body.type === 'get_univ_list_only' && productType === 'calculator') return reply([]);
    if (body.type === 'student_get_calculator_applications' && productType === 'calculator') return reply({ success: true, data: { contractVersion: 'calculator-applications-v1', items: [], hasMore: false, needsReview: false, accountEmailMask: null } });
    throw new Error('Unexpected synthetic request: ' + body.type);
  });
  page.on('dialog', dialog => dialog.accept());
  if (returning) return { api };
  await page.goto(inviteUrl, { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('link', { name: '로그인', exact: true })).toBeVisible();
  const pending = await page.evaluate(key => sessionStorage.getItem(key), inviteKey);
  await page.getByRole('link', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/login\?returnUrl=/);
  return { api, pending };
}

for (const mode of ['login', 'reset', 'ordinary-reset']) test('기존 계정으로 정시 상담 복귀 · ' + mode, async ({ page }) => {
  const { api } = await prepare(page, { returning: true });
  await page.setViewportSize({ width: mode === 'login' ? 1280 : 320, height: 820 });
  const ordinary = mode === 'ordinary-reset';
  await page.goto(ordinary ? '/login' : '/login?returnUrl=%2F2027-jungsi-consulting%2Fhome&consultingReturn=' + mode);
  await page.evaluate(key => sessionStorage.setItem(key, JSON.stringify({ applicationId: 'previous', token: 'expired' })), inviteKey);
  if (!ordinary) {
    await expect(page.getByRole('heading', { name: '정시 컨설팅 로그인' })).toBeVisible();
    await expect(page.locator('#signupLink')).toBeHidden();
    await expect(page.locator('.social-btn-group')).toBeHidden();
  }
  expect(api.calls).toHaveLength(0);
  if (mode !== 'login') {
    if (ordinary) await page.getByText('비밀번호 찾기', { exact: true }).click();
    await page.locator('#forgotPwEmail').fill('student@example.invalid');
    await page.locator('#reqResetBtn').click();
    await page.locator('#forgotPwCode').fill('123456');
    await page.locator('#forgotPwNew').fill('Synthetic1!');
    await page.locator('#forgotPwConfirm').fill('Synthetic1!');
    await page.locator('#forgotPwStep2 .auth-btn').click();
    await expect(page.locator('#forgotPwModal')).toBeHidden();
    await expect(page.locator('#email')).toHaveValue('student@example.invalid');
    await expect(page.locator('#password')).toHaveValue('');
    if (ordinary) await page.getByLabel('로그인 후 정시 컨설팅으로 이동').check();
    expect(api.calls.map(call => call.type)).toEqual(['send_pw_reset_code', 'reset_password']);
  } else {
    await page.locator('#email').fill('student@example.invalid');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.locator('#password').fill('Synthetic1!');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(/\/2027-jungsi-consulting\/home$/);
  await expect(page.getByRole('heading', { name: '나의 정시 컨설팅' })).toBeVisible();
  await expect(page.getByRole('region', { name: '서면상담 대화' }).getByRole('link')).toHaveAttribute('href', '/2027-jungsi-consulting/written-session');
  expect(await page.evaluate(key => sessionStorage.getItem(key), inviteKey)).toBeNull();
  expect(api.calls.some(r => r.type.includes('claim') || r.type.includes('signup'))).toBe(false);
});

test('튜토리얼 미완료 학생의 일반 로그인·새로고침·새 탭은 홈을 유지하고 로그아웃할 수 있다', async ({ page, context, baseURL }) => {
  const { api } = await prepare(page, { returning: true });
  const home = new URL('/', baseURL).href;
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/login');
  await page.locator('#email').fill('student@example.invalid');
  await page.locator('#password').fill('Synthetic1!');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(home);
  await expect(page.locator('#logoutBtn')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('tutorial_completed'))).toBeNull();
  const promotion = page.locator('#homeConsultingPromo');
  await expect(promotion).toBeVisible();
  await promotion.getByRole('button', { name: '오늘 하루 보지 않기', exact: true }).click();
  await expect(promotion).toBeHidden();
  const identityCount = () => api.calls.filter(call => call.type === 'get_login_profile').length;
  const before = identityCount();
  await page.evaluate(() => sessionStorage.removeItem('post_login_identity_skip_until'));
  await page.reload();
  await expect.poll(identityCount).toBeGreaterThan(before);
  expect(await page.evaluate(() => resolveUserIdentity('none'))).toBe(true);
  await expect(page).toHaveURL(home);

  const nextTab = await context.newPage();
  try {
    const { api: restored } = await prepare(nextTab, { returning: true });
    restored.active = true;
    await nextTab.setViewportSize({ width: 1280, height: 900 });
    await nextTab.goto('/');
    await expect.poll(() => restored.calls.some(call => call.type === 'get_login_profile')).toBe(true);
    expect(await nextTab.evaluate(() => resolveUserIdentity('none'))).toBe(true);
    await expect(nextTab).toHaveURL(home);
    await expect(nextTab.locator('#logoutBtn')).toBeVisible();
    await Promise.all([
      nextTab.waitForEvent('framenavigated', frame => frame === nextTab.mainFrame()),
      nextTab.locator('#logoutBtn').click()
    ]);
    await nextTab.waitForLoadState('domcontentloaded');
    await expect.poll(() => restored.calls.some(call => call.type === 'logout')).toBe(true);
    await expect(nextTab).toHaveURL(home);
    await expect(nextTab.locator('#loginBtn')).toBeVisible();
    await expect(nextTab.locator('#logoutBtn')).toBeHidden();
    expect(await nextTab.evaluate(() => localStorage.getItem('userId'))).toBeNull();
  } finally {
    await nextTab.close();
  }
});

async function passwordLogin(page) {
  await page.getByPlaceholder('이메일', { exact: true }).fill('student@example.invalid');
  await page.getByPlaceholder('비밀번호', { exact: true }).fill('Synthetic1!');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(startPath + '$'));
  await expect(codeInput(page)).toBeVisible();
}

for (const event of ['pageshow', 'storage']) test(`초대 로그인 뒤 ${event} 세션 변경은 초대만 유지하고 이전 계정 데이터는 제거한다`, async ({ page }) => {
  const { api, pending } = await prepare(page);
  await passwordLogin(page);
  const statusCount = () => api.calls.filter(call => call.type === 'student_get_v2_consulting_invite_status').length;
  const beforeRestore = statusCount();
  await page.evaluate(event => {
    sessionStorage.setItem('accessToken', 'previous-account-access');
    sessionStorage.setItem('idToken', 'previous-account-id');
    sessionStorage.setItem('deleteConfirmToken', 'previous-account-confirmation');
    localStorage.setItem('sc_session_epoch', 'fixture-completed-login');
    window.dispatchEvent(event === 'pageshow'
      ? new PageTransitionEvent('pageshow', { persisted: true })
      : new StorageEvent('storage', { key: 'sc_session_epoch', newValue: 'fixture-completed-login' }));
  }, event);
  await expect.poll(statusCount).toBeGreaterThan(beforeRestore);
  await expect(codeInput(page)).toBeVisible();
  await expect(page.getByText('유효한 초대 정보를 찾을 수 없습니다.', { exact: false })).toHaveCount(0);
  expect(await page.evaluate(key => sessionStorage.getItem(key), inviteKey)).toBe(pending);
  expect(await page.evaluate(() => sessionStorage.getItem('deleteConfirmToken'))).toBeNull();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(codeInput(page)).toBeVisible();
  expect(api.calls.filter(call => call.type === 'student_get_v2_consulting_invite_status').length).toBeGreaterThanOrEqual(2);
  expect(api.calls.filter(call => call.type === 'student_claim_v2_consulting_invite')).toHaveLength(0);
  expect(await page.evaluate(key => localStorage.getItem(key), inviteKey)).toBeNull();
});

for (const provider of ['Google', 'Naver']) test(`첫 초대는 실제 공통 ${provider} 로그인 복귀 후 링크를 다시 열지 않고 코드를 입력한다`, async ({ page }) => {
  const { api, pending } = await prepare(page);
  await page.locator('#socialBtn' + provider).click();
  await expect(page).toHaveURL(new RegExp(startPath + '$'));
  await expect(codeInput(page)).toBeVisible();
  expect(await page.evaluate(key => sessionStorage.getItem(key), inviteKey)).toBe(pending);
  expect(api.calls.filter(call => call.type === 'social_callback')).toHaveLength(1);
  expect(api.calls.filter(call => call.type === 'student_claim_v2_consulting_invite')).toHaveLength(0);
});

test('초대 로그인 후 명시적으로 로그아웃하면 초대와 로그인 정보가 모두 지워진다', async ({ page }) => {
  const { api } = await prepare(page);
  await passwordLogin(page);
  await page.evaluate(() => { void performClientLogout('/login'); });
  await expect(page).toHaveURL(/\/login$/);
  expect(await page.evaluate(key => sessionStorage.getItem(key), inviteKey)).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('userId'))).toBeNull();
  expect(api.calls.filter(call => call.type === 'logout')).toHaveLength(1);
});

test('계산기 승인 링크에서 로그인·이메일10자리 코드 인증 후 계산기로 이동하고 재접속 시 다시 인증하지 않는다', async ({ page }) => {
  const { api } = await prepare(page, { productType: 'calculator' }); await passwordLogin(page);
  await expect(page.getByRole('heading', { name: '합격 계산기 이용 인증' })).toBeVisible();
  await codeInput(page).fill('0000000042'); await page.getByRole('button', { name: '유료회원 인증하고 시작하기', exact: true }).click();
  await expect(page).toHaveURL(/\/2027-jungsi-consulting\/calculator$/);
  await expectCalculatorScoreEntry(page);
  expect(api.calls.filter(x => x.type === 'student_claim_v2_consulting_invite')).toHaveLength(1);
  await page.reload();
  await expectCalculatorScoreEntry(page);
  expect(api.calls.filter(x => x.type === 'student_claim_v2_consulting_invite')).toHaveLength(1);
});
