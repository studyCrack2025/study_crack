let consultingReportContent = null;
let consultingReportContentBusy = false;
let consultingReportContentGeneration = 0;
let consultingReportContentPoll = null;
let consultingReportContentPolls = 0;
let consultingReportContentPollingPaused = false;
let reportPollErrors = 0;
let reportQueueAccepted = false;
let consultingReportReview = { caseId: null, session: null, owned: false, expiresAt: 0, renewing: false, lastTouch: 0 };
const reportContentNode = id => document.getElementById(id);
const reportContentMessage = (text, state = '') => consultingWorkspaceStatus('consultingReportContentStatus', text, state);
const reportSectionNames = Object.freeze({cover:'전략 요약', scoreAnalysis:'성적 분석', baseline:'성적 기준 지원 범위', planA:'플랜 A', planB:'플랜 B', planC:'플랜 C', conclusion:'최종 권고', unresolvedItems:'미결 사항'});
function reportSectionProgress(workspace) {
    const p = workspace?.job?.sectionProgress;
    if (!p || !['pending','processing','failed'].includes(workspace.status) || !Array.isArray(p.completed) || !Array.isArray(p.remaining)) return null;
    const keys = [...p.completed, p.current, ...p.remaining];
    if (keys.length !== p.total || new Set(keys).size !== p.total || !keys.every(key => Object.hasOwn(reportSectionNames,key))) return null;
    return { ...p, name:reportSectionNames[p.current], keys };
}
function reportRenderBlocker(workspace) {
    const approval = workspace?.approval;
    if (approval?.renderBlocker) return approval.renderBlocker;
    return approval?.blockers?.find(item=>['REPORT_APPROVAL_TEAM_REQUIRED','REPORT_APPROVAL_TEAM_UNAVAILABLE','REPORT_APPROVAL_FACTS_RUNNING'].includes(item.code));
}
function reportRenderStopped(workspace) {
    return workspace.status === 'failed' && workspace.job?.lastErrorCode === 'AI_CONTENT_RENDER_PRECONDITION';
}
function showReportSections(workspace, progress) {
    const el = reportFactElement, job = workspace.job;
    const stopped = reportRenderStopped(workspace);
    const saved = progress.completed.length + Number(stopped && job.finalSaved === true);
    const failed = workspace.status === 'failed';
    const root = reportContentNode('consultingReportContentStatus');
    const panel = el('span',undefined,'consulting-writing');
    const top = el('span',undefined,'consulting-writing-top');
    const step = workspace.status === 'processing' ? '작성 중' : failed ? '중단' : job.lastErrorCode ? '재시도 예정' : '작성 대기 중';
    top.append(el('strong',stopped ? 'PDF 제작 준비 중단' : progress.name+' '+step),el('span',saved+'/'+progress.total+'개 저장'));
    const bar = el('progress');
    bar.setAttribute('aria-label','본문 저장 진행률');
    bar.max = progress.total;
    bar.value = saved;
    panel.append(top,bar);
    const list = el('span', undefined, 'consulting-report-section-list');
    list.setAttribute('role','list');
    list.setAttribute('aria-label','항목별 작성 상태');
    for (const key of progress.keys) {
        const stage = progress.completed.includes(key) ? 'saved' : key !== progress.current ? 'waiting'
            : stopped ? job.finalSaved ? 'saved' : 'checked' : workspace.status;
        const label = { checked:'검사 통과 · 미저장', saved:'저장됨', failed:'실패', pending:workspace.job.lastErrorCode ? '재시도 예정' : '작성 예정', processing:'작성 중', waiting:'대기' }[stage];
        const item = reportFactElement('span');
        item.dataset.step = stage;
        item.setAttribute('role','listitem');
        if (key === progress.current && stage !== 'saved') item.setAttribute('aria-current','step');
        item.append(reportFactElement('span',reportSectionNames[key]),reportFactElement('strong',label));
        list.append(item);
    }
    panel.append(list);
    if (failed) {
        const box = el('span', undefined, 'consulting-writing-error');
        box.append(el('strong',reportFailureText(workspace)));
        const code = job.lastErrorCode;
        const help = reportRecoveryHelp(workspace,progress);
        box.append(el('span',help));
        if (/^AI_[A-Z0-9_]{1,90}$/.test(code)) {
            const env = {PROD:'운영',DEV:'개발'}[workspace.stage];
            box.append(el('small',(env ? env+' 환경 · ' : '')+'확인 코드 '+code));
        }
        panel.append(box);
    } else {
        const attempt = Number.isSafeInteger(job.attempts) && job.attempts > 0 ? ' · 이번 항목 '+job.attempts+'회 시도' : '';
        const detail = workspace.status === 'pending' && job.lastErrorCode
            ? reportFailureText(workspace)+' 이 항목만 자동으로 다시 시도합니다.' : '작성 상태를 자동으로 확인합니다.';
        panel.append(el('span',detail+attempt,'consulting-writing-note'));
    }
    root.replaceChildren(panel);
}
function reportRecoveryHelp(workspace,progress) {
    const job = workspace.job;
    if (!workspace.canGenerateReview) return workspace.reviewGeneration?.mode === 'recovery'
        ? '복구 전 지원 포트폴리오의 빈 자리, 성적 자료 및 검수 권한을 확인해주세요.'
        : '현재 작성 기준으로 요청할 수 없습니다. 지원 포트폴리오의 빈 자리와 검수 권한을 확인해주세요.';
    if (reportRenderStopped(workspace)) {
        if (reportRenderBlocker(workspace)) return '12초마다 설정을 확인합니다. 문제가 해결되면 아래에 재시도 버튼이 나타납니다.';
        return job.finalSaved ? '모든 항목이 저장됐습니다. 아래에서 AI를 다시 호출하지 않고 PDF 제작을 요청하세요.'
            : '이전 작업에는 마지막 문단이 저장되지 않았습니다. 앞서 저장한 항목은 유지하고 최종 권고만 다시 작성하세요.';
    }
    if (job.canRestorePlanA) return '기존 자료로 플랜 A를 복구하면 이 항목은 AI를 다시 호출하지 않습니다.';
    const code = job.lastErrorCode || '';
    if (/^(AI_SECRET_|AI_DISABLED|AI_PROVIDER_HTTP_40[13]|AI_INVOKE_CONFIG)/.test(code)) return '운영팀이 AI 사용 설정과 호출 권한을 확인한 뒤 다시 요청하세요.';
    if (code === 'AI_CONTENT_PII_DETECTED') return '상담과 전략에서 개인정보를 지우고 작성 자료를 다시 확정하세요.';
    if (code === 'AI_CONTENT_SOURCE_CHANGED') return '작성 자료를 새로고침하고 최신 지원 조합을 확인하세요.';
    return (code === 'AI_PROVIDER_HTTP_429' ? '잠시 기다린 뒤 ' : '') + '아래 버튼으로 '+progress.name+'부터 다시 작성하세요. 같은 오류가 반복되면 확인 코드를 운영팀에 전달해주세요.';

}
const reportContentErrors = {
    AI_CONTENT_RENDER_PRECONDITION: '본문 검사는 통과했지만 검수용 PDF를 만들 조건이 충족되지 않았습니다.',
    AI_CONTENT_RESPONSE_INVALID: '작성 결과의 형식을 확인할 수 없어 저장하지 않았습니다.',
    AI_CONTENT_INVALID: '작성 결과에 필수 문단이 빠졌거나 형식이 맞지 않습니다.',
    AI_PROVIDER_NETWORK_ERROR: '본문을 요청하는 중 AI 연결이 끊겼습니다.',
    AI_INVOKE_RESPONSE_INVALID: '본문 생성 서비스에서 유효한 결과를 받지 못했습니다.',
    AI_INVOKE_UNAVAILABLE: '본문 생성 서비스에 연결하지 못했습니다.',
    AI_TIME_BUDGET_TOO_LOW: '이번 작업에 남은 시간이 부족해 작성을 시작하지 못했습니다.',
    AI_INTERNAL_ERROR: '본문 생성 서비스 내부에서 오류가 발생했습니다.',
    AI_PROVIDER_OUTPUT_LIMIT: 'AI 응답이 길이 한도에 도달해 작성이 중단됐습니다.',
    AI_CONTENT_SECTION_INVALID: '작성한 항목이 현재 지원 플랜과 일치하지 않습니다.',
    AI_CONTENT_EDITORIAL_INVALID: '작성한 문단의 길이나 구성이 보고서 형식에 맞지 않습니다.',
    AI_CONTENT_RETRIES_EXHAUSTED: '자동 재시도가 끝났습니다.',
    AI_DISABLED: 'AI 생성이 중지돼 있습니다. 운영 설정을 확인해주세요.', AI_SECRET_UNAVAILABLE: 'AI 연결 설정을 확인하지 못했습니다.', AI_SECRET_INVALID: 'AI 연결 설정을 확인해주세요.', AI_PROVIDER_HTTP_401: 'AI 인증 설정을 확인해주세요.', AI_PROVIDER_HTTP_429: 'AI 사용 한도 또는 요청량을 확인해주세요.', AI_PROVIDER_TIMEOUT: 'AI 응답 시간이 초과됐습니다.', AI_PROVIDER_INCOMPLETE: 'AI 응답이 도중에 끝나 완성된 문단을 받지 못했습니다.', AI_PROVIDER_REFUSAL: '제공된 자료로 본문을 생성하지 못했습니다.', AI_CONTENT_SOURCE_CHANGED: '작성 기준이나 담당 권한이 변경되었습니다.', AI_CONTENT_UNSUPPORTED_CLAIM: '수치·표현 검사를 통과하지 못했습니다.', AI_CONTENT_REFERENCE_INVALID: '본문 근거 연결을 확인해야 합니다.', AI_CONTENT_SOURCE_NOT_REFLECTED: '상담에서 확인한 조건이나 답변을 관련 문단에서 찾지 못했습니다.', AI_CONTENT_ANALYSIS_REQUIRED: '과목별 분석이나 플랜 비교 근거를 확인하지 못했습니다.', AI_CONTENT_PII_DETECTED: '상담 정리에 포함된 개인정보를 확인해주세요.' };
function reportFailureText(workspace) {
    const job = workspace.job, issue = job?.validationIssue;
    if (reportRenderStopped(workspace)) {
        const blocker = reportRenderBlocker(workspace);
        return blocker?.message || (workspace.approval ? '본문 검사 후 PDF 제작이 보류됐습니다. 현재 검수 설정을 확인했습니다.'
            : '본문 검사는 통과했습니다. 검수 담당자 배정과 승인 권한을 확인해주세요.');
    }
    const section = Object.hasOwn(reportSectionNames,issue?.section) && reportSectionNames[issue.section];
    const reason = ({number_or_percent:'근거에 연결되지 않은 수치가 있습니다.', restricted_expression:'합격 보장 등 단정적인 표현이 있습니다.',
        university_name:'대학명이 지원 자료와 일치하지 않습니다.', markup_or_link:'허용되지 않는 링크나 기호가 있습니다.'})[issue?.reason];
    if (section && reason && Number.isSafeInteger(issue.paragraph)) return section + ' ' + issue.paragraph + '번째 문단에 ' + reason;
    const name = reportSectionProgress(workspace)?.name;
    const reasonText = reportContentErrors[job?.lastErrorCode] || (/^AI_PROVIDER_HTTP_5/.test(job?.lastErrorCode)
        ? 'AI 서비스가 일시적으로 요청을 처리하지 못했습니다.' : '이 항목을 저장하지 못했습니다. 서버가 구체적인 사유를 제공하지 않았습니다.');
    return name ? name + ' · ' + reasonText : reasonText;
}
function syncReportProgress(workspace) {
    if (!workspace || !consultingReportSource?.caseId || typeof consultingWorkspaceStudent === 'undefined'
        || consultingWorkspaceStudent?.case?.caseId !== consultingReportSource.caseId) return;
    const stage = reportContentNode('consultingStudentStage'), next = reportContentNode('consultingStudentNextAction');
    if (!stage || !next || !['본문 생성 중','본문 생성 실패','PDF 준비 중단','보고서 작성 중','본문 검토 대기'].includes(stage.textContent)) return;
    const failure = reportRenderStopped(workspace)
        ? ['PDF 준비 중단', reportRenderBlocker(workspace) ? '운영팀 · 검수 설정 확인' : workspace.job.finalSaved ? '운영팀 · 저장한 본문으로 PDF 제작' : '운영팀 · 최종 권고 재시도']
        : ['본문 생성 실패','운영팀 · 실패 사유와 복구 방법 확인'];
    const progress = { failed:failure, pending:['본문 생성 중','시스템 · 본문 생성'],
        processing:['본문 생성 중','시스템 · 본문 생성'], completed:['본문 검토 대기','운영팀 · 보고서 검수'] }[workspace.status];
    if (!progress || (workspace.status === 'completed' && !['본문 생성 중','본문 생성 실패','PDF 준비 중단'].includes(stage.textContent))) return;
    stage.textContent = progress[0];
    next.textContent = '다음 할 일 · ' + progress[1];
}
function resetConsultingReportContent(preserveRevisions = false) {
    resetExternalPdfForm();
    consultingReportContentGeneration++; clearTimeout(consultingReportContentPoll); consultingReportContentPoll = null; consultingReportContentPolls = 0;
    consultingReportContentPollingPaused = false; reportPollErrors = 0; reportQueueAccepted = false;
    consultingReportContent = null; consultingReportContentBusy = false;
    const reviewPanel = reportContentNode('consultingReportRevisionPanel');
    if (reviewPanel) reportContentNode('consultingReportRevisionHome')?.after(reviewPanel);
    if (!consultingReportSource?.caseId) {
        clearTimeout(consultingReportReview.timer);
        consultingReportReview = { caseId: null, session: null, owned: false, expiresAt: 0, renewing: false, lastTouch: 0 };
    }
    reportContentNode('consultingReportContentResult')?.replaceChildren(); reportContentNode('consultingReportContentPanel')?.setAttribute('aria-busy', 'false');
    if (typeof resetConsultingReportPdf === 'function') resetConsultingReportPdf();
    if (typeof resetConsultingReportApprovals === 'function') resetConsultingReportApprovals();
    if (!preserveRevisions && typeof resetConsultingReportRevisions === 'function') resetConsultingReportRevisions();
    reportContentMessage(''); updateConsultingReportContentButtons();
}
// Only a one-use version hint survives a reload. Never store the review session.
const reviewReloadKey = 'sc.review.reload.v1';
let reviewReloadRef = null;
try {
    if (performance.getEntriesByType('navigation')[0]?.type === 'reload') reviewReloadRef = sessionStorage.getItem(reviewReloadKey);
    sessionStorage.removeItem(reviewReloadKey);
} catch {}
window.addEventListener('pagehide', event => {
    const state = consultingReportReview;
    if (!event.persisted && state.lockRef && consultingReportReviewSession()) {
        try { sessionStorage.setItem(reviewReloadKey, state.lockRef); } catch {}
    }
}, true);

function reportReviewHolder(workspace) {
    const lock = workspace?.reviewLock;
    if (!lock || !(Date.parse(lock.expiresAt) > Date.now())) return null;
    const mine = lock.mine === true || (lock.mine == null && lock.owner?.startsWith('[내 계정] '));
    const role = lock.role || (mine ? workspace.approval?.ownRole : null);
    const legacyName = !mine && lock.mine == null && !/^관리자-\d+$/.test(lock.owner) ? lock.owner : null;
    const name = ['CEO','CTO','CMO'].includes(role) ? role : legacyName || '역할 미지정 관리자';
    const ref = mine && /^[a-f0-9]{64}$/.test(lock.lockRef) ? lock.lockRef : null;
    return { mine, name, ref, expiresAt:Date.parse(lock.expiresAt) };
}
function consultingReportReviewSession() {
    const state = consultingReportReview;
    return state.caseId === consultingReportSource?.caseId && state.owned && state.expiresAt > Date.now() ? state.session : null;
}
function renderConsultingReportReviewControls(workspace) {
    const panel = reportContentNode('consultingReportReviewControls');
    if (!panel) return;
    const shared = workspace?.shared === true, enabled = workspace?.reviewWorkflow === true;
    reportContentNode('consultingReportLegacyReviewGuide').hidden = enabled;
    reportContentNode('consultingReportLegacyPreviewLink').hidden = shared;
    reportContentNode('consultingReportContentTitle').textContent = enabled ? '검수용 보고서' : '보고서 본문 작성';
    const revisionPanel = reportContentNode('consultingReportRevisionPanel');
    const reviewComments = reportContentNode('consultingReportPageRevisions');
    const revisionHome = reportContentNode('consultingReportRevisionHome');
    if (shared && revisionPanel.parentElement !== reviewComments) reviewComments.append(revisionPanel);
    if (!shared && revisionHome.nextElementSibling !== revisionPanel) revisionHome.after(revisionPanel);
    const caseId = consultingReportSource?.caseId;
    if (caseId !== consultingReportReview.caseId) {
        clearTimeout(consultingReportReview.timer);
        consultingReportReview = { caseId, session: null, owned: false, expiresAt: 0, renewing: false, lastTouch: 0 };
    }
    const holder = reportReviewHolder(workspace);
    const state = consultingReportReview;
    if (state.owned && (!holder || holder.ref !== state.lockRef || workspace.reviewLock.mine === false)) {
        state.owned = false;
        state.session = null;
        state.lockRef = null;
    }
    const own = Boolean(consultingReportReviewSession());
    panel.hidden = !enabled || !(shared || own || holder) || (!own && isStudentReportPdf(workspace?.pdf));
    const start = reportContentNode('consultingReportReviewStart');
    const waiting = !workspace?.directPdf && reportAdmissionUnavailable(consultingReportSource?.reportFacts);
    const other = holder && workspace.reviewLock.mine === false;
    start.textContent = own ? '검수 종료' : holder?.ref ? '이 탭에서 이어받기' : other ? '검수 중' : '검수 시작';
    start.disabled = state.renewing || other || waiting && !own;
    const mine = (holder?.name || '관리자') + ' · 나';
    reportContentNode('consultingReportReviewHolder').textContent = waiting ? '입시자료를 다시 확인한 뒤 검수할 수 있습니다.'
        : own ? mine + ' · 이 탭에서 검수 중'
        : workspace?.pdf?.approval?.target && shared
            ? (holder ? (holder.mine ? '내 다른 탭에서' : holder.name + '님이') + ' 본문 수정 중' : '본문 수정은 ‘검수 시작’을 눌러주세요.') + ' · PDF 열람과 승인은 검수 시작 없이 가능합니다.'
        : holder?.mine ? mine + (holder.ref ? ' · 이전 검수가 남아 있습니다.' : ' · 이전 검수 세션이 남아 있습니다.')
        : holder ? holder.name + '님이 검수 중 · 읽기 전용' : '본문을 수정하려면 검수를 시작해주세요.';
    clearTimeout(state.timer);
    if (holder) state.timer = setTimeout(() => {
        if (state !== consultingReportReview) return;
        state.owned = false;
        renderConsultingReportReviewControls(consultingReportContent);
        updateConsultingReportSourceButtons();
        refreshConsultingReportPageItems();
    }, Math.max(0,holder.expiresAt - Date.now()) + 20);
    if (reviewReloadRef && workspace && enabled) {
        const resume = !own && !waiting && holder?.ref === reviewReloadRef;
        reviewReloadRef = null;
        if (resume) void changeConsultingReportReviewLock('resume', true);
    }
    const options = workspace?.strategyTemplate ? [] : workspace?.planC || [], choices = reportContentNode('consultingReportReviewPlanCChoices');
    reportContentNode('consultingReportReviewPlanC').hidden = !enabled || !options.length;
    const key = JSON.stringify([caseId,workspace?.sourceDigest,workspace?.factsDigest,workspace?.job?.jobId,options.map(x => [x.id,x.included])]);
    if (choices.dataset.source !== key) {
        choices.dataset.source = key;
        choices.replaceChildren(...options.map(option => {
            const label = document.createElement('label'), input = document.createElement('input');
            input.type = 'checkbox'; input.value = option.id; input.checked = option.included;
            label.append(input, document.createTextNode(option.label)); return label;
        }));
    }
}
async function changeConsultingReportReviewLock(action = consultingReportReviewSession() ? 'end' : 'start', quiet = false) {
    const state = consultingReportReview, caseId = consultingReportSource?.caseId;
    if (!caseId || state.caseId !== caseId || state.renewing) return false;
    if (action === 'start' && !consultingReportContent?.directPdf && reportAdmissionUnavailable(consultingReportSource.reportFacts)) return false;
    const holder = reportReviewHolder(consultingReportContent);
    if (action === 'start' && holder?.ref && !consultingReportReviewSession()) {
        if (!confirm('내 계정의 검수를 이 탭에서 이어받을까요? 이전 탭은 본문을 수정할 수 없으며 저장하지 않은 내용은 옮겨지지 않습니다.')) return false;
        action = 'resume';
    }
    if (action === 'resume' && !holder?.ref) return false;
    if (action === 'renew' && !state.lockRef) action = 'start';
    const session = action === 'resume' ? crypto.randomUUID() : state.session || crypto.randomUUID();
    state.renewing = true;
    state.lastTouch = Date.now();
    renderConsultingReportReviewControls(consultingReportContent);
    updateConsultingReportContentButtons();
    try {
        const result = await requestConsultingAdmin('admin_change_report_review_lock', {
            caseId, reviewSession:session, action, ...(action === 'resume' ? {expectedLock:holder.ref} : {})
        });
        if (state !== consultingReportReview || consultingReportSource?.caseId !== caseId || result.caseId !== caseId) return false;
        state.owned = result.owned === true;
        state.session = state.owned ? session : null;
        state.lockRef = state.owned ? result.lock?.lockRef || null : null;
        state.expiresAt = Date.parse(result.lock?.expiresAt) || 0;
        if (consultingReportContent) consultingReportContent.reviewLock = result.lock;
        if (action !== 'end' && !state.owned) {
            const current = reportReviewHolder(consultingReportContent);
            const message = current?.mine ? '내 계정의 검수 탭이 바뀌었습니다. 이 탭에서 이어받을 수 있습니다.'
                : result.lock?.mine === false ? current?.name + '님이 검수 중입니다. 검수가 끝난 뒤 시도해주세요.'
                : current ? '다른 관리자나 다른 탭에서 검수 중입니다. 검수 종료 후 다시 시도해주세요.' : '검수가 종료됐습니다. 다시 시작해주세요.';
            reportContentMessage(message, 'error');
        }
        return state.owned;
    } catch (error) {
        if (state === consultingReportReview && action === 'resume') {
            reportContentMessage('검수를 이어받지 못했습니다. 생성 상태 확인을 누른 뒤 다시 시도해주세요. 새 생성 요청은 보내지 않았습니다.', 'error');
        } else if (!quiet && state === consultingReportReview) reportContentMessage(error.message || '검수 상태를 변경하지 못했습니다.', 'error');
        return false;
    } finally {
        if (state === consultingReportReview) {
            state.renewing = false; renderConsultingReportReviewControls(consultingReportContent); updateConsultingReportSourceButtons(); refreshConsultingReportPageItems();
        }
    }
}
function touchConsultingReportReview() {
    if (consultingReportReviewSession() && Date.now() - consultingReportReview.lastTouch >= 60000) void changeConsultingReportReviewLock('renew', true);
}
function reportGenerationMode(workspace) {
    if (workspace?.reviewWorkflow !== true) return 'legacy';
    if (workspace.shared === false && workspace.canGenerate === true && workspace.canGenerateReview === false
        && workspace.reviewGeneration?.mode === 'initial' && !workspace.strategyTemplate && !workspace.blockedCode
        && !workspace.record && !workspace.openRevisionCount && ['not_generated','failed','stale'].includes(workspace.status)
        && !(Date.parse(workspace.reviewLock?.expiresAt) > Date.now())) return 'draft';
    return 'review';
}
function reportDraftReviewHint(result) {
    const reasons = [];
    if (result?.planA && result.planB && result.numericalReady === false) {
        const selected = reportPortfolioSelections(result, new Map(result.facts.map(f => [f.admissionUnitId, f])));
        const missing = selected.filter(row => !row.fact).map(row => row.label);
        const unknown = selected.filter(row => row.fact?.reportRisk?.band === 'unknown').map(row => row.label);
        const risk = ['A','B'].filter(plan => result['plan'+plan].complete && result['plan'+plan].riskSatisfied === false);
        if (missing.length) reasons.push(missing.join(', ') + '의 빈 자리');
        if (unknown.length) reasons.push(unknown.join(', ') + '의 입결 자료');
        if (risk.length) reasons.push(risk.join('·') + '안의 위험 배분');
    }
    return reasons.length ? '검수용 PDF를 만들려면 지원 포트폴리오에서 다음 항목을 확인해주세요. ' + reasons.join(' / ')
        : '검수용 PDF는 아직 만들 수 없습니다. 지원 포트폴리오와 검수 권한을 확인해주세요.';
}
function reportReviewGeneration(workspace) {
    const policy = workspace.reviewGeneration;
    const existing = workspace.shared && workspace.status === 'completed';
    const mode = policy?.mode || (existing ? 'existing' : workspace.status === 'failed' ? 'retry'
        : workspace.status === 'stale' ? 'replacement' : 'initial');
    const running = ['pending','processing'].includes(workspace.status) || workspace.shared && ['pending','processing'].includes(workspace.pdf?.status);
    const options = workspace.strategyTemplate ? [] : workspace.planC || [];
    const canChange = !running && options.length > 0 && (policy ? policy.canChangePlanC === true : workspace.canGenerateReview);
    const planC = mode === 'recovery' ? options.filter(x => x.included).map(x => x.id) : workspace.strategyTemplate ? [] : [...reportContentNode('consultingReportReviewPlanCChoices').querySelectorAll('input:checked')].map(input => input.value);
    const changed = canChange && options.some(option => Boolean(option.included) !== planC.includes(option.id));
    const replacing = mode === 'replacement' || changed && ['existing','retry'].includes(mode);
    const changes = (policy?.changes || []).map(k => ({source:'작성 자료',facts:'성적·지원 플랜',correction:'공개본 정정'})[k]).filter(Boolean);
    if (changed) changes.push('플랜 C');
    const canPrepare = !running && (mode === 'existing' ? canChange : workspace.canGenerateReview === true);
    const setup = !running && canPrepare && reportRenderBlocker(workspace);
    const allowed = !setup && canPrepare && (mode !== 'existing' || changed);
    let title = '첫 검수용 보고서', label = '첫 검수용 PDF 만들기';
    let hint = workspace.strategyTemplate ? '상담사가 확인한 상담 결론과 지원 후보로 6쪽 검수판을 만듭니다. 수정은 상담과 전략 또는 후보 단계에서 해주세요.' : '저장한 조사서와 상담 정리, 지원 플랜 A·B로 첫 검수판을 만듭니다.';
    if (workspace.externalPdf) {
        title = 'AI 보고서 자동 생성';
        label = 'AI 보고서 생성 시작';
        hint = '현재 포트폴리오로 새 검수판을 만들면 외부 PDF의 기존 승인과 발송 동의가 무효가 됩니다.';
    } else if (mode === 'recovery' && allowed) {
        title = '기존 플랜으로 보고서 복구';
        label = '기존 플랜으로 복구 생성';
        hint = '이전 초안의 상담 내용과 각 군의 대학·학과를 유지해 검수판을 만듭니다.';
    } else if (replacing) {
        title = '작성 기준 변경';
        label = '변경한 기준으로 새로 만들기';
        hint = (changes.join(' · ') || '작성 기준') + ' 변경 후 새 검수판을 만듭니다. 이전 파일은 보관되며 다시 승인해야 합니다.';
    } else if (mode === 'existing') {
        title = '플랜 C 변경';
        hint = '현재 검수판과 같은 선택입니다. 문장 수정은 관리자 검수에서 메모를 남겨주세요.';
    } else if (mode === 'retry') {
        title = '검수용 본문 복구';
        label = '본문 생성 재시도';
        hint = '실패한 본문 생성을 같은 자료로 다시 요청합니다.';
    } else if (!allowed) {
        title = '검수용 보고서';
        hint = running ? '작업을 진행하고 있습니다.' : '작성 자료와 생성 상태를 확인해주세요.';
    }
    const progress = reportSectionProgress(workspace);
    if (!replacing && progress && ['retry','recovery'].includes(mode)) {
        title = progress.name + '부터 이어 쓰기';
        label = progress.name + (mode === 'recovery' ? ' 복구' : ' 재시도');
        hint = (progress.completed.length ? '저장한 ' + progress.completed.length + '개 항목은 그대로 유지합니다. ' : '')
            + (progress.remaining.length ? '실패한 항목을 다시 작성한 뒤 남은 ' + progress.remaining.length + '개를 이어서 작성합니다.' : '실패한 항목만 다시 작성합니다.');
        if (reportRenderStopped(workspace)) {
            title = '검수용 PDF 준비';
            hint = '최종 권고까지 본문 검사를 통과했습니다.';
            if (workspace.job.finalSaved) label = '저장한 본문으로 PDF 제작';
        } else if (progress.current === 'planA' && workspace.job?.canRestorePlanA) {
            label = '기존 자료로 플랜 A 복구';
            hint = '앞서 저장한 ' + progress.completed.length + '개 항목은 유지합니다. 확정한 대학·학과와 점수, 조사서 우선순위로 플랜 A를 작성한 뒤 남은 항목을 이어 씁니다.';
        }
    } else if (mode === 'retry' && !replacing && workspace.job?.lastErrorCode === 'AI_PROVIDER_OUTPUT_LIMIT') {
        hint = '이전 요청이 길이 한도에 도달해 저장된 항목이 없습니다. 기존 지원 플랜으로 첫 항목부터 다시 작성합니다.';
    }
    if (running && progress) {
        title = '보고서 본문 작성 중';
        hint = '작성한 항목은 순서대로 저장됩니다. 본문 검사가 끝나면 PDF 제작이 시작됩니다.';
    }
    if (setup) {
        title = '검수 설정 확인';
        hint = reportRenderStopped(workspace) && progress ? '최종 권고까지 본문 검사를 통과했습니다.' : setup.message;
    }
    const risks = (policy?.riskPlans || []).filter(key => ['A','B'].includes(key));
    const holder = reportReviewHolder(workspace);
    if (allowed && holder?.ref && !consultingReportReviewSession()) {
        label = mode === 'retry' && !replacing && !workspace.job?.canRestorePlanA && !workspace.job?.finalSaved ? '검수 이어받고 ' + (progress?.name || '본문') + ' 재시도' : '검수 이어받고 ' + label;
        hint += ' 이전 검수를 이 탭으로 옮긴 뒤 요청합니다.';
    } else if (allowed && holder && workspace.reviewLock.mine === false) {
        hint = holder.name + '님이 검수 중입니다. 검수가 끝나면 생성 상태를 확인한 뒤 요청해주세요.';
    }
    if (allowed && risks.length) hint += ' ' + risks.map(key => key + '안').join('·') + '은 위험 배분 기준을 충족하지 않습니다. 합격선과 확률은 그대로 표시됩니다.';
    return { mode, canPrepare, allowed, replacing, title, label, hint, planC, confirmRisk: risks.length > 0 };
}
function updateConsultingReportContentButtons() {
    if (!reportContentNode('consultingReportGenerateContent')) return;
    const blocked = (typeof consultingReportPdfBusy !== 'undefined' && consultingReportPdfBusy) || (typeof consultingReportApprovalBusy !== 'undefined' && consultingReportApprovalBusy) || (typeof consultingReportRevisionBusy !== 'undefined' && consultingReportRevisionBusy) || consultingReportContentBusy || consultingReportSourceBusy || consultingReportSourceDirty || consultingReportFactsBusy;
    const mode = reportGenerationMode(consultingReportContent), review = mode === 'review';
    const button = reportContentNode('consultingReportGenerateContent');
    const action = review ? reportReviewGeneration(consultingReportContent) : null;
    const unsaved = typeof consultingReportRevisionState !== 'undefined' && consultingReportRevisionState.dirty;
    const unavailable = blocked || consultingReportPortfolioBusy || reportAdmissionUnavailable(consultingReportSource?.reportFacts)
        || Boolean(reportContentNode('consultingReportSummaryVersion')?.value);
    button.hidden = mode === 'draft' || review && !action.allowed;
    const heldByOther = review && consultingReportContent.reviewLock?.mine === false && Boolean(reportReviewHolder(consultingReportContent));
    const uploadBlocked = blocked || consultingReportPortfolioBusy || Boolean(reportContentNode('consultingReportSummaryVersion')?.value)
        || (!consultingReportContent?.directPdf && reportAdmissionUnavailable(consultingReportSource?.reportFacts));
    updateExternalPdfControls(uploadBlocked || unsaved || consultingReportReview.renewing,heldByOther);
    button.disabled = heldByOther || unavailable || (mode !== 'legacy' && (consultingReportReview.renewing || unsaved || consultingReportContentPollingPaused))
        || (review ? !action.allowed : consultingReportContent?.canGenerate !== true);
    reportContentNode('consultingReportReviewPlanC').disabled = unavailable || !action?.canPrepare || action.mode === 'recovery' || unsaved;
    reportContentNode('consultingReportGenerationHint').classList.toggle('consulting-report-warning', Boolean(action?.allowed && (action.confirmRisk || action.mode === 'recovery')));
    reportContentNode('consultingReportGenerationHint').textContent = mode === 'draft' ? reportDraftReviewHint(consultingReportSource?.reportFacts?.record?.result)
        : review ? unsaved ? '작성 중인 메모를 먼저 저장하거나 취소해주세요.' : action.hint
        : '저장한 조사서·상담 정리와 계산된 플랜으로 검수용 본문을 작성합니다.';
    if (mode !== 'legacy') reportContentNode('consultingReportContentTitle').textContent = review ? action.title : '검수용 PDF 준비 사항';
    reportContentNode('consultingReportRefreshContent').disabled = (typeof consultingReportApprovalBusy !== 'undefined' && consultingReportApprovalBusy) || consultingReportContentBusy || (typeof consultingReportRevisionBusy !== 'undefined' && consultingReportRevisionBusy) || !consultingReportSource?.caseId;
    const currentPlan = consultingReportSource?.reportFacts?.status === 'current' && typeof consultingReportSource.reportFacts.canRegenerate === 'boolean';
    button.textContent = review ? action.label : currentPlan ? '이 플랜으로 보고서 생성'
        : ['failed', 'stale'].includes(consultingReportContent?.status) ? '현재 기준으로 다시 생성' : 'AI 보고서 본문 생성';
}
function reportContentEvidenceLabel(source) {
    const labels = {conclusion:'상담 결론',requiredConditions:'필수 조건',flexibleConditions:'조정 가능한 조건',riskTolerance:'지원 성향',riskReason:'지원 성향의 근거',questions:'질문별 답변',clarifications:'상담에서 확인한 변경',comparisons:'비교 의견',planC:'추가 경로 검토 의향',rationale:'판단 근거',furtherChecks:'추가 확인',unresolved:'미해결 사항','strategy.priorityOrder':'선택 기준 우선순위','strategy.riskTolerance':'지원 성향','conditions.repeatStudyAllowed':'재수 가능성','conditions.dormitoryAllowed':'기숙사 이용','conditions.commuteLimit':'통학 범위','preferences.rankedChoices':'희망 지원','preferences.additionalPreference':'추가 희망 사항','studentStatus.residenceRegion':'거주 지역','studentStatus.applicantType':'지원자 구분'};
    const path = source.path.replace(/ \(연속 근거 [0-9]+\/[0-9]+\)$/, '').replace(/^(questions|clarifications|comparisons)\..+$/, '$1');
    return `${source.kind === 'survey' ? '기초조사서' : '상담 정리'} · ${labels[path] || '지원 정보'}`;
}
function reportContentParagraph(parent, paragraph, evidence) {
    const block = reportFactElement('div', undefined, 'consulting-report-content-paragraph');
    if (paragraph.label) block.append(reportFactElement('strong', paragraph.label));
    block.append(reportFactElement('p', paragraph.text));
    const detail = reportFactElement('details'), summary = reportFactElement('summary', '작성 근거 확인'); detail.append(summary);
    for (const id of paragraph.sourceRefs || []) {
        const source = evidence.find(s => s.id === id);
        if (source) detail.append(reportFactElement('p', `${reportContentEvidenceLabel(source)}\n${source.value}`));
    }
    if (paragraph.factRefs?.length) detail.append(reportFactElement('p', '계산 자료 참조 · ' + paragraph.factRefs.join(', ')));
    if (detail.childElementCount > 1) block.append(detail);
    parent.append(block);
}
function renderConsultingReportContent(workspace) {
    const progress = reportSectionProgress(workspace);
    if (progress && progress.current !== consultingReportContent?.job?.sectionProgress?.current) consultingReportContentPolls = 0;
    consultingReportContent = workspace || null; clearTimeout(consultingReportContentPoll); consultingReportContentPoll = null;
    const root = reportContentNode('consultingReportContentResult'); if (!root) return; root.replaceChildren();
    renderConsultingReportReviewControls(workspace);
    if (!workspace) { reportContentMessage('최신 본문 생성 기능이 적용됐는지 확인해주세요.'); updateConsultingReportContentButtons(); return; }
    syncReportProgress(workspace);
    const failure = (reportRenderStopped(workspace) ? 'PDF 준비 중단 · ' : workspace.status === 'failed' ? '이전 생성 실패 · ' : '') + reportFailureText(workspace);
    const labels = { not_generated: workspace.reviewWorkflow && workspace.canGenerateReview ? '' : workspace.canGenerate ? '준비된 자료로 본문을 생성할 수 있습니다.' : '작성 기준 고정과 점수·지원 플랜 계산을 먼저 마쳐주세요.', pending: workspace.job?.lastErrorCode ? failure + ' 잠시 후 다시 확인합니다.' : '생성 대기 중입니다. 잠시 후 자동으로 상태를 확인합니다.', processing: '조사서·상담 내용과 플랜을 반영해 본문을 작성하고 있습니다.', failed: failure, stale: '현재 자료와 다른 기준의 작업입니다. 최신 작성 기준과 계산 결과를 확인해주세요.', completed: `본문 ${workspace.record?.revision || ''} · 내부 검수 필요` };
    if (progress) {
        const count = progress.completed.length + '/' + progress.total + '개 저장';
        labels.pending = count + ' · ' + (workspace.job.lastErrorCode ? failure + ' 이 항목만 자동으로 다시 시도합니다.' : progress.name + ' 작성 대기 중');
        labels.processing = count + ' · ' + progress.name + ' 작성 중';
    }
    const unverified = workspace.status === 'stale' && reportAdmissionUnavailable(consultingReportSource?.reportFacts);
    if (isStudentReportPdf(workspace.pdf)) reportContentMessage('');
    else if (workspace.reviewGeneration?.mode === 'recovery' && !workspace.canGenerateReview && workspace.status === 'failed')
        reportContentMessage(failure + ' 복구 전 지원 포트폴리오의 빈 자리, 성적 자료 및 검수 권한을 확인해주세요.', 'error');
    else if (workspace.reviewGeneration?.mode === 'blocked' && workspace.status === 'failed')
        reportContentMessage(failure + ' 현재 작성 기준으로 요청할 수 없습니다. 생성 상태와 지원 플랜을 확인해주세요.', 'error');
    else if (unverified) reportContentMessage('입시자료를 다시 확인한 뒤 본문을 생성할 수 있습니다.');
    else reportContentMessage(labels[workspace.status] ?? '본문 상태를 확인해주세요.', ['failed', 'stale'].includes(workspace.status) ? 'error' : workspace.status === 'completed' ? 'success' : '');
    if (workspace.externalPdf && typeof resetConsultingReportRevisions === 'function') resetConsultingReportRevisions();
    else if (typeof bindConsultingReportRevisions === 'function') bindConsultingReportRevisions(workspace);
    if (typeof bindConsultingReportApprovals === 'function') bindConsultingReportApprovals(workspace);
    if (workspace.externalPdf && !isStudentReportPdf(workspace.pdf)) reportContentMessage('외부 PDF 첨부 완료', 'success');
    if (workspace.shared) reportContentNode('consultingReportApprovalPanel').hidden = true;
    if (typeof bindConsultingReportPdf === 'function') bindConsultingReportPdf(workspace);
    const content = workspace.record?.content;
    if (content && !workspace.shared) {
        if (!content.numericalReady && !workspace.strategyTemplate && workspace.reportType !== 'vocational') root.append(reportFactElement('p', '일부 수치·플랜 검수가 남아 있습니다. 이 초안은 승인할 수 없습니다.', 'consulting-report-source-notice'));
        reportFactsWarnings(root, content.warnings);
        for (const page of content.pages) {
            const card = reportFactElement('article', undefined, 'consulting-report-content-page'); card.append(reportFactElement('p', `${String(page.page).padStart(2, '0')} / 06 · 검수용 초안`, 'consulting-eyebrow'), reportFactElement('h3', page.title));
            for (const p of page.paragraphs) reportContentParagraph(card, p, content.evidence);
            if (page.scores) { const list = reportFactElement('dl', undefined, 'consulting-report-fact-metrics'); for (const score of page.scores) { const row = document.createElement('div'); row.append(reportFactElement('dt', score.subject + (score.selection ? ' · ' + score.selection : '')), reportFactElement('dd', ['english', 'korean_history', 'second_foreign'].includes(score.area) ? `등급 ${reportFactNumber(score.grade)}` : `표점 ${reportFactNumber(score.standardScore)} · 백분위 ${reportFactNumber(score.percentile)} · 등급 ${reportFactNumber(score.grade)}`)); list.append(row); } card.append(list); }
            if (page.candidates?.length) { const grid = reportFactElement('div', undefined, 'consulting-report-facts-grid'); for (const f of page.candidates) grid.append(f.kind === 'selection'
                ? reportPortfolioReviewCard({...f, university:f.universityName, major:f.admissionUnitName, campus:f.campusName, track:f.trackName}, reportFactGroups[f.admissionGroup])
                : reportFactCard(f)); card.append(grid); }
            if (page.planC) { card.append(reportFactElement('h4', '플랜 C · 추가 논의할 다른 경로')); if (!page.planC.candidates.length) card.append(reportFactElement('p', '현재 기준에서 제안할 검수된 대안이 없습니다.')); for (const p of page.planC.paragraphs) reportContentParagraph(card, p, content.evidence); for (const f of page.planC.candidates) card.append(reportFactCard(f, '학생 의향·지원 제도 확인 후 검토')); }
            if (!workspace.strategyTemplate && typeof beginConsultingReportRevision === 'function' && page.key) { const edit = reportFactElement('button', '이 항목 수정 요청', 'consulting-btn consulting-btn-secondary'); edit.type = 'button'; edit.disabled = workspace.canRequestRevision !== true; edit.addEventListener('click', () => beginConsultingReportRevision(page.key)); card.append(edit); }
            root.append(card);
        }
        if (content.unresolvedItems?.length) { const section = reportFactElement('section'); section.append(reportFactElement('h4', '추가 확인이 필요한 내용')); for (const p of content.unresolvedItems) reportContentParagraph(section, p, content.evidence); root.append(section); }
        root.append(reportFactElement('p', content.disclaimer, 'consulting-caption'));
    }
    updateConsultingReportContentButtons();
    scheduleConsultingReportContentPoll();
    if (progress) showReportSections(workspace,progress);
    if (workspace.job?.planAFromFacts && (progress || workspace.status === 'completed')) {
        const status = reportContentNode('consultingReportContentStatus');
        if (workspace.status === 'completed') status.removeAttribute('data-state');
        status.append(reportFactElement('span', '플랜 A는 확정된 지원 자료와 조사서 우선순위로 작성했습니다. 검수 시 선택 이유를 확인해주세요.', 'consulting-writing-note'));
    }
}
function reportWritingActive(workspace) {
    return reportQueueAccepted || Boolean(workspace?.canGenerateReview && reportRenderBlocker(workspace)) || ['pending','processing'].includes(workspace?.status)
        || Boolean(workspace?.shared && ['pending','processing'].includes(workspace.pdf?.status));
}
function reportScreenVisible() {
    return !document.hidden && Boolean(reportContentNode('consultingWorkspaceReport')?.getClientRects().length);
}
function scheduleConsultingReportContentPoll() {
    if (!consultingReportContent?.directPdf && reportAdmissionUnavailable(consultingReportSource?.reportFacts)) return;
    const running = reportWritingActive(consultingReportContent);
    const reviewing = consultingReportContent?.shared && consultingReportStage === 'review';
    if (consultingReportContentPoll !== null || !reportScreenVisible()
        || !running && (!reviewing || consultingReportContentPollingPaused || consultingReportContentPolls >= 30)) return;
    const generation = consultingReportContentGeneration;
    const interval = reportRenderBlocker(consultingReportContent) && !reportQueueAccepted && !['processing','pending'].includes(consultingReportContent?.status) ? 12000 : 4000;
    const delay = running ? Math.min(30000,interval * 2 ** Math.min(3,reportPollErrors)) : 20000;
    consultingReportContentPoll = setTimeout(async () => {
        consultingReportContentPoll = null;
        if (generation !== consultingReportContentGeneration || !reportScreenVisible()
            || (!reportWritingActive(consultingReportContent) && consultingReportStage !== 'review')) return;
        if (!running) consultingReportContentPolls++;
        await refreshConsultingReportContent(true);
        if (generation === consultingReportContentGeneration) scheduleConsultingReportContentPoll();
    }, delay);
}
function resumeReportContentPolling() {
    if (reportScreenVisible() && (reportWritingActive(consultingReportContent)
        || consultingReportContent?.shared && consultingReportStage === 'review')) {
        void refreshConsultingReportContent(true).finally(scheduleConsultingReportContentPoll);
    }
}
document.addEventListener('visibilitychange',resumeReportContentPolling);
window.addEventListener('pageshow',event=>{ if(event.persisted) resumeReportContentPolling(); });
async function refreshConsultingReportContent(automatic = false) {
    if (!consultingReportContent?.directPdf && reportAdmissionUnavailable(consultingReportSource?.reportFacts)) {
        if (!automatic) return reloadConsultingReportSource();
        return;
    }
    const source = consultingReportSource; if (!source?.caseId || (typeof consultingReportApprovalBusy !== 'undefined' && consultingReportApprovalBusy) || consultingReportContentBusy || (typeof consultingReportRevisionBusy !== 'undefined' && consultingReportRevisionBusy)) return;
    const currentPdfView = consultingReportContent?.shared ? consultingReportPdf.view : null;
    if (currentPdfView && consultingReportPdfBusy) return;
    clearTimeout(consultingReportContentPoll); consultingReportContentPoll = null;
    if (!automatic) consultingReportContentPolls = 0;
    const generation = consultingReportContentGeneration; consultingReportContentBusy = true; updateConsultingReportContentButtons();
    try {
        const result = await requestConsultingAdmin('admin_get_report_content', { caseId: source.caseId });
        if (generation !== consultingReportContentGeneration) return;
        if (result.caseId !== source.caseId) throw new Error('본문 연결을 확인해주세요.');
        if (currentPdfView && (consultingReportPdfBusy || currentPdfView !== consultingReportPdf.view)) return;
        if (consultingReportSource === source) source.caseRevision = Math.max(source.caseRevision || 0, result.caseRevision || 0);
        const reconnect = consultingReportContentPollingPaused || reportQueueAccepted;
        reportPollErrors = 0;
        reportQueueAccepted = false;
        consultingReportContentPollingPaused = false;
        if (reconnect || !automatic || !result.shared || JSON.stringify(result) !== JSON.stringify(consultingReportContent)) {
            renderConsultingReportContent(result);
            if (automatic && result.shared && !result.canAttachPdf && result.status==='completed' && consultingReportStage==='preview') selectConsultingReportStage('review');
        }
    } catch (error) {
        if (generation === consultingReportContentGeneration) {
            consultingReportContentPollingPaused = true;
            clearTimeout(consultingReportContentPoll);
            consultingReportContentPoll = null;
            if (reportWritingActive(consultingReportContent)) {
                reportPollErrors++;
                const node = reportContentNode('consultingReportContentStatus');
                if (!node.querySelector('.consulting-writing')) node.replaceChildren();
                node.querySelector('.consulting-writing-offline')?.remove();
                node.append(reportFactElement('span','생성 상태를 확인할 수 없습니다. 자동으로 다시 확인합니다. 새 생성 요청은 보내지 않습니다.','consulting-writing-offline'));
            } else reportContentMessage(error.message || '생성 상태를 확인하지 못했습니다. 잠시 후 다시 확인해주세요.', 'error');
        }
    }
    finally { if (generation === consultingReportContentGeneration) { consultingReportContentBusy = false; updateConsultingReportSourceButtons(); scheduleConsultingReportContentPoll(); } }
}
async function queueConsultingReportContent() {
    const current = consultingReportContent, source = consultingReportSource;
    if (current?.canAttachPdf && !consultingReportUseAI) return;
    if (reportAdmissionUnavailable(source?.reportFacts)) return;
    const review = reportGenerationMode(current) === 'review';
    updateConsultingReportContentButtons();
    const action = review ? reportReviewGeneration(current) : null;
    if (reportContentNode('consultingReportGenerateContent').disabled) return;
    const questions = [];
    if (isReportProductionFromDev(source)) questions.push('운영 접수(PROD)입니다. 개발 화면에서 요청해도 실제 운영 보고서에 반영됩니다.');
    if (action?.replacing || action?.confirmRisk || action?.mode === 'recovery') questions.push(action.hint);
    if (questions.length && !confirm(questions.join('\n') + (action?.confirmRisk ? '\n위험을 확인하고 이 조합으로 생성할까요?' : '\n검수판을 만들까요?'))) return;
    if ((typeof consultingReportApprovalBusy !== 'undefined' && consultingReportApprovalBusy) || consultingReportPortfolioBusy || consultingReportContentBusy || consultingReportSourceBusy || consultingReportSourceDirty || consultingReportFactsBusy || !(review ? action.allowed : current?.canGenerate) || !source) return;
    const generation = consultingReportContentGeneration; consultingReportContentBusy = true; updateConsultingReportSourceButtons(); reportContentNode('consultingReportContentPanel').setAttribute('aria-busy', 'true');
    try {
        const planC = action?.planC || [];
        if (review && !consultingReportReviewSession() && !await changeConsultingReportReviewLock('start')) return;
        if (generation !== consultingReportContentGeneration || consultingReportSource?.caseId !== source.caseId) return;
        reportContentMessage(review && current?.job?.finalSaved && !action.replacing
            ? '저장한 본문으로 PDF 제작을 요청하고 있습니다.' : '본문 생성을 요청하고 있습니다.');
        const retry = review ? ['retry','recovery'].includes(action.mode) && !action.replacing : ['failed', 'stale'].includes(current.status);
        const result = await requestConsultingAdmin('admin_queue_report_content', {
            caseId:source.caseId, expectedCaseRevision:source.caseRevision, sourceDigest:current.sourceDigest, factsDigest:current.factsDigest,
            retry, ...(review ? { planC, reviewSession:consultingReportReviewSession() } : {}),
            ...(action?.confirmRisk ? { riskConfirmed:true } : {}),
            ...(action?.mode === 'recovery' ? { recoverJobId:current.job.jobId } : {})
        });
        if (generation !== consultingReportContentGeneration) return;
        reportQueueAccepted = true;
        consultingReportContentBusy = false; await refreshConsultingReportContent();
        if (review && generation === consultingReportContentGeneration && !consultingReportContentPollingPaused) {
            selectConsultingReportStage('review', true);
            if (result?.unchanged && result.status === 'completed') reportContentMessage('같은 자료로 만든 보고서가 있어 최신 검수판을 열었습니다.');
        }
    } catch (error) { if (generation === consultingReportContentGeneration) reportContentMessage(error.message || '생성을 요청하지 못했습니다. 최신 자료를 확인해주세요.', 'error'); }
    finally { if (generation === consultingReportContentGeneration) { consultingReportContentBusy = false; reportContentNode('consultingReportContentPanel').setAttribute('aria-busy', 'false'); updateConsultingReportSourceButtons(); } }
}

let consultingReportUseAI = false;
let consultingReportFileContext = '';
function resetExternalPdfForm() {
    consultingReportUseAI = false;
    consultingReportFileContext = '';
    const input = reportContentNode('consultingExternalPdfFile');
    if (input) {
        input.value = '';
        reportContentNode('consultingExternalPdfStatus').textContent = '';
        reportContentNode('consultingReportMethod').hidden = true;
    }
}
function chooseConsultingReportMethod(ai) {
    consultingReportUseAI = ai;
    renderConsultingReportNextStep(consultingReportContentBusy);
    updateConsultingReportContentButtons();
}
function renderConsultingReportMethod(content) {
    const panel = reportContentNode('consultingReportMethod');
    if (!panel) return;
    const basis = content?.attachmentBasis || content;
    const context = [consultingReportSource?.caseId,basis?.sourceDigest,basis?.factsDigest,content?.pdf?.current?.artifactId].join('|');
    if (consultingReportFileContext !== context) {
        resetExternalPdfForm();
        consultingReportFileContext = context;
    }
    const available = content?.canAttachPdf && !reportContentNode('consultingReportSummaryVersion').value;
    panel.hidden = !available || consultingReportStage !== 'preview';
    if (panel.hidden) return;
    panel.parentElement.setAttribute('aria-labelledby','consultingReportMethodTitle');
    const uploadOnly = Boolean(content.directPdf && !content.canGenerateReview && !content.canGenerate);
    if (uploadOnly) consultingReportUseAI = false;
    reportContentNode('consultingReportAiOption').hidden = uploadOnly;
    const ai = consultingReportUseAI;
    reportContentNode('consultingReportExternalOption').setAttribute('aria-pressed',String(!ai));
    reportContentNode('consultingReportAiOption').setAttribute('aria-pressed',String(ai));
    reportContentNode('consultingExternalPdfFields').hidden = ai;
    reportContentNode('consultingExternalPdfWarning').hidden = !content.pdf?.current;
    panel.parentElement.querySelector('[data-report-stage="preview"]').hidden = !ai;
}
function updateExternalPdfControls(busy,held) {
    const input = reportContentNode('consultingExternalPdfFile');
    if (!input) return;
    const enabled = consultingReportContent?.canAttachPdf;
    input.disabled = busy || held || !enabled;
    reportContentNode('consultingExternalPdfUpload').disabled = input.disabled || !input.files.length || consultingReportUseAI;
    for (const id of ['consultingReportAiOption','consultingReportExternalOption']) reportContentNode(id).disabled = busy;
    const state = reportContentNode('consultingExternalPdfStatus');
    if (held && enabled) {
        state.dataset.held = 'true';
        consultingWorkspaceStatus(state.id,'다른 담당자가 수정 중입니다. 검수 종료 후 파일을 첨부하세요.','error');
    } else if (state.dataset.held) {
        delete state.dataset.held;
        consultingWorkspaceStatus(state.id,'');
    }
}
async function reportPdfHash(bytes) {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    return 'sha256:' + Array.from(hash,n=>n.toString(16).padStart(2,'0')).join('');
}
async function attachConsultingExternalPdf() {
    const file = reportContentNode('consultingExternalPdfFile').files[0], source = consultingReportSource, content = consultingReportContent;
    const show = (message,error = false) => consultingWorkspaceStatus('consultingExternalPdfStatus',message,error?'error':'');
    if (!file || !source || !content?.canAttachPdf || reportContentNode('consultingExternalPdfUpload').disabled) return;
    if (file.size < 100 || file.size > 15*1024*1024 || !/\.pdf$/i.test(file.name)) return show('15MB 이하의 PDF 파일을 선택해주세요.',true);
    const warning = isReportProductionFromDev(source) ? '운영 접수(PROD)에 반영됩니다. ' : '';
    if ((warning || content.pdf?.current) && !confirm(warning + (content.pdf?.current ? '새 PDF로 교체하면 기존 승인과 2인 발송 동의가 무효가 됩니다. 교체할까요?' : '검수용 PDF를 첨부할까요?'))) return;
    const generation = consultingReportContentGeneration, caseId = source.caseId;
    const active = () => generation === consultingReportContentGeneration && consultingReportSource === source;
    consultingReportContentBusy = true;
    updateConsultingReportSourceButtons();
    try {
        show('PDF 파일을 확인하고 있습니다.');
        const bytes = await file.arrayBuffer();
        if (new TextDecoder().decode(bytes.slice(0,5)) !== '%PDF-') throw new Error('올바른 PDF 파일을 선택해주세요.');
        const pdfSha256 = await reportPdfHash(bytes);
        if (!active()) return;
        if (!consultingReportReviewSession() && !await changeConsultingReportReviewLock('start')) throw new Error('검수 권한을 확인하고 다시 시도해주세요.');
        if (!active()) return;
        const reviewSession = consultingReportReviewSession();
        const basis = content.attachmentBasis || content;
        const link = await requestConsultingAdmin('admin_start_external_report_pdf',{caseId,reviewSession,expectedCaseRevision:source.caseRevision,
            sourceDigest:basis.sourceDigest,factsDigest:basis.factsDigest,pdfSha256,bytes:file.size});
        if (!active()) return;
        const url = checkedReportPdfUrl(link.url);
        show('PDF를 업로드하고 있습니다.');
        const uploaded = await fetch(url,{method:'PUT',headers:link.headers,body:bytes,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
        if (!active()) return;
        if (!uploaded.ok) throw new Error('PDF 업로드에 실패했습니다. 파일을 다시 첨부해주세요.');
        show('원본 파일과 페이지를 검사하고 있습니다.');
        const saved = await requestConsultingAdmin('admin_finish_external_report_pdf',{caseId,reviewSession,requestId:link.requestId});
        if (!active()) return;
        if (saved.caseId !== caseId || !saved.artifactId) throw new Error('저장 상태를 다시 확인해주세요.');
        show('첨부했습니다. 검수 상태를 불러옵니다.');
        consultingReportContentBusy = false;
        await refreshConsultingReportContent();
        if (active() && consultingReportContent?.pdf?.current?.artifactId === saved.artifactId) selectConsultingReportStage('review',true);
        else if (active()) show('첨부 후 최신 파일을 확인하지 못했습니다. 새로고침해주세요.',true);
    } catch (error) {
        if (active()) show(error instanceof TypeError ? '파일 저장소에 연결하지 못했습니다. 연결과 업로드 허용 설정을 확인해주세요.' : error.message || '파일을 첨부하지 못했습니다.',true);
    } finally {
        if (active()) { consultingReportContentBusy = false; updateConsultingReportSourceButtons(); }
    }
}
