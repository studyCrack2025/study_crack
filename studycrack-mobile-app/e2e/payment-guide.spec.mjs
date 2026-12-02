import { expect, test } from '@playwright/test';

test('신청 입금 안내는 조회만 하며 금액을 추가 입금액으로 표시하지 않는다', async ({ page }) => {
    const calls = [];
    await page.route('**/api/**', async route => {
        calls.push(route.request().postDataJSON());
        await route.fulfill({ json: { success: true, data: { bankTransfer: { bankName: '시험은행', accountNumber: '000-000-000000', accountHolder: '시험사업자' } } } });
    });
    await page.goto('/payment-guide?stage=PROD&amount=1&token=ignored');
    await expect(page.getByRole('heading', { name: '신청 입금 안내', exact: true })).toBeVisible();
    await expect(page.locator('#payment-guide-bank')).toBeVisible();
    await expect(page.locator('#payment-guide-account')).toHaveText('000-000-000000');
    await expect(page.getByText('신청 금액은 추가 입금액이 아닙니다.', { exact: true })).toBeVisible();
    expect(calls).toEqual([{ type: 'get_site_payment_guide', data: {} }]);
    await expect(page.getByRole('link', { name: '스터디크랙 공식 카카오톡 채널' })).toHaveAttribute('href', 'https://pf.kakao.com/_wxjxcgn');
    expect(await page.locator('form').count()).toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test('계좌 조회 실패 시 번호를 숨기고 다시 조회할 수 있다', async ({ page }) => {
    let attempts = 0;
    await page.route('**/api/**', async route => {
        attempts++;
        if (attempts === 1) return route.fulfill({ status: 503, json: { success: false } });
        return route.fulfill({ json: { success: true, data: { bankTransfer: { bankName: '시험은행', accountNumber: '000-000-000000', accountHolder: '시험사업자' } } } });
    });
    await page.goto('/payment-guide');
    await expect(page.getByRole('status')).toContainText('계좌 정보를 확인하지 못했습니다.');
    await expect(page.locator('#payment-guide-bank')).toBeHidden();
    await expect(page.locator('#payment-guide-account')).toBeEmpty();
    await page.getByRole('button', { name: '다시 확인' }).click();
    await expect(page.locator('#payment-guide-bank')).toBeVisible();
    expect(attempts).toBe(2);
});
