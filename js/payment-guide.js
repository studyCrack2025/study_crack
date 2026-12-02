(function () {
    'use strict';
    const bank = document.getElementById('payment-guide-bank');
    const section = document.getElementById('payment-bank-section');
    const status = document.getElementById('payment-guide-status');
    const retry = document.getElementById('payment-guide-retry');
    const fields = ['payment-guide-bank-name', 'payment-guide-account', 'payment-guide-holder'];
    let busy = false;
    async function load() {
        if (busy) return;
        busy = true;
        bank.hidden = true;
        retry.hidden = true;
        fields.forEach(id => { document.getElementById(id).textContent = ''; });
        section.setAttribute('aria-busy', 'true');
        status.textContent = '계좌 정보를 확인하고 있습니다.';
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 12000);
        try {
            const response = await fetch(CONFIG.api.consultingPublic, {
                method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
                headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
                body: JSON.stringify({ type: 'get_site_payment_guide', data: {} })
            });
            const body = await response.json();
            const value = body?.data?.bankTransfer;
            const clean = (text, max) => typeof text === 'string' && text.trim().length > 0 && text.length <= max && !/[\u0000-\u001f\u007f<>]/.test(text);
            if (!response.ok || body?.success !== true || !value || !clean(value.bankName, 40)
                || !clean(value.accountHolder, 80) || !/^[0-9 -]{6,40}$/.test(value.accountNumber || '')) throw new Error();
            [value.bankName, value.accountNumber, value.accountHolder].forEach((text, index) => {
                document.getElementById(fields[index]).textContent = text;
            });
            bank.hidden = false;
            status.textContent = '입금 전에 신청 금액과 예금주를 확인해주세요.';
        } catch {
            status.textContent = '계좌 정보를 확인하지 못했습니다. 다시 확인하거나 공식 카카오톡 채널로 문의해주세요.';
            retry.hidden = false;
        } finally {
            window.clearTimeout(timer);
            section.setAttribute('aria-busy', 'false');
            busy = false;
        }
    }
    retry.addEventListener('click', load);
    load();
}());
