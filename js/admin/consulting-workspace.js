let consultingWorkspaceGeneration = 0;
let consultingWorkspaceStudent = null;
let consultingWorkspaceReference = null;
let consultingWorkspacePhase = 'all';
let consultingDirectorySort = 'created-desc';
let consultingDirectoryResults = null;
let consultingDirectoryRequest = null;
const consultingDirectoryFreshMs = 30_000;
const consultingDirectoryFetchSize = 80;
let consultingDirectoryCursor = null;
let consultingDirectoryNextCursor = null;
let consultingDirectoryPreviousCursors = [];
let consultingWorkspaceLoadedTabs = new Set();
let consultingExportLimit = 0;
let consultingExportPage = [];
let consultingExportColumns = [];
let consultingExportRequest = null;
let consultingExportBusy = false;
let consultingWrittenUnreadTimer = null;
const consultingExportStudents = new Map();
const consultingExportColumnIds = new Set();
const consultingPhaseTitles = { intake: '접수·입금', onboarding: '가입·조사서', written: '서면상담', report: '분석·보고서', final: '파이널 콜', completed: '완료' };
const consultingDirectoryIssueLabels = {
    APPLICATION_NOT_FOUND: '접수 기록에 연결된 신청 정보를 찾지 못했습니다.',
    DIRECTORY_APPLICATION_MISMATCH: '접수번호와 저장된 신청 정보의 연결을 확인해주세요.',
    APPLICATION_STAGE_MISMATCH: '신청이 접수된 환경을 확인해주세요.',
    DIRECTORY_CASE_MISSING: '신청에 연결된 이용 정보를 확인해주세요.',
    DIRECTORY_CASE_MISMATCH: '신청과 이용 계정의 연결 정보를 대조해주세요.',
    JOURNEY_VERSION_MISMATCH: '이전 형식의 신청입니다. 저장된 접수 내용을 확인해주세요.',
    INVALID_V2_SCHEMA: '신청 상태나 필수 정보의 형식을 확인해주세요.'
};

function consultingDirectoryIssueRows(data, maximum = 20) {
    const rows = data.issueRows === undefined ? [] : data.issueRows;
    const unavailable = data.unavailableCount === undefined ? 0 : data.unavailableCount;
    if (!Array.isArray(rows) || rows.length > maximum || data.items.length + rows.length > maximum
        || !Number.isSafeInteger(unavailable) || unavailable < rows.length || unavailable > 100
        || rows.some(row => !/^APP_[0-9a-f-]{36}$/i.test(row?.applicationId || '')
            || !/^[A-Za-z0-9_-]{8,200}$/.test(row?.sourceResponseId || '')
            || !Object.hasOwn(consultingDirectoryIssueLabels, row?.issueCode)
            || ![null, undefined, 'consulting', 'calculator'].includes(row.productType)
            || ['studentNameMask', 'phoneMask'].some(key => row[key] != null && (typeof row[key] !== 'string' || row[key].length > 80)))) throw new Error('신청 점검 목록 형식을 확인할 수 없습니다.');
    return rows;
}

function appendConsultingDirectoryIssues(body, issues, width = 5) {
    for (const item of issues) {
        const row = document.createElement('tr'); row.dataset.directoryIssue = item.issueCode;
        const student = createConsultingCell(''), name = document.createElement('strong'), contact = document.createElement('span');
        name.textContent = item.studentNameMask || '신청 정보 확인 필요'; contact.textContent = item.phoneMask || '연락처 확인 전';
        student.append(name, contact);
        const reason = createConsultingCell(consultingDirectoryIssueLabels[item.issueCode]);
        reason.colSpan = Math.max(1, width - 3);
        row.append(student, createConsultingCell('연결 확인 필요'), reason);
        const cell = createConsultingCell(''), details = document.createElement('details'), summary = document.createElement('summary');
        summary.textContent = '점검 정보';
        details.append(summary, createConsultingFacts([
            ['접수번호', item.applicationId],
            ['신청 상품', item.productType === 'calculator' ? '합격 계산기' : item.productType === 'consulting' ? '정시 컨설팅' : '확인 필요'],
            ['확인할 내용', consultingDirectoryIssueLabels[item.issueCode]]
        ]));
        cell.append(details); row.append(cell);
        if (width < 4) {
            student.append(row.children[1].textContent + ' · ', reason.textContent, details);
            row.replaceChildren(student);
            student.colSpan = width;
        }
        body.append(row);
    }
}

function consultingWorkspaceStatus(id, message, state = '') {
    const node = document.getElementById(id);
    if (node) { node.textContent = message; node.dataset.state = state; }
}
const directoryProgressTime = new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul'
});
function progressDate(value) {
    return value && Number.isFinite(Date.parse(value)) ? directoryProgressTime.format(new Date(value)) : '기록 없음';
}
function progressAction(progress, fallback) {
    return progress?.action ? [progress.owner, progress.action].filter(Boolean).join(' · ') : fallback;
}
function progressSchedule(schedule) {
    return schedule?.startAt ? [progressDate(schedule.startAt), schedule.teamRole].filter(Boolean).join(' · ') : '';
}
function clearAdminProgress(id) {
    const panel = document.getElementById(id);
    if (!panel) return;
    panel.cancelHistory?.();
    panel.cancelHistory = null;
    panel.replaceChildren();
    panel.hidden = true;
}
function showAdminProgress(id, data, reference, type) {
    const panel = document.getElementById(id);
    const progress = data.student?.progress || data.progress;
    if (!panel || !progress?.steps || data.readOnly || data.historyAvailable !== true) return;
    const details = document.createElement('details'), summary = document.createElement('summary');
    details.className = 'consulting-admin-card consulting-admin-disclosure';
    summary.textContent = '단계별 상태 및 진행 이력';
    const labels = { application: '신청', payment: '입금', activation: '이용 인증', survey: '기초조사서', scores: '성적표',
        schedule: '서면 일정', change: '일정 변경', written: '서면상담', report: '보고서', final: '파이널 콜', access: '계산기 이용', saved: '저장 자료' };
    const entries = [['신청일', progressDate(progress.submittedAt)]];
    for (const [key, title] of Object.entries(labels)) {
        const item = progress.steps[key];
        if (item?.label) entries.push([title, [item.label, progressSchedule(item)].filter(Boolean).join(' · ')]);
    }
    const heading = document.createElement('h3'), status = document.createElement('p'), list = document.createElement('ol');
    heading.textContent = '진행 이력 · 한국시간';
    list.className = 'consulting-notice-history';
    status.setAttribute('role', 'status');
    status.className = 'consulting-caption';
    const retry = document.createElement('button');
    retry.type = 'button'; retry.className = 'consulting-btn consulting-btn-secondary'; retry.hidden = true;
    retry.textContent = '이력 다시 불러오기';
    details.append(summary, createConsultingFacts(entries), heading, status, list, retry);
    panel.replaceChildren(details);
    panel.hidden = false;
    let controller, loaded = false;
    const applicationId = data.application.applicationId;
    async function load() {
        if (loaded || controller || !details.open) return;
        const request = new AbortController();
        controller = request;
        retry.hidden = true;
        status.textContent = '진행 이력을 불러오고 있습니다.';
        try {
            const result = await requestConsultingAdmin(type, { ...reference, view: 'history' }, request.signal);
            if (request.signal.aborted || !details.isConnected) return;
            if (result.applicationId !== applicationId || !Array.isArray(result.events)) throw new Error();
            const rows = result.events.map(event => {
                if (!Number.isFinite(Date.parse(event.at)) || typeof event.label !== 'string' || typeof event.actor !== 'string') throw new Error();
                const row = document.createElement('li'), line = document.createElement('div'), title = document.createElement('strong');
                const time = document.createElement('time');
                title.textContent = event.label;
                time.dateTime = event.at;
                time.textContent = event.actor + ' · ' + progressDate(event.at);
                line.append(title, time); row.append(line);
                return row;
            });
            list.replaceChildren(...rows);
            status.textContent = result.partial ? '기록이 많아 일부 이력만 표시합니다.'
                : rows.length ? '처리 시각이 기록된 항목만 시간순으로 표시합니다.' : '기록된 처리 이력이 없습니다.';
            loaded = true;
        } catch {
            if (request.signal.aborted || !details.isConnected) return;
            status.textContent = '진행 이력을 불러오지 못했습니다. 다시 시도해주세요.';
            retry.hidden = false;
        } finally {
            if (controller === request) controller = null;
        }
    }
    panel.cancelHistory = () => controller?.abort();
    retry.addEventListener('click', load);
    details.addEventListener('toggle', () => {
        if (details.open) load();
        else { controller?.abort(); controller = null; }
    });
}

function renderConsultingAccountReturn(student) {
    const box = document.getElementById('consultingAccountReturn');
    if (!box) return;
    const details = document.getElementById('consultingAccountReturnDetails');
    const refresh = document.getElementById('consultingAccountReturnRefresh');
    const send = document.getElementById('consultingAccountReturnSend');
    const status = document.getElementById('consultingAccountReturnStatus');
    details.open = false;
    details.ontoggle = refresh.onclick = send.onclick = null;
    send.hidden = true;
    status.textContent = '';
    box.hidden = !student?.case?.caseId || student.readOnly === true || student.case.serviceHold === true
        || !['CLAIMED', 'CASE_ACTIVE'].includes(student.application?.applicationState);
    if (box.hidden) return;
    const target = { caseId: student.case.caseId, applicationId: student.application.applicationId };
    const generation = consultingWorkspaceGeneration;
    const current = () => student === consultingWorkspaceStudent && generation === consultingWorkspaceGeneration;
    let busy = false;
    let preview = null;
    async function request(submit) {
        if (!current() || busy || submit && !preview) return;
        if (submit && !window.confirm('학생 본인의 요청을 확인하셨나요? 가입 이메일 ' + preview.emailMask + '로 로그인 안내를 보냅니다.')) return;
        const data = submit ? { ...target, confirmation: preview.confirmation, validUntil: preview.validUntil } : target;
        busy = true;
        preview = null;
        refresh.disabled = true;
        send.hidden = true;
        status.textContent = submit ? '메일 발송을 요청하고 있습니다.' : '연결된 계정을 확인하고 있습니다.';
        try {
            const result = await requestConsultingAdmin(submit ? 'admin_send_consulting_account_return' : 'admin_preview_consulting_account_return', data);
            if (!current()) return;
            if (result.caseId !== target.caseId || result.applicationId !== target.applicationId) throw new Error();
            if (result.reason) {
                status.textContent = ({
                    social: '소셜 로그인이 연결된 계정입니다. 기존 소셜 로그인 방법을 먼저 확인해 주세요.',
                    email: '가입 이메일을 확인할 수 없어 발송할 수 없습니다.',
                    environment: '이 환경에서는 안내 메일을 보낼 수 없습니다.'
                })[result.reason] || '학생 계정과 상담의 연결 상태를 확인해 주세요. 메일을 보내지 않았습니다.';
                return;
            }
            if (!/^[^@]\*{3}@[^\s@]+$/.test(result.emailMask || '')) throw new Error();
            const delivery = {
                none: '최근 발송 요청 없음', pending: '발송 요청 접수 · 처리 대기 중',
                accepted: '메일 서비스 접수 완료 · 실제 수신 여부는 학생에게 확인해 주세요.',
                skipped: '미발송 · 계정 상태가 바뀌었거나 발송 가능 시간이 지났습니다.',
                expired: '처리 기한이 지났습니다. 메일 수신 여부를 먼저 확인해 주세요.',
                unknown: '발송 결과를 확인할 수 없습니다. 재요청 전에 수신 여부를 확인해 주세요.'
            };
            status.textContent = [result.stage === 'DEV' ? '개발 환경' : '', '가입 이메일 ' + result.emailMask,
                result.requestedAt && '최근 요청 ' + formatConsultingDate(result.requestedAt),
                delivery[result.delivery] || delivery.unknown,
                result.retryAt && '다음 요청 가능 시각 ' + formatConsultingDate(result.retryAt)].filter(Boolean).join(' · ');
            if (!submit && result.canSend === true && result.confirmation && result.validUntil) {
                preview = result;
                send.hidden = false;
            }
        } catch {
            if (current()) status.textContent = submit
                ? '발송 요청 결과를 확인할 수 없습니다. 발송 상태를 새로고침한 뒤 확인해 주세요.'
                : '계정을 확인하지 못했습니다. 학생 정보와 관리 권한을 확인한 뒤 다시 시도해 주세요.';
        } finally {
            busy = false;
            if (current()) refresh.disabled = false;
        }
    }
    refresh.disabled = false;
    details.ontoggle = () => { if (details.open) request(false); };
    refresh.onclick = () => request(false);
    send.onclick = () => request(true);
}

function clearConsultingWorkspaceStudent() {
    renderConsultingAccountReturn(null);
    clearAdminProgress('consultingStudentHistory');
    clearTimeout(consultingWrittenUnreadTimer);
    const chatLink = document.getElementById('consultingWrittenChatLink');
    if (chatLink) { chatLink.hidden = true; chatLink.removeAttribute('href'); }
    consultingWorkspaceStudent = null;
    consultingWorkspaceReference = null;
    consultingWorkspaceLoadedTabs.clear();
    consultingSelectedStep = '';
    delete document.getElementById('consultingStudentDock').dataset.reviewProfile;
    document.getElementById('consultingProfileToggle').hidden = true;
    setConsultingProfileExpanded(false);
    document.querySelectorAll('#consultingStudentProgress [data-journey]').forEach(item => {
        item.removeAttribute('aria-current');
        item.removeAttribute('data-progress');
        const time = item.querySelector('small');
        time.textContent = ''; time.title = '';
    });
    document.querySelectorAll('.consulting-step-actions button').forEach(button => { button.disabled = true; });
    resetConsultingIntake();
    if (typeof resetConsultingMaterial === 'function') resetConsultingMaterial();
    if (typeof resetConsultingSchedule === 'function') resetConsultingSchedule();
    if (typeof resetConsultingServiceControl === 'function') resetConsultingServiceControl();
    if (typeof resetConsultingReportSource === 'function') resetConsultingReportSource();
    for (const id of ['consultingStudentState', 'consultingStudentStage', 'consultingStudentPhone', 'consultingStudentProfile', 'consultingActivationInfo', 'consultingCompletionSummary', 'consultingStudentNextAction', 'consultingStudentIdentifiers']) document.getElementById(id)?.replaceChildren();
    document.getElementById('consultingMaterialAccess').hidden = true;
    document.getElementById('consultingStudentTitle').textContent = '학생 상세';
    document.getElementById('consultingStudentPanel').hidden = true;
    document.getElementById('consultingStudentPanel').setAttribute('aria-busy', 'false');
    document.getElementById('consultingReportCaseId').value = '';
    document.querySelectorAll('[data-workspace-pane]').forEach(pane => { pane.hidden = pane.dataset.workspacePane !== 'overview'; });
    document.querySelectorAll('[data-student-tab]').forEach(button => { button.disabled = true; button.removeAttribute('aria-current'); });
    consultingWorkspaceStatus('consultingStudentStatus', '');
}
function cancelConsultingDirectoryRequest() {
    consultingDirectoryRequest?.abort();
    consultingDirectoryRequest = null;
}

function markConsultingDirectoryChanged() {
    if (consultingDirectoryResults) consultingDirectoryResults.at = 0;
}

function invalidateConsultingDirectory() {
    cancelConsultingDirectoryRequest();
    consultingDirectoryResults = null;
    window.consultingAgenda?.setStudents([]);
    consultingExportPage = [];
    document.getElementById('consultingDirectoryBody')?.replaceChildren();
}

function resetConsultingWorkspace() {
    window.consultingAgenda?.reset();
    directoryGrid.reset('consulting');
    invalidateConsultingDirectory();
    consultingDirectoryCursor = consultingDirectoryNextCursor = null;
    consultingDirectoryPreviousCursors = [];
    document.getElementById('contactRecoveryPanel').open = false;
    consultingWorkspaceGeneration++;
    resetConsultingExport();
    clearConsultingWorkspaceStudent();
    document.getElementById('consultingWrittenUnread')?.replaceChildren();
    if (document.getElementById('consultingWrittenUnread')) document.getElementById('consultingWrittenUnread').hidden = true;
    consultingWorkspaceStatus('consultingDirectoryStatus', '');
    document.getElementById('consultingAdminTools').open = false;
    document.getElementById('consultingDirectoryPanel').setAttribute('aria-busy', 'false');
}
function consultingWorkspaceNavigate(route, replace = false) {
    writeAdminLocation({ section: 'consulting', phase: consultingWorkspacePhase, sort: consultingDirectorySort, ...route }, replace);
    return activateConsultingWorkspace(readAdminLocation());
}
function selectConsultingPhase(phase) {
    if (!ADMIN_CONSULTING_PHASES.includes(phase)) return;
    return consultingWorkspaceNavigate({ phase });
}
function selectConsultingSort(sort) {
    if (ADMIN_CONSULTING_SORTS.includes(sort)) return consultingWorkspaceNavigate({ sort });
}
function selectConsultingStudentTab(tab) {
    if (!consultingWorkspaceReference || !ADMIN_CONSULTING_TABS.includes(tab)) return;
    return consultingWorkspaceNavigate({ ...consultingWorkspaceReference, tab });
}
function closeConsultingStudent() { consultingWorkspaceNavigate({}); }
function openConsultingStudent(item) {
    if (!/^APP_[0-9a-f-]{36}$/i.test(item?.applicationId || '') || !/^[A-Za-z0-9_-]{8,200}$/.test(item?.sourceResponseId || '')) return;
    return consultingWorkspaceNavigate({ applicationId: item.applicationId, sourceResponseId: item.sourceResponseId });
}
function invalidateConsultingWorkspaceStudent() {
    invalidateConsultingDirectory();
    const reference = consultingWorkspaceReference; consultingWorkspaceGeneration++; clearConsultingWorkspaceStudent();
    consultingWorkspaceReference = reference; document.getElementById('consultingStudentPanel').hidden = false;
}
function consultingWorkspaceHasStudent() { return Boolean(consultingWorkspaceReference); }
async function refreshConsultingWorkspaceStudent() {
    if (!consultingWorkspaceReference) return false;
    invalidateConsultingDirectory();
    const route = { ...readAdminLocation(), ...consultingWorkspaceReference };
    if (!route.tab && consultingSelectedStep) route.tab = consultingSelectedStep;
    const refresh = loadConsultingWorkspaceStudent(route);
    const generation = consultingWorkspaceGeneration;
    await refresh;
    return generation === consultingWorkspaceGeneration;
}
function activateConsultingWorkspace(route) {
    const phase = ADMIN_CONSULTING_PHASES.includes(route.phase) ? route.phase : 'all';
    const sort = ADMIN_CONSULTING_SORTS.includes(route.sort) ? route.sort : ADMIN_CONSULTING_DEFAULT_SORT;
    if (phase !== consultingWorkspacePhase || sort !== consultingDirectorySort) { consultingDirectoryCursor = null; consultingDirectoryNextCursor = null; consultingDirectoryPreviousCursors = []; }
    const returning = Boolean(consultingWorkspaceReference);
    const grid = directoryGrid.view('consulting');
    if (!returning && !route.caseId && !route.applicationId) grid.position = null;
    consultingDirectorySort = grid.sort = sort;
    grid.sortBox.value = sort;
    consultingWorkspacePhase = phase;
    document.getElementById('consultingDirectoryFilter').value = phase;
    if (route.caseId || route.applicationId && route.sourceResponseId) {
        document.getElementById('contactRecoveryPanel').open = false;
        closeConsultingExportDialog();
        window.consultingAgenda?.leave();
        document.getElementById('consultingDirectoryPanel').hidden = true;
        document.getElementById('consultingAdminTools').open = false;
        document.getElementById('consultingScheduleBoard').open = false;
        if (consultingWorkspaceStudent && (route.caseId ? consultingWorkspaceReference?.caseId === route.caseId
            : consultingWorkspaceReference?.applicationId === route.applicationId && consultingWorkspaceReference.sourceResponseId === route.sourceResponseId)) return showConsultingStudentTab(route.tab);
        return loadConsultingWorkspaceStudent(route);
    }
    consultingWorkspaceGeneration++;
    clearConsultingWorkspaceStudent();
    document.getElementById('consultingDirectoryPanel').hidden = false;
    window.consultingAgenda?.enter();
    if (document.getElementById('consultingScheduleBoard').open) loadConsultingScheduleBoard();
    if (!returning && !grid.position && !document.getElementById('consultingDirectoryPanel').contains?.(document.activeElement)) {
        document.getElementById('consultingDirectoryTitle').scrollIntoView({ block: 'start' });
    }
    return loadConsultingDirectory(returning ? 'return' : 'navigate');
}
function renderConsultingDirectory(items, empty = '해당 단계의 학생이 없습니다.', issues = []) {
    const body = document.getElementById('consultingDirectoryBody'); body.replaceChildren();
    consultingExportPage = items.filter(item => item.readOnly !== true);
    for (const item of items) if (item.readOnly === true) consultingExportStudents.delete(item.applicationId);
    updateConsultingExportSelection();
    directoryGrid.render(directoryGrid.view('consulting'), body, items, empty, issues, openConsultingStudent, item => {
        if (!consultingExportLimit || item.readOnly) return null;
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.dataset.exportStudent = item.applicationId;
        checkbox.setAttribute('aria-label', consultingExportStudentLabel(item) + ' 선택');
        checkbox.checked = consultingExportStudents.has(item.applicationId);
        checkbox.addEventListener('change', () => selectConsultingExportStudent(item, checkbox.checked));
        return checkbox;
    });
}

function consultingDirectoryOwner() {
    try {
        const id = window.localStorage?.getItem('userId'), role = window.localStorage?.getItem('userRole');
        return id && role ? JSON.stringify([id, role, CONFIG.api.consulting]) : null;
    } catch { return null; }
}

function consultingDirectoryMatches(item, phase) {
    if (phase === 'all') return true;
    if (phase === 'payment') return item.phase === 'intake' && item.applicationState === 'PAYMENT_REVIEW'
        && !item.caseId && !item.rejected && !item.inviteRevoked && !item.deleting;
    if (phase === 'attention') return item.phase === 'attention' || item.held || item.rejected || item.inviteRevoked || item.deleting === true;
    return item.phase === phase;
}

async function readConsultingDirectory(generation, phase, signal) {
    const includeGrades = consultingDirectorySort === 'grade-asc';
    const items = [], issues = [], seen = new Set();
    let cursor = null, unavailableCount = 0, recoveryPending = false, exportLimit;
    do {
        const data = await requestConsultingAdmin('admin_list_consulting_students', {
            phase, cursor, productType: 'consulting', pageSize: consultingDirectoryFetchSize,
            ...(includeGrades ? { includeGrades: true } : {})
        }, signal);
        if (generation !== consultingWorkspaceGeneration) return;
        if (includeGrades && data.gradesIncluded !== true) throw new Error('GRADE_SORT_UNAVAILABLE');
        const maximum = data.pageSize === consultingDirectoryFetchSize ? consultingDirectoryFetchSize : 20;
        if (data.phase != null && data.phase !== phase || data.productType != null && data.productType !== 'consulting'
            || !Array.isArray(data.items) || data.items.length > maximum || data.items.some(item => !/^APP_[0-9a-f-]{36}$/i.test(item?.applicationId || '') || !/^[A-Za-z0-9_-]{8,200}$/.test(item?.sourceResponseId || '')) || data.nextCursor && (typeof data.nextCursor !== 'string' || data.nextCursor.length > 1600)) throw new Error('목록 형식을 확인할 수 없습니다.');
        const rows = consultingDirectoryIssueRows(data, maximum);
        issues.push(...rows);
        unavailableCount += data.unavailableCount || 0;
        recoveryPending ||= Boolean(data.recoveryPending);
        const limit = Number.isSafeInteger(data.exportLimit) && data.exportLimit > 0 ? data.exportLimit : 0;
        exportLimit = Math.min(exportLimit ?? limit, limit);
        items.push(...data.items);
        cursor = data.nextCursor || null;
        if (!cursor) break;
        if (seen.has(cursor)) throw new Error('목록 페이지가 반복됩니다.');
        seen.add(cursor);
        consultingWorkspaceStatus('consultingDirectoryStatus', `전체 목록을 확인하고 있습니다. · ${items.length}명`);
    } while (cursor);
    return { phase, items, issues, unavailableCount, recoveryPending, exportLimit, includeGrades };
}

function consultingDirectorySlice(source, phase, sort) {
    const { unavailableCount, recoveryPending, exportLimit } = source;
    const meta = { unavailableCount, unidentifiedCount: unavailableCount - source.issues.length, recoveryPending, exportLimit };
    const grid = directoryGrid.view('consulting');
    const scope = source.items.filter(item => consultingDirectoryMatches(item, phase));
    const items = directoryGrid.select(grid,scope,sort);
    const issueRows = phase === 'payment' || directoryGrid.filtering(grid) ? [] : source.issues;

    const total = items.length, size = total + issueRows.length;
    const offset = Math.min(consultingDirectoryCursor || 0, Math.max(0, Math.ceil(size / 20) - 1) * 20);
    consultingDirectoryCursor = offset;
    consultingDirectoryPreviousCursors.length = offset / 20;
    return { ...meta, total, scope: scope.length, items: items.slice(offset, offset + 20),
        issueRows: issueRows.slice(Math.max(0, offset - total), Math.max(0, offset + 20 - total)),
        nextCursor: offset + 20 < size ? offset + 20 : null };
}

function showConsultingDirectory(source, phase) {
    window.consultingAgenda?.setStudents(source.items);
    const data = consultingDirectorySlice(source, phase, consultingDirectorySort);
    const grid = directoryGrid.view('consulting');
    const recoveryLabel = document.querySelector('#contactRecoveryPanel summary');
    if (recoveryLabel) recoveryLabel.textContent = data.recoveryPending ? '연락처 정정 대기 · 확인하기' : '연락처 정정 요청';
    const issues = data.issueRows;
    consultingExportLimit = data.exportLimit;
    if (!consultingExportLimit) resetConsultingExport();
    consultingDirectoryNextCursor = data.nextCursor || null;
    renderConsultingDirectory(data.items, directoryGrid.filtering(grid) ? '해당 조건의 학생이 없습니다.' : phase === 'payment' ? '입금 미확인 신청이 없습니다.' : undefined, issues);
    document.getElementById('consultingDirectoryPage').textContent = `${consultingDirectoryPreviousCursors.length + 1}페이지 · ${data.items.length}명`;
    const title = { payment: '입금 미확인 (보류·정보 보완 포함)', all: '전체 신청', attention: '보류·거절·초대 취소' }[phase] || consultingPhaseTitles[phase];
    const { unavailableCount: unavailable, unidentifiedCount: unidentified, total } = data;
    const count = data.scope === total ? `총 ${total}명` : `결과 ${total}명 / 총 ${data.scope}명`;
    const warning = unavailable ? ` · 확인 필요 ${unavailable}건${unidentified ? ` · 개별 정보 확인 전 ${unidentified}건` : ''}${directoryGrid.filtering(grid) ? ' (필터 초기화 후 확인)' : phase === 'payment' ? ' (전체 목록에서 확인)' : ''}` : '';
    const criteria = consultingDirectorySort === 'grade-asc' ? ' · 국어·수학·영어·탐구 2과목 평균 · 미산출은 맨 뒤' : '';
    consultingWorkspaceStatus('consultingDirectoryStatus', `${title} · ${count}${criteria}${warning}${consultingDirectoryNextCursor ? ' · 다음 페이지가 있습니다.' : ''}`, unavailable ? 'error' : 'success');
    if (grid.position) directoryGrid.restore(grid,document.getElementById('consultingDirectoryBody'));
    return data.items;
}

async function loadConsultingDirectory(mode = 'refresh') {
    if (mode === 'refresh') window.consultingAgenda?.refresh();
    clearTimeout(consultingWrittenUnreadTimer);
    cancelConsultingDirectoryRequest();
    const generation = ++consultingWorkspaceGeneration, phase = consultingWorkspacePhase;
    const grid = directoryGrid.view('consulting');
    if (mode !== 'return') grid.position = null;
    if (mode === 'page') directoryGrid.firstRow(grid);
    const serverPhase = phase === 'payment' ? 'intake' : phase;
    const owner = consultingDirectoryOwner(), cached = consultingDirectoryResults;
    const reusable = owner && cached && cached.owner === owner
        && (consultingDirectorySort !== 'grade-asc' || cached.includeGrades)
        && (cached.phase === 'all' || cached.phase === serverPhase)
        && Date.now() >= cached.at && Date.now() - cached.at < consultingDirectoryFreshMs;
    const panel = document.getElementById('consultingDirectoryPanel');
    panel.setAttribute('aria-busy', 'true');
    document.getElementById('consultingDirectoryPrevious').disabled = true;
    document.getElementById('consultingDirectoryNext').disabled = true;
    try {
        if (reusable) {
            const visible = mode === 'refresh' ? null : showConsultingDirectory(cached, phase);
            if ((mode === 'navigate' || mode === 'page') && !cached.refreshing) {
                void loadConsultingWrittenUnread(generation, visible);
                return;
            }
            cached.refreshing = true;
            consultingWorkspaceStatus('consultingDirectoryStatus', '최신 신청 내역을 확인하고 있습니다.');
        } else {
            if (cached && cached.owner !== owner) resetConsultingExport();
            consultingDirectoryResults = null;
            grid.options.clear();
            document.getElementById('consultingDirectoryPage').textContent = '';
            renderConsultingDirectory([], '학생 목록을 불러오고 있습니다.');
            consultingWorkspaceStatus('consultingDirectoryStatus', '학생 목록을 불러오고 있습니다.');
        }
        consultingDirectoryRequest = typeof AbortController === 'function' ? new AbortController() : null;
        const source = await readConsultingDirectory(generation, serverPhase, consultingDirectoryRequest?.signal);
        if (generation !== consultingWorkspaceGeneration) return;
        if (owner !== consultingDirectoryOwner()) { resetConsultingWorkspace(); return; }
        consultingDirectoryResults = { ...source, owner, at: Date.now() };
        const visible = showConsultingDirectory(consultingDirectoryResults, phase);
        if (grid.position && !visible.some(item => item.applicationId === grid.position.id && item.sourceResponseId === grid.position.record)) {
            document.getElementById('consultingDirectoryStatus').textContent += ' · 이전 신청이 현재 페이지에 없습니다.';
        }
        grid.position = null;
        void loadConsultingWrittenUnread(generation, visible);
    } catch (_error) {
        if (generation !== consultingWorkspaceGeneration) return;
        invalidateConsultingDirectory();
        resetConsultingExport();
        document.getElementById('consultingDirectoryPage').textContent = '';
        document.getElementById('consultingWrittenUnread')?.replaceChildren();
        grid.options.clear();
        consultingDirectoryPreviousCursors = [];
        consultingDirectoryNextCursor = null; renderConsultingDirectory([], '학생 목록을 불러오지 못했습니다.');
        consultingWorkspaceStatus('consultingDirectoryStatus', _error?.message === 'GRADE_SORT_UNAVAILABLE'
            ? '평균등급순은 서버 업데이트 후 사용할 수 있습니다. 다른 정렬 기준을 선택해주세요.'
            : '학생 목록을 불러오지 못했습니다. 최신 서버 적용·권한·접수 설정을 확인한 뒤 목록을 새로고침해주세요.', 'error');
    } finally {
        if (generation === consultingWorkspaceGeneration) {
            consultingDirectoryRequest = null;
            panel.setAttribute('aria-busy', 'false');
            document.getElementById('consultingDirectoryPrevious').disabled = !consultingDirectoryPreviousCursors.length;
            document.getElementById('consultingDirectoryNext').disabled = !consultingDirectoryNextCursor;
        }
    }
}
async function loadConsultingWrittenUnread(generation, students) {
    const panel = document.getElementById('consultingWrittenUnread');
    if (!panel || generation !== consultingWorkspaceGeneration || document.hidden || document.getElementById('consultingDirectoryPanel').hidden || !document.getElementById('section-consulting')?.offsetParent) return;
    try {
        const source = consultingDirectoryResults;
        const unread = source?.unread || { at: Date.now(), request: requestConsultingAdmin('admin_list_written_unread', {}) };
        if (source) source.unread = unread;
        const data = await unread.request;
        if (generation !== consultingWorkspaceGeneration) return;
        if (!Array.isArray(data.items) || data.items.length > 25 || data.items.some(row => !/^CASE_[0-9a-f-]{36}$/i.test(row?.caseId || ''))) return;
        panel.replaceChildren(); panel.hidden = !data.items.length;
        if (data.items.length) {
            const title = document.createElement('strong'); title.textContent = `확인할 상담 메시지 · ${data.items.length}${data.hasMore ? '+' : ''}건`; panel.append(title);
            data.items.forEach((row, index) => {
                const link = document.createElement('a'), student = students.find(item => item.caseId === row.caseId);
                link.textContent = `${student?.studentName || student?.studentNameMask || `상담 ${index + 1}`} · 대화 보기`;
                link.href = `/2027-jungsi-consulting/written-session?caseId=${encodeURIComponent(row.caseId)}`; panel.append(link);
            });
        }
        const delay = Math.max(0, Math.min(30000, unread.at + 30000 - Date.now()));
        consultingWrittenUnreadTimer = setTimeout(() => {
            if (generation !== consultingWorkspaceGeneration) return;
            if (source) source.unread = null;
            void loadConsultingWrittenUnread(generation, students);
        }, delay);
    } catch (_error) {
        if (generation === consultingWorkspaceGeneration) {
            if (consultingDirectoryResults) consultingDirectoryResults.unread = null;
            panel.hidden = true;
        }
    }
}
function nextConsultingDirectoryPage() {
    if (!consultingDirectoryNextCursor) return;
    consultingDirectoryPreviousCursors.push(consultingDirectoryCursor); consultingDirectoryCursor = consultingDirectoryNextCursor; return loadConsultingDirectory('page');
}
function previousConsultingDirectoryPage() {
    if (!consultingDirectoryPreviousCursors.length) return;
    consultingDirectoryCursor = consultingDirectoryPreviousCursors.pop(); return loadConsultingDirectory('page');
}

function consultingExportStudentLabel(item) {
    return `${item.studentName || item.studentNameMask || '이름 확인 필요'} · ${item.phoneMask || '연락처 확인 필요'}`;
}

function updateConsultingExportSelection() {
    document.getElementById('consultingDirectoryExportTools').hidden = !consultingExportLimit;
    const count = consultingExportStudents.size;
    const outside = count - new Set(consultingExportPage.filter(item => consultingExportStudents.has(item.applicationId)).map(item => item.applicationId)).size;
    document.getElementById('consultingExportCount').textContent = consultingExportLimit ? `${count}명 선택 · 최대 ${consultingExportLimit}명` + (outside > 0 ? ` · 현재 페이지 밖 ${outside}명 포함` : '') : '';
    document.getElementById('consultingExportOpen').disabled = !count;
    document.getElementById('consultingExportClear').disabled = !count;
    const pageButton = document.getElementById('consultingExportPageSelect');
    pageButton.disabled = !consultingExportPage.length;
    pageButton.textContent = consultingExportPage.length && consultingExportPage.every(item => consultingExportStudents.has(item.applicationId)) ? '현재 페이지 선택 해제' : '현재 페이지 선택';
    document.querySelectorAll('#consultingDirectoryBody [data-export-student]').forEach(input => {
        input.checked = consultingExportStudents.has(input.dataset.exportStudent);
    });
}

function selectConsultingExportStudents(items, checked) {
    if (!consultingExportLimit) return;
    const additional = items.filter(item => !consultingExportStudents.has(item.applicationId)).length;
    if (checked && consultingExportStudents.size + additional > consultingExportLimit) {
        consultingWorkspaceStatus('consultingExportListStatus', `한 번에 ${consultingExportLimit}명까지 내보낼 수 있습니다. 선택을 줄여주세요.`, 'error');
    } else {
        for (const item of items) {
            if (checked) consultingExportStudents.set(item.applicationId, {
                applicationId: item.applicationId, sourceResponseId: item.sourceResponseId, label: consultingExportStudentLabel(item)
            });
            else consultingExportStudents.delete(item.applicationId);
        }
        consultingWorkspaceStatus('consultingExportListStatus', '');
    }
    updateConsultingExportSelection();
}

function selectConsultingExportStudent(item, checked) { selectConsultingExportStudents([item], checked); }

function toggleConsultingExportPage() {
    selectConsultingExportStudents(consultingExportPage, consultingExportPage.some(item => !consultingExportStudents.has(item.applicationId)));
}

function clearConsultingExportStudents() {
    consultingExportStudents.clear();
    consultingWorkspaceStatus('consultingExportListStatus', '');
    updateConsultingExportSelection();
}

function closeConsultingExportDialog() {
    consultingExportRequest?.abort();
    consultingExportRequest = null;
    consultingExportBusy = false;
    consultingExportColumns = [];
    consultingExportColumnIds.clear();
    const dialog = document.getElementById('consultingExportDialog');
    if (dialog.open) dialog.close();
    document.getElementById('consultingExportStudentSummary').textContent = '선택 학생';
    document.getElementById('consultingExportStudentList').replaceChildren();
    document.getElementById('consultingExportColumns').replaceChildren();
    document.getElementById('consultingExportSearch').value = '';
    document.getElementById('consultingExportSearch').disabled = true;
    updateConsultingExportColumns();
    consultingWorkspaceStatus('consultingExportStatus', '');
}

function resetConsultingExport() {
    closeConsultingExportDialog();
    consultingExportLimit = 0;
    consultingExportPage = [];
    clearConsultingExportStudents();
}

function updateConsultingExportColumns() {
    document.getElementById('consultingExportFields').disabled = consultingExportBusy;
    document.getElementById('consultingExportColumnCount').textContent = `${consultingExportColumnIds.size}개 항목 선택`;
    document.getElementById('consultingExportSubmit').disabled = consultingExportBusy || !consultingExportColumnIds.size;
}

function consultingExportOption(title, change) {
    const label = document.createElement('label'), input = document.createElement('input');
    label.className = 'consulting-export-option';
    input.type = 'checkbox';
    input.addEventListener('change', () => change(input.checked));
    label.append(input, document.createTextNode(title));
    return { label, input };
}

function renderConsultingExportColumns() {
    const target = document.getElementById('consultingExportColumns');
    const search = document.getElementById('consultingExportSearch').value.trim().toLowerCase();
    const groups = new Map();
    for (const column of consultingExportColumns) {
        if (!`${column.group} ${column.label}`.toLowerCase().includes(search)) continue;
        if (!groups.has(column.group)) groups.set(column.group, []);
        groups.get(column.group).push(column);
    }
    target.replaceChildren();
    if (!groups.size) target.textContent = '검색에 맞는 항목이 없습니다.';
    for (const [group, columns] of groups) {
        const details = document.createElement('details'), summary = document.createElement('summary'), options = document.createElement('div');
        details.className = 'consulting-export-group';
        details.open = !!search || group === consultingExportColumns[0]?.group;
        options.className = 'consulting-export-options';
        summary.textContent = group;
        const selectGroup = consultingExportOption(search ? '이 묶음의 검색 결과 전체' : '이 묶음 전체', checked => {
            for (const { column, input } of inputs) { selectColumn(column.id, checked); input.checked = checked; }
            updateGroup();
        });
        const selectColumn = (id, checked) => checked ? consultingExportColumnIds.add(id) : consultingExportColumnIds.delete(id);
        const inputs = columns.map(column => {
            const option = consultingExportOption(column.label, checked => { selectColumn(column.id, checked); updateGroup(); });
            option.input.checked = consultingExportColumnIds.has(column.id);
            return { column, ...option };
        });
        function updateGroup() {
            const count = inputs.filter(({ input }) => input.checked).length;
            selectGroup.input.checked = count === inputs.length;
            selectGroup.input.indeterminate = count > 0 && count < inputs.length;
            updateConsultingExportColumns();
        }
        selectGroup.input.setAttribute('aria-label', `${group} ${search ? '검색 결과 전체 선택' : '전체 선택'}`);
        options.append(...inputs.map(({ label }) => label));
        details.append(summary, selectGroup.label, options);
        target.appendChild(details);
        updateGroup();
    }
}

async function openConsultingExportDialog() {
    const dialog = document.getElementById('consultingExportDialog');
    if (!consultingExportLimit || !consultingExportStudents.size || dialog.open) return;
    consultingWorkspaceStatus('consultingExportListStatus', '');
    const request = new AbortController();
    consultingExportRequest = request;
    document.getElementById('consultingExportStudentSummary').textContent = `선택 학생 ${consultingExportStudents.size}명`;
    document.getElementById('consultingExportStudentList').replaceChildren(...[...consultingExportStudents.values()].map(student => {
        const li = document.createElement('li'); li.textContent = `${student.label} · ${student.applicationId.slice(-8)}`; return li;
    }));
    dialog.showModal();
    consultingWorkspaceStatus('consultingExportStatus', '내보낼 수 있는 항목을 불러오고 있습니다.');
    try {
        const { columns } = await requestConsultingAdmin('admin_get_consulting_export_columns', {}, request.signal);
        if (request !== consultingExportRequest) return;
        if (!Array.isArray(columns) || !columns.length || columns.some(column => typeof column?.id !== 'string' || typeof column.label !== 'string' || typeof column.group !== 'string')) throw new Error('항목 형식 오류');
        consultingExportColumns = columns;
        document.getElementById('consultingExportSearch').disabled = false;
        renderConsultingExportColumns();
        consultingWorkspaceStatus('consultingExportStatus', '');
    } catch (error) {
        if (request === consultingExportRequest) consultingWorkspaceStatus('consultingExportStatus', consultingExportError(error), 'error');
    } finally {
        if (request === consultingExportRequest) consultingExportRequest = null;
    }
}

function consultingExportError(error) {
    if (error.status === 403) return '선택한 자료를 내보낼 권한을 확인해주세요.';
    if (error.status === 409 || error.status === 404) return '선택한 신청이나 자료가 변경됐습니다. 목록을 새로고침한 뒤 다시 선택해주세요.';
    if (error.status === 413) return '선택한 자료가 큽니다. 학생이나 항목 수를 줄여주세요.';
    return 'CSV 내보내기를 완료하지 못했습니다. 잠시 후 다시 시도해주세요.';
}

async function downloadConsultingExport() {
    if (!document.getElementById('consultingExportDialog').open || consultingExportBusy || !consultingExportColumnIds.size) return;
    const students = [...consultingExportStudents.values()].map(({ applicationId, sourceResponseId }) => ({ applicationId, sourceResponseId }));
    const columnIds = consultingExportColumns.filter(column => consultingExportColumnIds.has(column.id)).map(column => column.id);
    const request = new AbortController();
    consultingExportRequest = request;
    consultingExportBusy = true;
    updateConsultingExportColumns();
    consultingWorkspaceStatus('consultingExportStatus', '선택한 학생의 CSV를 만들고 있습니다.');
    try {
        const { csv, rowCount, fileName } = await requestConsultingAdmin('admin_export_consulting_students', { students, columnIds }, request.signal);
        if (request !== consultingExportRequest) return;
        if (rowCount !== students.length || typeof csv !== 'string' || !csv.startsWith('\uFEFF') || !/^jungsi-consulting-\d{8}T\d{6}Z\.csv$/.test(fileName)) throw new Error('CSV 형식 오류');
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = fileName;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        closeConsultingExportDialog();
        consultingWorkspaceStatus('consultingExportListStatus', `${rowCount}명 CSV 다운로드를 시작했습니다.`, 'success');
    } catch (error) {
        if (request === consultingExportRequest) consultingWorkspaceStatus('consultingExportStatus', consultingExportError(error), 'error');
    } finally {
        if (request === consultingExportRequest) { consultingExportRequest = null; consultingExportBusy = false; updateConsultingExportColumns(); }
    }
}

async function loadConsultingWorkspaceStudent(route) {
    cancelConsultingDirectoryRequest();
    const generation = ++consultingWorkspaceGeneration;
    clearConsultingWorkspaceStudent();
    consultingWorkspaceReference = route.caseId ? { caseId: route.caseId } : { applicationId: route.applicationId, sourceResponseId: route.sourceResponseId };
    const panel = document.getElementById('consultingStudentPanel'); panel.hidden = false; panel.setAttribute('aria-busy', 'true');
    panel.scrollIntoView({ block: 'start' });
    consultingWorkspaceStatus('consultingStudentStatus', '학생 정보를 불러오고 있습니다.');
    try {
        const data = await requestConsultingAdmin('admin_get_consulting_student', { ...consultingWorkspaceReference, productType: 'consulting' });
        if (generation !== consultingWorkspaceGeneration) return;
        if ((route.caseId ? data.case?.caseId !== route.caseId || !/^APP_[0-9a-f-]{36}$/i.test(data.application?.applicationId || '') || data.student?.applicationId !== data.application.applicationId
            : data.student?.applicationId !== route.applicationId || data.student?.sourceResponseId !== route.sourceResponseId || data.application?.applicationId !== route.applicationId)
            || !data.contact || data.case && !/^CASE_[0-9a-f-]{36}$/i.test(data.case.caseId || '')) throw new Error('학생 상세를 확인할 수 없습니다.');
        consultingWorkspaceStudent = data;
        renderConsultingAccountReturn(data);
        if (typeof renderStudentReference === 'function') renderStudentReference(data);
        document.getElementById('consultingStudentTitle').textContent = `${data.contact.studentName || data.student.studentNameMask} · 학생 상세`;
        const stage = document.getElementById('consultingStudentStage');
        const journey = data.student.progress;
        if (stage) { stage.textContent = journey?.current || data.student.stateLabel; stage.dataset.phase = data.student.held ? 'attention' : Object.hasOwn(consultingPhaseTitles, data.student.phase) ? data.student.phase : ''; }
        document.getElementById('consultingStudentState').textContent = [
            journey ? '' : data.student.stateLabel + (data.student.held ? ' · 보류 중' : ''),
            '신청일 ' + progressDate(journey?.submittedAt || data.student.createdAt), progressSchedule(journey?.steps?.schedule)
        ].filter(Boolean).join(' · ');
        showAdminProgress('consultingStudentHistory', data, { ...consultingWorkspaceReference, productType: 'consulting' }, 'admin_get_consulting_student');
        renderConsultingProfile(data);
        const next = document.getElementById('consultingStudentNextAction'); next.textContent = `다음 할 일 · ${progressAction(journey, data.student.nextAction)}`;
        document.getElementById('consultingStudentIdentifiers').textContent = `신청 ${data.application.applicationId}${data.case ? `\n케이스 ${data.case.caseId}` : ''}\n신청 수정 버전 ${data.application.revision}`;
        for (const id of ['consultingScheduleCaseId', 'consultingReportCaseId', 'consultingServiceCaseId']) document.getElementById(id).value = data.readOnly ? '' : (data.case?.caseId || '');
        const chatLink = document.getElementById('consultingWrittenChatLink');
        if (!data.readOnly && chatLink && data.case && (data.case.hasWrittenSession || ['WRITTEN_SESSION_BOOKED', 'WRITTEN_SESSION_COMPLETED', 'REPORT_DRAFT', 'REPORT_REVIEW', 'REPORT_PUBLISHED', 'FINAL_CALL_BOOKED', 'COMPLETED'].includes(data.case.workflowState))) {
            chatLink.href = `/2027-jungsi-consulting/written-session?caseId=${encodeURIComponent(data.case.caseId)}`; chatLink.hidden = false;
        }
        renderConsultingApplication(data.application.applicationId, data);
        const tabLoad = showConsultingStudentTab(route.tab);
        const loadingSchedule = consultingSelectedStep === 'written';
        if (!loadingSchedule) await tabLoad;
        if (generation !== consultingWorkspaceGeneration) return;
        panel.setAttribute('aria-busy', 'false');
        consultingWorkspaceStatus('consultingStudentStatus', data.readOnly ? '다른 환경의 신청입니다. 현재 화면에서는 조회만 할 수 있습니다.' : '', 'success');
        document.getElementById('consultingStudentTitle').focus({ preventScroll: true });
        if (loadingSchedule) await tabLoad;
    } catch (_error) {
        if (generation !== consultingWorkspaceGeneration) return;
        invalidateConsultingDirectory();
        clearConsultingWorkspaceStudent(); panel.hidden = false;
        consultingWorkspaceStatus('consultingStudentStatus', '학생 상세를 불러오지 못했습니다. 목록으로 돌아가 학생을 다시 선택하거나 정보를 새로고침해주세요.', 'error');
        consultingWorkspaceReference = route.caseId ? { caseId: route.caseId } : { applicationId: route.applicationId, sourceResponseId: route.sourceResponseId };
    } finally { if (generation === consultingWorkspaceGeneration) panel.setAttribute('aria-busy', 'false'); }
}
if (typeof ResizeObserver === 'function') {
    const dockObserver = new ResizeObserver(entries => {
        for (const { target } of entries) target.parentElement.style.setProperty('--admin-dock-height', (target.offsetHeight + 12) + 'px');
    });
    document.querySelectorAll('.admin-detail-dock').forEach(dock => dockObserver.observe(dock));
}

const consultingJourney = ['overview', 'activation', 'materials', 'written', 'report', 'final', 'completed'];
let consultingSelectedStep = '';
function currentConsultingStep(data) {
    const { application, student, case: record } = data;
    const steps = student.progress?.steps || {};
    if (data.readOnly || student.held || student.phase === 'attention' || record?.serviceHold
        || application.inviteRevoked || application.inputReviewRequired || application.deletionJob
        || ['hold', 'input_review', 'rejected'].includes(application.paymentReviewStatus)
        || ['unknown', 'held', 'closed'].includes(steps.payment?.code) || ['rejected', 'review'].includes(steps.application?.code)) return 'overview';
    if (!record) return application.applicationState === 'INVITED' ? 'activation' : 'overview';
    if (steps.survey?.code === 'review') return 'materials';
    if (steps.report?.code === 'correcting') return 'report';
    switch (record.workflowState) {
    case 'ONBOARDING': return 'activation';
    case 'SURVEY_DRAFT': case 'MATERIAL_REVIEW': case 'SUPPLEMENT_REQUIRED': return 'materials';
    case 'AVAILABILITY_REQUIRED': case 'SCHEDULING': case 'WRITTEN_SESSION_BOOKED': return 'written';
    case 'WRITTEN_SESSION_COMPLETED': case 'REPORT_DRAFT': case 'REPORT_GENERATING':
    case 'REPORT_REVIEW': case 'REPORT_SCHEDULED': case 'REPORT_PUBLISHED': return 'report';
    case 'FINAL_CALL_SCHEDULING': case 'FINAL_CALL_BOOKED': return 'final';
    case 'SERVICE_COMPLETED': case 'COMPLETED': return 'completed';
    default: return 'overview';
    }
}

function setConsultingProfileExpanded(expanded) {
    const toggle = document.getElementById('consultingProfileToggle');
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.textContent = expanded ? '성적·지망 접기' : '성적·지망 보기';
    const profile = document.getElementById('consultingStudentProfile');
    profile.hidden = !expanded;
    if (expanded) profile.scrollTop = 0;
}
function toggleConsultingProfile() {
    setConsultingProfileExpanded(document.getElementById('consultingStudentProfile').hidden);
}
function syncConsultingReviewDock() {
    const dock = document.getElementById('consultingStudentDock');
    const reviewing = consultingSelectedStep === 'report' && document.getElementById('consultingReportWorkspace')?.hasAttribute('data-shared-review');
    if (reviewing && dock.dataset.reviewProfile === undefined) {
        dock.dataset.reviewProfile = document.getElementById('consultingStudentProfile').hidden ? 'closed' : 'open';
        setConsultingProfileExpanded(false);
    } else if (!reviewing && dock.dataset.reviewProfile !== undefined) {
        const restore = dock.dataset.reviewProfile === 'open' && !document.getElementById('consultingProfileToggle').hidden;
        delete dock.dataset.reviewProfile;
        setConsultingProfileExpanded(restore);
    }
}
async function refreshConsultingProfileAfterReview(caseId) {
    const student = consultingWorkspaceStudent;
    if (student?.case?.caseId !== caseId || !student.profile || student.readOnly || !student.permissions?.materials) return;
    const profile = document.getElementById('consultingStudentProfile');
    const pending = { status: 'loading' };
    student.profile = pending;
    profile.textContent = '검수한 성적을 다시 확인하고 있습니다.';
    try {
        const data = await requestConsultingAdmin('admin_get_consulting_student', { ...consultingWorkspaceReference, productType: 'consulting' });
        if (student !== consultingWorkspaceStudent || student.profile !== pending) return;
        student.profile = data.case?.caseId === caseId && data.application?.applicationId === student.application.applicationId
            && data.student?.applicationId === student.student.applicationId && data.student?.sourceResponseId === student.student.sourceResponseId
            && !data.readOnly && data.permissions?.materials === true ? data.profile : null;
    } catch {
        if (student !== consultingWorkspaceStudent || student.profile !== pending) return;
        student.profile = { status:'unavailable' };
    }
    renderConsultingProfile(student, !profile.hidden);
}
function renderConsultingProfile(data, expanded = !window.matchMedia?.('(max-width: 760px), (max-height: 560px)').matches) {
    const profile = data.profile, panel = document.getElementById('consultingStudentProfile');
    const toggle = document.getElementById('consultingProfileToggle');
    document.getElementById('consultingStudentPhone').textContent = data.student.phoneMask || data.application.phoneMask || '';
    panel.replaceChildren();
    toggle.hidden = data.readOnly === true || !data.case || data.permissions?.materials !== true || !profile;
    if (toggle.hidden) { setConsultingProfileExpanded(false); return; }
    const add = (parent, tag, text, className) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        parent.appendChild(node);
        return node;
    };
    setConsultingProfileExpanded(expanded);
    if (profile.status !== 'ready' || !Array.isArray(profile.scores?.records) || !Array.isArray(profile.rankedChoices)) {
        add(panel, 'p', '성적과 지망을 불러오지 못했습니다. 학생 정보를 새로고침해 주세요.');
        return;
    }
    const { examYear, examType, records } = profile.scores;
    const exam = examType === 'csat' ? (examYear ? (examYear + 1) + '학년도 ' : '') + '수능'
        : ({ june_mock: '6월 모의평가', september_mock: '9월 모의평가' })[examType] || '시험 구분 미확인';
    const review = { approved: '승인본', resubmitted: '최신 재제출본', submitted: '최신 제출본' }[profile.review];
    const source = profile.scoreSource === 'verified' ? '성적표 검수' : '학생 입력';
    add(panel, 'p', [exam, review, source, '표준점수 / 백분위 / 등급'].filter(Boolean).join(' · '), 'consulting-score-key');
    const scores = add(panel, 'div', '', 'consulting-score-strip');
    const inquiries = records.filter(r => r.area === 'inquiry');
    const fields = [['korean','국어'], ['math','수학'], ['english','영어'], ['inquiry','탐구 1'], ['inquiry','탐구 2'], ['korean_history','한국사']];
    for (const [area, label] of fields) {
        const row = area === 'inquiry' ? inquiries.shift() : records.find(item => item.area === area);
        const cell = add(scores, 'div');
        const subject = row?.selection || row?.subject;
        add(cell, 'span', subject && subject !== label ? label + ' · ' + subject : label);
        const grade = row?.grade != null ? row.grade + '등급' : '';
        const raw = row?.rawScore != null ? '원점수 ' + row.rawScore : '';
        const scaled = row?.standardScore != null || row?.percentile != null;
        const score = scaled ? [row.standardScore ?? '–', row.percentile ?? '–', row.grade ?? '–'].join(' / ')
            : [raw, grade].filter(Boolean).join(' · ');
        add(cell, 'strong', score || '미입력');
        if (row?.converted) {
            const basis = { csat: '수능', csat_estimate: '수능', september_mock: '9월 모평' }[row.conversionExam];
            add(cell, 'small', [row.conversionYear, basis, '환산 추정', scaled ? raw : ''].filter(Boolean).join(' '));
        }
    }
    const choices = add(panel, 'ol', '', 'consulting-rank-strip');
    for (let index = 0; index < 3; index++) {
        const entry = add(choices, 'li'), choice = profile.rankedChoices[index];
        add(entry, 'strong', (index + 1) + '지망');
        add(entry, 'span', [choice?.university || choice?.region, choice?.track].filter(Boolean).join(' · ') || '미기재');
    }
}

function moveConsultingStep(offset) {
    const button = document.getElementById(offset === 0 ? 'consultingStepCurrent' : offset > 0 ? 'consultingStepNext' : 'consultingStepPrev');
    if (!button.disabled) selectConsultingStudentTab(button.dataset.target);
}
function renderConsultingSteps(data, tab, allowed, current) {
    const times = data.milestones || {};
    const dates = { overview: times.payment, activation: times.activation,
        materials: data.student.progress?.steps?.survey?.code === 'approved' ? times.survey : null,
        written: times.written, report: times.report, final: times.completed };
    const index = consultingJourney.indexOf(current);
    document.querySelectorAll('#consultingStudentProgress [data-journey]').forEach(item => {
        const key = item.dataset.journey;
        item.setAttribute('aria-current', key === current ? 'step' : 'false');
        item.dataset.progress = key === current ? 'current' : consultingJourney.indexOf(key) < index ? 'complete' : 'upcoming';
        const time = item.querySelector('small');
        const date = dates[key];
        time.textContent = date && Number.isFinite(Date.parse(date)) ? progressDate(date).replace(/^\d{4}\.\s*/, '') : '';
        time.title = time.textContent ? progressDate(date) + ' 한국시간' : '';
    });
    const available = consultingJourney.filter(key => allowed[key]);
    const pos = available.indexOf(tab);
    for (const [id, target] of [['Prev', available[pos - 1]], ['Next', pos < 0 ? null : available[pos + 1]], ['Current', current]]) {
        const button = document.getElementById('consultingStep' + id);
        button.disabled = !target || !allowed[target] || tab === target;
        button.dataset.target = target || '';
    }
    document.getElementById('consultingCompletionSummary').textContent = allowed.completed
        ? [times.completed ? '완료 ' + progressDate(times.completed) : '완료 시각 기록 없음',
            times.report && '보고서 공개 ' + progressDate(times.report)].filter(Boolean).join(' · ') : '';
}

async function showConsultingStudentTab(requested) {
    if (typeof concealStudentReference === 'function') concealStudentReference();
    const data = consultingWorkspaceStudent;
    if (!data) return;
    const canWork = Boolean(data.case && !data.readOnly);
    const current = currentConsultingStep(data);
    const allowed = { overview: true, activation: !data.readOnly && (canWork || current === 'activation'),
        materials: canWork && data.permissions?.materials === true, written: canWork && data.permissions?.schedule === true,
        report: canWork && data.permissions?.report === true, final: canWork && data.permissions?.finalCall === true,
        completed: canWork && ['SERVICE_COMPLETED', 'COMPLETED'].includes(data.case.workflowState), service: canWork };
    const target = requested || current;
    const tab = allowed[target] === true ? target : 'overview';
    consultingSelectedStep = tab;
    syncConsultingReviewDock();
    renderConsultingSteps(data, tab, allowed, current);
    document.getElementById('consultingMaterialAccess').hidden = !canWork || allowed.materials;
    document.querySelectorAll('[data-student-tab]').forEach(button => {
        button.disabled = !allowed[button.dataset.studentTab];
        button.setAttribute('aria-current', button.dataset.studentTab === tab ? 'page' : 'false');
    });
    const paneKey = tab === 'activation' ? 'overview' : tab;
    document.querySelectorAll('[data-workspace-pane]').forEach(pane => { pane.hidden = pane.dataset.workspacePane !== paneKey; });
    document.getElementById('consultingDetailTitle').textContent = tab === 'activation' ? '인증·동의' : '신청·입금 정보';
    const activation = document.getElementById('consultingActivationSummary');
    activation.hidden = tab !== 'activation';
    if (!activation.hidden) {
        const state = data.student.progress?.steps?.activation?.label || (data.case ? '이용 인증 완료' : data.student.stateLabel);
        document.getElementById('consultingActivationInfo').textContent = [state,
            data.invitedAt && '초대 발급 ' + progressDate(data.invitedAt),
            data.milestones?.activation && '인증 완료 ' + progressDate(data.milestones.activation)].filter(Boolean).join(' · ');
        activation.after?.(document.getElementById('consultingInviteActions'));
    } else document.getElementById('consultingPaymentCorrection').after?.(document.getElementById('consultingInviteActions'));
    if (tab !== 'written') window.consultingPreparation?.close?.();
    if (tab !== 'report' && typeof closeConsultingReportScoreReview === 'function') closeConsultingReportScoreReview();
    if (tab === 'written') {
        if (data.case.hasWrittenSession || data.case.hasWrittenHistory || ['AVAILABILITY_REQUIRED', 'SCHEDULING', 'WRITTEN_SESSION_BOOKED', 'WRITTEN_SESSION_COMPLETED'].includes(data.case.workflowState)) {
            await loadConsultingScheduleCandidates();
        } else setConsultingScheduleStatus('이 단계에서는 서면상담 신규 배정이 필요하지 않습니다.');
        return;
    }
    if (consultingWorkspaceLoadedTabs.has(tab)) {
        if (tab === 'report' && typeof resumeReportContentPolling === 'function') resumeReportContentPolling();
        return;
    }
    if (tab === 'report' && typeof loadConsultingReportSource === 'function') {
        consultingWorkspaceLoadedTabs.add(tab);
        const loaded = await loadConsultingReportSource(data.case.caseId);
        if (!loaded && consultingWorkspaceStudent === data) consultingWorkspaceLoadedTabs.delete(tab);
        return;
    }
    if (tab === 'materials') {
        const generation = consultingWorkspaceGeneration;
        const loaded = await openConsultingMaterial(data.case.caseId, data.case.serviceHold === true);
        if (loaded && generation === consultingWorkspaceGeneration) consultingWorkspaceLoadedTabs.add(tab);
        return;
    }
    consultingWorkspaceLoadedTabs.add(tab);
    if (tab === 'service') await loadConsultingServiceControl();
}
async function openConsultingWorkspaceCase(item) {
    if (item.destination === 'accountReturn') {
        await consultingWorkspaceNavigate({ caseId: item.caseId });
        const box = document.getElementById('consultingAccountReturn');
        if (consultingWorkspaceStudent?.case?.caseId === item.caseId && box && !box.hidden) {
            document.getElementById('consultingAccountReturnDetails').open = true;
            box.scrollIntoView({ block: 'center' });
        }
        return;
    }
    const tab = { serviceControl: 'service', schedule: 'written', finalCall: 'final', materials: 'materials' }[item.destination] || 'report';
    if (consultingWorkspaceStudent?.case?.caseId === item.caseId) return selectConsultingStudentTab(tab);
    if (tab === 'report' || tab === 'final') { window.location.assign(`/2027-jungsi-consulting/${tab === 'final' ? 'final-call' : 'report'}?caseId=${encodeURIComponent(item.caseId)}`); return; }
    await selectConsultingPhase(tab === 'service' ? 'attention' : tab === 'materials' ? 'all' : 'written');
    const status = document.getElementById('consultingDirectoryStatus');
    status.textContent += tab === 'service' ? ' 학생을 선택한 뒤 서비스 관리에서 보류·재개를 확인하세요.'
        : tab === 'materials' ? ' 학생을 선택한 뒤 조사서·성적표에서 보완과 검수 상태를 확인하세요.'
            : ' 학생을 선택한 뒤 서면상담에서 일정을 확인하세요.';
}
window.addEventListener('storage', event => {
    if ((event.key === 'userId' || event.key === 'userRole' || event.key === null) && (consultingDirectoryResults || consultingDirectoryRequest)
        && consultingDirectoryResults?.owner !== consultingDirectoryOwner()) resetConsultingWorkspace();
});
window.addEventListener('pagehide', resetConsultingWorkspace);
window.addEventListener('studycrack:session-ended', resetConsultingWorkspace);
