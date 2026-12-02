import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../payment-guide.html', import.meta.url), 'utf8');
const source = await readFile(new URL('../../js/payment-guide.js', import.meta.url), 'utf8');
function fixture(fetch) {
    const nodes = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, {
        hidden: true, textContent: '', setAttribute() {}, addEventListener(_type, callback) { this.click = callback; }
    }]));
    vm.runInNewContext(source, { document: { getElementById: id => nodes.get(id) },
        window: { setTimeout, clearTimeout }, AbortController, CONFIG: { api: { consultingPublic: '/api/public' } }, fetch });
    return nodes;
}
const settle = () => new Promise(resolve => setImmediate(resolve));
const validBank = { bankName: '시험은행', accountNumber: '000-000-000000', accountHolder: '시험사업자' };
const response = (bankTransfer, ok = true) => ({ ok, json: async () => ({ success: ok, data: { bankTransfer } }) });

test('bank guide reads the public configuration without sending customer or payment data', async () => {
    const calls = [];
    const nodes = fixture(async (url, options) => { calls.push({ url, options }); return response(validBank); });
    await settle();
    assert.equal(calls.length, 1);
    assert.deepEqual(JSON.parse(calls[0].options.body), { type: 'get_site_payment_guide', data: {} });
    assert.equal(calls[0].options.credentials, 'omit');
    assert.equal(calls[0].options.referrerPolicy, 'no-referrer');
    assert.equal(nodes.get('payment-guide-bank').hidden, false);
    assert.equal(nodes.get('payment-guide-account').textContent, validBank.accountNumber);
    assert.match(html, /신청 금액은 추가 입금액이 아닙니다/);
});

test('unusable bank responses and network failures reveal no account and permit recovery', async () => {
    let attempt = 0;
    const nodes = fixture(async () => {
        attempt++;
        if (attempt === 1) return response({ ...validBank, accountNumber: '<img src=x>' });
        if (attempt === 2) throw new Error('synthetic network error');
        return response(validBank);
    });
    await settle();
    assert.equal(nodes.get('payment-guide-bank').hidden, true);
    assert.equal(nodes.get('payment-guide-account').textContent, '');
    assert.equal(nodes.get('payment-guide-retry').hidden, false);
    await nodes.get('payment-guide-retry').click();
    assert.equal(nodes.get('payment-guide-bank').hidden, true);
    assert.equal(nodes.get('payment-guide-account').textContent, '');
    await nodes.get('payment-guide-retry').click();
    assert.equal(nodes.get('payment-guide-bank').hidden, false);
    assert.equal(nodes.get('payment-guide-account').textContent, validBank.accountNumber);
    assert.equal(attempt, 3);
});
