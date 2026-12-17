(function () {
    'use strict';
    const dialog = document.getElementById('jungsiEnrollment');
    if (!dialog) return;
    const form = document.getElementById('jungsiEnrollmentForm');
    const fields = document.getElementById('jungsiEnrollmentFields');
    const status = document.getElementById('jungsiEnrollmentStatus');
    const submit = document.getElementById('jungsiEnrollmentSubmit');
    const receipt = document.getElementById('jungsiEnrollmentReceipt');
    const retry = document.getElementById('jungsiEnrollmentRetry');
    const recover = document.getElementById('jungsiEnrollmentRecover');
    const contactRecovery = document.getElementById('jungsiReceiptContactRecovery');
    const savedLink = document.getElementById('jungsiSavedApplication');
    const newApplication = document.getElementById('jungsiEnrollmentNew');
    const newSection = document.getElementById('jungsiEnrollmentNewSection');
    const newHint = newSection.querySelector('p');
    const copyAccount = document.getElementById('jungsiReceiptCopyAccount');
    const copyStatus = document.getElementById('jungsiEnrollmentCopyStatus');
    const googleConsent = document.getElementById('jungsiGoogleConversionConsent');
    const googleOptIn = document.getElementById('jungsiGoogleConversionOptIn');
    const googleConsentRevision = 'JUNGSI_GOOGLE_CONVERSION_V1';
    function googleClickForOffer() {
        if (productType !== 'consulting' || offer?.googleConversionConsentRevision !== googleConsentRevision) return null;
        const params = new URLSearchParams(window.location.search);
        if (params.get('utm_source') !== 'google') return null;
        const ids = ['gclid', 'gbraid', 'wbraid'].filter(key => params.has(key));
        if (ids.length !== 1 || params.getAll(ids[0]).length !== 1) return null;
        const clickType = ids[0], clickValue = params.get(clickType);
        return /^[A-Za-z0-9_-]{1,256}$/.test(clickValue) ? { clickType, clickValue } : null;
    }
    const names = { consulting: '2027 정시 컨설팅', calculator: '2027 정시 합격 계산기' };
    const key = 'sc_jungsi_application_v1';
    const consentFields = ['privacyConsent', 'termsConsent'];
    let productType = 'consulting', requestedProduct = 'consulting', offer = null, controller = null, trigger = null, busy = false, renderedReceipt = null;
    let retryAvailableAt = 0;
    let receiptState = null;
    const amountText = value => value.amount.toLocaleString('ko-KR') + '원';
    const timeText = value => new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
    function showPeriod(id, value) {
        const node = document.getElementById(id);
        node.hidden = value.productType !== 'calculator';
        node.textContent = node.hidden ? '' : '이용 기한 · ' + timeText(value.accessEndsAt) + '까지 (한국시간)';
    }
    function showPaymentDeadline(id, value) {
        const node = document.getElementById(id);
        node.hidden = value.productType !== 'calculator' || !Number.isFinite(Date.parse(value.paymentDueAt));
        node.textContent = node.hidden ? '' : '결제 마감 · ' + timeText(value.paymentDueAt) + '까지 (한국시간)';
    }
    function formView() {
        stopReceipt(); form.hidden = false; receipt.hidden = true; contactRecovery.hidden = true; newSection.hidden = true; copyStatus.textContent = '';
        document.getElementById('jungsiEnrollmentEyebrow').textContent = '서비스 신청';
        document.getElementById('jungsiEnrollmentTitle').textContent = names[productType] + ' 신청';
        document.getElementById('jungsiEnrollmentPrice').hidden = true;
        dialog.scrollTop = 0;
    }
    function syncRelationshipFields() {
        for (const name of ['contactRelationship', 'payerRelationship']) {
            const choice = form.elements.namedItem(name);
            const detail = form.elements.namedItem(name + 'Detail');
            const consulting = productType === 'consulting';
            choice.disabled = !consulting; choice.required = consulting;
            const hasDetail = consulting && choice.value === 'other';
            detail.disabled = !hasDetail; detail.required = hasDetail;
            detail.closest('label').hidden = !hasDetail;
        }
    }
    function syncProduct() {
        dialog.dataset.productType = productType;
        const consulting = productType === 'consulting';
        document.getElementById('jungsiEnrollmentDescription').textContent = consulting ? '컨설팅을 받을 학생의 정보와 입금자명을 확인해주세요.' : '계산기를 이용할 학생의 정보와 입금자명을 확인해주세요.';
        document.getElementById('jungsiEnrollmentNameLabel').textContent = consulting ? '학생 이름' : '이용자 이름';
        document.getElementById('jungsiEnrollmentNameHint').textContent = consulting ? '컨설팅을 받을 학생의 이름을 입력해주세요.' : '계산기를 이용할 학생의 이름을 입력해주세요.';
        document.getElementById('jungsiEnrollmentPayerHint').textContent = `${consulting ? '학생' : '이용자'} 이름과 달라도 실제 이체 내역에 표시될 입금자명을 입력해주세요.`;
        document.getElementById('jungsiEnrollmentCollection').textContent = consulting
            ? '학생 이름, 연락처, 연락처의 본인·대리인 구분, 이메일, 입금자명, 입금자와의 관계, 기타 관계 입력 내용 및 동의 여부'
            : '이용자 이름, 연락처, 이메일, 입금자명 및 동의 여부';
        for (const field of dialog.querySelectorAll('[data-enrollment-consulting]')) field.hidden = !consulting;
        syncRelationshipFields();
        const googleForm = document.getElementById('jungsiGoogleForm');
        googleForm.hidden = productType === 'calculator' || googleForm.dataset.available !== 'true';
    }
    function saved() {
        const application = window.readSiteEnrollmentTransient?.() || null;
        return application && receiptState?.requestKey === application.requestKey ? { ...application, receiptState: receiptState.state } : application;
    }
    function rememberReceipt(application, state) {
        receiptState = { requestKey: application.requestKey, state };
        try { sessionStorage.setItem(key, JSON.stringify({ ...application, receiptState: state })); } catch {}
    }
    function needsNewRequestKey(application) {
        return Boolean(application && (application.receiptState === 'review_required' || application.productType !== productType));
    }
    function inputGuidance(values) {
        const phone = values.phone.normalize('NFKC').replace(/[\s()-]/g, '');
        if (!/^(?:0|(?:\+82|0082|82)0?)10\d{8}$/.test(phone)) return '연락처를 010-1234-5678 형식으로 확인해주세요.';
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(values.email)) return '이메일 주소를 확인해주세요. 예시 student@example.com';
        for (const [field, label] of [['studentName', productType === 'consulting' ? '학생 이름' : '이용자 이름'], ['payerName', '입금자명']]) {
            if (!/^[\p{L}\p{M} .'-]+$/u.test(values[field].trim().normalize('NFKC'))) return label + '에 숫자나 특수 문자가 포함되어 있는지 확인해주세요.';
        }
        return '이름, 연락처, 이메일, 입금자 정보와 선택 항목을 확인해주세요.';
    }
    function restoreAfterRejection(previous) {
        try {
            if (previous) sessionStorage.setItem(key, JSON.stringify(previous));
            else sessionStorage.removeItem(key);
        } catch {
            message('저장된 신청 정보를 갱신하지 못했습니다. 브라우저의 저장 설정을 확인해주세요.', true);
            return false;
        }
        savedLink.hidden = !previous;
        recover.hidden = !previous;
        contactRecovery.hidden = !needsNewRequestKey(previous) || previous.productType !== 'consulting';
        return true;
    }
    function message(text, error = false) { status.textContent = text; status.dataset.state = error ? 'error' : ''; }
    function validBank(bank) {
        return bank && ['bankName', 'accountHolder', 'accountNumber'].every(field => typeof bank[field] === 'string' && bank[field].length > 0 && bank[field].length <= 80);
    }
    function valid(value, isReceipt = false) {
        return value && Object.hasOwn(names, value.productType) && value.productType === productType && value.productName === names[productType]
            && (productType === 'calculator' ? value.amount === 25000 : [200000, 300000].includes(value.amount))
            && (productType !== 'calculator' || typeof value.accessEndsAt === 'string' && Number.isFinite(Date.parse(value.accessEndsAt)))
            && (isReceipt || validBank(value.bankTransfer))
            && (!isReceipt || /^APP_[0-9a-f-]{36}$/i.test(value.applicationId || '') && ['PAYMENT_REVIEW', 'INVITED', 'CLAIMED', 'REJECTED'].includes(value.applicationState));
    }
    async function request(type, data, own = controller) {
        const timer = window.setTimeout(() => own?.abort(), 12000);
        try {
            const response = await fetch(CONFIG.api.consultingPublic, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', referrerPolicy: 'no-referrer', signal: own?.signal, body: JSON.stringify({ type, data }) });
            const body = await response.json().catch(() => null);
            if (!response.ok || body?.success !== true) {
                const retryAfter = body?.retryAfterSeconds ?? Number(response.headers.get('Retry-After'));
                throw Object.assign(new Error(), {
                    code: body?.code, status: response.status,
                    retryAfter: Number.isInteger(retryAfter) && retryAfter > 0 && retryAfter <= 60 ? retryAfter : 0
                });
            }
            return body.data;
        } finally { window.clearTimeout(timer); }
    }
    function lock(value) { busy = value; fields.disabled = value || !offer; dialog.setAttribute('aria-busy', String(value)); submit.disabled = value || !offer; retry.disabled = value; recover.disabled = value; newApplication.disabled = value; copyAccount.disabled = value; }
    function newRequest() { controller?.abort(); controller = new AbortController(); return controller; }
    const payment = document.getElementById('jungsiReceiptPayment');
    const refreshInterval = 30000;
    function stopReceipt() {
        clearTimeout(renderedReceipt?.expiryTimer);
        clearTimeout(renderedReceipt?.refreshTimer);
        renderedReceipt?.check?.abort();
        renderedReceipt = null;
        showBank(null);
    }
    function showBank(value) {
        payment.hidden = !value;
        document.getElementById('jungsiReceiptBankName').textContent = value?.bankTransfer.bankName || '';
        document.getElementById('jungsiReceiptAccountNumber').textContent = value?.bankTransfer.accountNumber || '';
        document.getElementById('jungsiReceiptAccountHolder').textContent = value?.bankTransfer.accountHolder || '';
        document.getElementById('jungsiReceiptPaymentInstruction').textContent = value ? '아래 계좌로 ' + amountText(value) + '을 입금해주세요.' : '';
        const promo = document.getElementById('jungsiReceiptPromo');
        promo.hidden = !value || value.productType !== 'consulting' || !value.paymentDueAt;
        promo.textContent = promo.hidden ? '' : '얼리버드는 ' + timeText(value.paymentDueAt) + ' (한국시간) 또는 입금 완료 순 70명 중 먼저 마감됩니다.';
        if (!value) copyStatus.textContent = '';
    }
    function receiptTime(view) {
        return view.serverTime + Math.max(0, Date.now() - view.wallTime, Math.floor(performance.now() - view.tick));
    }
    function paymentCutoff(value) {
        const due = value.paymentDueAt ? Date.parse(value.paymentDueAt) + 1 : Infinity;
        return value.productType === 'calculator' ? Math.min(due, Date.parse(value.accessEndsAt)) : due;
    }
    function current(view) {
        return view === renderedReceipt && dialog.open && !receipt.hidden;
    }
    function beforeCutoff(view) {
        if (!current(view)) return false;
        if (receiptTime(view) < paymentCutoff(view.value)) return true;
        endPayment(view, 'expired');
        return false;
    }
    function endPayment(view, reason) {
        if (!current(view)) return;
        stopReceipt();
        drawReceipt({ ...view.value, paymentStatus: reason }, receiptTime(view));
    }
    function scheduleExpiry(view) {
        if (!beforeCutoff(view)) return;
        const delay = paymentCutoff(view.value) - receiptTime(view);
        if (Number.isFinite(delay)) view.expiryTimer = setTimeout(() => scheduleExpiry(view), Math.min(delay, 2147483647));
    }
    function scheduleRecheck(view) {
        if (view.value.productType === 'consulting' && view.value.paymentDueAt && !document.hidden) {
            view.refreshTimer = setTimeout(() => void recheck(view), refreshInterval);
        }
    }
    function renderReceipt(value, application, background = false) {
        if (!valid(value, true)) throw new Error();
        if (!background) rememberReceipt(application, 'saved');
        const serverTime = Math.max(Date.parse(value.serverTime), background ? receiptTime(renderedReceipt) : 0);
        stopReceipt();
        const view = { value, application, serverTime, wallTime: Date.now(), tick: performance.now() };
        const time = Number.isFinite(view.serverTime) ? view.serverTime : view.wallTime;
        const waiting = drawReceipt(value, time);
        if (waiting) {
            renderedReceipt = view;
            if (document.hidden) showBank(null);
            scheduleExpiry(view);
            scheduleRecheck(view);
        }
        if (!background) {
            dialog.scrollTop = 0;
            document.getElementById('jungsiEnrollmentTitle').focus({ preventScroll: true });
        }
    }
    function drawReceipt(value, time) {
        retryAvailableAt = 0;
        form.hidden = true; receipt.hidden = false; retry.hidden = true; recover.hidden = false; newSection.hidden = false; copyStatus.textContent = '';
        newApplication.textContent = '새 신청 작성';
        newHint.textContent = '새로 작성해도 기존 신청은 취소되지 않습니다.';
        contactRecovery.hidden = productType !== 'consulting';
        document.getElementById('jungsiReceiptProduct').textContent = value.productName;
        document.getElementById('jungsiReceiptAmount').textContent = amountText(value);
        showPeriod('jungsiReceiptPeriod', value);
        showPaymentDeadline('jungsiReceiptDeadline', value);
        const expired = value.paymentStatus === 'expired' || time >= paymentCutoff(value);
        const accessExpired = productType === 'calculator' && Date.parse(value.accessEndsAt) <= time;
        const paymentReview = value.applicationState === 'PAYMENT_REVIEW';
        const onHold = paymentReview && value.paymentOnHold === true;
        const full = value.paymentStatus === 'earlybird_full';
        const requiresDeadline = productType === 'calculator' || value.amount === 200000;
        const waiting = paymentReview && !onHold && !expired && value.paymentStatus === 'open'
            && validBank(value.bankTransfer) && Number.isFinite(Date.parse(value.serverTime))
            && (requiresDeadline ? Number.isFinite(Date.parse(value.paymentDueAt)) : !value.paymentDueAt);
        showBank(waiting ? value : null);
        const claimed = value.applicationState === 'CLAIMED';
        const needsHelp = value.applicationState === 'REJECTED' || paymentReview && !waiting || accessExpired;
        const badge = document.getElementById('jungsiReceiptState');
        const pendingLabel = onHold ? '입금 확인 보류' : expired ? '입금 기한 종료' : full ? '얼리버드 마감'
            : waiting ? '입금 확인 대기' : '입금 가능 여부 확인 필요';
        badge.textContent = accessExpired ? '이용 기간 종료' : paymentReview ? pendingLabel
            : value.applicationState === 'INVITED' ? '입금 확인 완료' : claimed ? '이용 인증 완료' : '운영팀 확인 필요';
        badge.dataset.tone = needsHelp ? 'attention' : waiting ? 'pending' : 'complete';
        document.getElementById('jungsiReceiptAmountLabel').textContent = waiting ? '입금할 금액' : '신청 금액';
        document.getElementById('jungsiEnrollmentEyebrow').textContent = '신청 접수 내역';
        document.getElementById('jungsiEnrollmentTitle').textContent = waiting ? '신청 완료 · 입금 안내' : needsHelp ? '신청 상태 안내' : claimed ? '이용 준비가 완료됐습니다' : '입금이 확인됐습니다';
        document.getElementById('jungsiReceiptAccess').hidden = value.applicationState !== 'CLAIMED' || accessExpired;
        document.getElementById('jungsiReceiptAccess').href = productType === 'calculator' ? '/2027-jungsi-consulting/calculator' : '/2027-jungsi-consulting/home';
        document.getElementById('jungsiReceiptAccess').textContent = productType === 'calculator' ? '합격 계산기로 이동' : '나의 컨설팅으로 이동';
        document.getElementById('jungsiReceiptNextTitle').textContent = needsHelp ? '이미 송금하셨나요?' : claimed ? '서비스를 시작해보세요' : value.applicationState === 'INVITED' ? '이용 인증을 완료해주세요' : '입금 후 이용 안내';
        document.getElementById('jungsiReceiptNextDescription').textContent = needsHelp ? '다시 입금하지 마세요. ‘신청 상태 확인’으로 기존 입금 내역의 처리 상태를 확인하거나 070-8128-1126으로 문의해주세요.' : claimed ? '처음 인증한 학생 계정으로 서비스를 이용할 수 있습니다.' : value.applicationState === 'INVITED' ? '알림톡·문자로 받은 링크를 열고 이메일의 10자리 인증코드를 입력해주세요.' : '운영팀이 입금을 확인하면 알림톡·문자로 이용 링크, 이메일로 10자리 인증코드를 보내드립니다.';
        const destination = productType === 'calculator' ? '/2027-jungsi-consulting/calculator' : '/2027-jungsi-consulting/start';
        document.getElementById('jungsiReceiptSignup').href = '/signup?returnUrl=' + encodeURIComponent(destination);
        document.getElementById('jungsiReceiptLogin').href = '/login?returnUrl=' + encodeURIComponent(destination);
        document.getElementById('jungsiReceiptAccountHint').textContent = productType === 'calculator' ? '입금 승인 후 받은 알림톡·문자 링크에서 학생 본인 계정으로 로그인하고 이메일의 10자리 코드로 인증해주세요.' : '학생 본인 계정으로 미리 가입하거나 로그인할 수 있습니다.';
        for (const id of ['jungsiReceiptSignup', 'jungsiReceiptLogin', 'jungsiReceiptAccountHint']) document.getElementById(id).hidden = claimed || needsHelp || productType === 'calculator';
        const states = { PAYMENT_REVIEW: '신청이 저장됐습니다. 입금 후 운영팀 확인을 기다려주세요.', INVITED: '입금이 확인됐습니다. 문자로 받은 링크와 이메일 인증코드로 이용 인증을 완료해주세요.', CLAIMED: '계정 연결이 완료됐습니다. 처음 인증한 학생 계정으로 이용해주세요.', REJECTED: '신청 처리 내역을 운영팀에 확인해주세요. 추가로 입금하지 마세요.' };
        let notice = states[value.applicationState];
        if (accessExpired) notice = '계산기 이용 기간이 종료됐습니다. 이용 내역은 운영팀에 문의해주세요.';
        else if (onHold) notice = '입금 확인을 보류했습니다. 추가 입금 전에 운영팀에 문의해주세요.';
        else if (paymentReview && expired) notice = productType === 'calculator'
            ? '계산기 결제 기한이 종료됐습니다. 추가로 입금하지 마세요.' : '얼리버드 입금 기한이 지났습니다. 추가로 입금하지 마세요.';
        else if (paymentReview && full) notice = '얼리버드 70명 정원이 찼습니다. 신청 금액이나 차액을 입금하지 마세요.';
        else if (paymentReview && !waiting) notice = '입금 가능 여부를 확인하지 못했습니다. 입금하지 말고 ‘신청 상태 확인’을 눌러주세요.';
        message(notice);
        savedLink.hidden = false;
        return waiting;
    }
    function needsReceiptReview(application) {
        rememberReceipt(application, 'review_required');
        stopReceipt();
        form.hidden = true; receipt.hidden = true; retry.hidden = true; recover.hidden = false; newSection.hidden = false;
        newApplication.textContent = '기존 접수 확인 후 새 신청';
        newHint.textContent = '이미 신청하거나 입금했다면 운영팀에 먼저 확인해주세요. 새로 신청해도 기존 신청은 취소되지 않습니다.';
        contactRecovery.hidden = application.productType !== 'consulting';
        savedLink.hidden = false;
        message('기존 신청을 확인하지 못했습니다. 신청 상태를 다시 확인하거나 070-8128-1126으로 문의해주세요. 입금은 확인 후 진행해주세요.', true);
        dialog.scrollTop = 0;
    }
    async function recheck(view, action = 'poll') {
        if (!view || busy || document.hidden || !beforeCutoff(view) || view.check) return;
        clearTimeout(view.refreshTimer);
        const own = view.check = new AbortController();
        const { requestKey, token } = view.application;
        if (action === 'resume') {
            showBank(null);
            message('입금 가능 여부를 다시 확인하고 있습니다.');
        }
        if (action === 'copy') copyStatus.textContent = '입금 가능 여부를 확인하고 있습니다.';
        copyAccount.disabled = true;
        try {
            const value = await request('public_get_site_application', { requestKey, token }, own);
            if (view.check !== own || !beforeCutoff(view)) return;
            if (own.signal.aborted) throw new Error();
            if (value?.applicationId !== view.value.applicationId || value?.amount !== view.value.amount || !valid(value, true)) throw new Error();
            renderReceipt(value, view.application, true);
            const next = renderedReceipt;
            if (action === 'copy' && next && !document.hidden && beforeCutoff(next)) await copyReceiptAccount(next);
        } catch {
            if (current(view) && view.check === own) endPayment(view, 'unavailable');
        } finally {
            if (!busy && !renderedReceipt?.check) copyAccount.disabled = false;
        }
    }
    function suspendReceipt() {
        const view = renderedReceipt;
        if (!view) return;
        clearTimeout(view.refreshTimer);
        view.check?.abort();
        view.check = null;
        showBank(null);
    }
    function resumeReceipt() {
        if (!document.hidden) void recheck(renderedReceipt, 'resume');
    }
    document.addEventListener('visibilitychange', () => document.hidden ? suspendReceipt() : resumeReceipt());
    window.addEventListener('pagehide', suspendReceipt);
    window.addEventListener('pageshow', resumeReceipt);
    window.addEventListener('focus', resumeReceipt);
    async function copyReceiptAccount(view) {
        if (payment.hidden || !beforeCutoff(view)) return;
        const text = view.value.bankTransfer.accountNumber;
        copyStatus.textContent = '';
        try {
            if (!navigator.clipboard?.writeText) throw new Error();
            await navigator.clipboard.writeText(text);
            if (!payment.hidden && beforeCutoff(view)) copyStatus.textContent = '계좌번호를 복사했습니다.';
        } catch {
            if (payment.hidden || !beforeCutoff(view)) return;
            const target = document.getElementById('jungsiReceiptAccountNumber');
            target.focus({ preventScroll: true });
            const range = document.createRange(); range.selectNodeContents(target);
            const selection = window.getSelection(); selection?.removeAllRanges(); selection?.addRange(range);
            copyStatus.textContent = '자동 복사가 지원되지 않습니다. 표시된 번호를 선택해 직접 복사해주세요.';
        }
    }
    function retryDelayMessage() {
        const seconds = Math.ceil((retryAvailableAt - Date.now()) / 1000);
        return seconds > 0 ? "신청 요청이 많습니다. 약 " + seconds + "초 후에 다시 신청할 수 있습니다." : '';
    }
    async function loadOffer(previousOffer) {
        const checked = consentFields.map(name => form.elements.namedItem(name).checked);
        const googleChecked = googleOptIn?.checked;
        const own = newRequest(); offer = null; formView(); syncProduct(); lock(true); retry.hidden = true;
        const previous = saved();
        const restart = needsNewRequestKey(previous);
        recover.hidden = !restart;
        contactRecovery.hidden = !restart || previous.productType !== 'consulting';
        if (googleConsent) googleConsent.hidden = true;
        message('신청 금액과 안내를 확인하고 있습니다.');
        try {
            const value = await request('get_site_enrollment', { productType, formVersion: 2 });
            if (controller !== own || !dialog.open) return;
            if (!valid(value) || value.formVersion !== 2 || value.consentRevision !== 'JUNGSI_SITE_2027_V2') throw new Error();
            offer = value;
            const sameTerms = previousOffer && ['productType', 'amount', 'formVersion', 'consentRevision', 'accessEndsAt', 'paymentDueAt']
                .every(field => previousOffer[field] === offer[field]);
            consentFields.forEach((name, index) => { form.elements.namedItem(name).checked = Boolean(sameTerms && checked[index]); });
            if (googleConsent) googleConsent.hidden = !googleClickForOffer();
            if (googleOptIn) googleOptIn.checked = Boolean(sameTerms && googleChecked && !googleConsent?.hidden
                && previousOffer.googleConversionConsentRevision === offer.googleConversionConsentRevision);
            document.getElementById('jungsiEnrollmentProduct').textContent = offer.productName;
            document.getElementById('jungsiEnrollmentAmount').textContent = amountText(offer);
            document.getElementById('jungsiEnrollmentOfferBadge').hidden = productType !== 'consulting' || !offer.earlybird;
            showPeriod('jungsiEnrollmentPeriod', offer);
            showPaymentDeadline('jungsiEnrollmentPaymentDeadline', offer);
            document.getElementById('jungsiEnrollmentPrice').hidden = false;
            const delay = retryDelayMessage();
            const guidance = restart
                ? '기존 신청을 확인하지 못했습니다. ' + names[productType] + ' 새 신청서를 열었습니다. 이미 신청하거나 입금했다면 아래에서 신청 상태를 확인하거나 070-8128-1126으로 문의해주세요.'
                : '신청 내용을 저장한 다음 입금 안내를 확인할 수 있습니다.';
            message(delay || guidance, Boolean(delay));
        } catch (error) {
            if (controller !== own || !dialog.open) return;
            message(error.code === 'CALCULATOR_SALES_CLOSED' ? '계산기 결제 기한이 종료됐습니다. 기존 신청은 저장된 신청 확인에서 조회해주세요.' : error.code === 'CALCULATOR_DATA_NOT_READY' ? '계산기 제공 자료를 확인하고 있습니다. 준비가 끝나면 신청할 수 있습니다.' : '신청 안내를 불러오지 못했습니다. 잠시 후 다시 확인하거나 070-8128-1126으로 문의해주세요.', true);
            retry.hidden = error.code === 'CALCULATOR_SALES_CLOSED';
        } finally { if (controller === own) lock(false); }
    }
    async function restore(applying = false) {
        const application = saved();
        if (!application) { recover.hidden = true; await loadOffer(); return; }
        if (applying && application.receiptState === 'review_required') {
            await loadOffer(offer);
            return;
        }
        const own = newRequest(); lock(true); recover.hidden = false; retry.hidden = true;
        form.hidden = true; receipt.hidden = true; contactRecovery.hidden = true; newSection.hidden = true; stopReceipt();
        document.getElementById('jungsiEnrollmentTitle').textContent = names[application.productType] + ' 신청';
        message('저장된 신청 상태를 확인하고 있습니다.');
        try {
            const value = await request('public_get_site_application', { requestKey: application.requestKey, token: application.token });
            if (controller !== own || !dialog.open) return;
            if (productType !== application.productType) { form.reset(); offer = null; productType = application.productType; }
            syncProduct();
            renderReceipt(value, application);
        } catch (error) {
            if (controller !== own || !dialog.open) return;
            if (error.status === 404 && error.code === 'SITE_APPLICATION_NOT_FOUND') {
                if (application.receiptState && !applying) { needsReceiptReview(application); return; }
                if (application.receiptState) rememberReceipt(application, 'review_required');
                if (productType !== requestedProduct) { form.reset(); offer = null; productType = requestedProduct; }
                await loadOffer(offer);
            } else message('저장 결과를 아직 확인하지 못했습니다. 중복 신청·추가 입금 없이 신청 상태를 다시 확인해주세요.', true);
        } finally { if (controller === own) lock(false); }
    }
    async function open(type, source) {
        if (busy) return;
        trigger = source || trigger;
        const nextProduct = Object.hasOwn(names, type) ? type : 'consulting';
        const application = saved();
        const applying = Boolean(source?.hasAttribute('data-jungsi-product'));
        if (!application || nextProduct !== productType) offer = null;
        if (nextProduct !== productType) form.reset();
        productType = nextProduct; requestedProduct = nextProduct;
        formView();
        if (!dialog.open) dialog.showModal();
        document.body.classList.add('jungsi-enrollment-open');
        if (application) await restore(applying); else await loadOffer();
    }
    form.addEventListener('submit', async event => {
        event.preventDefault();
        if (busy || !offer || !form.reportValidity()) return;
        const delay = retryDelayMessage();
        if (delay) { message(delay, true); return; }
        const values = Object.fromEntries(new FormData(form));
        const previous = saved();
        const restart = needsNewRequestKey(previous);
        if (restart && !window.confirm('이전 접수를 확인할 수 없습니다. 이미 신청하거나 입금했다면 취소를 누르고 운영팀에 문의해주세요. 별도의 새 신청을 접수할까요?')) return;
        let application = restart ? null : previous;
        const isRetry = Boolean(application);
        if (isRetry && application.receiptState) { void restore(); return; }
        if (!isRetry) {
            const bytes = crypto.getRandomValues(new Uint8Array(32));
            application = { version: 1, requestKey: 'web_' + crypto.randomUUID(), token: btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), productType, capturedAt: Date.now() };
        }
        const own = newRequest(); lock(true); message('신청 내용을 저장하고 있습니다.'); retry.hidden = true; contactRecovery.hidden = true;
        try {
            let attributionToken = null;
            if (offer.attributionVersion === 2) try { attributionToken = await window.SCConsultingAttribution?.getToken?.(productType); } catch {}
            if (controller !== own || !dialog.open) return;
            const googleClick = googleOptIn?.checked ? googleClickForOffer() : null;
            try { sessionStorage.setItem(key, JSON.stringify(application)); } catch { message('신청을 이어가려면 이 브라우저의 저장 기능을 허용해주세요.', true); return; }
            const value = await request('public_submit_site_application', { ...values, productType, formVersion: offer.formVersion, requestKey: application.requestKey, token: application.token, consentRevision: offer.consentRevision,
                ...(attributionToken ? { attributionToken } : {}),
                ...(googleClick ? { googleConversionConsent: { ...googleClick, revision: googleConsentRevision, granted: true } } : {}),
                acceptedAmount: offer.amount, ...(productType === 'calculator' ? { acceptedAccessEndsAt: offer.accessEndsAt } : {}), privacyConsent: values.privacyConsent === 'on', termsConsent: values.termsConsent === 'on' });
            if (controller !== own || !dialog.open) return;
            renderReceipt(value, application); form.reset();
            if (value.productType === 'consulting' && value.applicationState === 'PAYMENT_REVIEW' && !application.completionReported) {
                try {
                    sessionStorage.setItem(key, JSON.stringify({ ...application, receiptState: 'saved', completionReported: true }));
                    window.dataLayer = window.dataLayer || [];
                    window.dataLayer.push({ event: 'sc_consulting_application_completed' });
                } catch {
                    // Measurement must not interrupt the saved application receipt.
                }
            }
        } catch (error) {
            if (controller !== own || !dialog.open) return;
            if (error.status === 404 && error.code === 'SITE_APPLICATION_NOT_FOUND') {
                rememberReceipt(application, 'review_required');
                savedLink.hidden = false;
                await loadOffer(offer);
            } else if (error.code === 'CALCULATOR_SALES_CLOSED') {
                offer = null; form.hidden = true;
                if (!restoreAfterRejection(previous)) return;
                message('계산기 결제 기한이 종료됐습니다. 추가로 입금하지 말고 운영팀에 문의해주세요.', true);
            } else if (error.status === 400 && ['APPLICATION_INPUT_INVALID', 'INVALID_INPUT', 'CONSENT_REQUIRED'].includes(error.code)) {
                if (!restoreAfterRejection(previous)) return;
                const hint = error.code === 'CONSENT_REQUIRED' ? '필수 동의 항목을 다시 확인해주세요.' : inputGuidance(values);
                message(hint + (isRetry ? ' 이전 신청 상태도 확인할 수 있습니다.' : ' 이번 입력은 저장되지 않았습니다.'), true);
                dialog.scrollTop = 0;
            } else {
                if (error.status === 429 && error.retryAfter) retryAvailableAt = Date.now() + error.retryAfter * 1000;
                form.hidden = true; recover.hidden = false;
                savedLink.hidden = false;
                const delay = retryDelayMessage();
                message(error.code === 'PRICE_CHANGED' ? '신청 금액이 변경됐습니다. 신청 상태 확인을 누른 뒤 금액을 다시 확인해주세요.' :
                    delay ? delay + ' 그 전에 신청 상태를 확인할 수 있습니다.' :
                        '신청 결과를 확인하지 못했습니다. 중복 제출 없이 신청 상태 확인을 눌러주세요.', true);
            }
        } finally { if (controller === own) lock(false); }
    });
    for (const name of ['contactRelationship', 'payerRelationship']) form.elements.namedItem(name).addEventListener('change', syncRelationshipFields);
    document.addEventListener('click', event => {
        const target = event.target.closest('[data-jungsi-product], #jungsiSavedApplication');
        if (!target) return;
        if (target.getAttribute('aria-disabled') === 'true') { event.preventDefault(); return; }
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        void open(target.dataset.jungsiProduct || saved()?.productType, target);
    });
    dialog.querySelectorAll('[data-enrollment-close]').forEach(button => button.addEventListener('click', () => dialog.close()));
    dialog.addEventListener('close', () => { stopReceipt(); controller?.abort(); controller = null; busy = false; document.body.classList.remove('jungsi-enrollment-open'); trigger?.focus({ preventScroll: true }); });
    retry.addEventListener('click', () => { void loadOffer(offer); });
    recover.addEventListener('click', () => { void restore(); });
    copyAccount.addEventListener('click', () => { void recheck(renderedReceipt, 'copy'); });
    newApplication.addEventListener('click', () => {
        if (busy) return;
        const needsReview = saved()?.receiptState === 'review_required';
        if (needsReview && !window.confirm('이미 신청하거나 입금했다면 운영팀에 먼저 확인해주세요. 기존 신청은 취소되지 않습니다. 새 신청서를 작성할까요?')) return;
        try { sessionStorage.removeItem(key); } catch { message('신청을 이어가려면 이 브라우저의 저장 기능을 허용해주세요.', true); return; }
        receiptState = null;
        if (!needsReview || productType !== requestedProduct) form.reset();
        productType = requestedProduct; recover.hidden = true;
        savedLink.hidden = true;
        void loadOffer();
    });
    savedLink.hidden = !saved();
    if (location.hash === '#application') void open(saved()?.productType);
})();
