(function() {
    'use strict';

    const policyDialog = document.getElementById('jungsi-policy-dialog');
    if (!policyDialog?.showModal) return;
    const policyTitle = document.getElementById('jungsiPolicyTitle');
    const policyStatus = document.getElementById('jungsiPolicyStatus');
    const policyContent = document.getElementById('jungsiPolicyContent');
    const policyRetry = policyDialog.querySelector('.jungsi-policy-retry');
    const policyBody = policyDialog.querySelector('.jungsi-policy-body');
    const policies = {
        '/terms': { title: '이용약관', ids: ['standard', 'service', 'marketing'] },
        '/refund': { title: '환불 규정', ids: ['refund'] },
        '/privacy': { title: '개인정보처리방침', ids: ['privacy'] }
    };
    let policyRequest = null, policyTrigger = null, selectedPolicy = '';
    const policyCache = new Map();
    async function loadPolicy(path) {
        policyRequest?.abort();
        const controller = new AbortController();
        policyRequest = controller;
        const timer = window.setTimeout(() => controller.abort(), 10000);
        policyTitle.textContent = policies[path].title;
        policyStatus.textContent = '규정을 불러오고 있습니다.';
        policyContent.replaceChildren();
        policyRetry.hidden = true;
        policyBody.setAttribute('aria-busy', 'true');
        policyBody.scrollTop = 0;
        try {
            let documents = policyCache.get(path);
            if (!documents) {
                const response = await fetch(path, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
                if (!response.ok) throw new Error();
                const html = new DOMParser().parseFromString(await response.text(), 'text/html');
                documents = policies[path].ids.map(id => {
                    const copy = html.querySelector(`[data-legal-document="${id}"]`);
                    const title = copy?.closest('section')?.querySelector('h2')?.textContent;
                    if (!title || !copy?.textContent.trim() || !copy.getAttribute('data-legal-revision')) throw new Error();
                    return { title, body: copy.textContent };
                });
                policyCache.set(path, documents);
            }
            if (policyRequest !== controller || !policyDialog.open) return;
            for (const documentCopy of documents) {
                const section = document.createElement('section');
                const title = document.createElement('h3');
                const copy = document.createElement('p');
                title.textContent = documentCopy.title;
                copy.textContent = documentCopy.body;
                section.append(title, copy);
                policyContent.append(section);
            }
            policyStatus.textContent = '';
        } catch (_) {
            if (policyRequest !== controller || !policyDialog.open) return;
            policyStatus.textContent = '규정을 불러오지 못했어요. 연결 상태를 확인하고 다시 불러와주세요.';
            policyRetry.hidden = false;
        } finally {
            window.clearTimeout(timer);
            if (policyRequest === controller) policyBody.setAttribute('aria-busy', 'false');
        }
    }
    document.addEventListener('click', event => {
        const link = event.target.closest('a');
        const path = link?.getAttribute('href');
        if (event.defaultPrevented || !Object.hasOwn(policies, path || '') || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        selectedPolicy = path;
        policyTrigger = link;
        if (!policyDialog.open) policyDialog.showModal();
        void loadPolicy(path);
    });
    policyDialog.querySelector('.jungsi-policy-close').addEventListener('click', () => policyDialog.close());
    policyDialog.addEventListener('keydown', event => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(policyDialog.querySelectorAll('button:not([hidden]), [tabindex="0"]')).filter(node => !node.disabled);
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
    policyDialog.addEventListener('close', () => {
        if (policyDialog.open) return;
        policyRequest?.abort();
        policyRequest = null;
        policyTrigger?.focus({ preventScroll: true });
        policyTrigger = null;
    });
    policyRetry.addEventListener('click', () => { void loadPolicy(selectedPolicy); });
})();
