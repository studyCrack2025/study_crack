import { expect, test } from '@playwright/test';

const applicationId = 'APP_123e4567-e89b-12d3-a456-426614174000';
const bankTransfer = { bankName: '시험은행', accountNumber: '000-000-000000', accountHolder: '시험사업자' };
async function prepare(page, options = {}) {
  const state = { submits: [], lookups: [], attributionRequests: [], application: null, amount: 200000, attributionVersion: 2, ...options };
  state.now = options.now || '2026-11-19T09:00:00.000Z';
  if (options.now) {
    await page.clock.install({ time: new Date(Date.parse(state.now) - 60000) });
    await page.clock.pauseAt(new Date(state.now));
  } else await page.clock.setFixedTime(new Date(state.now));
  function receiptResponse() {
    const app = state.application;
    const paymentStatus = app.applicationState !== 'PAYMENT_REVIEW' || app.paymentOnHold ? 'inactive' : state.paymentStatus || 'open';
    return { ...app, paymentStatus, serverTime: state.now, bankTransfer: paymentStatus === 'open' ? app.bankTransfer : undefined };
  }
  await page.addInitScript(({ denied }) => {
    window.enrollmentCopiedValues = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => {
      if (denied) throw new Error('Clipboard denied');
      window.enrollmentCopiedValues.push(text);
    } } });
  }, { denied: Boolean(options.clipboardDenied) });
  await page.route('**/gtm.js*', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
  await page.route('**/js/config.js*', route => route.fulfill({ contentType: 'application/javascript', body: "window.IS_LOCAL=false;window.CONFIG={api:{consultingPublic:'/__enrollment',consulting:'/__consulting',auth:'/__auth'}};" }));
  await page.route('**/__enrollment', async route => {
    const { type, data } = route.request().postDataJSON();
    if (type === 'get_v2_consulting_campaign') return route.fulfill({ json: { success: true, data: { campaignSlug: '2027-jungsi-consulting', admissionYear: 2027, enrollmentStatus: 'open', ...(state.attribution ? { attributionFormEntry: 'entry.123456' } : {}), applicationUrl: 'https://docs.google.com/forms/d/e/synthetic/viewform' } } });
    if (type === 'create_consulting_ad_attribution') {
      state.attributionRequests.push(data);
      if (state.deferAttribution) await new Promise(resolve => { state.releaseAttribution = resolve; });
      if (state.failAttribution) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ json: { success: true, data: { token: data.productType === 'calculator' ? 'synthetic-calculator-token' : 'synthetic-signed-token', productType: data.productType, expiresAt: '2030-01-01T00:00:00.000Z' } } });
    }
    if (type === 'get_site_enrollment') {
      if (state.salesClosed) return route.fulfill({ status: 409, json: { success: false, code: 'CALCULATOR_SALES_CLOSED' } });
      if (state.unavailable) return route.fulfill({ status: 503, json: { success: false, code: 'CALCULATOR_DATA_NOT_READY' } });
      expect(data.formVersion).toBe(2);
      return route.fulfill({ json: { success: true, data: { productType: data.productType, productName: data.productType === 'calculator' ? '2027 정시 합격 계산기' : '2027 정시 컨설팅', amount: data.productType === 'calculator' ? 25000 : state.amount, earlybird: data.productType === 'consulting' && state.amount === 200000, ...(data.productType === 'calculator' ? { accessEndsAt: '2027-01-07T14:59:59.999Z', paymentDueAt: '2027-01-06T09:00:00.000Z' } : {}), bankTransfer: state.bankTransfer || bankTransfer, formVersion: state.oldContract ? 1 : 2, ...(!state.oldContract && !state.legacyTracking && state.attributionVersion === 2 ? { attributionVersion: 2 } : {}), consentRevision: state.oldContract ? 'JUNGSI_SITE_2027_V1' : 'JUNGSI_SITE_2027_V2' } } });
    }
    if (type === 'public_submit_site_application') {
      if (state.closeOnSubmit) return route.fulfill({ status: 409, json: { success: false, code: 'CALCULATOR_SALES_CLOSED' } });
      state.submits.push(data);
      if (state.submits.length === 1 && state.rejectFirst) return route.fulfill(state.rejectFirst);
      if (state.priceChanged) { state.amount = 300000; return route.fulfill({ status: 409, json: { success: false, code: 'PRICE_CHANGED' } }); }
      const application = { applicationId, productType: data.productType, productName: data.productType === 'calculator' ? '2027 정시 합격 계산기' : '2027 정시 컨설팅', amount: data.acceptedAmount, ...(data.productType === 'calculator' ? { accessEndsAt: '2027-01-07T14:59:59.999Z', paymentDueAt: '2027-01-06T09:00:00.000Z' } : {}), ...(data.productType === 'consulting' && data.acceptedAmount === 200000 ? { paymentDueAt: '2026-12-18T14:59:59.999Z' } : {}), bankTransfer: state.bankTransfer || bankTransfer, maskedEmail: 's***@example.invalid', applicationState: 'PAYMENT_REVIEW' };
      if (state.commitAfterLookup && state.submits.length === 1) {
        state.commitFirst = () => { state.application = application; };
        return route.abort('failed');
      }
      if (state.commitAfterLookup && state.application && data.requestKey === state.submits[0].requestKey && data.token === state.submits[0].token) {
        return route.fulfill({ json: { success: true, data: receiptResponse() } });
      }
      state.application = application;
      if (state.submits.length === 1 && state.replaceFirstReply) return route.fulfill(state.replaceFirstReply);
      if (state.loseReply) return route.abort('failed');
      return route.fulfill({ status: 202, json: { success: true, data: receiptResponse() } });
    }
    if (type === 'public_get_site_application') {
      state.lookups.push(data);
      if (state.deferLookup) await new Promise(resolve => { state.releaseLookup = resolve; });
      if (state.lookupUnavailable) return route.fulfill({ status: 503, json: { success: false } });
      return route.fulfill({ status: state.application ? 200 : 404, json: state.application ? { success: true, data: receiptResponse() } : { success: false, code: 'SITE_APPLICATION_NOT_FOUND' } });
    }
    throw new Error(`Unexpected request: ${type}`);
  });
  await page.goto(options.landing || '/2027-jungsi-consulting#consulting');
  return state;
}
async function fill(page, productType = 'consulting') {
  await page.getByLabel(productType === 'calculator' ? '이용자 이름' : '학생 이름', { exact: true }).fill('홍길동');
  await page.getByLabel('연락처', { exact: true }).fill('010-1234-5678');
  await page.getByLabel('이메일', { exact: true }).fill('synthetic@example.invalid');
  await page.getByLabel('입금자명', { exact: true }).fill('홍길동');
  if (productType === 'consulting') {
    await page.getByRole('combobox', { name: '연락처의 본인·대리인 구분', exact: true }).selectOption('self');
    await page.getByRole('combobox', { name: '입금자와의 관계', exact: true }).selectOption('self');
  }
  await page.locator('[name="privacyConsent"]').check();
  await page.locator('[name="termsConsent"]').check();
}
test('site applications receive product-specific tokens and switching products does not transfer the ad campaign', async ({ page }) => {
  const state = await prepare(page, { landing: '/2027-jungsi-consulting?utm_source=google&utm_id=consulting1&utm_content=creative1' });
  await expect(page.getByRole('tab', { name: '합격 계산기', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: '정시 컨설팅', exact: true }).click();
  await page.locator('#consultingApply').click(); await fill(page);
  await page.evaluate(() => { const form = document.getElementById('jungsiEnrollmentForm'); form.requestSubmit(); form.requestSubmit(); });
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(1); expect(state.submits[0].attributionToken).toBe('synthetic-signed-token');
  const completedEvents = () => page.evaluate(() => window.dataLayer.filter(entry => entry.event === 'sc_consulting_application_completed'));
  expect(await completedEvents()).toEqual([{ event: 'sc_consulting_application_completed' }]);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('sc_jungsi_application_v1')))).toMatchObject({ receiptState: 'saved', completionReported: true });
  expect(state.attributionRequests[0]).toEqual({ productType: 'consulting', source: 'google', campaignId: 'consulting1', creativeId: 'creative1' });
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click(); await page.locator('#calculatorApply').click();
  await page.getByRole('button', { name: '새 신청 작성', exact: true }).click(); await fill(page, 'calculator');
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiReceiptProduct')).toHaveText('2027 정시 합격 계산기');
  expect(state.submits).toHaveLength(2); expect(state.submits[1].attributionToken).toBe('synthetic-calculator-token');
  expect(await completedEvents()).toHaveLength(1);
  expect(state.attributionRequests[1]).toEqual({ productType: 'calculator', source: 'unknown', campaignId: null, creativeId: null });
});

test('Meta calculator ads stay on site and carry only the calculator campaign', async ({ page }) => {
  const state = await prepare(page, { landing: '/2027-jungsi-consulting?utm_source=meta&utm_product=calculator&utm_id=calculator1&utm_content=calc1#calculator' });
  await page.locator('#calculatorApply').click(); await fill(page, 'calculator'); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits[0].attributionToken).toBe('synthetic-calculator-token');
  expect(state.attributionRequests).toEqual([{ productType: 'calculator', source: 'meta', campaignId: 'calculator1', creativeId: 'calc1' }]);
  await expect(page.locator('#jungsiGoogleForm')).toBeHidden();
});

test('tracking outages and an older backend both preserve ordinary site submissions', async ({ page }) => {
  const state = await prepare(page, { failAttribution: true });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(1); expect(state.submits[0]).not.toHaveProperty('attributionToken');
  expect(state.attributionRequests).toHaveLength(1);
  state.legacyTracking = true;
  await page.getByRole('button', { name: '새 신청 작성', exact: true }).click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(2); expect(state.submits[1]).not.toHaveProperty('attributionToken');
  expect(state.attributionRequests).toHaveLength(1);
});

test('closing the modal during token lookup prevents a stale application submission', async ({ page }) => {
  const state = await prepare(page, { deferAttribution: true });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect.poll(() => state.attributionRequests.length).toBe(1);
  await expect(page.locator('#jungsiEnrollmentSubmit')).toBeDisabled();
  await page.locator('#jungsiEnrollment').getByRole('button', { name: '닫기', exact: true }).click();
  state.releaseAttribution(); await expect(page.locator('#jungsiEnrollment')).not.toBeVisible();
  await page.locator('#consultingApply').click(); await expect(page.locator('#jungsiEnrollmentSubmit')).toBeEnabled();
  expect(state.submits).toHaveLength(0);
  expect(state.lookups).toHaveLength(0);
  expect(await page.evaluate(() => sessionStorage.getItem('sc_jungsi_application_v1'))).toBeNull();
});
test('두 상품의 신청서 하단 닫기는 모바일·데스크톱에서 제출 없이 닫고 신청 버튼으로 돌아간다', async ({ page }, testInfo) => {
  const state = await prepare(page);
  for (const [width, height] of [[390, 844], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    for (const [tab, id] of [['정시 컨설팅', 'consultingApply'], ['합격 계산기', 'calculatorApply']]) {
      await page.getByRole('tab', { name: tab, exact: true }).click();
      const trigger = page.locator(`#${id}`);
      await trigger.click();
      await expect(page.locator('#jungsiEnrollmentSubmit')).toBeEnabled();
      const close = page.locator('#jungsiEnrollment').getByRole('button', { name: '닫기', exact: true });
      await close.scrollIntoViewIfNeeded();
      await expect(close).toBeInViewport();
      expect((await close.boundingBox()).height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: testInfo.outputPath(`${id}-bottom-close-${width}.png`) });
      await close.click();
      await expect(page.locator('#jungsiEnrollment')).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  }
  expect(state.submits).toHaveLength(0);
});
test('두 상품은 사이트에서 동의·접수·입금·가입 안내로 연결되고 중복 클릭은 한 번만 저장한다', async ({ page }, testInfo) => {
  const state = await prepare(page);
  await page.locator('#consultingApply').click();
  await expect(page.locator('#jungsiEnrollmentFields input').first()).toBeEnabled();
  await expect(page.locator('#jungsiEnrollmentPrice')).toContainText('200,000원');
  await fill(page);
  await page.evaluate(() => { const form = document.getElementById('jungsiEnrollmentForm'); form.requestSubmit(); form.requestSubmit(); });
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(1); expect(state.submits[0].productType).toBe('consulting');
  expect(state.submits[0].formVersion).toBe(2); expect(state.submits[0].consentRevision).toBe('JUNGSI_SITE_2027_V2');
  await expect(page.locator('#jungsiReceiptBankName')).toHaveText('시험은행');
  await expect(page.locator('#jungsiReceiptAccountNumber')).toHaveText('000-000-000000');
  await expect(page.locator('#jungsiReceiptAccountHolder')).toHaveText('시험사업자');
  await expect(page.locator('#jungsiEnrollmentReceipt').getByRole('link', { name: '회원가입', exact: true })).toHaveAttribute('href', '/signup?returnUrl=%2F2027-jungsi-consulting%2Fstart');
  const stored = await page.evaluate(() => sessionStorage.getItem('sc_jungsi_application_v1'));
  for (const value of ['홍길동', '010-1234-5678', 'synthetic@example.invalid']) expect(stored).not.toContain(value);
  expect(await page.locator('#jungsiEnrollment').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('application-receipt.png') });
  await page.locator('#jungsiEnrollment').getByRole('button', { name: '닫기', exact: true }).click();
  await expect(page.locator('#consultingApply')).toBeFocused();
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click();
  await page.locator('#calculatorApply').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  await page.getByRole('button', { name: '새 신청 작성', exact: true }).click();
  await expect(page.locator('#jungsiEnrollmentPrice')).toContainText('25,000원');
  await fill(page, 'calculator'); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiReceiptProduct')).toHaveText('2027 정시 합격 계산기');
  expect(state.submits).toHaveLength(2); expect(state.submits[1].acceptedAmount).toBe(25000);
  await page.locator('#jungsiEnrollment').getByRole('button', { name: '닫기', exact: true }).click();
  await expect(page.locator('#calculatorApply')).toBeFocused();
});
test('응답 유실·새로고침·로그인 시작 후에는 저장한 접수를 조회하며 다시 제출하지 않는다', async ({ page }) => {
  const state = await prepare(page, { loseReply: true });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('신청 결과를 확인하지 못했습니다.');
  await page.locator('#jungsiEnrollmentRecover').click(); await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  await page.evaluate(() => { window.beginClientLogin(); });
  await page.goto('/2027-jungsi-consulting#application');
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  await page.reload(); await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(1);
});
test('입력 거절 후 존재하지 않는 접수증을 조회하지 않고 바로 수정해 신청한다', async ({ page }) => {
  const state = await prepare(page, { rejectFirst: { status: 400, json: { success: false, code: 'APPLICATION_INPUT_INVALID' } } });
  await page.locator('#consultingApply').click(); await fill(page);
  const phone = page.getByLabel('연락처', { exact: true });
  await phone.fill('010-1234-567');
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('연락처');
  await expect(phone).toHaveValue('010-1234-567');
  await expect(phone).toBeEditable();
  await expect(page.locator('[name="privacyConsent"]')).toBeChecked();
  await expect(page.locator('[name="termsConsent"]')).toBeChecked();
  await expect(page.locator('#jungsiEnrollmentRecover')).toBeHidden();
  expect(await page.evaluate(() => sessionStorage.getItem('sc_jungsi_application_v1'))).toBeNull();
  await phone.fill('010-1234-5678');
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.lookups).toHaveLength(0);
  expect(state.submits).toHaveLength(2);
  expect(state.submits[1].phone).toBe('010-1234-5678');
});

test('이전 접수증이 사라져도 신청하기로 진입하면 작성할 수 있고 새 접수는 확인 후 한 번만 보낸다', async ({ page }) => {
  const state = await prepare(page);
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  state.application = null;
  await page.locator('#consultingApply').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('새 신청서');
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeHidden();
  await expect(page.locator('#jungsiEnrollmentRecover')).toBeVisible();
  expect(state.lookups).toHaveLength(1);
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  await page.reload();
  await page.locator('#consultingApply').click(); await fill(page);
  expect(state.lookups).toHaveLength(1);
  page.once('dialog', alert => alert.dismiss());
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentForm')).toBeVisible();
  expect(state.submits).toHaveLength(1);
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('sc_jungsi_application_v1')))).toMatchObject({
    requestKey: state.submits[0].requestKey, token: state.submits[0].token, receiptState: 'review_required'
  });
  page.once('dialog', alert => alert.accept());
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(2);
  expect(state.submits[1].requestKey).not.toBe(state.submits[0].requestKey);
  expect(state.submits[1].token).not.toBe(state.submits[0].token);
});

test('접수 조회 장애 때는 새 신청을 유도하지 않고 기존 접수증을 복구한다', async ({ page }) => {
  const state = await prepare(page, { lookupUnavailable: true });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  await page.locator('#consultingApply').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('저장 결과를 아직 확인하지 못했습니다.');
  await expect(page.locator('#jungsiEnrollmentForm')).toBeHidden();
  await expect(page.locator('#jungsiEnrollmentNew')).toBeHidden();
  state.lookupUnavailable = false;
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.lookups).toHaveLength(2);
  expect(state.lookups[1]).toEqual(state.lookups[0]);
  expect(state.submits).toHaveLength(1);
});

test('계산기 접수 미확인 상태에서 컨설팅을 선택하면 컨설팅 신청서가 열리고 기존 접수도 다시 확인할 수 있다', async ({ page }) => {
  const state = await prepare(page, { commitAfterLookup: true });
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click();
  await page.locator('#calculatorApply').click(); await fill(page, 'calculator');
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('신청 결과를 확인하지 못했습니다.');
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  await page.getByRole('tab', { name: '정시 컨설팅', exact: true }).click();
  await page.locator('#consultingApply').click();
  await expect(page.locator('#jungsiEnrollmentPrice')).toContainText('200,000원');
  await expect(page.getByLabel('학생 이름', { exact: true })).toHaveValue('');
  await expect(page.locator('[name="termsConsent"]')).not.toBeChecked();
  state.commitFirst();
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiReceiptProduct')).toHaveText('2027 정시 합격 계산기');
  expect(state.lookups).toHaveLength(2);
  expect(state.lookups[1]).toEqual(state.lookups[0]);
  expect(state.submits).toHaveLength(1);
});

test('저장 직전 조회가 404여도 재시도는 같은 요청으로 늦게 저장된 접수를 복구한다', async ({ page }) => {
  const state = await prepare(page, { commitAfterLookup: true });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('신청 결과를 확인하지 못했습니다.');
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiEnrollmentPrice')).toContainText('200,000원');
  expect(state.application).toBeNull();
  state.commitFirst();
  await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(2);
  expect(state.submits[1]).toMatchObject({ requestKey: state.submits[0].requestKey, token: state.submits[0].token });
});
test('첫 저장 404 후 입력과 동의를 유지하고 같은 신청 키로 다시 제출한다', async ({ page }) => {
  const state = await prepare(page, { rejectFirst: { status: 404, json: { message: 'Not Found' } } });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('신청 결과를 확인하지 못했습니다.');
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeHidden();
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.getByLabel('연락처', { exact: true })).toBeVisible();
  await expect(page.getByLabel('연락처', { exact: true })).toHaveValue('010-1234-5678');
  await expect(page.locator('[name="privacyConsent"]')).toBeChecked();
  await expect(page.locator('[name="termsConsent"]')).toBeChecked();
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(2);
  expect(state.submits[1]).toMatchObject({ requestKey: state.submits[0].requestKey, token: state.submits[0].token });
});
test('저장 후 HTML 404 응답은 상태 조회로 접수증을 복구한다', async ({ page }) => {
  const state = await prepare(page, { replaceFirstReply: { status: 404, contentType: 'text/html', body: '<h1>Not Found</h1>' } });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('신청 결과를 확인하지 못했습니다.');
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(1);
});
test('제출이 기존 접수 확인 404로 막힌 경우 같은 키를 반복하지 않고 명시적으로 새 신청을 시작한다', async ({ page }) => {
  const state = await prepare(page, { rejectFirst: { status: 404, json: { success: false, code: 'SITE_APPLICATION_NOT_FOUND' } } });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('기존 신청을 확인하지 못했습니다.');
  await expect(page.getByLabel('연락처', { exact: true })).toHaveValue('010-1234-5678');
  await expect(page.locator('[name="termsConsent"]')).toBeChecked();
  await expect(page.locator('#jungsiEnrollmentSubmit')).toBeEnabled();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeHidden();
  page.once('dialog', alert => alert.dismiss());
  await page.locator('#jungsiEnrollmentSubmit').click();
  expect(state.submits).toHaveLength(1);
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiEnrollmentForm')).toBeHidden();
  await expect(page.locator('#jungsiEnrollmentNew')).toBeVisible();
  await page.goto('/2027-jungsi-consulting#application');
  await page.reload();
  await expect(page.locator('#jungsiEnrollmentNew')).toHaveText('기존 접수 확인 후 새 신청');
  await expect(page.locator('#jungsiEnrollmentForm')).toBeHidden();
  expect(state.submits).toHaveLength(1);
  page.once('dialog', alert => alert.dismiss());
  await page.locator('#jungsiEnrollmentNew').click();
  await expect(page.locator('#jungsiEnrollmentForm')).toBeHidden();
  page.once('dialog', alert => alert.accept());
  await page.locator('#jungsiEnrollmentNew').click();
  await expect(page.locator('#jungsiEnrollmentPrice')).toContainText('200,000원');
  await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(2);
  expect(state.submits[1].requestKey).not.toBe(state.submits[0].requestKey);
  expect(state.submits[1].token).not.toBe(state.submits[0].token);
});
test('재시도 시간 안내가 있는 429는 접수를 조회할 수 있고 대기 중 재전송을 막는다', async ({ page }) => {
  const state = await prepare(page, { rejectFirst: { status: 429, json: { code: 'SITE_RATE_LIMITED', retryAfterSeconds: 20 } } });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('약 20초 후');
  await page.locator('#jungsiEnrollmentRecover').click();
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('약 20초 후');
  expect(state.submits).toHaveLength(1);
  await page.clock.setFixedTime(new Date('2026-11-19T09:00:20.000Z'));
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits[1]).toMatchObject({ requestKey: state.submits[0].requestKey, token: state.submits[0].token });
});
test('자료·운영 설정을 확인하지 못하면 입력과 입금 안내를 열지 않고 재시도를 제공한다', async ({ page }) => {
  const state = await prepare(page, { unavailable: true });
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click(); await page.locator('#calculatorApply').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('계산기 제공 자료를 확인하고 있습니다.');
  await expect(page.getByLabel('이용자 이름', { exact: true })).toBeDisabled();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeHidden();
  await expect(page.locator('#jungsiEnrollmentSubmit')).toBeDisabled();
  state.unavailable = false; await page.locator('#jungsiEnrollmentRetry').click();
  await expect(page.getByLabel('이용자 이름', { exact: true })).toBeEnabled();
  expect(state.submits).toEqual([]);
});
test('가격 변경은 접수를 만들지 않고 새 금액·동의를 다시 확인하게 한다', async ({ page }) => {
  const state = await prepare(page, { priceChanged: true });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('신청 금액이 변경됐습니다.');
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiEnrollmentPrice')).toContainText('300,000원');
  await expect(page.locator('[name="privacyConsent"]')).not.toBeChecked();
  await expect(page.locator('[name="termsConsent"]')).not.toBeChecked();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeHidden();
  expect(state.application).toBeNull(); expect(state.submits).toHaveLength(1);
});

test('컨설팅은 두 관계를 명시적으로 선택하고 기타 내용은 해당 선택일 때만 전송한다', async ({ page }) => {
  const state = await prepare(page);
  await page.locator('#consultingApply').click();
  const form = page.locator('#jungsiEnrollmentForm');
  await expect(form.locator('[name="contactMethod"], [name="studentStatus"]')).toHaveCount(0);
  await expect(page.locator('#jungsiEnrollmentCollection')).toContainText('연락처의 본인·대리인 구분');
  await fill(page);
  await page.getByRole('combobox', { name: '연락처의 본인·대리인 구분', exact: true }).selectOption('other');
  await page.getByLabel('연락처 관계 기타 내용', { exact: true }).fill('별도 담당자');
  await page.getByRole('combobox', { name: '연락처의 본인·대리인 구분', exact: true }).selectOption('family');
  await expect(form.locator('[name="contactRelationshipDetail"]')).toBeHidden();
  await expect(form.locator('[name="contactRelationshipDetail"]')).toBeDisabled();
  await page.getByRole('combobox', { name: '입금자와의 관계', exact: true }).selectOption('other');
  await page.locator('#jungsiEnrollmentSubmit').click();
  expect(state.submits).toHaveLength(0);
  await page.getByLabel('입금자 관계 기타 내용', { exact: true }).fill('형제자매');
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(1);
  expect(state.submits[0].contactRelationship).toBe('family');
  expect(state.submits[0].payerRelationship).toBe('other');
  expect(state.submits[0].payerRelationshipDetail).toBe('형제자매');
  for (const field of ['contactMethod', 'studentStatus', 'contactRelationshipDetail']) expect(state.submits[0]).not.toHaveProperty(field);
});

test('계산기는 네 가지 정보만 받고 수집 항목 안내·필수 동의도 상품에 맞게 표시한다', async ({ page }) => {
  const state = await prepare(page);
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click(); await page.locator('#calculatorApply').click();
  const form = page.locator('#jungsiEnrollmentForm');
  await expect(page.locator('#jungsiEnrollmentCollection')).toHaveText('이용자 이름, 연락처, 이메일, 입금자명 및 동의 여부');
  await expect(form.getByRole('combobox')).toHaveCount(0);
  for (const field of ['contactRelationship', 'payerRelationship', 'contactRelationshipDetail', 'payerRelationshipDetail']) {
    await expect(form.locator(`[name="${field}"]`)).toBeHidden();
    await expect(form.locator(`[name="${field}"]`)).toBeDisabled();
  }
  await fill(page, 'calculator');
  await form.locator('[name="privacyConsent"]').uncheck();
  await page.locator('#jungsiEnrollmentSubmit').click(); expect(state.submits).toHaveLength(0);
  await form.locator('[name="privacyConsent"]').check();
  await form.locator('[name="termsConsent"]').uncheck();
  await page.locator('#jungsiEnrollmentSubmit').click(); expect(state.submits).toHaveLength(0);
  await form.locator('[name="termsConsent"]').check();
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(1);
  expect(state.submits[0].acceptedAmount).toBe(25000);
  for (const field of ['studentName', 'phone', 'email', 'payerName']) expect(typeof state.submits[0][field]).toBe('string');
  for (const field of ['contactRelationship', 'payerRelationship', 'contactMethod', 'studentStatus', 'contactRelationshipDetail', 'payerRelationshipDetail']) expect(state.submits[0]).not.toHaveProperty(field);
});

test('상품을 바꾸면 이전 관계와 동의를 이어받지 않고 새 상품의 입력을 확인한다', async ({ page }) => {
  const state = await prepare(page);
  await page.locator('#consultingApply').click(); await fill(page);
  await page.getByRole('combobox', { name: '입금자와의 관계', exact: true }).selectOption('other');
  await page.getByLabel('입금자 관계 기타 내용', { exact: true }).fill('전환 전 입력');
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click(); await page.locator('#calculatorApply').click();
  await expect(page.getByLabel('이용자 이름', { exact: true })).toHaveValue('');
  await expect(page.locator('[name="privacyConsent"]')).not.toBeChecked();
  await expect(page.locator('[name="payerRelationshipDetail"]')).toHaveValue('');
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  await page.getByRole('tab', { name: '정시 컨설팅', exact: true }).click(); await page.locator('#consultingApply').click();
  await expect(page.getByRole('combobox', { name: '입금자와의 관계', exact: true })).toHaveValue('');
  await expect(page.locator('[name="payerRelationshipDetail"]')).toBeHidden();
  expect(state.submits).toHaveLength(0);
});

test('새 문항 계약이 없는 구형 응답에는 제출을 열거나 구형 항목을 추정하지 않는다', async ({ page }) => {
  const state = await prepare(page, { oldContract: true });
  await page.locator('#consultingApply').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toHaveAttribute('data-state', 'error');
  await expect(page.locator('#jungsiEnrollmentSubmit')).toBeDisabled();
  expect(state.submits).toHaveLength(0);
});

test('수집 안내와 개인정보·환불 규정은 신청 창에서 열람하고 동의 상태를 바꾸지 않는다', async ({ page }) => {
  const state = await prepare(page);
  await page.locator('#consultingApply').click();
  const form = page.locator('#jungsiEnrollmentForm');
  await form.locator('.jungsi-enrollment-note > summary').click();
  await expect(page.locator('#jungsiEnrollmentCollection')).toBeVisible();
  for (const label of ['개인정보처리방침', '환불 규정']) {
    await form.getByRole('link', { name: label, exact: true }).click();
    const policy = page.locator('#jungsi-policy-dialog');
    await expect(policy).toBeVisible();
    await expect(policy.getByRole('heading', { name: label, exact: true })).toBeVisible();
    await policy.getByRole('button', { name: '규정 닫기', exact: true }).click();
    await expect(page.locator('#jungsiEnrollment')).toBeVisible();
  }
  await expect(form.locator('[name="privacyConsent"]')).not.toBeChecked();
  await expect(form.locator('[name="termsConsent"]')).not.toBeChecked();
  expect(state.submits).toHaveLength(0);
});

test('두 상품 신청은 작은 화면에서도 가로 넘침 없이 마지막 확인 버튼에 접근한다', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await prepare(page);
  for (const productType of ['consulting', 'calculator']) {
    await page.getByRole('tab', { name: productType === 'calculator' ? '합격 계산기' : '정시 컨설팅', exact: true }).click();
    await page.locator(productType === 'calculator' ? '#calculatorApply' : '#consultingApply').click();
    await fill(page, productType);
    expect(await page.locator('#jungsiEnrollment').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    for (const name of ['studentName', 'phone', 'email', 'payerName']) expect(await page.locator(`[name="${name}"]`).evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    await page.locator('#jungsiEnrollmentSubmit').scrollIntoViewIfNeeded();
    await expect(page.locator('#jungsiEnrollmentSubmit')).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`${productType}-application-320.png`) });
    await page.getByRole('button', { name: '신청 창 닫기' }).click();
  }
});


test('광고 토큰 조회가 늦어도 계산기 모달에 구글폼을 노출하지 않고 사이트 신청을 유지한다', async ({ page }) => {
  const state = await prepare(page, { attribution: true, deferAttribution: true });
  await expect.poll(() => state.attributionRequests.length).toBe(1);
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click();
  await page.locator('#calculatorApply').click();
  await expect(page.locator('#jungsiEnrollmentPrice')).toContainText('25,000원');
  state.releaseAttribution();
  await expect(page.locator('#jungsiGoogleForm')).toHaveAttribute('data-available', 'true');
  await expect(page.locator('#jungsiGoogleForm')).toBeHidden();
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  await page.getByRole('tab', { name: '정시 컨설팅', exact: true }).click();
  await page.locator('#consultingApply').click();
  await expect(page.locator('#jungsiGoogleForm')).toBeVisible();
  const href = await page.locator('#jungsiGoogleForm').getAttribute('href');
  expect(new URL(href).searchParams.get('entry.123456')).toBe('synthetic-signed-token');
  await expect(page.locator('#jungsiGoogleForm')).toHaveText('기존 구글폼으로 컨설팅 신청');
  await expect(page.locator('#consultingApply')).toHaveAttribute('href', '#application');
  expect(state.submits).toHaveLength(0);
});

test('광고 연결 실패는 기존 구글폼 주소로 돌아가며 사이트 신청을 막지 않는다', async ({ page }) => {
  const state = await prepare(page, { attribution: true, failAttribution: true });
  await expect.poll(() => state.attributionRequests.length).toBe(1);
  await expect(page.locator('#jungsiGoogleForm')).toHaveAttribute('data-available', 'true');
  await page.locator('#consultingApply').click();
  await expect(page.locator('#jungsiEnrollmentPrice')).toContainText('200,000원');
  await expect(page.locator('#jungsiGoogleForm')).toHaveAttribute('href', 'https://docs.google.com/forms/d/e/synthetic/viewform');
  await expect(page.locator('#consultingApply')).toHaveAttribute('href', '#application');
  expect(state.submits).toHaveLength(0);
});

test('receipt shows payment instructions and contact recovery without exposing the application identifier', async ({ page }) => {
  const state = await prepare(page, { attribution: true });
  await expect(page.locator('#jungsiGoogleForm')).toHaveAttribute('data-available', 'true');
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentTitle')).toHaveText('신청 완료 · 입금 안내');
  await expect(page.locator('#jungsiEnrollmentTitle')).toBeFocused();
  await expect(page.locator('#jungsiReceiptAmount')).toHaveText('200,000원');
  await expect(page.locator('#jungsiReceiptPaymentInstruction')).toHaveText('아래 계좌로 200,000원을 입금해주세요.');
  await expect(page.locator('#jungsiReceiptState')).toHaveText('입금 확인 대기');
  await expect(page.locator('#jungsiReceiptPeriod')).toBeHidden();
  await expect(page.getByText(applicationId, { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '신청번호 복사', exact: true })).toHaveCount(0);
  await expect(page.locator('#jungsiGoogleForm')).toBeHidden();
  await page.getByRole('button', { name: '계좌번호 복사', exact: true }).click();
  await expect(page.locator('#jungsiEnrollmentCopyStatus')).toHaveText('계좌번호를 복사했습니다.');
  expect(await page.evaluate(() => window.enrollmentCopiedValues)).toEqual([bankTransfer.accountNumber]);
  const recovery = page.getByRole('dialog').getByRole('link', { name: '입금했는데 초대를 못 받았어요', exact: true });
  await expect(recovery).toBeVisible();
  await expect(recovery).toHaveAttribute('href', '/consulting-contact-recovery.html');
  expect(state.submits).toHaveLength(1);
});

test('clipboard rejection preserves the visible account and provides a manual copy fallback', async ({ page }) => {
  const state = await prepare(page, { clipboardDenied: true });
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await page.locator('#jungsiReceiptCopyAccount').click();
  await expect(page.locator('#jungsiEnrollmentCopyStatus')).toContainText('직접 복사');
  await expect(page.locator('#jungsiReceiptAccountNumber')).toBeVisible();
  expect(await page.evaluate(() => window.getSelection().toString())).toBe(bankTransfer.accountNumber);
  expect(state.submits).toHaveLength(1);
});

test('receipt actions follow payment, claimed, rejected and expired states without requesting another transfer', async ({ page }) => {
  const state = await prepare(page);
  await page.locator('#consultingApply').click(); await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  state.application.paymentOnHold = true;
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiReceiptState')).toHaveText('입금 확인 보류');
  await expect(page.locator('#jungsiReceiptPayment')).toBeHidden();
  await expect(page.locator('#jungsiReceiptCopyAccount')).toBeHidden();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('추가 입금 전에 운영팀에 문의');
  delete state.application.paymentOnHold;
  for (const [applicationState, badge] of [['INVITED', '입금 확인 완료'], ['CLAIMED', '이용 인증 완료'], ['REJECTED', '운영팀 확인 필요']]) {
    state.application.applicationState = applicationState;
    await page.locator('#jungsiEnrollmentRecover').click();
    await expect(page.locator('#jungsiReceiptState')).toHaveText(badge);
    await expect(page.locator('#jungsiReceiptPayment')).toBeHidden();
    await expect(page.locator('#jungsiReceiptCopyAccount')).toBeHidden();
    if (applicationState === 'CLAIMED') {
      await expect(page.locator('#jungsiReceiptAccess')).toBeVisible();
      await expect(page.locator('#jungsiReceiptAccess')).toHaveAttribute('href', '/2027-jungsi-consulting/home');
      await expect(page.locator('#jungsiReceiptSignup')).toBeHidden();
    } else await expect(page.locator('#jungsiReceiptAccess')).toBeHidden();
  }
  state.application.applicationState = 'PAYMENT_REVIEW'; state.application.paymentDueAt = '2026-11-18T14:59:59.999Z';
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiReceiptState')).toHaveText('입금 기한 종료');
  await expect(page.locator('#jungsiReceiptPayment')).toBeHidden();
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click(); await page.locator('#calculatorApply').click();
  await page.locator('#jungsiEnrollmentNew').click(); await fill(page, 'calculator'); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiReceiptAmount')).toHaveText('25,000원');
  await expect(page.locator('#jungsiReceiptPeriod')).toContainText('2027년 1월 7일');
  await expect(page.locator('#jungsiReceiptLogin')).toHaveAttribute('href', '/login?returnUrl=%2F2027-jungsi-consulting%2Fcalculator');
  await expect(page.locator('#jungsiReceiptSignup')).toHaveAttribute('href', '/signup?returnUrl=%2F2027-jungsi-consulting%2Fcalculator');
  await expect(page.locator('#jungsiReceiptLogin')).toBeHidden(); await expect(page.locator('#jungsiReceiptSignup')).toBeHidden();
  await expect(page.getByText(applicationId, { exact: true })).toHaveCount(0);
  await expect(page.locator('#jungsiReceiptContactRecovery')).toBeHidden();
  await expect(page.locator('#jungsiReceiptDeadline')).toContainText('2027년 1월 6일 18:00');
  state.application.applicationState = 'CLAIMED';
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiReceiptAccess')).toHaveAttribute('href', '/2027-jungsi-consulting/calculator');
  state.application.accessEndsAt = '2026-11-18T14:59:59.999Z';
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiReceiptState')).toHaveText('이용 기간 종료');
  await expect(page.locator('#jungsiReceiptAccess')).toBeHidden();
  await expect(page.locator('#jungsiReceiptPayment')).toBeHidden();
  expect(state.submits).toHaveLength(2);
});

test('form and receipt controls fit narrow and desktop viewports with full-width status action', async ({ page }, testInfo) => {
  await prepare(page, { bankTransfer: { ...bankTransfer, accountNumber: '0123456789012345678901234567890123456789' } });
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.locator('#consultingApply').click();
    await expect(page.getByRole('heading', { name: '신청자 정보', exact: true })).toBeVisible();
    expect(await page.locator('#jungsiEnrollment').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    await fill(page); await page.locator('#jungsiEnrollmentSubmit').click();
    await expect(page.locator('#jungsiReceiptCopyAccount')).toBeVisible();
    const [copy, recover, help] = await Promise.all(['#jungsiReceiptCopyAccount', '#jungsiEnrollmentRecover', '#jungsiReceiptContactRecovery'].map(selector => page.locator(selector).boundingBox()));
    expect(Math.abs(copy.x - recover.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(copy.width - recover.width)).toBeLessThanOrEqual(1);
    expect(help.y).toBeGreaterThanOrEqual(recover.y + recover.height);
    expect(await page.locator('#jungsiReceiptAccountNumber').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    expect(await page.locator('#jungsiEnrollment').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    expect(await page.locator('#jungsiEnrollmentNew').evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    await page.screenshot({ path: testInfo.outputPath(`enrollment-receipt-${width}.png`) });
    await page.locator('#jungsiEnrollmentNew').click();
    await page.getByRole('button', { name: '신청 창 닫기' }).click();
  }
});


test('calculator closing during form entry never creates a phantom saved application or transfer instruction', async ({ page }) => {
  const state = await prepare(page, { closeOnSubmit: true });
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click();
  await page.locator('#calculatorApply').click();
  await expect(page.locator('#jungsiEnrollmentPaymentDeadline')).toContainText('2027년 1월 6일 18:00');
  await expect(page.locator('#jungsiEnrollmentPeriod')).toContainText('2027년 1월 7일 23:59');
  await fill(page, 'calculator'); await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('계산기 결제 기한이 종료');
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeHidden();
  await expect(page.locator('#jungsiEnrollmentRecover')).toBeHidden();
  expect(await page.evaluate(() => sessionStorage.getItem('sc_jungsi_application_v1'))).toBeNull();
  expect(state.submits).toHaveLength(0);
});

for (const scenario of [
  { label: 'supported', attributionVersion: 2, expected: 'synthetic-signed-token' },
  { label: 'older backend', attributionVersion: null, expected: undefined },
  { label: 'issuance failure', attributionVersion: 2, failAttribution: true, expected: undefined }
]) test(`website attribution: ${scenario.label}`, async ({ page }) => {
  const state = await prepare(page, scenario);
  await page.locator('#consultingApply').click(); await fill(page);
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits).toHaveLength(1);
  expect(state.submits[0].attributionToken).toBe(scenario.expected);
  expect(state.submits[0].token).not.toBe('synthetic-signed-token');
});

test('calculator never carries consulting attribution', async ({ page }) => {
  const state = await prepare(page, { attributionVersion: 2 });
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click();
  await page.locator('#calculatorApply').click(); await fill(page, 'calculator');
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeVisible();
  expect(state.submits[0].attributionToken).toBe('synthetic-calculator-token');
  expect(state.attributionRequests).toEqual([{ productType: 'calculator', source: 'unknown', campaignId: null, creativeId: null }]);
});

test('paid applicants can verify a replacement contact without an application number', async ({ page }) => {
  const calls = [];
  const proof = 'a'.repeat(64);
  await page.route('**/js/config.js*', route => route.fulfill({
    contentType: 'application/javascript', body: "window.CONFIG={api:{auth:'/__auth',consultingPublic:'/__enrollment'}};"
  }));
  await page.route('**/__auth', async route => {
    const data = route.request().postDataJSON();
    expect(data.purpose).toBe('consulting-contact');
    expect(data.email).toBe('student@example.invalid');
    calls.push(data.type);
    await route.fulfill({ json: data.type === 'verify_code' ? {success:true, proof} : {message:'Email sent'} });
  });
  await page.route('**/__enrollment', async route => {
    const {type,data} = route.request().postDataJSON();
    expect(data.email).toEqual({value:'student@example.invalid',proof});
    expect(data.applicationId).toBe('');
    expect(data.paidAt).toBe('2026-11-23T09:12+09:00');
    calls.push(type);
    await route.fulfill({status:202,json:{success:true,data:{accepted:true}}});
  });
  await page.goto('/consulting-contact-recovery.html');
  await page.getByLabel('학생 이름').fill('홍길동');
  await page.getByLabel('실제 입금자명').fill('이부모');
  await page.getByLabel('입금 일시').fill('2026-11-23T09:12');
  await page.getByLabel('입금액').fill('200000');
  await page.getByLabel('이메일',{exact:true}).fill('student@example.invalid');
  await page.getByRole('checkbox').check();
  await page.getByRole('button',{name:'연락처 정정 요청'}).click();
  await expect(page.getByRole('status')).toContainText('6자리 인증번호가 필요');
  expect(calls).toEqual([]);
  await page.getByRole('button',{name:'이메일 인증번호 받기'}).click();
  await page.getByLabel('이메일 인증번호',{exact:true}).fill('123456');
  await page.getByRole('button',{name:'연락처 정정 요청'}).click();
  await expect(page.getByRole('status')).toContainText('정정 요청을 접수했습니다');
  expect(calls).toEqual(['send_email_auth','verify_code','public_submit_contact_recovery']);
});

async function pendingPayment(page, productType, options = {}) {
  const state = await prepare(page, { landing: '/2027-jungsi-consulting#' + productType, ...options });
  await page.locator('#' + productType + 'Apply').click();
  await fill(page, productType);
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiReceiptCopyAccount')).toBeVisible();
  return state;
}
async function noTransfer(page, badge) {
  await expect(page.locator('#jungsiReceiptState')).toHaveText(badge);
  await expect(page.locator('#jungsiReceiptPayment')).toBeHidden();
  await expect(page.locator('#jungsiReceiptAccountNumber')).toBeEmpty();
  await expect(page.locator('#jungsiReceiptCopyAccount')).toBeHidden();
  await expect(page.locator('#jungsiReceiptAmountLabel')).toHaveText('신청 금액');
  await expect(page.locator('#jungsiEnrollmentRecover')).toBeVisible();
  expect(await page.evaluate(() => window.enrollmentCopiedValues)).toEqual([]);
}
for (const [product, due] of [['consulting', '2026-12-18T14:59:59.999Z'], ['calculator', '2027-01-06T09:00:00.000Z']]) {
  test(product + ' 입금 기한 직후 안내를 자동으로 닫고 기존 송금의 확인을 유지한다', async ({ page }) => {
    const state = await pendingPayment(page, product, { now: new Date(Date.parse(due) - 5000).toISOString() });
    await page.clock.runFor(5000);
    await expect(page.locator('#jungsiReceiptCopyAccount')).toBeVisible();
    await page.clock.runFor(1);
    await noTransfer(page, '입금 기한 종료');
    await expect(page.locator('#jungsiReceiptNextDescription')).toContainText('다시 입금하지 마세요');
    state.application.applicationState = 'INVITED';
    state.now = new Date(Date.parse(due) + 10000).toISOString();
    await page.locator('#jungsiEnrollmentRecover').click();
    await noTransfer(page, '입금 확인 완료');
    expect(state.submits).toHaveLength(1);
    expect(state.lookups).toHaveLength(1);
  });

  test(product + ' 복사 전 조회가 마감 이후 도착해도 번호를 복사하거나 복원하지 않는다', async ({ page }) => {
    const state = await pendingPayment(page, product, { now: new Date(Date.parse(due) - 2000).toISOString(), deferLookup: true });
    await page.locator('#jungsiReceiptCopyAccount').click();
    await expect.poll(() => typeof state.releaseLookup).toBe('function');
    await page.clock.runFor(2001);
    state.releaseLookup();
    await noTransfer(page, '입금 기한 종료');
    expect(state.lookups).toHaveLength(1);
    expect(state.submits).toHaveLength(1);
  });
}

for (const event of ['poll', 'visibilitychange', 'pageshow', 'focus', 'copy']) {
  test('얼리버드 70명 마감을 재확인한다 · ' + event, async ({ page }) => {
    const state = await pendingPayment(page, 'consulting', { now: '2026-12-16T03:00:00.000Z' });
    state.paymentStatus = 'earlybird_full';
    if (event === 'poll') await page.clock.runFor(30000);
    else if (event === 'copy') await page.locator('#jungsiReceiptCopyAccount').click();
    else await page.evaluate(name => {
      const target = name === 'visibilitychange' ? document : window;
      target.dispatchEvent(new Event(name));
    }, event);
    await noTransfer(page, '얼리버드 마감');
    await expect(page.locator('#jungsiEnrollmentStatus')).toContainText('70명');
    await expect(page.locator('#jungsiReceiptAmount')).toHaveText('200,000원');
    await page.clock.runFor(61000);
    expect(state.lookups).toHaveLength(1);
    expect(state.submits).toHaveLength(1);
  });
}

test('조회 실패 시 복사를 중단하고 기존 신청 상태 확인으로 복구한다', async ({ page }) => {
  const state = await pendingPayment(page, 'calculator');
  state.lookupUnavailable = true;
  await page.locator('#jungsiReceiptCopyAccount').click();
  await noTransfer(page, '입금 가능 여부 확인 필요');
  state.lookupUnavailable = false;
  await page.locator('#jungsiEnrollmentRecover').click();
  await expect(page.locator('#jungsiReceiptCopyAccount')).toBeVisible();
  await page.locator('#jungsiReceiptCopyAccount').click();
  await expect(page.locator('#jungsiEnrollmentCopyStatus')).toHaveText('계좌번호를 복사했습니다.');
  expect(state.lookups).toHaveLength(3);
  expect(state.submits).toHaveLength(1);
});

test('닫힌 화면의 재확인 응답은 정가 신청에 영향을 주지 않는다', async ({ page }) => {
  const state = await pendingPayment(page, 'consulting', { now: '2026-12-16T01:00:00.000Z', deferLookup: true });
  await page.clock.runFor(30000);
  await expect.poll(() => typeof state.releaseLookup).toBe('function');
  await page.getByRole('button', { name: '신청 창 닫기' }).click();
  state.releaseLookup();
  state.deferLookup = false;
  await page.clock.runFor(60000);
  expect(state.lookups).toHaveLength(1);
  state.amount = 300000;
  await page.locator('#consultingApply').click();
  await page.locator('#jungsiEnrollmentNew').click();
  await fill(page);
  await page.locator('#jungsiEnrollmentSubmit').click();
  await expect(page.locator('#jungsiReceiptPaymentInstruction')).toContainText('300,000원');
  await page.clock.runFor(61000);
  expect(state.lookups).toHaveLength(2);
  await expect(page.locator('#jungsiReceiptCopyAccount')).toBeVisible();
});
