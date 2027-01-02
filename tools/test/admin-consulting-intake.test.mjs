import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../../admin_index.html', import.meta.url), 'utf8');
const config = await readFile(new URL('../../js/config.js', import.meta.url), 'utf8');
const helpers = await readFile(new URL('../../js/admin/consulting.js', import.meta.url), 'utf8');
const intake = await readFile(new URL('../../js/admin/consulting-intake.js', import.meta.url), 'utf8');
const grid = await readFile(new URL('../../js/admin/directory-grid.js', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../../js/admin/consulting-workspace.js', import.meta.url), 'utf8');
const policy = JSON.parse(await readFile(new URL('../public-site-files.json', import.meta.url), 'utf8'));

test('admin consulting screen and its deployment files are wired', () => {
    assert.match(html, /showSection\('consulting'\)/);
    assert.match(html, /id="section-consulting"/);
    assert.match(html, /\/js\/admin\/consulting\.js/);
    assert.match(html, /\/js\/admin\/consulting-intake\.js/);
    assert.match(html, /\/css\/admin_consulting\.css/);
    for (const file of ['js/admin/consulting.js', 'js/admin/consulting-intake.js', 'js/admin/consulting-scheduling.js', 'css/admin_consulting.css']) assert.ok(policy.files.includes(file));
    assert.match(config, /consulting:\s+`\$\{API_BASE\}\/api\/consulting`/);
});

test('payment approval sends server-validated fields and requires an explicit payer check', () => {
    for (const field of ['applicationId', 'expectedRevision', 'idempotencyKey', 'paidAmount', 'paidAt', 'payerNameConfirmed', 'reasonCode']) assert.match(intake, new RegExp(`\\b${field}\\b`));
    assert.match(intake, /MANUAL_BANK_MATCH/);
    assert.match(intake, /consultingPayerConfirmed/);
    assert.match(helpers, /window\.crypto\.randomUUID/);
});

test('PII is rendered as text and is not interpolated into HTML', () => {
    assert.match(helpers, /description\.textContent = /);
    assert.doesNotMatch(intake, /innerHTML\s*=\s*`[^`]*\$\{/);
    assert.doesNotMatch(intake, /onclick\s*=/i);
});

const applicationId = 'APP_11111111-1111-4111-8111-111111111111';
const secondId = 'APP_22222222-2222-4222-8222-222222222222';
const record = 'SYNTHETIC_RESPONSE';
const student = id => ({ applicationId: id, sourceResponseId: record, phase: 'intake', studentNameMask: 'S***', phoneMask: '010****0000', stateLabel: '입금 확인 대기', nextAction: '입금 확인' });
function detail(id = applicationId, state = 'PAYMENT_REVIEW') {
    return {
        application: { applicationId: id, applicationState: state, paymentReviewStatus: state === 'INVITED' ? 'verified' : 'pending', revision: 0, expectedAmount: 300000 },
        contact: { studentName: 'Synthetic student', phone: '01000000000', email: 'synthetic@example.invalid', payerName: 'Synthetic payer' },
        payerRelationship: 'other', payerRelationshipDetail: '<img src=x onerror=alert(1)>',
        contactMethod: 'email', studentStatus: 'senior', activeInviteId: state === 'INVITED' ? 'synthetic-invite' : null, student: student(id)
    };
}
function deferred() {
    let resolve, reject;
    const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}
function setup() {
    const nodes = new Map();
    const events = new Map();
    function element() {
        return { value: '', checked: false, hidden: true, disabled: false, dataset: {}, children: [], ownText: '', listeners: {},
            get textContent() { return this.ownText + this.children.map(child => child.textContent).join(' '); },
            set textContent(value) { this.ownText = value; this.children = []; },
            appendChild(child) { this.children.push(child); },
            append(...children) { this.children.push(...children); },
            replaceChildren(...children) { this.ownText = ''; this.children = children; },
            removeAttribute(name) { delete this[name]; },
            setAttribute(name, value) { this[name] = value; },
            focus() {}, scrollIntoView() {}, showModal() { this.open = true; }, close() { this.open = false; },
            addEventListener(type, handler) { this.listeners[type] = handler; },
            querySelectorAll() { return [...nodes.values()]; }
        };
    }
    const get = id => { if (!nodes.has(id)) nodes.set(id, element()); return nodes.get(id); };
    for (const id of html.matchAll(/id="(consulting[^"]+)"/g)) get(id[1]);
    const calls = [];
    const context = vm.createContext({
        document: {
            getElementById: get, createElement: element, querySelectorAll: () => [],
            querySelector: selector => selector === '#contactRecoveryPanel summary' ? get('contactRecoveryPanelSummary') : null
        },
        CONFIG: { api: { consulting: '/synthetic/consulting' } },
        ADMIN_CONSULTING_PHASES: ['all', 'intake', 'onboarding', 'payment', 'attention'],
        ADMIN_CONSULTING_SORTS: ['created-desc', 'name-asc'], ADMIN_CONSULTING_DEFAULT_SORT: 'created-desc', AbortController,
        Intl, Date, console, setTimeout, clearTimeout,
        confirm: () => true, prompt: () => '',
        apiFetch: async (url, options) => {
            const request = JSON.parse(options.body);
            calls.push({ url, ...request });
            const data = await context.respond(request);
            return { json: async () => ({ success: true, data }) };
        }
    });
    context.respond = request => request.type === 'admin_get_consulting_student' ? detail(request.data.applicationId) : { items: [] };
    context.readAdminLocation = () => context.route;
    context.window = { localStorage: { getItem: key => key === 'userId' ? 'synthetic' : 'admin' }, crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111' }, addEventListener: (name, handler) => events.set(name, handler) };
    vm.runInContext([helpers, intake, grid, workspace].join('\n'), context);
    const run = code => vm.runInContext(code, context);
    const open = (id = applicationId) => {
        context.route = { applicationId: id, sourceResponseId: record, tab: 'overview' };
        return run('loadConsultingWorkspaceStudent(readAdminLocation())');
    };
    function fillPayment() {
        get('consultingPaidAmount').value = '300000';
        get('consultingPaidAt').value = '2026-10-20T10:00';
        get('consultingPayerConfirmed').checked = true;
    }
    return { context, calls, get, run, open, events, fillPayment };
}

test('detail renders localized values and other text without assuming payment facts', async () => {
    const { open, get } = setup();
    await open();
    assert.equal(get('consultingApplicationDetail').hidden, false);
    assert.match(get('consultingDetailSummary').textContent, new RegExp(`접수번호\\s+${applicationId}`));
    assert.match(get('consultingDetailSummary').textContent, /이메일/);
    assert.match(get('consultingDetailSummary').textContent, /고3/);
    assert.match(get('consultingDetailSummary').textContent, /<img src=x onerror=alert\(1\)>/);
    assert.equal(get('consultingPaidAmount').value, '');
    assert.equal(get('consultingPaidAt').value, '');
    assert.equal(get('consultingPayerConfirmed').checked, false);
    assert.equal(get('consultingInviteActions').hidden, true);
});

test('foreign student overview shows masked contact and keeps all intake changes unavailable', async () => {
    const { context, calls, get, run, open } = setup();
    context.respond = request => request.type === 'admin_get_consulting_student' ? {
        ...detail(), readOnly: true, contact: { studentName: '합*생', phone: '010-****-0000', email: '', payerName: '' },
        deletion: { available: false }
    } : {};
    await open();
    assert.equal(get('consultingApplicationDetail').hidden, false);
    assert.match(get('consultingDetailSummary').textContent, new RegExp(`접수번호\\s+${applicationId}`));
    assert.match(get('consultingDetailSummary').textContent, /010-\*\*\*\*-0000/);
    assert.match(get('consultingStudentStatus').textContent, /조회만 할 수 있습니다/);
    for (const id of ['consultingPaymentActions', 'consultingInputEdit', 'consultingInviteActions', 'consultingDeleteApplicationBtn']) assert.equal(get(id).hidden, true, id);
    await run('holdConsultingPayment()');
    assert.deepEqual(calls.map(call => call.type), ['admin_get_consulting_student']);
});

test('close removes PII and ignores an outstanding detail response', async () => {
    const { context, open, run, get } = setup();
    await open();
    run('resetConsultingWorkspace()');
    assert.equal(get('consultingDetailSummary').textContent, '');
    assert.equal(run('currentConsultingApplication'), null);
    const pending = deferred();
    context.respond = () => pending.promise;
    const request = open();
    run('resetConsultingWorkspace()');
    pending.resolve(detail());
    await request;
    assert.equal(get('consultingApplicationDetail').hidden, true);
    assert.equal(get('consultingDetailSummary').textContent, '');
});

test('a late response cannot overwrite a newer detail', async () => {
    const { context, open, get, run } = setup();
    const old = deferred();
    context.respond = request => request.data.applicationId === applicationId ? old.promise : detail(secondId);
    const first = open();
    await open(secondId);
    old.resolve(detail());
    await first;
    assert.equal(run('currentConsultingApplication.application.applicationId'), secondId);
    assert.match(get('consultingStudentIdentifiers').textContent, new RegExp(secondId));
});

test('invalid or failed new detail cannot leave the old application actionable', async () => {
    const { context, calls, open, get, run } = setup();
    await open();
    context.respond = () => detail();
    await open(secondId);
    assert.equal(calls.length, 2);
    assert.equal(run('currentConsultingApplication'), null);
    assert.equal(get('consultingDetailSummary').textContent, '');
    await open();
    context.respond = () => { throw new Error('detail failure'); };
    await open(secondId);
    assert.equal(get('consultingApplicationDetail').hidden, true);
    assert.equal(get('consultingDetailSummary').textContent, '');
});

test('list error is distinct from zero results and an older failure is ignored', async () => {
    const { context, run, get } = setup();
    const old = deferred();
    context.respond = () => old.promise;
    const first = run('loadConsultingDirectory()');
    context.respond = () => ({ items: [] });
    await run('loadConsultingDirectory()');
    old.reject(new Error('late failure'));
    await first;
    assert.equal(get('consultingDirectoryStatus').dataset.state, 'success');
    context.respond = () => { throw new Error('failure'); };
    await run('loadConsultingDirectory()');
    assert.match(get('consultingDirectoryBody').textContent, /불러오지 못/);
    assert.doesNotMatch(get('consultingDirectoryBody').textContent, /해당 단계의 학생이 없습니다/);
});

test('held applications remain visible with their real review state and masked fields', async () => {
    const { context, run, get } = setup();
    context.respond = () => ({ items: [{ ...student(applicationId), held: true, nextAction: '보류 사유 확인' }] });
    await run('loadConsultingDirectory()');
    const text = get('consultingDirectoryBody').textContent;
    assert.match(text, /보류 사유 확인/);
    assert.match(text, /S\*\*\*/);
    assert.doesNotMatch(text, /synthetic@example/);
});

test('approval needs explicit payment input and can be cancelled without a write', async () => {
    const { context, run, calls, open, fillPayment } = setup();
    await open();
    await run('approveConsultingPayment()');
    assert.equal(calls.length, 1);
    fillPayment();
    context.confirm = () => false;
    await run('approveConsultingPayment()');
    assert.equal(calls.length, 1);
});

test('all intake actions lock together and success survives a failed detail refresh', async () => {
    const { context, run, calls, open, fillPayment, get } = setup();
    await open();
    fillPayment();
    const pending = deferred();
    context.respond = request => {
        if (request.type === 'admin_verify_manual_payment') return pending.promise;
        throw new Error('detail refresh failed');
    };
    const approve = run('approveConsultingPayment()');
    assert.equal(get('consultingApproveBtn').disabled, true);
    assert.equal(get('consultingPaidAmount').disabled, true);
    await run('approveConsultingPayment()');
    await run('holdConsultingPayment()');
    await run('rejectConsultingApplication()');
    await run('reissueConsultingInvite()');
    assert.equal(get('consultingApplicationDetail').hidden, false);
    assert.equal(calls.filter(call => call.type === 'admin_verify_manual_payment').length, 1);
    assert.equal(calls.length, 2);
    const data = calls[1].data;
    assert.equal(data.expectedRevision, 0);
    assert.equal(data.paidAmount, 300000);
    assert.equal(data.payerNameConfirmed, true);
    assert.match(data.idempotencyKey, /^payment:/);
    assert.equal(new Date(data.paidAt).toISOString(), data.paidAt);
    pending.resolve({ applicationState: 'INVITED', revision: 2 });
    await approve;
    assert.equal(get('consultingApproveBtn').disabled, true);
    await run('approveConsultingPayment()');
    assert.equal(calls.filter(call => call.type === 'admin_verify_manual_payment').length, 1);
    assert.equal(get('consultingDetailSummary').textContent, '');
    assert.match(get('consultingActionStatus').textContent, /발송 예약 완료/);
    assert.match(get('consultingActionStatus').textContent, /별도 확인/);
    assert.equal(get('consultingActionStatus').dataset.state, 'success');
    assert.equal(get('consultingStudentStatus').dataset.state, 'error');
});

for (const status of [409, 500]) test(`mutation ${status} closes stale detail and never automatically resends`, async () => {
    const { context, run, calls, open, get, fillPayment } = setup();
    await open();
    fillPayment();
    context.respond = () => { throw Object.assign(new Error('failure'), { status }); };
    await run('approveConsultingPayment()');
    await run('approveConsultingPayment()');
    assert.equal(calls.length, 2);
    assert.equal(get('consultingDetailSummary').textContent, '');
    assert.match(get('consultingActionStatus').textContent, /다시 조회/);
    assert.equal(get('consultingActionStatus').dataset.state, 'error');
});

test('hold requires a reason, previews the customer notice, and mutates only after confirmation', async () => {
    const { context, run, calls, open, get } = setup();
    const respond = context.respond;
    context.respond = request => request.type === 'admin_preview_application_review_notice'
        ? { applicationId, revision: 0, willQueue: true, recipient: '010-****-0000', message: '신청을 보류했습니다.', previewToken: 'fixture-preview' }
        : request.type === 'admin_hold_payment_review' ? { notificationQueued: true } : respond(request);
    await open();
    get('consultingHoldReason').value = 'OTHER';
    await run('holdConsultingPayment()');
    assert.equal(calls.length, 1);
    get('consultingHoldNote').value = 'Synthetic review reason';
    context.confirm = message => {
        assert.match(message, /010-\*\*\*\*-0000/);
        assert.doesNotMatch(message, /Synthetic review reason|01000000000/);
        return false;
    };
    await run('holdConsultingPayment()');
    assert.equal(calls.filter(call => call.type === 'admin_hold_payment_review').length, 0);
    context.confirm = () => true;
    await run('holdConsultingPayment()');
    const hold = calls.find(call => call.type === 'admin_hold_payment_review');
    assert.equal(hold.data.expectedRevision, 0);
    assert.equal(hold.data.reasonText, 'Synthetic review reason');
    assert.equal(hold.data.sourceResponseId, record);
    assert.equal(hold.data.previewToken, 'fixture-preview');
});

test('an unpaid hold shows masked Kakao delivery and refuses an outdated SMS preview', async () => {
    const { context, run, calls, open, get } = setup();
    const respond = context.respond;
    let channel = 'sms';
    context.respond = request => request.type === 'admin_preview_application_review_notice'
        ? { applicationId, revision: 0, willQueue: true, channel, recipient: '010-****-0000', message: '입금 내역을 확인하지 못했습니다.', previewToken: 'fixture-preview' }
        : request.type === 'admin_hold_payment_review' ? { notificationQueued: true } : respond(request);
    await open();
    get('consultingHoldReason').value = 'PAYMENT_NOT_FOUND';
    context.confirm = () => assert.fail('An SMS preview cannot confirm an unpaid hold');
    await run('holdConsultingPayment()');
    assert.equal(calls.filter(call => call.type === 'admin_hold_payment_review').length, 0);
    assert.match(get('consultingActionStatus').textContent, /미입금 알림톡 설정/);
    channel = 'kakao';
    context.confirm = message => { assert.match(message, /알림톡 수신처 · 010-\*\*\*\*-0000/); return true; };
    await run('holdConsultingPayment()');
    const holds = calls.filter(call => call.type === 'admin_hold_payment_review');
    assert.equal(holds.length, 1);
    assert.equal(holds[0].data.reasonCode, 'PAYMENT_NOT_FOUND');
    assert.equal(holds[0].data.previewToken, 'fixture-preview');
    assert.match(get('consultingActionStatus').textContent, /알림톡 안내를 예약/);
});

test('hold history localizes failures and confirms explicit resends with the same preview key', async () => {
    const { context, calls, open, get } = setup();
    const app = detail();
    app.application.paymentReviewStatus = 'hold';
    app.application.revision = 1;
    app.reviewNotices = [{ decision: 'hold', channel: 'kakao', status: 'dead_letter', createdAt: '2026-11-30T04:26:00Z',
        errorCode: 'NOTIFICATION_CONFIGURATION_ERROR' }];
    app.holdNoticeResend = { available: true };
    context.respond = request => {
        if (request.type === 'admin_get_consulting_student') return app;
        if (request.type === 'admin_preview_application_review_notice') return {
            applicationId, revision: 1, willQueue: true, resend: true, mayHaveBeenDelivered: true, channel: 'kakao',
            recipient: '010-****-0000', noticeVariant: request.data.noticeVariant, message: '보류 사유: 금액 불일치', previewToken: 'resend-preview'
        };
        assert.equal(request.type, 'admin_hold_payment_review');
        app.reviewNotices.unshift({ decision: 'hold', channel: 'kakao', status: 'pending', resend: true,
            noticeVariant: request.data.noticeVariant, createdAt: '2026-12-01T00:00:00Z' });
        app.holdNoticeResend.available = false;
        return { notificationQueued: true };
    };
    await open();
    const summary = get('consultingDetailSummary');
    assert.match(summary.textContent, /템플릿과 채널 설정/);
    assert.doesNotMatch(summary.textContent, /NOTIFICATION_CONFIGURATION_ERROR/);
    const findButton = node => node.type === 'button' && node.textContent === '보류 알림톡 재발송' ? node
        : node.children.map(findButton).find(Boolean);
    const findSelector = node => node.children.some(child => child.value === 'reminder') ? node
        : node.children.map(findSelector).find(Boolean);
    const selector = findSelector(summary);
    assert.equal(selector.value, 'standard');
    context.confirm = message => {
        assert.match(message, /010-\*\*\*\*-0000/);
        assert.match(message, /중복으로 받을 수 있습니다/);
        assert.match(message, /기존 보류 안내/);
        assert.match(message, /금액 불일치/);
        return false;
    };
    await findButton(summary).listeners.click();
    assert.equal(calls.filter(call => call.type === 'admin_hold_payment_review').length, 0);
    assert.equal(calls.find(call => call.type === 'admin_preview_application_review_notice').data.noticeVariant, 'standard');
    selector.value = 'reminder';
    context.confirm = message => { assert.match(message, /보류 재안내 문구/); return true; };
    await findButton(summary).listeners.click();
    const preview = calls.filter(call => call.type === 'admin_preview_application_review_notice').at(-1);
    const resent = calls.find(call => call.type === 'admin_hold_payment_review');
    assert.equal(resent.data.idempotencyKey, preview.data.idempotencyKey);
    assert.equal(resent.data.previewToken, 'resend-preview');
    assert.equal(resent.data.resend, true);
    assert.equal(resent.data.noticeVariant, 'reminder');
    assert.equal(Object.hasOwn(resent.data, 'reasonCode'), false);
    assert.match(summary.textContent, /알림톡 재발송 · 재안내 문구.*발송 대기/);
    assert.equal(findButton(summary), undefined);
});

test('hold history explains unavailable resend when server support is missing or delivery is in progress', async () => {
    const { context, open, get } = setup();
    const app = detail();
    app.application.paymentReviewStatus = 'hold';
    app.reviewNotices = [{ decision: 'hold', channel: 'kakao', status: 'dead_letter' }];
    context.respond = () => app;
    const summary = get('consultingDetailSummary');
    await open();
    assert.match(summary.textContent, /최신 서버 적용 상태를 확인/);
    app.holdNoticeResend = { available: false, blockedReason: 'processing' };
    app.reviewNotices[0].status = 'pending';
    await open();
    assert.match(summary.textContent, /기존 알림톡이 처리 중/);
});

test('invite reissue is available only on an invited application and needs confirmation', async () => {
    const { context, run, calls, open, get } = setup();
    await open();
    await run('reissueConsultingInvite()');
    assert.equal(calls.length, 1);
    context.respond = request => request.type === 'admin_get_consulting_student' ? detail(applicationId, 'INVITED') : { items: [] };
    await open();
    assert.equal(get('consultingInviteActions').hidden, false);
    assert.equal(get('consultingPaymentActions').hidden, true);
    context.confirm = () => false;
    await run('reissueConsultingInvite()');
    assert.equal(calls.length, 2);
    context.confirm = () => true;
    await run('reissueConsultingInvite()');
    assert.equal(calls.filter(call => call.type === 'admin_reissue_invite').length, 1);
});

for (const event of ['studycrack:session-ended', 'pagehide']) test(`${event} clears PII and invalidates late responses`, async () => {
    const { context, events, open, get } = setup();
    await open();
    const pending = deferred();
    context.respond = () => pending.promise;
    const request = open();
    events.get(event)();
    pending.resolve(detail());
    await request;
    assert.equal(get('consultingDetailSummary').textContent, '');
    assert.equal(get('consultingApplicationDetail').hidden, true);
});

test('navigation resets intake and hidden action groups cannot be forced visible by flex', async () => {
    const navigation = await readFile(new URL('../../js/admin_ui.js', import.meta.url), 'utf8');
    const css = await readFile(new URL('../../css/admin_consulting.css', import.meta.url), 'utf8');
    assert.match(navigation, /sectionName !== 'consulting'.*resetConsultingIntake/);
    assert.match(css, /\.consulting-actions\[hidden\][^{]*\{ display:none; \}/);
    assert.match(css, /\.consulting-contact-review\[hidden\][^{]*\{ display:none; \}/);
    assert.doesNotMatch(html, /consultingApplicationLookup|consultingPaymentReviewBody/);
});

test('input review flags block approval and originals are rendered as text then removed on close', async () => {
    const { context, open, get, run, calls, fillPayment } = setup();
    const data = detail();
    data.application.inputReviewRequired = true;
    data.application.intakeIssues = [{ field: 'email', code: 'EMAIL_FORMAT' }];
    data.originalSubmission = { email: '<img src=x onerror=alert(1)>', phone: null };
    context.respond = () => data;
    await open();
    assert.equal(get('consultingApproveBtn').disabled, true);
    assert.match(get('consultingInputIssues').textContent, /접수는 저장됐습니다/);
    assert.match(get('consultingInputIssues').textContent, /이메일/);
    assert.match(get('consultingOriginalSubmission').textContent, /<img src=x onerror=alert\(1\)>/);
    fillPayment();
    await run('approveConsultingPayment()');
    assert.equal(calls.filter(c => c.type === 'admin_verify_manual_payment').length, 0);
    run('closeConsultingDetail()');
    assert.equal(get('consultingOriginalSubmission').textContent, '');
    assert.equal(get('consultingContactEmail').value, '');
    assert.equal(get('consultingInputEditor').hidden, true);
});

test('input correction requires confirmation and reloads the same application without approval', async () => {
    const { context, open, get, run, calls } = setup();
    const data = detail();
    data.application.inputReviewRequired = true;
    data.application.intakeIssues = [{ field: 'phone', code: 'PHONE_FORMAT' }];
    context.respond = request => {
        if (request.type === 'admin_get_consulting_student') return data;
        assert.equal(request.type, 'admin_review_application_input');
        Object.assign(data.application, { revision: 1, inputReviewRequired: false, intakeIssues: [] });
        return { applicationId, revision: 1, inputReviewRequired: false };
    };
    await open();
    await run('saveConsultingApplicationInput()');
    assert.equal(calls.filter(c => c.type === 'admin_review_application_input').length, 0);
    get('consultingContactStudentName').value = '합성2(확인)';
    get('consultingInputConfirmed').checked = true;
    await run('saveConsultingApplicationInput()');
    const request = calls.find(c => c.type === 'admin_review_application_input');
    assert.equal(request.data.input.studentName, '합성2(확인)');
    assert.equal(request.data.expectedRevision, 0);
    assert.equal(request.data.inputReviewConfirmed, true);
    assert.equal(calls.filter(c => c.type === 'admin_verify_manual_payment').length, 0);
    assert.equal(get('consultingApproveBtn').disabled, false);
    assert.equal(get('consultingPayerConfirmed').checked, false);
    assert.equal(get('consultingInputConfirmed').checked, false);
    assert.equal(get('consultingApplicationDetail').hidden, false);
    assert.match(get('consultingActionStatus').textContent, /확인·저장 완료/);
});

test('ambiguous correction results clear PII and never retry or report success', async () => {
    const { context, open, get, run, calls } = setup();
    context.respond = request => request.type === 'admin_get_consulting_student' ? { ...detail(), originalSubmission: { email: 'synthetic@example.invalid' } } : { applicationId, revision: 1 };
    await open();
    get('consultingInputConfirmed').checked = true;
    await run('saveConsultingApplicationInput()');
    assert.equal(calls.filter(c => c.type === 'admin_review_application_input').length, 1);
    assert.equal(get('consultingApplicationDetail').hidden, true);
    assert.equal(get('consultingOriginalSubmission').textContent, '');
    assert.equal(get('consultingContactEmail').value, '');
    assert.equal(get('consultingActionStatus').dataset.state, 'error');
});

test('seven-question intake corrects the contact relationship without inventing a channel or student status', async () => {
    const { context, open, get, run, calls } = setup();
    const data = { ...detail(), intakeFormVersion: 2, contactRelationship: 'other', contactRelationshipDetail: '<svg onload=alert(1)>', payerRelationship: 'family', privacyConsent: true, contactMethod: null, studentStatus: null };
    context.respond = request => {
        if (request.type === 'admin_get_consulting_student') return data;
        assert.equal(request.type, 'admin_review_application_input');
        data.application.revision = 1;
        return { applicationId, revision: 1, inputReviewRequired: false };
    };
    await open();
    assert.match(get('consultingDetailSummary').textContent, /연락처 본인·대리인 구분/);
    assert.match(get('consultingDetailSummary').textContent, /학부모 및 가족/);
    assert.doesNotMatch(get('consultingDetailSummary').textContent, /학생 상태/);
    assert.equal(get('consultingContactPersonRelationshipField').hidden, false);
    assert.equal(get('consultingContactMethodField').hidden, true);
    assert.equal(get('consultingContactStudentStatusField').hidden, true);
    get('consultingInputConfirmed').checked = true;
    await run('saveConsultingApplicationInput()');
    const request = calls.find(call => call.type === 'admin_review_application_input');
    assert.equal(request.data.input.contactRelationship, 'other');
    assert.equal(request.data.input.contactRelationshipDetail, '<svg onload=alert(1)>');
    assert.equal(Object.hasOwn(request.data.input, 'contactMethod'), false);
    assert.equal(Object.hasOwn(request.data.input, 'studentStatus'), false);
    assert.equal(calls.filter(call => call.type === 'admin_verify_manual_payment').length, 0);
    await run('closeConsultingDetail()');
    assert.equal(get('consultingContactPersonRelationship').value, '');
});

test('calculator purchases display and correct only the four collected fields', async () => {
    const { context, open, get, run, calls } = setup();
    const data = { ...detail(), intakeFormVersion: 2, privacyConsent: true };
    Object.assign(data.application, { productType: 'calculator', intakeSource: 'website', productName: '2027 정시 합격 계산기', expectedAmount: 25000 });
    context.respond = request => {
        if (request.type === 'admin_get_consulting_student') return data;
        assert.equal(request.type, 'admin_review_application_input');
        data.application.revision = 1;
        return { applicationId, revision: 1, inputReviewRequired: false };
    };
    await open();
    assert.match(get('consultingDetailSummary').textContent, /이용자 이름/);
    assert.doesNotMatch(get('consultingDetailSummary').textContent, /학생 상태|연락 방법|입금자와의 관계|연락처 본인·대리인 구분/);
    for (const id of ['consultingContactMethodField', 'consultingContactStudentStatusField', 'consultingContactPersonRelationshipField', 'consultingContactPayerRelationshipField']) assert.equal(get(id).hidden, true);
    assert.equal(get('consultingContactNameLabel').textContent, '이용자 이름');
    get('consultingInputConfirmed').checked = true;
    await run('saveConsultingApplicationInput()');
    const request = calls.find(call => call.type === 'admin_review_application_input');
    assert.deepEqual(Object.keys(request.data.input).sort(), ['studentName', 'phone', 'email', 'payerName'].sort());
    assert.equal(calls.filter(call => call.type === 'admin_verify_manual_payment').length, 0);
});

test('정렬은 빈 중간 페이지까지 읽고 20명씩 표시하며 새로고침하면 변경된 인원에 맞춘다', async () => {
    const { context, run, calls, get } = setup();
    const items = Array.from({ length: 21 }, (_, i) => ({
        ...student('APP_' + String(i).padStart(8, '0') + '-1111-4111-8111-111111111111'),
        sourceResponseId: 'RECORD_' + i, studentName: '학생' + (i + 1), createdAt: new Date(2026, 10, i + 1).toISOString()
    }));
    context.respond = ({ data }) => data.cursor === 'empty' ? { items: [], nextCursor: 'end' }
        : data.cursor === 'end' ? { items: items.slice(20) } : { items: items.slice(0, 20), nextCursor: 'empty' };
    await run("consultingDirectorySort = 'created-desc'; loadConsultingDirectory()");
    assert.deepEqual(calls.map(call => call.data.cursor), [null, 'empty', 'end']);
    const rows = () => get('consultingDirectoryBody').children;
    assert.equal(rows().length, 20);
    assert.match(rows()[0].textContent, /학생21/);
    await run('nextConsultingDirectoryPage()');
    assert.equal(rows().length, 1);
    assert.match(rows()[0].textContent, /학생1/);
    assert.equal(calls.length, 3);
    items.pop();
    await run('loadConsultingDirectory()');
    assert.equal(get('consultingDirectoryPrevious').disabled, true);
    assert.equal(get('consultingDirectoryNext').disabled, true);
    assert.equal(rows().length, 20);
    assert.match(rows()[0].textContent, /학생20/);
});

test('입금 미확인은 접수한 승인 전 학생만 표시하고 보류·정보 보완을 포함한다', async () => {
    const { context, run, calls, get } = setup();
    const pending = { ...student(applicationId), applicationState: 'PAYMENT_REVIEW' };
    const variants = [{ held: true }, { inputReviewRequired: true }, { applicationState: 'INVITED' },
        { applicationState: 'REJECTED' }, { inviteRevoked: true }, { deleting: true }, { caseId: 'synthetic', held: true }];
    context.respond = () => ({ items: variants.map((state, i) => ({ ...pending, ...state, studentName: '합성' + i })) });
    await run("consultingWorkspacePhase = 'payment'; loadConsultingDirectory()");
    assert.equal(calls[0].data.phase, 'intake');
    assert.match(get('consultingDirectoryStatus').textContent, /총 2명/);
    assert.match(get('consultingDirectoryBody').textContent, /합성0.*합성1/);
    assert.doesNotMatch(get('consultingDirectoryBody').textContent, /합성[2-6]/);
    context.respond = () => ({ items: [{ ...pending, applicationState: 'INVITED' }] });
    await run('loadConsultingDirectory()');
    assert.match(get('consultingDirectoryBody').textContent, /입금 미확인 신청이 없습니다/);
});

test('전체 정렬 중 커서가 반복되면 일부 결과를 전체처럼 보여주지 않는다', async () => {
    const { context, run, get, calls } = setup();
    context.respond = () => ({ items: [student(applicationId)], nextCursor: 'same' });
    await run("consultingDirectorySort = 'name-asc'; loadConsultingDirectory()");
    assert.equal(calls.length, 2);
    assert.equal(get('consultingDirectoryStatus').dataset.state, 'error');
    assert.equal(get('consultingDirectoryNext').disabled, true);
    assert.doesNotMatch(get('consultingDirectoryBody').textContent, /S\*\*\*/);
});

test('완료된 전체 명단만 재사용하고 보류·거절·취소·삭제와 입금 조건을 구분한다', async () => {
    const { context, run, get, calls } = setup();
    const states = [{ held:true }, { rejected:true }, { inviteRevoked:true }, { deleting:true }, { phase:'attention' }, {}, { phase:'onboarding' }];
    context.respond = () => ({ pageSize:80, items:states.map((row,i) => ({
        ...student(applicationId), studentName:'합성'+i, applicationState:'PAYMENT_REVIEW', ...row
    })) });
    await run('activateConsultingWorkspace({phase:"all"})');
    await run('activateConsultingWorkspace({phase:"attention",sort:"name-asc"})');
    const body = () => get('consultingDirectoryBody').textContent;
    assert.match(body(),/합성0.*합성1.*합성2.*합성3.*합성4/);
    assert.doesNotMatch(body(),/합성[56]/);
    await run('activateConsultingWorkspace({phase:"payment"})');
    assert.match(body(),/합성0.*합성5/);
    assert.doesNotMatch(body(),/합성[12346]/);
    await run('activateConsultingWorkspace({phase:"onboarding"})');
    assert.equal(get('consultingDirectoryBody').children.length,1);
    assert.match(body(),/합성6/);
    assert.equal(calls.length,1);
    await run('markConsultingDirectoryChanged(); activateConsultingWorkspace({phase:"intake"})');
    assert.equal(calls[1].data.phase,'intake');
    await run('activateConsultingWorkspace({phase:"all"})');
    assert.equal(calls[2].data.phase,'all');
    await run('consultingDirectoryResults.at -= 30000; activateConsultingWorkspace({phase:"all"})');
    assert.equal(calls.length,4);
});

test('새 응답의 크기 제한, 이전 형식의 제한과 권한 회수 후 선택 초기화', async () => {
    const { context, run, get } = setup();
    const items = Array.from({length:80}, (_,i) => ({...student(applicationId), studentName:'합성'+i}));
    context.respond = () => ({items,pageSize:80,exportLimit:2});
    await run('loadConsultingDirectory()');
    assert.match(get('consultingDirectoryStatus').textContent,/총 80명/);
    assert.equal(get('consultingDirectoryBody').children.length,20);
    run('selectConsultingExportStudent(consultingExportPage[0],true)');
    assert.equal(run('consultingExportStudents.size'),1);
    context.respond = () => ({items,pageSize:80,exportLimit:null});
    await run('loadConsultingDirectory()');
    assert.equal(run('consultingExportStudents.size'),0);
    assert.equal(get('consultingDirectoryExportTools').hidden,true);
    for (const bad of [{items}, {items:items.concat(items[0]),pageSize:80}, {items,pageSize:81}, {items,pageSize:80,productType:'calculator'}]) {
        context.respond = () => bad;
        await run('loadConsultingDirectory()');
        assert.equal(get('consultingDirectoryStatus').dataset.state,'error');
        assert.equal(run('consultingDirectoryResults'),null);
    }
});

test('상세 복귀 시 즉시 표시하고 다시 확인하며 실패·세션 변경 시 이전 이름과 선택을 지운다', async () => {
    const { context, run, get, open, events } = setup();
    const rows = name => ({items:[{...student(applicationId),studentName:name}]});
    const body = () => get('consultingDirectoryBody').textContent;
    context.respond = request => request.type === 'admin_get_consulting_student' ? detail() : rows('이전합성');
    await run('loadConsultingDirectory()');
    await open();
    const change = deferred();
    context.respond = () => change.promise;
    const returning = run('activateConsultingWorkspace({phase:"all"})');
    assert.match(body(),/이전합성/);
    change.resolve(rows('다음합성'));
    await returning;
    assert.match(body(),/다음합성/);
    const failed = deferred();
    context.respond = () => failed.promise;
    const refreshing = run('loadConsultingDirectory()');
    assert.match(body(),/다음합성/);
    failed.reject(new Error('permission denied'));
    await refreshing;
    assert.doesNotMatch(body(),/합성/);
    assert.equal(run('consultingDirectoryResults'),null);
    context.respond = () => rows('새합성');
    await run('loadConsultingDirectory()');
    context.window.localStorage.getItem = () => 'other';
    events.get('storage')({key:'userId'});
    assert.equal(run('consultingDirectoryResults'),null);
    assert.equal(body(),'');
    const late = deferred();
    context.respond = () => late.promise;
    const loading = run('loadConsultingDirectory()');
    const signal = run('consultingDirectoryRequest.signal');
    events.get('studycrack:session-ended')();
    assert.equal(signal.aborted,true);
    late.resolve(rows('노출금지'));
    await loading;
    assert.equal(body(),'');
});

test('student detail opens the current task and prioritizes holds, resubmissions and published corrections', () => {
    const { context, run } = setup();
    const step = (workflowState, patch = {}) => {
        context.studentDetail = { application: {}, student: {}, case: { workflowState }, ...patch };
        return run('currentConsultingStep(studentDetail)');
    };
    const states = {
        activation: ['ONBOARDING'],
        materials: ['SURVEY_DRAFT', 'MATERIAL_REVIEW', 'SUPPLEMENT_REQUIRED'],
        written: ['AVAILABILITY_REQUIRED', 'SCHEDULING', 'WRITTEN_SESSION_BOOKED'],
        report: ['WRITTEN_SESSION_COMPLETED', 'REPORT_GENERATING', 'REPORT_REVIEW', 'REPORT_SCHEDULED'],
        final: ['FINAL_CALL_SCHEDULING', 'FINAL_CALL_BOOKED'],
        completed: ['SERVICE_COMPLETED']
    };
    for (const [tab, workflows] of Object.entries(states)) {
        for (const state of workflows) assert.equal(step(state), tab, state);
    }
    assert.equal(step('UNKNOWN'), 'overview');
    assert.equal(step(null, { application: { applicationState: 'INVITED' }, case: null }), 'activation');
    const progress = steps => ({ student: { progress: { steps } } });
    assert.equal(step('REPORT_REVIEW', progress({survey:{code:'review'}})), 'materials');
    assert.equal(step('SERVICE_COMPLETED', progress({report:{code:'correcting'}})), 'report');
    for (const patch of [{readOnly:true}, {student:{held:true}}, {student:{phase:'attention'}}, {application:{inviteRevoked:true}},
        {application:{inputReviewRequired:true}}, progress({payment:{code:'unknown'}})]) {
        assert.equal(step('REPORT_REVIEW', patch), 'overview');
    }
});

test('평균등급 정렬은 캐시와 다른 페이지까지 반영하고 다시 일반 정렬 시 등급 표시를 지운다', async () => {
    const { context, run, calls, get } = setup();
    const items = Array.from({length:21}, (_,i) => ({
        ...student('APP_' + String(i).padStart(8,'0') + '-1111-4111-8111-111111111111'),
        studentName:'학생' + (i+1), createdAt:new Date(2026,10,i+1).toISOString()
    }));
    context.respond = ({data}) => {
        const grades = data.includeGrades;
        const rows = items.map((item,i) => !grades || i > 2 && i < 20 ? item : {...item,
            gradeSummary:{average:i === 20 ? 1.2 : i === 2 ? 0 : 2.6,source:i === 1 ? 'student' : 'verified',exam:'csat'}});
        return {items:data.cursor ? rows.slice(20) : rows.slice(0,20), nextCursor:data.cursor ? null : 'more', gradesIncluded:grades};
    };
    const rows = () => get('consultingDirectoryBody').children.map(row=>row.textContent);
    await run("loadConsultingDirectory('navigate')");
    assert.ok(calls.every(call=>!call.data.includeGrades));
    await run("consultingDirectorySort = 'grade-asc'; loadConsultingDirectory('navigate')");
    assert.equal(calls.filter(call=>call.data.includeGrades).length,2);
    assert.match(rows()[0],/학생21.*평균 1.2등급 · 수능 검수/);
    assert.match(rows()[1],/학생2 .*평균 2.6등급 · 수능 학생 입력/);
    assert.match(rows()[2],/학생1 .*평균 2.6등급 · 수능 검수/);
    assert.match(rows()[3],/평균 미산출/);
    await run('nextConsultingDirectoryPage()');
    assert.equal(rows().length,1);
    assert.match(rows()[0],/학생3 .*평균 미산출/);
    await run("consultingDirectoryCursor = null; consultingDirectorySort = 'created-desc'; loadConsultingDirectory('navigate')");
    assert.equal(calls.length,4);
    assert.doesNotMatch(rows().join(''),/등급|미산출/);
    context.respond = () => ({items:[]});
    await run("consultingDirectorySort = 'grade-asc'; loadConsultingDirectory()");
    assert.match(get('consultingDirectoryStatus').textContent,/서버 업데이트/);
});
