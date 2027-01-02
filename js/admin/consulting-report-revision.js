let consultingReportRevisionBusy = false;
function createReportRevisionState(generation) {
    return {
        generation, caseId:null, context:null, draft:null, dirty:false, location:null,
        items:[], cursor:null, selected:null, selectedMemos:new Set(), allMemos:false,
        loading:false, listFailed:false, timer:null, polls:0, openCount:0, queuedKeys:null
    };
}
let consultingReportRevisionState = createReportRevisionState(0);
const reportRevisionNode = id => document.getElementById(id);
const reportRevisionMessage = (text, state = '') => consultingWorkspaceStatus('consultingReportRevisionStatus', text, state);
const reportRevisionTargets = { cover:'전략 요약', scoreAnalysis:'점수 분석', baseline:'성적 기준 지원 범위', planA:'플랜 A', planB:'플랜 B', planC:'추가 플랜 C', conclusion:'최종 판단 기준', unresolvedItems:'추가 확인 사항' };
const reportRevisionStatuses = { draft:'저장한 메모', pending:'작성 대기', processing:'수정본 작성 중', review_required:'반영 · 확인 필요', partially_addressed:'일부 반영 · 추가 확인 필요', unresolved:'보류', requires_recalculation:'원자료 검수·재계산 필요', requires_layout_review:'서식·배치 별도 검토', reapply_required:'현재 본문으로 재적용 필요', failed:'작성 실패', resolved:'확인 완료', withdrawn:'요청 철회', superseded:'새 요청으로 재적용' };
const reportRevisionElement = (tag, text, cls) => reportFactElement(tag, text, cls);
const reportRevisionForm = () => reportRevisionNode('consultingReportRevisionForm');
const reportRevisionParagraphs = (content, target) => target === 'planC' ? content.pages[5].planC.paragraphs : target === 'unresolvedItems' ? content.unresolvedItems : content.pages.find(p => p.key === target)?.paragraphs || [];
function currentMemoFileId(file) {
    return file?.artifactId || file?.draftRequestId;
}
function isReportMemoStale(s) {
    if (!s.draft) return false;
    const record = s.context?.record;
    return s.draft.baseContentDigest !== record?.contentDigest || s.draft.baseContentRevision !== record?.revision
        || Boolean(s.location && currentMemoFileId(s.location.file) !== currentMemoFileId(currentConsultingReportRevisionFile()));
}
function syncReportMemoView() {
    const s = consultingReportRevisionState, shared = s.context?.shared === true;
    const all = shared && s.allMemos, detail = shared && Boolean(s.selected);
    const editing = shared && !all && !detail && s.location?.page === consultingReportPages.page;
    const tabs = reportRevisionNode('consultingReportMemoTabs');
    tabs.children[0].setAttribute('aria-pressed', String(!all));
    tabs.children[1].setAttribute('aria-pressed', String(Boolean(all)));
    tabs.children[1].textContent = s.openCount ? '전체 메모 · ' + s.openCount : '전체 메모';
    reportRevisionNode('consultingReportPageItems').hidden = Boolean(all || detail || editing);
    reportRevisionNode('consultingReportMemoChanges').hidden = !shared || Boolean(editing || all);
    reportRevisionNode('consultingReportRevisionComposer').hidden = shared && !editing;
    reportRevisionNode('consultingReportMemoCancel').hidden = !editing;
    reportRevisionNode('consultingReportMemoCancel').disabled = consultingReportRevisionBusy;
    const resume = reportRevisionNode('consultingReportMemoResume');
    resume.hidden = !shared || editing || !s.location;
    resume.textContent = s.location ? s.location.page + '쪽 메모 이어 쓰기' : '';
    reportRevisionNode('consultingReportRevisionGuide').hidden = shared;
    reportRevisionNode('consultingReportRevisionList').hidden = shared && (!all || Boolean(detail));
    reportRevisionNode('consultingReportRevisionMore').hidden = !s.cursor || shared && (!all || Boolean(detail));
    reportRevisionNode('consultingReportMemoBatchBar').hidden = !all || Boolean(detail);
    reportRevisionNode('consultingReportRevisionDetail').hidden = !s.selected;
    reportRevisionNode('consultingReportRevisionHeading').hidden = shared && (!all || detail);
    reportRevisionNode('consultingReportMemoOriginal').hidden = !editing;
    reportRevisionNode('consultingReportMemoHint').hidden = !editing;
    reportRevisionNode('consultingReportRevisionBase').hidden = shared && !isReportMemoStale(s);
    if (editing) {
        const form = reportRevisionForm(), category = form.elements.category;
        const hints = { consultation_reflection:'상담 근거를 1개 이상 선택하세요.', survey_reflection:'조사서 근거를 1개 이상 선택하세요.',
            score_or_cutoff:'원자료 검수와 재계산이 필요합니다.', candidate_or_plan:'지원 플랜을 다시 계산해야 합니다.', layout:'서식 검토 항목으로 기록합니다.' };
        const summary = reportRevisionNode('consultingReportMemoOptions').querySelector('summary');
        const label = category.selectedOptions[0].textContent + ' · 참고 근거 ' + form.querySelectorAll('input:checked').length + '개';
        if (summary.textContent !== label) summary.textContent = label;
        reportRevisionNode('consultingReportMemoHint').textContent = hints[category.value] || '개인정보는 적지 마세요. 저장 후 반영할 메모를 선택합니다.';
    }
}
function showConsultingReportMemos(all) {
    const s = consultingReportRevisionState;
    s.allMemos = all;
    s.selected = null; s.automaticDetail = null;
    reportRevisionNode('consultingReportRevisionDetail').replaceChildren();
    updateConsultingReportRevisionButtons();
    if (s.context?.shared) { consultingReportPages.navigated = true; showLatestReportChange(); }
}
function resumeConsultingReportMemo() {
    const page = consultingReportRevisionState.location?.page;
    if (!page) return;
    showConsultingReportMemos(false);
    if (page !== consultingReportPages.page) void selectConsultingReportPdfPage(page);
    reportRevisionNode('consultingReportRevisionComposer').open = true;
}
function cancelConsultingReportMemo() {
    const s = consultingReportRevisionState;
    if (consultingReportRevisionBusy || s.dirty && !confirm('저장하지 않은 메모를 지울까요?')) return;
    s.location = null; s.dirty = false; s.draft = null;
    reportRevisionForm().reset();
    reportRevisionNode('consultingReportMemoOriginal').replaceChildren();
    reportRevisionMessage('');
    rebaseConsultingReportRevision();
    updateConsultingReportRevisionButtons();
}
function currentReviewChanges(artifact) {
    const s = consultingReportRevisionState;
    if (!artifact?.current || !s.context?.shared || artifact.contentRevision !== s.context.record?.revision
        || artifact.contentDigest && artifact.contentDigest !== s.context.record.contentDigest) return [];
    return s.items.filter(row => row.resultContentRevision === artifact.contentRevision && row.reviewLocation?.page
        && row.outcome?.changedTargets?.includes(row.input.target))
        .sort((a,b) => a.reviewLocation.page - b.reviewLocation.page || a.input.paragraphIndex - b.input.paragraphIndex);
}
function showLatestReportChange() {
    const s = consultingReportRevisionState, pages = consultingReportPages;
    const changes = currentReviewChanges(pages.artifact);
    if (s.automaticDetail && s.automaticDetail !== pages.artifact?.artifactId) {
        s.selected = null; s.automaticDetail = null;
        reportRevisionNode('consultingReportRevisionDetail').replaceChildren();
        syncReportMemoView();
    }
    const root = reportRevisionNode('consultingReportMemoChanges');
    root.replaceChildren();
    if (!changes.length) return;
    root.append(reportRevisionElement('strong', '수정본 · ' + changes.length + '건 변경'));
    for (const row of changes) {
        const button = reportRevisionElement('button', row.reviewLocation.page + '쪽 · ' + row.reviewLocation.label, 'consulting-btn consulting-btn-secondary');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(row.requestKey === s.selected));
        button.addEventListener('click', () => openConsultingReportRevision(row.requestKey));
        root.append(button);
    }
    if (pages.navigated || pages.compared || s.selected || s.allMemos || s.location || s.dirty || consultingReportStage !== 'review') return;
    pages.compared = true;
    void openConsultingReportRevision(changes[0].requestKey, true);
}
function resetConsultingReportRevisions() {
    clearTimeout(consultingReportRevisionState.timer);
    consultingReportRevisionState = createReportRevisionState(consultingReportRevisionState.generation + 1);
    consultingReportRevisionBusy = false;
    reportRevisionForm()?.reset(); reportRevisionNode('consultingReportRevisionPanel')?.setAttribute('hidden', '');
    for (const id of ['consultingReportRevisionEvidence', 'consultingReportRevisionList', 'consultingReportRevisionDetail', 'consultingReportMemoOriginal', 'consultingReportMemoChanges', 'consultingReportPageItems']) reportRevisionNode(id)?.replaceChildren();
    if (reportRevisionNode('consultingReportRevisionDetail')) reportRevisionNode('consultingReportRevisionDetail').hidden = true;
    const composer = reportRevisionNode('consultingReportRevisionComposer');
    if (composer) {
        composer.open = false;
        composer.querySelector('summary').textContent = '본문 수정 요청 작성';
    }
    reportRevisionMessage(''); updateConsultingReportRevisionButtons();
}
function updateConsultingReportRevisionButtons() {
    const s = consultingReportRevisionState, context = s.context;
    if (!reportRevisionNode('consultingReportRevisionFields')) return;
    const stale = isReportMemoStale(s);
    const locked = context?.shared && (!consultingReportReviewSession() || !currentConsultingReportRevisionFile());
    const disabled = (typeof consultingReportApprovalBusy !== 'undefined' && consultingReportApprovalBusy) || consultingReportRevisionBusy || consultingReportContentBusy || consultingReportSourceBusy || consultingReportSourceDirty || context?.canRequestRevision !== true || stale || locked || context?.shared && (!s.location || s.location.page !== consultingReportPages.page || s.allMemos || s.selected);
    reportRevisionNode('consultingReportRevisionFields').disabled = Boolean(disabled);
    for (const button of reportRevisionNode('consultingReportRevisionDetail').querySelectorAll('button:not([data-read]), textarea')) button.disabled = consultingReportRevisionBusy || Boolean(context?.shared && !consultingReportReviewSession());
    reportRevisionNode('consultingReportRevisionRefresh').disabled = consultingReportRevisionBusy || s.loading || !s.caseId;
    reportRevisionNode('consultingReportRevisionMore').disabled = s.loading || consultingReportRevisionBusy;
    reportRevisionNode('consultingReportRevisionRebase').hidden = !stale || context?.shared === true;
    reportRevisionNode('consultingReportRevisionRebase').disabled = !context?.record || consultingReportRevisionBusy;
    reportRevisionNode('consultingReportRevisionBase').textContent = stale && context?.shared ? '검수판이 바뀌어 이전 메모를 보관 중입니다. 새 본문에서 수정할 위치를 다시 선택하세요.' : stale ? '작성 기준 본문이 바뀌었습니다. 입력은 보존했습니다. 최신 본문을 확인한 뒤 기준을 바꿔주세요.' : s.draft ? `${s.location ? `${s.location.page}페이지 · ${s.location.name} · ` : ''}본문 ${s.draft.baseContentRevision} 기준` : '현재 본문이 준비되면 수정 요청을 작성할 수 있습니다.';
    const form = reportRevisionForm();
    for (const field of ['target','paragraphIndex','scope']) form.elements[field].disabled = Boolean(context?.shared);
    const submit = reportRevisionNode('consultingReportRevisionSubmit');
    const label = context?.shared ? '수정 메모 저장' : '수정 요청 보내기';
    if (submit.textContent !== label) submit.textContent = label;
    const batch = reportRevisionNode('consultingReportRevisionBatch');
    batch.hidden = !context?.shared || !s.items.some(row=>reviewMemoCanQueue(row));
    const keys = selectedReviewMemoKeys();
    const active = s.items.some(row => ['pending','processing'].includes(row.status));
    const blocked = locked || !context?.canRequestRevision || consultingReportRevisionBusy || consultingReportSourceDirty || s.loading || s.listFailed || active;
    const batchLabel = keys.length ? '메모 ' + keys.length + '건 반영해 수정본 만들기' : '선택한 메모로 수정본 만들기';
    if (batch.textContent !== batchLabel) batch.textContent = batchLabel;
    batch.disabled = Boolean(blocked || s.dirty || !keys.length || keys.length > 8);
    const selection = reportRevisionNode('consultingReportMemoSelection');
    selection.hidden = batch.hidden && !active;
    selection.textContent = active ? '수정본을 만들고 있습니다.' : keys.length + '/8건 선택' + (s.dirty ? ' · 작성 중인 메모를 먼저 저장하세요.' : locked ? ' · 검수를 시작하세요.' : '');
    for (const choice of reportRevisionNode('consultingReportRevisionList').querySelectorAll('input')) choice.disabled = Boolean(blocked);
    syncReportMemoView();
    if (context?.shared) updateConsultingReportPdfButtons();
    if (typeof updateConsultingReportApprovalButtons === 'function') updateConsultingReportApprovalButtons();
}
function populateRevisionEvidence(selected = []) {
    const root = reportRevisionNode('consultingReportRevisionEvidence'); root.replaceChildren();
    for (const source of consultingReportRevisionState.context?.record?.content?.evidence || []) {
        const label = reportRevisionElement('label', undefined, 'consulting-report-revision-evidence-row'), input = document.createElement('input'); input.type = 'checkbox'; input.value = source.id; input.checked = selected.includes(source.id); input.setAttribute('aria-label', reportContentEvidenceLabel(source));
        const copy = reportRevisionElement('span'); copy.append(reportRevisionElement('strong', reportContentEvidenceLabel(source)), reportRevisionElement('span', source.value)); label.append(input, copy); root.append(label);
    }
}
function updateRevisionParagraphOptions() {
    const s = consultingReportRevisionState, form = reportRevisionForm(), select = form.elements.paragraphIndex;
    select.replaceChildren(new Option('항목 전체', ''));
    if (!s.context?.record?.content) return;
    reportRevisionParagraphs(s.context.record.content, form.elements.target.value).forEach((_p, i) => select.append(new Option(`문단 ${i + 1}`, String(i))));
}
function rebaseConsultingReportRevision() {
    const s = consultingReportRevisionState, context = s.context; if (!context?.record || consultingReportRevisionBusy) return;
    s.draft = { baseContentRevision: context.record.revision, baseContentDigest: context.record.contentDigest, sourceDigest: context.sourceDigest, factsDigest: context.factsDigest, idempotencyKey: crypto.randomUUID().replaceAll('-', '_'), supersedes: s.draft?.supersedes || null };
    populateRevisionEvidence(); updateRevisionParagraphOptions(); updateConsultingReportRevisionButtons();
}
function bindConsultingReportRevisions(context) {
    const caseId = consultingReportSource?.caseId, s = consultingReportRevisionState;
    if (!reportRevisionNode('consultingReportRevisionPanel')) return;
    if (!caseId || !context || !Object.hasOwn(context, 'canRequestRevision')) return;
    if (s.caseId && s.caseId !== caseId) resetConsultingReportRevisions();
    const state = consultingReportRevisionState, first = !state.caseId;
    if (first || state.context?.shared !== context.shared) {
        reportRevisionNode('consultingReportMemoOptions').open = !context.shared;
        reportRevisionNode('consultingReportRevisionTitle').textContent = context.shared ? '전체 메모' : '본문 수정과 확인';
        reportRevisionNode('consultingReportRevisionComposer').querySelector('summary').textContent = context.shared ? '메모 작성' : '본문 수정 요청 작성';
    }
    const changed = (context.shared || context.reviewWorkflow) &&
        (context.record?.revision !== state.context?.record?.revision || context.openRevisionCount !== state.context?.openRevisionCount);
    state.caseId = caseId; state.context = context;
    const awaitingDraft = context.reviewWorkflow && !context.shared && !context.record;
    reportRevisionNode('consultingReportRevisionPanel').hidden = Boolean(awaitingDraft);
    if (awaitingDraft) reportRevisionNode('consultingReportRevisionCount').textContent = '';
    if (!state.dirty && !state.location && context.record && state.draft?.baseContentDigest !== context.record.contentDigest) rebaseConsultingReportRevision();
    const form = reportRevisionForm();
    if (!form.dataset.revisionBound) {
        form.dataset.revisionBound = 'true';
        const mark = () => { const s = consultingReportRevisionState; s.dirty = true; if (s.draft) s.draft.idempotencyKey = crypto.randomUUID().replaceAll('-', '_'); if (s.context?.shared) touchConsultingReportReview(); updateConsultingReportRevisionButtons(); };
        form.addEventListener('input', mark); form.addEventListener('change', mark);
        form.elements.target.addEventListener('change', updateRevisionParagraphOptions);
        form.addEventListener('change', event => { if (event.target.matches('input[type="checkbox"]') && form.querySelectorAll('input[type="checkbox"]:checked').length > 8) { event.target.checked = false; syncReportMemoView(); reportRevisionMessage('참고 근거는 최대 8개까지 선택해주세요.', 'error'); } });
    }
    updateConsultingReportRevisionButtons();
    if (!awaitingDraft && (first || changed)) refreshConsultingReportRevisions();
}
function renderReportMemoOriginal(entry, location) {
    const root = reportRevisionNode('consultingReportMemoOriginal');
    reportRevisionNode('consultingReportRevisionComposer').querySelector('summary').textContent = location.page + '쪽 · ' + location.name;
    const toggle = reportRevisionElement('details');
    toggle.append(reportRevisionElement('summary', '원문과 근거 보기'), reportRevisionElement('p', entry.text));
    for (const source of consultingReportRevisionState.context.record.content.evidence || []) {
        if (entry.sourceRefs?.includes(source.id)) toggle.append(reportRevisionElement('strong', reportContentEvidenceLabel(source)), reportRevisionElement('p', source.value));
    }
    if (entry.factRefs?.length) toggle.append(reportRevisionElement('small', '계산 자료 · ' + entry.factRefs.join(', ')));
    root.replaceChildren(reportRevisionElement('p', entry.text), toggle);
}
function beginConsultingReportRevision(target, index = null, location = null, prior = null) {
    const s = consultingReportRevisionState, shared = s.context?.shared;
    if (consultingReportRevisionBusy || !s.context?.canRequestRevision || !s.context.record) return;
    if (shared && (!location?.file || !consultingReportReviewSession() || currentMemoFileId(location.file) !== currentMemoFileId(currentConsultingReportRevisionFile()))) return;
    if (s.dirty && !window.confirm('저장하지 않은 입력을 지우고 다른 수정 요청을 작성할까요?')) return;
    const form = reportRevisionForm();
    form.reset();
    s.dirty = false; s.draft = null; s.location = location;
    rebaseConsultingReportRevision();
    if (shared) {
        touchConsultingReportReview();
        if (location.page !== consultingReportPages.page) void selectConsultingReportPdfPage(location.page);
        showConsultingReportMemos(false);
        renderReportMemoOriginal(reportRevisionParagraphs(s.context.record.content,target)[index], location);
        form.elements.category.value = 'wording';
        form.elements.scope.value = 'section';
        reportRevisionNode('consultingReportMemoOptions').open = false;
    }
    form.elements.target.value = target;
    updateRevisionParagraphOptions();
    if (index !== null) form.elements.paragraphIndex.value = String(index);
    if (prior) {
        for (const key of ['issue','instruction','category']) form.elements[key].value = prior.input[key];
        if (!shared) form.elements.scope.value = prior.input.scope;
        s.dirty = true; s.draft.supersedes = prior.requestKey;
        populateRevisionEvidence(prior.input.sourceRefs);
    }
    reportRevisionMessage(prior ? '현재 본문과 근거를 확인한 뒤 다시 저장하세요.' : '');
    const editor = reportRevisionNode('consultingReportRevisionComposer');
    editor.open = true;
    updateConsultingReportRevisionButtons();
    editor.scrollIntoView({block:'start'});
    form.elements.issue.focus({preventScroll:true});
}
function reapplyReportRevision(row) {
    const s = consultingReportRevisionState, {target, paragraphIndex} = row.input;
    if (!s.context?.shared) return beginConsultingReportRevision(target, paragraphIndex, null, row);
    const page = row.reviewLocation?.page, file = currentConsultingReportRevisionFile();
    if (!file || !page || !consultingReportReviewSession()) return;
    const entry = reportPageEntries(s.context.record.content, page).find(e => e.target === target && e.index === paragraphIndex);
    if (!entry || row.reviewLocation.factRef && !entry.row.factRefs?.includes(row.reviewLocation.factRef))
        return reportRevisionMessage('수정 위치가 달라졌습니다. 최신 페이지에서 항목을 다시 선택하세요.', 'error');
    beginConsultingReportRevision(target, paragraphIndex, {page,file,name:entry.name}, row);
}
function selectReportMemo(row, checked) {
    const s = consultingReportRevisionState;
    if (!checked) { s.selectedMemos.delete(row.requestKey); return true; }
    const selected = s.items.filter(r => s.selectedMemos.has(r.requestKey) && reviewMemoCanQueue(r));
    let error;
    if (selected.length >= 8) error = '한 번에 8건까지 선택할 수 있습니다.';
    else if (selected.some(r => r.input.target === row.input.target && r.input.paragraphIndex === row.input.paragraphIndex)) error = '같은 문단에서는 메모 한 건만 선택하세요.';
    else if (selected.some(r => (r.status === 'failed' || row.status === 'failed') && r.jobId !== row.jobId)) error = '실패한 요청은 처음 선택한 메모끼리 다시 시도하세요.';
    if (error) { reportRevisionMessage(error, 'error'); return false; }
    s.selectedMemos.add(row.requestKey);
    return true;
}
function renderRevisionList() {
    const s = consultingReportRevisionState, root = reportRevisionNode('consultingReportRevisionList'); root.replaceChildren();
    const selected = s.selectedMemos;
    for (const row of s.items) {
        const item = reportRevisionElement('li'), copy = reportRevisionElement('div');
        const title = row.reviewLocation ? `${row.reviewLocation.page}페이지 · ${row.reviewLocation.label}` : reportRevisionTargets[row.input.target];
        copy.append(reportRevisionElement('strong', `${title} · ${reportRevisionStatuses[row.status] || '상태 확인 필요'}`), reportRevisionElement('p', row.input.issue), reportRevisionElement('small', `기준 본문 ${row.baseContentRevision} · ${formatConsultingDate(row.createdAt)}`));
        if (s.context?.shared && reviewMemoCanQueue(row)) {
            const label = document.createElement('label'), choice = document.createElement('input');
            choice.type = 'checkbox'; choice.checked = selected.has(row.requestKey); choice.disabled = !consultingReportReviewSession();
            choice.addEventListener('change', () => {
                reportRevisionMessage('');
                if (!selectReportMemo(row, choice.checked)) choice.checked = false;
                touchConsultingReportReview();
                updateConsultingReportRevisionButtons();
            });
            label.append(choice,document.createTextNode(' 새 PDF에 반영')); copy.append(label);
        }
        const button = reportRevisionElement('button', s.context?.shared ? (row.outcome ? '수정 전후 비교' : '메모 보기') : '요청·변경 내용 보기', 'consulting-btn consulting-btn-secondary'); button.type = 'button'; button.addEventListener('click', () => openConsultingReportRevision(row.requestKey));
        item.append(copy, button); root.append(item);
    }
    if (!s.items.length) root.append(reportRevisionElement('li', '아직 등록한 수정 요청이 없습니다.'));
    reportRevisionNode('consultingReportRevisionMore').hidden = !s.cursor;
}
function reviewMemoCanQueue(row) {
    const file = currentConsultingReportRevisionFile();
    const record = consultingReportRevisionState.context?.record;
    return Boolean(file && ['draft','failed'].includes(row.status) && row.reviewFileId === currentMemoFileId(file)
        && row.baseContentRevision === record?.revision && row.baseContentDigest === record.contentDigest);
}
function selectedReviewMemoKeys() {
    const s = consultingReportRevisionState;
    return s.items.filter(row=>s.selectedMemos?.has(row.requestKey) && reviewMemoCanQueue(row)).map(row=>row.requestKey);
}
async function queueConsultingReportRevisionBatch() {
    const s = consultingReportRevisionState, keys = selectedReviewMemoKeys(), file = currentConsultingReportRevisionFile(), reviewSession = consultingReportReviewSession();
    if (reportRevisionNode('consultingReportRevisionBatch').disabled || !file || !reviewSession) return;
    const selected = s.items.filter(row => keys.includes(row.requestKey));
    if (!keys.length || s.dirty || !s.context?.canRequestRevision || consultingReportRevisionBusy) return;
    if (selected.some(row => row.status === 'failed' && s.items.some(other => other.jobId === row.jobId && other.status === 'failed' && !keys.includes(other.requestKey))))
        return reportRevisionMessage('실패한 요청에 묶인 메모를 모두 선택하세요.', 'error');
    if (keys.length > 8) return reportRevisionMessage('한 판에는 수정 메모를 최대 8건까지 선택할 수 있습니다.','error');
    consultingReportRevisionBusy = true; updateConsultingReportSourceButtons();
    try {
        await requestConsultingAdmin('admin_queue_report_revision_batch',{caseId:s.caseId,...file,requestKeys:keys,reviewSession});
        if (s !== consultingReportRevisionState) return;
        keys.forEach(key=>s.selectedMemos.delete(key));
        s.queuedKeys = keys;
        consultingReportRevisionBusy = false;
        reportRevisionMessage('선택한 메모를 반영해 수정본을 만들고 있습니다.');
        await refreshConsultingReportRevisions();
    } catch (error) { if (s === consultingReportRevisionState) reportRevisionMessage(error.message || '수정 메모를 적용하지 못했습니다.','error'); }
    finally { if (s === consultingReportRevisionState) { consultingReportRevisionBusy = false; updateConsultingReportSourceButtons(); } }
}
async function refreshConsultingReportRevisions(automatic = false, append = false) {
    const s = consultingReportRevisionState; if (!s.caseId || s.loading || consultingReportRevisionBusy) return;
    clearTimeout(s.timer); if (!automatic) s.polls = 0;
    const generation = s.generation, priorRevision = s.context?.record?.revision || 0; s.loading = true; updateConsultingReportRevisionButtons();
    try {
        let cursor = append ? s.cursor : null, result;
        const rows = new Map(append ? s.items.map(row => [row.requestKey, row]) : []);
        const wanted = new Set([...s.selectedMemos, ...(s.queuedKeys || []), ...(s.selected ? [s.selected] : [])]);
        const seen = new Set();
        do {
            seen.add(cursor);
            result = await requestConsultingAdmin('admin_get_report_revision_workspace', { caseId:s.caseId, ...(cursor ? { cursor } : {}) });
            if (s !== consultingReportRevisionState) return;
            if (result.caseId !== s.caseId || !Array.isArray(result.items)) throw new Error('수정 요청 목록을 확인해주세요.');
            for (const row of result.items) {
                rows.set(row.requestKey, row);
                wanted.delete(row.requestKey);
            }
            cursor = result.nextCursor;
        } while (!append && cursor && !seen.has(cursor) && wanted.size && rows.size <= s.items.length);
        if (consultingReportSource?.caseId === s.caseId) consultingReportSource.caseRevision = Math.max(consultingReportSource.caseRevision || 0, result.caseRevision || 0);
        s.items = [...rows.values()]; s.cursor = cursor; s.openCount = result.openCount; s.listFailed = false;
        const pending = s.items.some(row => ['pending','processing'].includes(row.status));
        if (s.context?.shared) {
            for (const key of s.selectedMemos) {
                const row = rows.get(key);
                if (!row || !reviewMemoCanQueue(row)) s.selectedMemos.delete(key);
            }
        }
        if (s.autoSelect) {
            const saved = rows.get(s.autoSelect);
            if (saved && reviewMemoCanQueue(saved)) selectReportMemo(saved, true);
            s.autoSelect = null;
        }
        if (s.queuedKeys && !pending) {
            const changed = s.items.some(row => s.queuedKeys.includes(row.requestKey) && row.resultContentRevision === result.currentContentRevision);
            if (changed && !s.dirty && !s.selected) s.allMemos = false;
            reportRevisionMessage(changed ? '본문이 수정됐습니다. 새 PDF에서 변경 내용을 확인하세요.' : '메모별 처리 결과를 확인하세요.');
            s.queuedKeys = null;
        }
        reportRevisionNode('consultingReportRevisionCount').textContent = '미처리 ' + result.openCount + '건 · 현재 본문 ' + (result.currentContentRevision || '준비 전');
        renderRevisionList();
        if (s.context?.shared) showLatestReportChange();
        if (result.currentContentRevision !== priorRevision && !consultingReportContentBusy && !reportAdmissionUnavailable(consultingReportSource?.reportFacts)) await refreshConsultingReportContent();
        if (pending && s.polls < 30) s.timer = setTimeout(() => { if (generation === consultingReportRevisionState.generation && !document.hidden && reportRevisionNode('consultingReportRevisionPanel').getClientRects().length) { s.polls++; refreshConsultingReportRevisions(true); } }, 10000);
        else if (pending) reportRevisionMessage('아직 처리 중입니다. 잠시 후 수정 요청 새로고침을 눌러주세요.');
    } catch (error) { if (generation === consultingReportRevisionState.generation) { s.listFailed = true; reportRevisionMessage(error.message || '수정 요청을 조회하지 못했습니다. 잠시 후 다시 확인해주세요.', 'error'); } }
    finally { if (generation === consultingReportRevisionState.generation) { s.loading = false; updateConsultingReportRevisionButtons(); } }
}
function moreConsultingReportRevisions() { return refreshConsultingReportRevisions(false, true); }
async function submitConsultingReportRevision() {
    const s = consultingReportRevisionState, form = reportRevisionForm();
    if (consultingReportRevisionBusy || consultingReportSourceDirty || !s.draft || !s.context?.canRequestRevision || isReportMemoStale(s)) return;
    const value = name => form.elements[name].value;
    if (!value('issue').trim() || !value('instruction').trim()) return reportRevisionMessage('발견한 문제와 원하는 수정 방향을 작성해주세요.', 'error');
    const shared = s.context.shared;
    const file = shared ? currentConsultingReportRevisionFile() : null;
    const sourceRefs = [...form.querySelectorAll('input:checked')].map(box => box.value);
    const kind = {survey_reflection:'survey', consultation_reflection:'consultation'}[value('category')];
    if (shared && kind && !s.context.record.content.evidence.some(source => source.kind === kind && sourceRefs.includes(source.id))) {
        reportRevisionNode('consultingReportMemoOptions').open = true;
        reportRevisionMessage(kind === 'survey' ? '조사서 근거를 선택하세요.' : '상담 근거를 선택하세요.', 'error');
        reportRevisionNode('consultingReportRevisionEvidence').scrollIntoView({block:'center'});
        return;
    }
    if (shared && (s.location?.page !== consultingReportPages.page || s.allMemos || s.selected)) return;
    if (shared && (!consultingReportReviewSession() || !file || !s.location)) return;
    const data = { caseId: s.caseId, ...s.draft, target: value('target'), paragraphIndex: value('paragraphIndex') === '' ? null : Number(value('paragraphIndex')), category: value('category'), scope: value('scope'), issue: value('issue'), instruction: value('instruction'), sourceRefs,
        ...(shared ? { reviewSession: consultingReportReviewSession(),...file } : {}) };
    const generation = s.generation; consultingReportRevisionBusy = true; updateConsultingReportSourceButtons(); reportRevisionMessage('수정 요청을 등록하고 있습니다.');
    try {
        const result = await requestConsultingAdmin('admin_request_report_revision', data);
        if (generation !== consultingReportRevisionState.generation) return;
        s.dirty = false; s.draft = null; s.location = null; form.reset();
        if (shared) {
            reportRevisionNode('consultingReportMemoOriginal').replaceChildren();
            showConsultingReportMemos(true);
        }
        rebaseConsultingReportRevision();
        if (result.request.status === 'draft') s.autoSelect = result.request.requestKey;
        reportRevisionMessage(result.request.status==='draft' ? '수정 메모를 저장했습니다. 적용할 메모를 모아 새 PDF를 생성하세요.' : ['requires_recalculation', 'requires_layout_review'].includes(result.request.status) ? '요청을 기록했습니다. 원자료나 서식을 검수해주세요.' : '수정 요청을 보관했습니다. 현재 본문은 유지하며 수정 결과를 기다립니다.', 'success');
        consultingReportRevisionBusy = false; await refreshConsultingReportRevisions();
        if (s !== consultingReportRevisionState) return;
        if (shared) await refreshConsultingReportContent(true);
        if (typeof consultingReportApprovalState !== 'undefined' && consultingReportApprovalState.caseId === s.caseId) await refreshConsultingReportApprovals();
    } catch (error) { if (generation === consultingReportRevisionState.generation) reportRevisionMessage((error.status === 409 ? '본문이나 요청 상태가 변경되었습니다. 입력은 보존했습니다. 최신 내용을 확인해주세요. ' : '') + (error.message || '요청을 등록하지 못했습니다. 같은 내용으로 다시 보내면 중복 등록하지 않습니다.'), 'error'); }
    finally { if (generation === consultingReportRevisionState.generation) { consultingReportRevisionBusy = false; updateConsultingReportSourceButtons(); } }
}
function revisionDiff(detail, comparison) {
    if (!comparison) return;
    const resultLabel = comparison.resultContentRevision ? '본문 ' + comparison.resultContentRevision : '본문 유지';
    const shared = consultingReportRevisionState.context?.shared;
    const title = '본문 ' + comparison.baseContentRevision + ' → ' + resultLabel;
    if (shared) {
        detail.append(reportRevisionElement('p', title + (comparison.numbersUnchanged ? ' · 후보·수치 유지' : ' · 수치 확인 필요'), 'consulting-caption'));
    } else {
        detail.append(reportRevisionElement('p', comparison.numbersUnchanged ? '계산된 후보·환산점수·예상컷·확률을 유지한 수정입니다.' : '수치 검수가 필요합니다.', 'consulting-report-source-notice'));
        detail.append(reportRevisionElement('p', '기준 ' + title));
    }
    for (const diff of comparison.diff) {
        const section = reportRevisionElement('section', undefined, 'consulting-report-revision-change');
        section.append(reportRevisionElement('h5', reportRevisionTargets[diff.target] + ' · 문단 ' + (diff.paragraphIndex + 1)));
        const grid = reportRevisionElement('div', undefined, 'consulting-report-revision-diff');
        for (const [side, label] of [['before','수정 전'],['after','수정 후']]) {
            const card = reportRevisionElement('div');
            card.dataset.side = side;
            const missing = side === 'before' ? '추가된 문단입니다.' : '삭제된 문단입니다.';
            card.append(reportRevisionElement('strong', label), reportRevisionElement('p', diff[side]?.text || missing));
            for (const id of diff[side]?.sourceRefs || []) {
                const source = comparison.evidence.find(e => e.id === id);
                if (!source) continue;
                const evidence = reportRevisionElement('details');
                evidence.append(reportRevisionElement('summary', reportContentEvidenceLabel(source)), reportRevisionElement('p', source.value));
                card.append(evidence);
            }
            grid.append(card);
        }
        section.append(grid); detail.append(section);
    }
    detail.append(reportRevisionElement('p', comparison.response.explanation));
    if (!comparison.diff.length) detail.append(reportRevisionElement('p', '본문 변경 없이 추가 검토 사항을 안내했습니다.'));
}
async function openConsultingReportRevision(requestKey, automatic = false) {
    const s = consultingReportRevisionState, generation = s.generation;
    const shared = s.context?.shared;
    if (shared) {
        const item = s.items.find(r => r.requestKey === requestKey);
        if (!item) return;
        if (automatic) s.allMemos = false;
        if (item.reviewLocation && (currentReviewChanges(consultingReportPages.artifact).includes(item) || reviewMemoCanQueue(item))
            && consultingReportPages.page !== item.reviewLocation.page) void selectConsultingReportPdfPage(item.reviewLocation.page, false, true);
        if (consultingReportPages.expanded && !automatic) toggleConsultingReportPageSize(false);
    }
    s.selected = requestKey;
    s.automaticDetail = automatic ? consultingReportPages.artifact?.artifactId : null;
    if (shared) { syncReportMemoView(); showLatestReportChange(); }
    const root = reportRevisionNode('consultingReportRevisionDetail'); root.hidden = false; root.replaceChildren(reportRevisionElement('p', '수정 요청과 변경 내용을 확인하고 있습니다.'));
    try {
        const data = await requestConsultingAdmin('admin_get_report_revision_detail', { caseId: s.caseId, requestKey });
        if (generation !== consultingReportRevisionState.generation || s.selected !== requestKey) return;
        if (data.caseId !== s.caseId || data.request?.requestKey !== requestKey) throw new Error('메모 연결을 다시 확인하세요.');
        const row = data.request; root.replaceChildren(reportRevisionElement('h4', `${reportRevisionTargets[row.input.target]} · ${reportRevisionStatuses[row.status] || '상태 확인 필요'}`), reportRevisionElement('p', `발견한 문제 · ${row.input.issue}`), reportRevisionElement('p', `수정 방향 · ${row.input.instruction}`));
        if (shared) {
            const back = reportRevisionElement('button', '목록으로', 'consulting-btn consulting-btn-secondary');
            back.type = 'button'; back.dataset.read = 'true';
            back.addEventListener('click', () => showConsultingReportMemos(true));
            root.prepend(back);
            if (row.reviewLocation) root.querySelector('h4').textContent = row.reviewLocation.page + '쪽 · ' + row.reviewLocation.label + ' · ' + (reportRevisionStatuses[row.status] || '상태 확인 필요');
            if (row.resultContentRevision && row.resultContentRevision !== s.context.record?.revision) root.append(reportRevisionElement('p', '이전 본문의 수정 기록입니다.'));
        }
        if (row.lastErrorCode) root.append(reportRevisionElement('p', row.lastErrorCode === 'AI_REVISION_BASE_CHANGED' ? '본문 또는 원자료가 변경됐습니다. 현재 본문을 확인하고 재적용해주세요.' : reportContentErrors[row.lastErrorCode] || '수정본 생성 검사를 마치지 못했습니다. 근거와 연결 상태를 확인한 뒤 현재 본문으로 다시 요청해주세요.', 'consulting-caption'));
        if (data.requiresReapply) root.append(reportRevisionElement('p', '다른 수정이 반영되어 기준 본문이 바뀌었습니다. 현재 본문에서 이 요청이 여전히 필요한지 확인해주세요.', 'consulting-report-source-notice'));
        revisionDiff(root, data.comparison);
        const open = !['resolved', 'withdrawn', 'superseded'].includes(row.status), active = ['pending', 'processing'].includes(row.status);
        if (data.canEdit && open && !active && s.context?.canRequestRevision) { const reapply = reportRevisionElement('button', '현재 본문으로 다시 요청', 'consulting-btn consulting-btn-secondary'); reapply.type = 'button'; reapply.addEventListener('click', () => reapplyReportRevision(row)); root.append(reapply); }
        if (data.canEdit && open && row.status !== 'processing') {
            const label = reportRevisionElement('label', '처리 사유'), reason = document.createElement('textarea'); reason.maxLength = 1000; reason.rows = 2; reason.setAttribute('aria-label', '수정 요청 처리 사유'); label.append(reason); root.append(label);
            const actions = reportRevisionElement('div', undefined, 'consulting-actions');
            const choices = [...(row.status === 'review_required' ? [['confirmed', '수정 결과 확인 완료']] : []), ...(row.status === 'requires_recalculation' ? [['source_reviewed', '원자료 재검수 후 처리 완료']] : []), ['withdrawn', '요청 철회']];
            for (const [action, text] of choices) { const button = reportRevisionElement('button', text, 'consulting-btn consulting-btn-secondary'); button.type = 'button'; button.addEventListener('click', () => closeConsultingReportRevision(row, action, reason.value)); actions.append(button); } root.append(actions);
        }
        if (row.resolution) root.append(reportRevisionElement('p', `처리 기록 · ${row.resolution.reason}`, 'consulting-caption'));
        updateConsultingReportRevisionButtons();
        if (!automatic) root.scrollIntoView({ block: 'start' });
    } catch (error) { if (generation === consultingReportRevisionState.generation && s.selected === requestKey) root.replaceChildren(reportRevisionElement('p', error.message || '요청을 조회하지 못했습니다.')); }
}
async function closeConsultingReportRevision(row, action, reason) {
    const s = consultingReportRevisionState; if (consultingReportRevisionBusy) return;
    if (s.context?.shared && !consultingReportReviewSession()) return;
    if (!reason.trim()) return reportRevisionMessage('처리 사유를 작성해주세요.', 'error');
    if (!confirm(action === 'withdrawn' ? '이 수정 요청을 철회하고 처리 사유를 남길까요?' : '현재 본문과 근거를 직접 확인했으며, 수정 요청의 처리를 완료할까요? 보고서 최종 승인은 별도입니다.')) return;
    const generation = s.generation; consultingReportRevisionBusy = true; updateConsultingReportSourceButtons();
    try {
        await requestConsultingAdmin('admin_resolve_report_revision', { caseId: s.caseId, requestKey: row.requestKey, action, reason, confirmed: true, expectedContentRevision: s.context?.record?.revision || 0, expectedContentDigest: s.context?.record?.contentDigest || null, ...(s.context?.shared ? { reviewSession: consultingReportReviewSession() } : {}) });
        if (generation !== consultingReportRevisionState.generation) return;
        consultingReportRevisionBusy = false; reportRevisionMessage('요청 처리 기록을 저장했습니다.', 'success'); await refreshConsultingReportRevisions();
        if (s !== consultingReportRevisionState) return;
        if (s.selected === row.requestKey) await openConsultingReportRevision(row.requestKey);
        if (s.context?.shared) await refreshConsultingReportContent(true);
        if (typeof consultingReportApprovalState !== 'undefined' && consultingReportApprovalState.caseId === s.caseId) await refreshConsultingReportApprovals();
    } catch (error) { if (generation === consultingReportRevisionState.generation) reportRevisionMessage(error.message || '처리 상태가 변경되었습니다. 최신 요청을 확인해주세요.', 'error'); }
    finally { if (generation === consultingReportRevisionState.generation) { consultingReportRevisionBusy = false; updateConsultingReportSourceButtons(); } }
}
