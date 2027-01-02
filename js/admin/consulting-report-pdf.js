let consultingReportPdfBusy = false;
let consultingReportCorrectionRequest = null;
let consultingReportPdf = { generation: 0, caseId: null, view: null, history: [], cursor: null, fresh: false, loading: false, polls: 0, timer: null, viewedTarget: null };
let consultingReportPages = { artifact: null, page: 1, request: 0, urls: new Map() };
const consultingReportPageTitles = ['전략 요약', '성적과 반영 유불리', '성적 기준 지원 범위', 'A안·B안 지원 조합', '두 안을 고르는 기준', '최종 권고'];
const reportPdfNode = id => document.getElementById(id);
const reportPdfMessage = (text, state = '') => consultingWorkspaceStatus('consultingReportPdfStatus', text, state);
function resetConsultingReportPdf() {
    clearTimeout(consultingReportPdf.timer);
    consultingReportPdf = { generation: consultingReportPdf.generation + 1, caseId: null, view: null, history: [], cursor: null, fresh: false, loading: false, polls: 0, timer: null, viewedTarget: null };
    consultingReportPdfBusy = false; consultingReportCorrectionRequest = null;
    resetConsultingReportPages();
    reportPdfNode('consultingReportCorrectionPanel')?.setAttribute('hidden', '');
    if (reportPdfNode('consultingReportCorrectionInput')) reportPdfNode('consultingReportCorrectionInput').value = '';
    if (reportPdfNode('consultingReportPdfConfirmed')) reportPdfNode('consultingReportPdfConfirmed').checked = false;
    if (reportPdfNode('consultingReportPdfWithdrawReason')) reportPdfNode('consultingReportPdfWithdrawReason').value = '';
    reportPdfNode('consultingReportPdfPanel')?.setAttribute('hidden', '');
    reportPdfNode('consultingReportPdfCurrent')?.replaceChildren(); reportPdfNode('consultingReportPdfHistory')?.replaceChildren(); reportPdfMessage('');
}
function pdfApprovalHint(approval, view, busy, dirty, historical) {
    if (!approval) return '';
    if (busy) return 'PDF 상태를 확인하고 있습니다. 잠시 기다려주세요.';
    if (!view.fresh) return '최신 승인 상태를 불러오지 못했습니다. ‘PDF 상태 확인’을 눌러주세요.';
    if (historical) return '이전 작성 자료를 보고 있습니다. 최신 자료를 선택해주세요.';
    if (consultingReportSourceDirty) return '상담과 전략의 변경 내용을 저장하거나 취소해주세요.';
    if (dirty) return '작성 중인 수정 메모를 저장하거나 취소해주세요.';
    if (approval.status === 'published') return '';
    if (!approval.ownRole) return '조회 전용 계정입니다. 이 보고서에 배정된 CEO·CTO·CMO 계정으로 승인해주세요.';
    if (approval.status === 'blocked') return approval.blockers?.[0]?.message || '최신 검수용 PDF가 준비되면 승인할 수 있습니다.';
    if (approval.roles?.some(role => role.own && role.status === 'approved'))
        return approval.pairConsent ? '' : '내 승인이 완료됐습니다. ‘PDF 상태 확인’에서 다른 담당자의 승인을 확인할 수 있습니다.';
    if (approval.externalPdf && !approval.roles?.some(role=>role.own && role.downloadedAt)) return '현재 PDF를 다운로드하면 확인란이 활성화됩니다. 파일을 검수한 뒤 체크해주세요.';
    if (!approval.canApprove) return '이 계정의 PDF 승인 권한을 확인해주세요.';
    if (!approval.target?.id) return '승인할 PDF가 없습니다. ‘PDF 상태 확인’을 눌러주세요.';
    if (!approval.externalPdf && view.viewedTarget !== approval.target.id) {
        const pages = consultingReportPages;
        if (pages.artifact?.artifactId === approval.target.artifactId && pages.artifact.pdfSha256 === approval.target.pdfSha256) {
            const missing = [1,2,3,4,5,6].filter(n => !pages.urls.has(n));
            if (missing.length) return '확인하지 않은 페이지가 있습니다. ' + missing.join('·') + '쪽을 보거나 아래에서 최신 PDF를 열어주세요.';
        }
        return '최신 PDF를 미리보기로 열면 확인란이 활성화됩니다. 다운로드만으로는 승인할 수 없습니다.';
    }
    return '';
}
function updateConsultingReportPdfButtons() {
    const s = consultingReportPdf;
    if (!reportPdfNode('consultingReportPdfQueue')) return;
    const busy = consultingReportPdfBusy || s.loading || consultingReportSourceBusy || consultingReportFactsBusy || consultingReportContentBusy || consultingReportRevisionBusy || consultingReportApprovalBusy;
    const blocked = busy || consultingReportSourceDirty;
    const dirty = typeof consultingReportRevisionState !== 'undefined' && consultingReportRevisionState.dirty;
    const shared = consultingReportContent?.shared === true;
    const editable = !shared || Boolean(consultingReportReviewSession());
    reportPdfNode('consultingReportPdfQueue').disabled = blocked || dirty || !s.fresh || !editable || s.view?.canQueue !== true || Boolean(reportPdfNode('consultingReportSummaryVersion')?.value);
    reportPdfNode('consultingReportPdfRefresh').disabled = blocked || !s.caseId;
    reportPdfNode('consultingReportPdfMore').disabled = blocked;
    for (const button of reportPdfNode('consultingReportPdfPanel').querySelectorAll('[data-pdf-artifact]')) button.disabled = blocked || !s.fresh;
    const a = s.view?.approval, historical = Boolean(reportPdfNode('consultingReportSummaryVersion')?.value);
    const current = !blocked && !dirty && s.fresh && !historical;
    const writable = editable && current;
    for (const button of reportPdfNode('consultingReportPdfDelivery').querySelectorAll('[data-resend-notice]')) {
        button.disabled = !current || a?.status !== 'published' || !a.target?.id;
    }
    if (reportPdfNode('consultingReportPdfApprove')) {
        const confirmed = reportPdfNode('consultingReportPdfConfirmed');
        const hint = reportPdfNode('consultingReportPdfViewHint');
        const preview = reportPdfNode('consultingReportPdfOpenForApproval');
        confirmed.disabled = !current || !a?.canApprove || !a.target?.id || (!a.externalPdf && s.viewedTarget !== a.target.id);
        reportPdfNode('consultingReportPdfApprove').disabled = confirmed.disabled || !confirmed.checked;
        reportPdfNode('consultingReportPdfPairToggle').disabled = !current || !a?.pairConsent?.canChange;
        const reason = pdfApprovalHint(a, s, busy, dirty, historical);
        if (hint.textContent !== reason) hint.textContent = reason;
        hint.hidden = !reason;
        preview.hidden = a?.externalPdf || !a?.canApprove || !a.target?.id || s.viewedTarget === a.target.id || s.view.current?.artifactId !== a.target.artifactId;
        preview.disabled = !current;
        const protectedHint = reportPdfNode('consultingReportPdfProtectedHint');
        protectedHint.hidden = !shared || editable || !(a?.canPublish || a?.canWithdraw);
        protectedHint.textContent = a?.autoPublish ? '승인 철회는 본문 수정 권한을 가진 담당자만 할 수 있습니다.' : '승인 철회와 학생 전송은 검수를 시작한 담당자만 할 수 있습니다.';
        reportPdfNode('consultingReportPdfPublish').disabled = !writable || !a?.canPublish || a.autoPublish === true;
        reportPdfNode('consultingReportPdfWithdraw').disabled = !writable || !a?.canWithdraw || !reportPdfNode('consultingReportPdfWithdrawReason').value.trim();
        reportPdfNode('consultingReportPdfWithdrawReason').disabled = !writable || !a?.canWithdraw;
    }
    const correction = s.view?.correction;
    if (reportPdfNode('consultingReportCorrectionStart')) { reportPdfNode('consultingReportCorrectionStart').disabled = !writableCorrection() || !correction?.canStart || reportPdfNode('consultingReportCorrectionInput').value.trim().length < 10; reportPdfNode('consultingReportCorrectionInput').disabled = !writableCorrection() || !correction?.canStart; reportPdfNode('consultingReportCorrectionCategory').disabled = !writableCorrection() || !correction?.canStart; }
    reportPdfNode('consultingReportPdfPanel').setAttribute('aria-busy', String(consultingReportPdfBusy || s.loading));
}
function resetConsultingReportPages(page = 1) {
    for (const url of consultingReportPages.urls.values()) URL.revokeObjectURL(url);
    const frame = reportPdfNode('consultingReportPageFrame');
    frame?.removeAttribute('src');
    if (frame) frame.hidden = true;
    consultingReportPages = { artifact: null, page, request: 0, urls: new Map() };
    toggleConsultingReportPageSize(false);
    reportPdfNode('consultingReportPageExpand').hidden = true;
    consultingWorkspaceStatus('consultingReportPageStatus', '');
    reportPdfNode('consultingReportPageReview')?.setAttribute('hidden', '');
}
function toggleConsultingReportPageSize(expand = !consultingReportPages.expanded) {
    const button = reportPdfNode('consultingReportPageExpand');
    if (!button) return;
    consultingReportPages.expanded = expand;
    button.setAttribute('aria-pressed', String(expand));
    button.textContent = expand ? '원래 크기' : '크게 보기';
    reportPdfNode('consultingReportPageLayout').toggleAttribute('data-expanded', expand);
    reportPdfNode('consultingReportPageComments').hidden = expand;
}
function focusConsultingReportPageSection(feedback) {
    if (feedback && consultingReportPages.expanded) toggleConsultingReportPageSize(false);
    const target = reportPdfNode(feedback ? 'consultingReportPageComments' : 'consultingReportPageSelect');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
}
function currentConsultingReportRevisionFile() {
    const view = consultingReportPdf.view;
    const record = consultingReportContent?.record;
    if (!record) return null;
    if (view?.current) return view.current.contentRevision === record.revision
        && (!view.current.contentDigest || view.current.contentDigest === record.contentDigest) ? { artifactId:view.current.artifactId } : null;
    return view?.draftRequestId ? { artifactId:null, draftRequestId:view.draftRequestId } : null;
}
function isStudentReportPdf(view, artifact = view?.current) {
    const a = view?.approval;
    return Boolean(artifact?.artifactId && a?.status === 'published' && !view.correction?.active
        && artifact.artifactId === (a.published?.artifactId || a.target?.artifactId)
        && (!a.target || (a.target.artifactId === artifact.artifactId && a.target.pdfSha256 === artifact.pdfSha256)));
}
function consultingReportTitles(artifact) {
    const record = consultingReportContent?.record;
    if (artifact && (!record || artifact.contentRevision !== record.revision || artifact.contentDigest && artifact.contentDigest !== record.contentDigest)) {
        if (isStudentReportPdf(consultingReportPdf.view, artifact))
            return consultingReportPageTitles.map(() => '학생 공개본');
        return consultingReportPageTitles.map((_, i) => '이전 생성본 ' + (i + 1) + '쪽');
    }
    return record?.content?.strategyVersion === 1 ? record.content.pages.map(page => page.title) : consultingReportPageTitles;
}
function refreshConsultingReportPageItems() {
    const root = reportPdfNode('consultingReportPageItems'), state = consultingReportPages;
    if (!root) return;
    root.replaceChildren();
    if (isStudentReportPdf(consultingReportPdf.view, state.artifact)) {
        root.append(reportFactElement('p', '학생이 보는 PDF입니다. 수정이 필요하면 아래 ‘공개 후 보고서 정정’에서 시작하세요.', 'consulting-caption'));
        return;
    }
    const record = consultingReportContent?.record, content = record?.content;
    const draft = Boolean(consultingReportPdf.view?.draftRequestId), file = currentConsultingReportRevisionFile();
    if (!content || !draft && (!state.artifact || state.artifact.contentRevision !== record.revision || state.artifact.contentDigest && state.artifact.contentDigest !== record.contentDigest)) {
        if (state.artifact) root.append(reportFactElement('p','이전 PDF는 열람 전용입니다. 새 검수판이 준비되면 해당 페이지에서 수정할 수 있습니다.','consulting-caption'));
        return;
    }
    const allowEdit = consultingReportContent.canRequestRevision && Boolean(consultingReportReviewSession() && file);
    root.append(reportFactElement('h5', consultingReportTitles(state.artifact)[state.page - 1]));
    if (content.strategyVersion === 1) {
        const page = content.pages[state.page - 1];
        const hint = draft ? 'PDF를 만들지 못했습니다. 아래 내용을 확인하고 상담과 전략 또는 지원 후보에서 문구와 분량을 조정해 주세요.'
            : '내용을 바꾸려면 상담과 전략 또는 지원 후보에서 수정하고 검수판을 다시 만들어 주세요.';
        root.append(reportFactElement('p',hint,'consulting-caption'));
        for (const row of page.paragraphs) {
            const card = reportFactElement('article', undefined, 'consulting-report-page-item');
            card.append(reportFactElement('strong', row.label),reportFactElement('p',row.text));
            root.append(card);
        }
        return;
    }
    if (draft) root.append(reportFactElement('p','출력에 실패한 최신 본문입니다. 수정 메모를 남겨 새 PDF를 만들 수 있습니다.','consulting-caption'));
    for (const {target, index, name, row} of reportPageEntries(content, state.page)) {
        const card = reportFactElement('article', undefined, 'consulting-report-page-item');
        const edit = reportFactElement('button', '수정 요청', 'consulting-btn consulting-btn-secondary');
        edit.type = 'button'; edit.disabled = !allowEdit;
        edit.setAttribute('aria-label', name + ' 수정 요청');
        edit.addEventListener('click', () => beginConsultingReportRevision(target, index, {page:state.page, file, name}));
        const original = reportFactElement('details');
        const summary = reportFactElement('summary');
        summary.append(reportFactElement('span', row.text), reportFactElement('small', '원문 보기'), reportFactElement('small', '접기'));
        original.append(summary);
        card.append(reportFactElement('strong', name), original, edit);
        root.append(card);
    }
}
function reportPageEntries(content, pageNumber) {
    if (content.strategyVersion === 1) return [];
    const entries = [];
    const roles = { recommendation:'권고 근거', priority:'우선 조건', strength:'성적의 강점', constraint:'제약', implication:'반영 효과', interpretation:'지원 범위 해석', rationale:'선택 이유', change_reason:'B안 선택 이유', benefit:'얻는 점', tradeoff:'감수할 점', switch_condition:'선택을 바꿀 조건', alternative:'조건부 대안', check:'추가 확인' };
    const page = content.pages[pageNumber - 1];
    const add = (target, rows, describe, include = () => true) => rows.forEach((row, index) => {
        if (!include(row)) return;
        entries.push({ target, index, name: describe(row) || page.title, row });
    });
    const planA = content.pages[3], planB = content.pages[4];
    const label = (plan, row, candidates) => {
        const fact = candidates.find(candidate => row.factRefs?.includes(candidate.reference));
        return fact ? `${plan} ${reportFactGroups[fact.admissionGroup] || ''} ${fact.universityName} · ${fact.admissionUnitName}` : roles[row.role] || page.title;
    };
    if (pageNumber === 4) {
        add('planA',planA.paragraphs,row=>label('A안',row,planA.candidates));
        add('planB',planB.paragraphs,row=>label('B안',row,planB.candidates),row=>row.role==='change_reason');
    } else {
        add(page.key,page.paragraphs,row=>pageNumber===5 ? `${label('B안',row,planB.candidates)} · ${roles[row.role] || page.title}` : roles[row.role], row => pageNumber!==5 || row.role!=='change_reason');
    }
    if (pageNumber === 6) {
        add('planC',page.planC.paragraphs,row=>label('플랜 C',row,page.planC.candidates));
        add('unresolvedItems',content.unresolvedItems,()=>'내부 확인 사항');
    }
    return entries;
}
function showConsultingReportPageStatus(artifact, page) {
    if (isStudentReportPdf(consultingReportPdf.view, artifact)) {
        consultingWorkspaceStatus('consultingReportPageStatus', `학생 공개본 · ${page}/${artifact.pageCount}페이지`);
        return;
    }
    consultingWorkspaceStatus('consultingReportPageStatus', `${artifact.current ? '현재 검수판' : '이전 생성본'} · 본문 ${artifact.contentRevision} · ${page}/6페이지`);
}
async function selectConsultingReportPdfPage(value, relative = false, automatic = false) {
    const s = consultingReportPages, artifact = s.artifact, caseId = consultingReportPdf.caseId;
    if (!caseId || !artifact && !consultingReportPdf.view?.draftRequestId) return;
    const page = relative ? s.page + value : value;
    if (!Number.isInteger(page) || page < 1 || page > 6) return;
    if (!automatic) {
        s.navigated = true;
        if (s.page !== page) showConsultingReportMemos(false);
    }
    if (s.pendingPage === page) return;
    const request = ++s.request;
    s.page = page;
    updateConsultingReportRevisionButtons();
    const frame = reportPdfNode('consultingReportPageFrame');
    reportPdfNode('consultingReportPageSelect').value = String(page);
    reportPdfNode('consultingReportPagePrevious').disabled = page === 1;
    reportPdfNode('consultingReportPageNext').disabled = page === 6;
    frame.hidden = true;
    reportPdfNode('consultingReportPageExpand').hidden = true;
    refreshConsultingReportPageItems();
    touchConsultingReportReview();
    if (!artifact) { consultingWorkspaceStatus('consultingReportPageStatus','이 판의 PDF 출력에 실패했습니다.'); return; }
    s.pendingPage = page;
    consultingWorkspaceStatus('consultingReportPageStatus', `${page}페이지를 열고 있습니다.`);
    try {
        let url = s.urls.get(page);
        if (!url) {
            const data = await requestConsultingAdmin('admin_preview_report_pdf_page',{ caseId, artifactId:artifact.artifactId,page });
            if (s !== consultingReportPages || request !== s.request || consultingReportSource?.caseId !== caseId) return;
            if (data.caseId !== caseId || data.artifactId !== artifact.artifactId || data.pdfSha256 !== artifact.pdfSha256 || data.page !== page || typeof data.pdf !== 'string' || !data.pdf.startsWith('JVBERi0') || data.pdf.length > 2796204) throw new Error('검수 PDF 페이지를 확인하지 못했습니다.');
            const bytes = Uint8Array.from(atob(data.pdf), character => character.charCodeAt(0));
            url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
            s.urls.set(page,url);
        }
        frame.title = `${page}페이지 · ${consultingReportTitles(artifact)[page - 1]}`;
        frame.src = url + '#toolbar=0&view=Fit';
        frame.hidden = false;
        reportPdfNode('consultingReportPageExpand').hidden = false;
        showConsultingReportPageStatus(s.artifact, page);
        const approval = consultingReportPdf.view?.approval?.target;
        if (s.urls.size === 6 && approval?.artifactId === artifact.artifactId && approval.pdfSha256 === artifact.pdfSha256) consultingReportPdf.viewedTarget = approval.id;
        updateConsultingReportPdfButtons();
    } catch (error) {
        if (s === consultingReportPages && request === s.request) {
            toggleConsultingReportPageSize(false);
            const fallback = (artifact.current ? '검수 PDF' : '이전 PDF') + ' 페이지를 열지 못했습니다. PDF 상태 확인 후 다시 시도해주세요.';
            consultingWorkspaceStatus('consultingReportPageStatus', error.code === 'INTERNAL_SERVER_ERROR' || error.status >= 500 ? fallback : error.message || fallback, 'error');
        }
    } finally { if (s === consultingReportPages && request === s.request) s.pendingPage = null; }
}
function renderConsultingReportPages(view) {
    const panel = reportPdfNode('consultingReportPageReview'); if (!panel) return;
    if (consultingReportContent?.externalPdf || (view.current || view.lastArtifact)?.templateVersion === 'external-pdf-1.0.0') {
        if (consultingReportPages.artifact) resetConsultingReportPages();
        panel.hidden = true;
        return;
    }
    const artifact = consultingReportContent?.shared && !view.draftRequestId ? view.current || view.lastArtifact : null;
    if (!artifact && consultingReportPages.artifact) resetConsultingReportPages();
    panel.hidden = !artifact && !(consultingReportContent?.shared && consultingReportContent.record);
    const select = reportPdfNode('consultingReportPageSelect');
    consultingReportTitles(artifact).forEach((title, index) => {
        const text = String(index + 1) + '. ' + title;
        if (!select.options[index]) select.add(new Option(text,String(index + 1)));
        else if (select.options[index].text !== text) select.options[index].text = text;
    });
    select.disabled = !artifact && !view.draftRequestId;
    if (!artifact) {
        select.value = String(consultingReportPages.page);
        if (view.draftRequestId) consultingWorkspaceStatus('consultingReportPageStatus', '출력 실패 · 본문 검토');
        reportPdfNode('consultingReportPagePrevious').disabled = !view.draftRequestId || consultingReportPages.page === 1;
        reportPdfNode('consultingReportPageNext').disabled = !view.draftRequestId || consultingReportPages.page === 6;
        refreshConsultingReportPageItems();
        return;
    }
    const previous = consultingReportPages.artifact;
    if (previous?.artifactId !== artifact.artifactId || previous.pdfSha256 !== artifact.pdfSha256) {
        const initialPage = consultingReportRevisionState.location ? consultingReportPages.page
            : currentReviewChanges(artifact)[0]?.reviewLocation.page || consultingReportPages.page;
        resetConsultingReportPages(initialPage);
        consultingReportPages.artifact = artifact;
        panel.hidden = false;
        if (consultingReportStage === 'review') void selectConsultingReportPdfPage(initialPage, false, true);
    } else {
        consultingReportPages.artifact = artifact;
        if (consultingReportPages.urls.has(consultingReportPages.page)) showConsultingReportPageStatus(artifact, consultingReportPages.page);
        refreshConsultingReportPageItems();
    }
}
function reportPdfCurrentLabel(artifactId) {
    const approval = consultingReportPdf.view?.approval;
    if (!consultingReportContent?.shared && !approval) return '현재 승인본';
    if (approval?.target?.artifactId !== artifactId) return '현재 검수판';
    return approval.status === 'published' ? '학생 전송본' : approval.status === 'approved' ? '현재 승인본' : '현재 검수판';
}
function reportPdfArtifactCard(row) {
    const card = reportFactElement('article', undefined, 'consulting-report-pdf-file');
    card.append(reportFactElement('h5', `본문 ${row.contentRevision} · ${row.pageCount}페이지 · ${row.current ? reportPdfCurrentLabel(row.artifactId) : '이전 생성본'}`),
        reportFactElement('p', `${formatConsultingDate(row.createdAt)} · ${(row.bytes / 1024).toFixed(0)} KB · 서식 ${row.templateVersion}`, 'consulting-caption'),
        reportFactElement('p', `파일 확인값 ${row.pdfSha256}`, 'consulting-report-pdf-digest'));
    const actions = reportFactElement('div', undefined, 'consulting-actions');
    for (const [inline, text] of [[true, 'PDF 미리보기'], [false, 'PDF 다운로드']]) {
        const button = reportFactElement('button', text, 'consulting-btn consulting-btn-secondary'); button.type = 'button'; button.dataset.pdfArtifact = row.artifactId;
        button.addEventListener('click', () => openConsultingReportPdf(row.artifactId, inline)); actions.append(button);
    }
    card.append(actions); return card;
}
function renderConsultingReportPdf(view, append = false) {
    const s = consultingReportPdf; clearTimeout(s.timer); s.timer = null;
    if (s.view?.approval?.target?.id !== view.approval?.target?.id || s.view?.approval?.autoPublish !== view.approval?.autoPublish) { s.viewedTarget = null; if (reportPdfNode('consultingReportPdfConfirmed')) reportPdfNode('consultingReportPdfConfirmed').checked = false; }
    s.view = view;
    s.history = append ? [...s.history, ...(view.history || [])].filter((r, i, rows) => rows.findIndex(x => x.artifactId === r.artifactId) === i) : view.history || [];
    s.cursor = view.nextCursor || null;
    const labels = { content_approval_required: 'CEO·CTO·CMO가 같은 최신 본문을 모두 승인하면 PDF 제작이 시작됩니다.', not_queued: '본문 승인 상태를 먼저 확인해주세요.', awaiting_renderer: '기존에 승인한 본문입니다. 아래에서 PDF 제작을 한 번 요청해주세요.', pending: 'PDF 제작 대기 중입니다. 상태를 자동으로 확인하고 있습니다.', processing: '승인한 본문을 6페이지 PDF로 만들고 있습니다.', ready: '승인된 본문으로 6페이지 PDF를 만들었습니다. 아래에서 실제 파일을 확인해주세요.', failed: 'PDF 제작을 완료하지 못했습니다.', stale: '자료 또는 승인이 변경되어 이 제작 작업을 중지했습니다. 최신 본문을 다시 확인해주세요.', cancelled: '이전 본문의 제작이 취소됐습니다.' };
    const shared = consultingReportContent?.shared === true;
    const published = isStudentReportPdf(view);
    const sharedLabels = { pending:'검수용 PDF 제작을 기다리고 있습니다.', processing:'검수용 PDF를 만들고 있습니다.', ready:'검수용 PDF가 준비됐습니다.', failed:'검수용 PDF 생성에 실패했습니다.', stale:'작성 기준이 바뀌어 작업을 중지했습니다.' };
    const contentFailed = shared && !consultingReportContent.record && consultingReportContent.status === 'failed' && view.status === 'failed';
    const waitingForBody = shared && !consultingReportContent.record && !view.current
        && ['failed','pending','processing'].includes(consultingReportContent.status)
        && (consultingReportContent.job?.sectionProgress || consultingReportContent.job?.lastErrorCode === 'AI_PROVIDER_OUTPUT_LIMIT');
    const errorCode = contentFailed ? consultingReportContent.job?.lastErrorCode : view.job?.lastErrorCode;
    let message = (shared && sharedLabels[view.status]) || labels[view.status] || 'PDF 제작 상태를 확인해주세요.';
    reportPdfNode('consultingReportPdfTitle').textContent = published ? '학생 공개 PDF' : shared ? '공통 검수 PDF' : '승인 본문 · 6페이지 PDF';
    reportPdfNode('consultingReportPdfSummary').hidden = shared;
    if (consultingReportContent?.externalPdf && view.current) message = '외부 PDF · ' + view.current.pageCount + '페이지 · 원본을 내려받아 검수하세요.';
    if (contentFailed && reportRenderStopped(consultingReportContent)) message = reportFailureText(consultingReportContent);
    else if (contentFailed) message = `본문 생성에 실패했습니다. ${reportFailureText(consultingReportContent)}`;
    if (errorCode === 'PDF_LAYOUT_OVERFLOW' && !contentFailed) message += ` ${view.job.errorPages.join(', ')}페이지의 내용이 서식 범위를 넘었습니다. ${shared ? '해당 페이지의 본문을 다듬은 뒤 새 PDF를 생성해주세요.' : '본문 길이를 정리하고 세 명의 승인을 다시 받아주세요.'}`;
    else if (errorCode) message += ` 확인 코드 ${errorCode}`;
    if (published) {
        const version = view.approval.published?.version || view.correction?.latest?.version;
        reportPdfMessage(`학생 공개본${version ? ' ' + version + '판' : ''} · ${view.current.pageCount}페이지 · 읽기 전용`, 'success');
    }
    else if (view.status === 'stale' && reportAdmissionUnavailable(consultingReportSource?.reportFacts)) reportPdfMessage('입시자료 확인 전까지 PDF 검수를 보류합니다.');
    else if (waitingForBody && reportRenderStopped(consultingReportContent)) reportPdfMessage('본문 검사는 끝났습니다. 위에서 PDF 준비가 중단된 이유와 다음 단계를 확인하세요.');
    else if (waitingForBody) reportPdfMessage('본문을 모두 작성하고 검사를 통과하면 검수용 PDF를 만듭니다.');
    else reportPdfMessage(message, ['failed', 'stale'].includes(view.status) ? 'error' : view.status === 'ready' ? 'success' : '');
    const root = reportPdfNode('consultingReportPdfCurrent'); root.replaceChildren();
    if (view.current) root.append(reportPdfArtifactCard(view.current));
    else if (view.lastArtifact) { root.append(reportFactElement('p', '이 파일은 이전 생성본입니다. 현재 본문·승인 상태와 다를 수 있습니다.', 'consulting-report-source-notice'), reportPdfArtifactCard({ ...view.lastArtifact, current: false })); }
    const history = reportPdfNode('consultingReportPdfHistory'); history.replaceChildren();
    for (const row of s.history) { const li = reportFactElement('li'); li.append(reportPdfArtifactCard(row)); history.append(li); }
    if (!s.history.length) history.append(reportFactElement('li', '아직 저장된 PDF가 없습니다.'));
    reportPdfNode('consultingReportPdfMore').hidden = !s.cursor;
    reportPdfNode('consultingReportPdfQueue').hidden = !view.canQueue;
    reportPdfNode('consultingReportPdfQueue').textContent = shared ? '기존 본문으로 PDF 출력 재시도' : view.status === 'awaiting_renderer' ? '승인 본문으로 PDF 제작 요청' : 'PDF 제작 다시 요청';
    renderConsultingReportPdfApproval(waitingForBody ? null : view.approval); renderConsultingReportCorrection(view.correction); renderConsultingReportPages(view);
    if (shared && !consultingReportContent.externalPdf && typeof renderRevisionList === 'function') {
        renderRevisionList();
        updateConsultingReportRevisionButtons();
        showLatestReportChange();
    }
    updateConsultingReportPdfButtons();
    if ((!shared && ['pending', 'processing'].includes(view.status) || view.approval?.status === 'published' && view.approval.notifications?.some(n => ['pending', 'processing'].includes(n.status))) && s.polls < 30 && !document.hidden) {
        const generation = s.generation; s.timer = setTimeout(() => { if (generation === consultingReportPdf.generation && !document.hidden) { s.polls++; refreshConsultingReportPdf(false, true); } }, 10000);
    }
}
function bindConsultingReportPdf(context) {
    if (!reportPdfNode('consultingReportPdfPanel')) return;
    if (!context?.pdf || !consultingReportSource?.caseId) { resetConsultingReportPdf(); return; }
    if (consultingReportPdf.caseId !== consultingReportSource.caseId) resetConsultingReportPdf();
    const s = consultingReportPdf; s.caseId = consultingReportSource.caseId; s.fresh = true;
    reportPdfNode('consultingReportPdfPanel').hidden = false; renderConsultingReportPdf(context.pdf);
}
async function refreshConsultingReportPdf(append = false, automatic = false) {
    const s = consultingReportPdf; if (!s.caseId || s.loading || consultingReportPdfBusy) return;
    if (consultingReportContent?.shared && !append) {
        await refreshConsultingReportContent(automatic);
        if (s === consultingReportPdf && !automatic && consultingReportPages.artifact && !consultingReportPages.urls.has(consultingReportPages.page)) {
            void selectConsultingReportPdfPage(consultingReportPages.page, false, true);
        }
        return;
    }
    clearTimeout(s.timer); s.timer = null; if (!automatic) s.polls = 0;
    const generation = s.generation, caseId = s.caseId; s.loading = true; updateConsultingReportPdfButtons();
    try {
        const data = await requestConsultingAdmin('admin_get_report_pdf_workspace', { caseId, ...(append && s.cursor ? { cursor: s.cursor } : {}) });
        if (generation !== consultingReportPdf.generation || consultingReportSource?.caseId !== caseId) return;
        if (data.caseId !== caseId || !Array.isArray(data.history) || typeof data.status !== 'string') throw new Error('PDF 상태 응답을 확인하지 못했습니다.');
        s.fresh = true; consultingReportSource.caseRevision = Math.max(consultingReportSource.caseRevision || 0, data.caseRevision || 0); renderConsultingReportPdf(data, append);
        if (!automatic && !append && consultingReportPages.artifact && !consultingReportPages.urls.has(consultingReportPages.page)) void selectConsultingReportPdfPage(consultingReportPages.page, false, true);
    } catch (error) {
        if (generation !== consultingReportPdf.generation) return;
        s.fresh = false; reportPdfMessage(error.message || 'PDF 상태를 확인하지 못했습니다. 상태 확인을 눌러 다시 확인해주세요.', 'error');
    } finally { if (generation === consultingReportPdf.generation) { s.loading = false; updateConsultingReportPdfButtons(); } }
}
async function queueConsultingReportPdf() {
    const s = consultingReportPdf; updateConsultingReportPdfButtons(); if (reportPdfNode('consultingReportPdfQueue').disabled || !s.view?.targetId) return;
    if (isReportProductionFromDev(consultingReportSource) && !confirm('운영 접수(PROD)입니다. 운영 환경에서 PDF 제작을 다시 요청할까요?')) return;
    const generation = s.generation, caseId = s.caseId; consultingReportPdfBusy = true; updateConsultingReportSourceButtons();
    try {
        const data = await requestConsultingAdmin('admin_queue_report_pdf', { caseId, targetId: s.view.targetId, confirmed: true, ...(consultingReportContent?.shared ? { reviewSession: consultingReportReviewSession() } : {}) });
        if (generation !== consultingReportPdf.generation || consultingReportSource?.caseId !== caseId) return;
        if (data.caseId !== caseId || !Array.isArray(data.history)) throw new Error('제작 요청 결과를 확인하지 못했습니다.');
        s.fresh = true; s.polls = 0; renderConsultingReportPdf(data);
    } catch (error) { if (generation === consultingReportPdf.generation) { s.fresh = false; reportPdfMessage(error.message || '제작을 요청하지 못했습니다.', 'error'); } }
    finally { if (generation === consultingReportPdf.generation) { consultingReportPdfBusy = false; updateConsultingReportSourceButtons(); } }
}
function checkedReportPdfUrl(value) {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !/^[a-z0-9][a-z0-9.-]+\.s3\.ap-northeast-2\.amazonaws\.com$/.test(url.hostname) || !/^\/generated_reports\/[^/]+\/(DEV|PROD)-ARTIFACT_[a-f0-9-]{36}\.pdf$/.test(url.pathname)) throw new Error('PDF 파일 주소를 확인하지 못했습니다.');
    return url;
}
async function openConsultingReportPdf(artifactId, inline) {
    const s = consultingReportPdf; updateConsultingReportPdfButtons();
    const button = [...reportPdfNode('consultingReportPdfPanel').querySelectorAll('[data-pdf-artifact]')].find(b => b.dataset.pdfArtifact === artifactId);
    if (!button || button.disabled || !s.caseId) return;
    const approval = s.view?.approval;
    const record = !inline && approval?.externalPdf && approval.ownRole && approval.status !== 'published' && approval.target?.artifactId === artifactId;
    const generation = s.generation, caseId = s.caseId, tab = record ? null : window.open('about:blank', '_blank'); if (tab) tab.opener = null;
    consultingReportPdfBusy = true; updateConsultingReportSourceButtons();
    try {
        const data = await requestConsultingAdmin('admin_preview_report_pdf', { caseId, artifactId, inline });
        if (generation !== consultingReportPdf.generation || consultingReportSource?.caseId !== caseId) { tab?.close(); return; }
        const url = checkedReportPdfUrl(data.url);
        if (data.caseId !== caseId || data.artifactId !== artifactId) throw new Error('PDF 파일 주소를 확인하지 못했습니다.');
        if (record) {
            if (!data.current || data.pdfSha256 !== approval.target.pdfSha256) throw new Error('검수용 PDF가 변경되었습니다. 상태를 다시 확인해주세요.');
            const response = await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
            if (!response.ok) throw new Error('PDF를 다운로드하지 못했습니다. 다시 시도해주세요.');
            const bytes = await response.arrayBuffer();
            if (bytes.byteLength !== s.view?.current?.bytes || await reportPdfHash(bytes) !== data.pdfSha256) throw new Error('파일 확인값이 일치하지 않습니다. PDF 상태를 확인해주세요.');
            const blob = new Blob([bytes],{type:'application/pdf'});
            const proof = await reportPdfHash(await new Blob([artifactId+'|'+approval.ownRole+'|',blob]).arrayBuffer());
            if (generation !== consultingReportPdf.generation || approval.target.id !== s.view?.approval?.target?.id) return;
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = 'studycrack-report-v'+s.view.current.contentRevision+'.pdf';
            document.body.append(link); link.click(); link.remove();
            setTimeout(()=>URL.revokeObjectURL(link.href),60000);
            const saved = await requestConsultingAdmin('admin_record_report_pdf_download',{caseId,targetId:approval.target.id,proof});
            if (generation !== consultingReportPdf.generation || saved.targetId !== s.view?.approval?.target?.id) return;
            consultingReportPdfBusy = false;
            await refreshConsultingReportPdf();
            return;
        }
        if (inline && !approval?.externalPdf && data.current && s.view?.approval?.target?.artifactId === artifactId && s.view.approval.target.pdfSha256 === data.pdfSha256) s.viewedTarget = s.view.approval.target.id;
        if (tab) tab.location.replace(url.href);
        else { const link = reportFactElement('a', '여기를 눌러 PDF 열기', 'consulting-btn consulting-btn-secondary'); link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer'; reportPdfNode('consultingReportPdfCurrent').append(link); }
        const label = reportPdfCurrentLabel(artifactId);
        reportPdfMessage(!data.current ? '이전 생성본을 열었습니다. 최신 파일과 다를 수 있습니다.'
            : label === '학생 전송본' ? '학생에게 전송한 PDF를 열었습니다.'
            : label + ' PDF를 열었습니다. 아직 학생에게 전송되지 않았습니다.', 'success');
    } catch (error) { tab?.close(); if (generation === consultingReportPdf.generation) reportPdfMessage(error.message || 'PDF 파일을 열지 못했습니다.', 'error'); }
    finally { if (generation === consultingReportPdf.generation) { consultingReportPdfBusy = false; updateConsultingReportSourceButtons(); } }
}

function renderConsultingReportPdfApproval(a) {
    const panel = reportPdfNode('consultingReportPdfApproval'); if (!panel) return;
    panel.hidden = !a; if (!a) return;
    const published = a.status === 'published';
    const automatic = a.autoPublish === true;
    const countLabel = published ? `${a.count}인 승인 완료` : `${a.count || 0}/${automatic ? 2 : 3} 승인`;
    reportPdfNode('consultingReportPdfApprovalTitle').textContent = published ? '공개본 승인 및 알림 내역' : '완성 PDF 최종 검수';
    reportPdfNode('consultingReportPdfApprovalMeta').textContent = countLabel + (a.ownRole ? ' · 내 역할 ' + a.ownRole : ' · 조회 전용');
    const guide = reportPdfNode('consultingReportPdfPublishGuide');
    guide.hidden = published;
    guide.textContent = automatic
        ? 'PDF를 교체하면 기존 승인이 모두 초기화됩니다. 두 번째 승인과 동시에 학생 페이지에 공개하고 알림을 요청합니다.'
        : 'PDF가 바뀌면 기존 승인과 2인 발송 동의가 모두 초기화됩니다. 전송 버튼을 누르면 학생 페이지에 공개하고 카카오톡·이메일로 안내합니다.';
    const pair = a.pairConsent;
    const participants = (a.roles || []).filter(r => r.status === 'approved').map(r => r.role);
    const pairBox = reportPdfNode('consultingReportPdfPair');
    pairBox.hidden = !pair || a.status === 'published';
    if (!pairBox.hidden) {
        const waiting = participants.filter(role => !pair.agreedRoles.includes(role));
        reportPdfNode('consultingReportPdfPairCount').textContent = '2인 발송 동의 ' + pair.agreedRoles.length + '/2';
        reportPdfNode('consultingReportPdfPairInfo').textContent = waiting.length
            ? waiting.join('·') + ' 동의 대기 중입니다. 두 승인자가 각각 동의하면 이 PDF만 세 번째 승인 없이 보낼 수 있습니다.'
            : participants.join('·') + ' 모두 동의했습니다. 학생에게 전송하기 전까지 본인 동의를 취소할 수 있습니다.';
        const toggle = reportPdfNode('consultingReportPdfPairToggle');
        toggle.hidden = !pair.canChange;
        toggle.textContent = pair.agreedRoles.includes(a.ownRole) ? '내 2인 발송 동의 취소' : '2인 발송에 동의';
    }
    const roles = reportPdfNode('consultingReportPdfApprovalRoles'); roles.replaceChildren();
    for (const role of a.roles || []) {
        const card = reportFactElement('article', undefined, 'consulting-report-approval-role'); card.dataset.state = role.status;
        card.append(reportFactElement('h5', `${role.role}${role.own ? ' · 나' : ''}`), reportFactElement('strong', role.status === 'approved' ? 'PDF 승인 완료' : published ? '승인 미참여' : 'PDF 검수 대기'));
        if (pair?.agreedRoles.includes(role.role)) card.append(reportFactElement('span', '2인 발송 동의 완료'));
        if (a.externalPdf) card.append(reportFactElement('span',role.downloadedAt ? '다운로드 완료 · ' + formatConsultingDate(role.downloadedAt) : '다운로드 대기'));
        if (role.approvedAt) card.append(reportFactElement('span', formatConsultingDate(role.approvedAt)));
        roles.append(card);
    }
    reportPdfNode('consultingReportPdfOpenForApproval').onclick = () => openConsultingReportPdf(a.target.artifactId, true);
    const awaitingDownload = a.externalPdf && a.ownRole && a.status === 'awaiting_approvals' && !a.roles.some(r=>r.own && r.downloadedAt);
    const review = a.externalPdf ? '다운로드한 최신 PDF 전체를 검수했습니다.' : '최신 PDF 6쪽의 성적, 지원 플랜과 표현을 확인했습니다.';
    reportPdfNode('consultingReportPdfConfirmedLabel').textContent = review + (automatic ? ' 두 명이 승인하면 학생에게 즉시 전송하는 데 동의합니다.' : '');
    reportPdfNode('consultingReportPdfApprove').textContent = automatic && a.count === 1 ? '승인하고 학생에게 전송' : '내 역할로 PDF 승인';
    reportPdfNode('consultingReportPdfConfirmedRow').hidden = !a.canApprove && !awaitingDownload;
    if (!a.canApprove) reportPdfNode('consultingReportPdfConfirmed').checked = false;
    reportPdfNode('consultingReportPdfApprove').hidden = !a.canApprove && !awaitingDownload;
    reportPdfNode('consultingReportPdfWithdrawFields').hidden = !a.canWithdraw;
    reportPdfNode('consultingReportPdfPublish').hidden = published || automatic;
    reportPdfNode('consultingReportPdfPublish').textContent = consultingReportPdf.view?.correction?.active ? '정정본을 학생에게 재전송' : '학생에게 보고서 전송';
    const labels = { published: '보고서를 학생 페이지에 공개했습니다. 채널별 안내 상태는 아래에서 확인해주세요.', approved: pair ? '두 명의 PDF 승인과 발송 동의가 완료됐습니다.' : '같은 PDF에 세 명의 승인이 모두 모였습니다. 학생에게 전송할 수 있습니다.', awaiting_approvals: pair ? '세 번째 승인 또는 두 승인자의 발송 동의가 필요합니다.' : '기본은 3인 승인입니다. 두 명이 승인하면 두 승인자가 2인 발송에 별도로 동의할 수 있습니다.', blocked: a.blockers?.[0]?.message || '현재 본문과 PDF 상태를 먼저 확인해주세요.' };
    if (automatic) labels.awaiting_approvals = a.count === 1
        ? '한 명이 더 승인하면 학생에게 즉시 전송됩니다.'
        : '같은 PDF를 두 명이 승인하면 학생에게 자동 전송됩니다.';
    const notices = published ? a.notifications || [] : [];
    const skipped = notices.filter(n => n.status === 'skipped').length;
    const failed = notices.some(n => n.status === 'dead_letter' || n.status === 'not_queued');
    if (published && notices.length) {
        const accepted = notices.filter(n => n.status === 'sent').length;
        labels.published = `보고서를 학생 페이지에 공개했습니다. 알림 발송 접수 ${accepted}/${notices.length}건.`;
        if (skipped) labels.published += ` 알림 ${skipped}건은 발송되지 않았습니다. 생략된 알림은 자동으로 다시 보내지 않습니다.`;
        if (failed) labels.published += ' 발송 내역을 확인해야 하는 채널이 있습니다.';
        if (notices.some(n => ['pending', 'processing'].includes(n.status))) labels.published += ' 처리 중인 알림은 자동으로 확인합니다. 상태가 바뀌지 않으면 PDF 상태 확인을 눌러주세요.';
        if (accepted) labels.published += ' 발송 접수만으로 학생의 수신이나 열람 여부는 확인할 수 없습니다.';
    }
    consultingWorkspaceStatus('consultingReportPdfApprovalStatus', labels[a.status] || 'PDF 승인 상태를 확인해주세요.', published ? (skipped || failed ? 'error' : 'success') : '');
    const delivery = reportPdfNode('consultingReportPdfDelivery'); delivery.replaceChildren();
    const channels = { inapp: '학생 페이지 알림', kakao: '카카오톡·문자 대체 안내', email: '이메일 안내' };
    const statuses = { not_queued: '발송 요청 기록 없음', pending: '발송 대기', processing: '처리 중', sent: '발송 접수 완료', skipped: '미발송 · 안내 생략', dead_letter: '발송 확인 필요' };
    const unsent = notices.filter(n => n.resendToken && ['not_queued', 'skipped', 'dead_letter'].includes(n.status));
    function resendButton(selected, bulk) {
        const first = selected[0];
        const repeat = first.status === 'sent';
        const button = reportFactElement('button', bulk ? '미발송 채널 전체 재발송 (' + selected.length + ')' : '재발송',
            'consulting-btn ' + (bulk ? 'consulting-btn-primary' : 'consulting-btn-secondary'));
        button.type = 'button';
        button.dataset.resendNotice = bulk ? 'unsent' : first.channel;
        if (!bulk) button.setAttribute('aria-label', channels[first.channel] + ' 재발송');
        button.addEventListener('click', () => {
            if (button.disabled || consultingReportPdf.view?.approval !== a) return;
            const names = selected.map(n => channels[n.channel]).join(', ');
            const warning = repeat ? '이미 발송 접수된 채널입니다. 학생이 같은 안내를 두 번 받을 수 있습니다.\n\n' : '';
            if (!window.confirm(warning + names + '로 보고서 안내를 다시 보낼까요?\n공개된 PDF와 승인 내역은 그대로 유지됩니다.')) return;
            return mutateConsultingReportPdf('admin_resend_report_pdf_notifications', {
                channel: button.dataset.resendNotice, tokens: selected.map(n => n.resendToken), allowRepeat: repeat
            });
        });
        return button;
    }
    if (unsent.length) {
        const actions = reportFactElement('li');
        actions.append(reportFactElement('strong', '재발송 대상 · ' + unsent.map(n => channels[n.channel]).join(', ')), resendButton(unsent, true));
        delivery.append(actions);
    }
    for (const n of notices) {
        const li = reportFactElement('li');
        li.dataset.state = n.status;
        let status = statuses[n.status] || '상태 확인 필요';
        if (n.status !== 'sent' && n.status !== 'skipped') {
            if (n.code === 'NOTIFICATION_DELIVERY_UNCERTAIN') status = '접수 여부 확인 필요 · 중복 방지를 위해 자동 재발송 중지';
            if (n.code === 'NOTIFICATION_CONFIGURATION_ERROR') status = '발송 설정 확인 필요';
        }
        const time = n.status === 'sent' && n.acceptedAt ? ' · ' + formatConsultingDate(n.acceptedAt) : '';
        li.append(reportFactElement('strong', channels[n.channel] || '보고서 안내'), reportFactElement('span', status + time));
        if (n.resendToken && channels[n.channel]) li.append(resendButton([n], false));
        if (n.requestedAt && n.resendCount) {
            const history = reportFactElement('details');
            history.append(reportFactElement('summary', '재발송 ' + n.resendCount + '회 · 최근 요청 ' + formatConsultingDate(n.requestedAt)));
            for (const entry of n.history || []) {
                const label = statuses[entry.status] || '확인 필요';
                const date = entry.acceptedAt || entry.requestedAt;
                history.append(reportFactElement('div', label + (date && entry.status !== 'not_queued' ? ' · ' + formatConsultingDate(date) : '')));
            }
            li.append(history);
        }
        delivery.append(li);
    }
}
async function mutateConsultingReportPdf(type, extra = {}) {
    const s = consultingReportPdf, a = s.view?.approval;
    if (!s.caseId || !a?.target || consultingReportPdfBusy || s.loading || !s.fresh) return;
    const generation = s.generation, caseId = s.caseId; consultingReportPdfBusy = true; clearTimeout(s.timer); s.timer = null; updateConsultingReportSourceButtons();
    let published = false;
    try {
        const result = await requestConsultingAdmin(type, { caseId, targetId: a.target.id, confirmed: true, ...extra, ...(['admin_withdraw_report_pdf_approval', 'admin_publish_report_pdf'].includes(type) && consultingReportContent?.shared ? { reviewSession: consultingReportReviewSession() } : {}) });
        if (generation !== consultingReportPdf.generation || consultingReportSource?.caseId !== caseId) return;
        if (result.caseId !== caseId || !result.approval) throw new Error('처리 결과를 확인하지 못했습니다. PDF 상태를 확인해주세요.');
        consultingReportSource.caseRevision = Math.max(consultingReportSource.caseRevision || 0, result.caseRevision || 0); s.fresh = true;
        published = result.approval.status === 'published';
        const next = { ...s.view, approval: result.approval };
        if (published) s.polls = 0;
        if (consultingReportContent?.shared) {
            consultingReportContent.pdf = next;
            if (published) {
                consultingReportContentPolls = 0;
                consultingReportContent.canAttachPdf = false;
                consultingReportContent.canGenerateReview = false;
            }
        }
        renderConsultingReportPdf(next); reportPdfNode('consultingReportPdfConfirmed').checked = false;
        reportPdfNode('consultingReportPdfWithdrawReason').value = '';
        renderConsultingReportStages(consultingReportSource, consultingReportContent);
    } catch (error) {
        if (generation !== consultingReportPdf.generation) return;
        s.viewedTarget = null;
        reportPdfNode('consultingReportPdfConfirmed').checked = false;
        s.fresh = false; consultingWorkspaceStatus('consultingReportPdfApprovalStatus', (error.message || '처리 결과를 확인하지 못했습니다.') + ' PDF 상태 확인 후 다시 확인해주세요.', 'error');
    } finally { if (generation === consultingReportPdf.generation) { consultingReportPdfBusy = false; updateConsultingReportSourceButtons(); } }
    if (published && generation === consultingReportPdf.generation && consultingReportContent?.shared) await refreshConsultingReportPdf(false, true);
}
async function submitConsultingReportPdfApproval(withdraw = false) {
    updateConsultingReportPdfButtons(); const button = reportPdfNode(withdraw ? 'consultingReportPdfWithdraw' : 'consultingReportPdfApprove'); if (button.disabled) return;
    if (withdraw && !window.confirm('PDF 승인을 철회하면 기존 승인과 2인 발송 동의가 모두 초기화됩니다. 철회할까요?')) return;
    return mutateConsultingReportPdf(withdraw ? 'admin_withdraw_report_pdf_approval' : 'admin_approve_report_pdf', withdraw
        ? { reason: reportPdfNode('consultingReportPdfWithdrawReason').value.trim() }
        : consultingReportPdf.view.approval.autoPublish === true ? { publishOnSecondApproval: true } : {});
}
async function changeReportPdfPairConsent() {
    updateConsultingReportPdfButtons();
    const a = consultingReportPdf.view?.approval;
    if (!a?.pairConsent?.canChange || reportPdfNode('consultingReportPdfPairToggle').disabled) return;
    const agreed = !a.pairConsent.agreedRoles.includes(a.ownRole);
    const names = a.roles.filter(r => r.status === 'approved').map(r => r.role).join('·');
    if (!window.confirm(agreed
        ? names + ' 두 명의 승인만으로 이 PDF를 학생에게 발송하는 데 동의할까요? 두 명 모두 동의해도 자동으로 전송되지는 않습니다.'
        : '내 2인 발송 동의만 취소할까요? PDF 승인은 그대로 유지됩니다.')) return;
    return mutateConsultingReportPdf('admin_set_report_pdf_pair_consent', { agreed, revision: a.pairConsent.revision });
}
async function publishConsultingReportPdf() {
    updateConsultingReportPdfButtons(); if (reportPdfNode('consultingReportPdfPublish').disabled) return;
    const a = consultingReportPdf.view.approval;
    const twoPerson = a.count === 2;
    if (twoPerson && a.pairConsent?.agreedRoles.length !== 2) return;
    const basis = twoPerson ? a.pairConsent.agreedRoles.join('·') + ' 두 명이 승인하고 2인 발송에 동의한 ' : '세 명이 승인한 ';
    if (!window.confirm(consultingReportPdf.view?.correction?.active ? '기존 PDF를 보존하고 ' + basis + '정정본을 학생에게 공개·재안내할까요?' : basis + '이 PDF를 학생 페이지에 공개하고 카카오톡·이메일 안내를 요청할까요?')) return;
    return mutateConsultingReportPdf('admin_publish_report_pdf', twoPerson ? { twoPerson: true } : {});
}

function writableCorrection() {
    return consultingReportPdf.fresh && !consultingReportPdf.loading && !consultingReportPdfBusy && !consultingReportSourceBusy && !consultingReportSourceDirty && !consultingReportFactsBusy && !consultingReportContentBusy && !consultingReportRevisionBusy && !consultingReportApprovalBusy && !(typeof consultingReportRevisionState !== 'undefined' && consultingReportRevisionState.dirty) && !reportPdfNode('consultingReportSummaryVersion')?.value;
}
function renderConsultingReportCorrection(c) {
    const panel = reportPdfNode('consultingReportCorrectionPanel'); if (!panel) return; panel.hidden = !c?.latest; if (!c?.latest) return;
    reportPdfNode('consultingReportCorrectionMeta').textContent = `학생 공개본 ${c.latest.version}판 · ${c.active ? '정정 작업 중' : '기존 PDF 보존'}`;
    reportPdfNode('consultingReportCorrectionFields').hidden = !c.canStart;
    reportPdfNode('consultingReportCorrectionReason').textContent = c.active ? `학생에게 안내할 사유 · ${c.active.reason}` : c.latest.correction ? `최근 정정 사유 · ${c.latest.correction.reason}` : '';
    const changes = reportPdfNode('consultingReportCorrectionChanges'); changes.replaceChildren();
    for (const change of c.changes || []) changes.append(reportFactElement('li', `변경 항목 · ${change.label}`));
    reportPdfNode('consultingReportCorrectionGuide').textContent = c.active ? '기존 공개본과 상담 일정은 유지됩니다. 내용을 고친 뒤 ' + (consultingReportContent?.shared ? '' : '본문 3인 승인 → ') + (consultingReportPdf.view?.approval?.autoPublish ? '새 PDF를 두 명이 승인하면 정정본이 학생에게 자동 전송됩니다.' : '새 PDF 생성 → PDF 승인 → 정정본 재전송 순서로 진행해주세요. 새 PDF는 세 명이 승인하거나 두 승인자가 각각 2인 발송에 동의해야 합니다.') : '정정본을 승인하고 다시 전송할 때까지 학생에게는 기존 PDF가 보입니다.';
}
async function startConsultingReportCorrection() {
    updateConsultingReportPdfButtons(); if (reportPdfNode('consultingReportCorrectionStart').disabled) return;
    if (!window.confirm('기존 PDF를 보존하고 새 정정 작업을 시작할까요? 사유는 정정본 전송 시 학생에게 공개됩니다.')) return;
    const s = consultingReportPdf, c = s.view.correction, generation = s.generation, caseId = s.caseId;
    const input = { reason: reportPdfNode('consultingReportCorrectionInput').value.trim(), category: reportPdfNode('consultingReportCorrectionCategory').value }, signature = JSON.stringify({ caseId, version: c.latest.version, ...input });
    if (consultingReportCorrectionRequest?.signature !== signature) consultingReportCorrectionRequest = { signature, payload: { caseId, expectedCaseRevision: consultingReportSource.caseRevision, baseReportVersion: c.latest.version, ...input, idempotencyKey: globalThis.crypto.randomUUID(), confirmed: true } };
    consultingReportPdfBusy = true; updateConsultingReportSourceButtons(); let saved = false;
    try {
        await requestConsultingAdmin('admin_start_report_pdf_correction', consultingReportCorrectionRequest.payload);
        if (generation !== consultingReportPdf.generation || consultingReportSource?.caseId !== caseId) return;
        consultingReportCorrectionRequest = null; saved = true;
    } catch (error) { if (generation === consultingReportPdf.generation) consultingWorkspaceStatus('consultingReportCorrectionStatus', error.message || '정정 시작 결과를 확인하지 못했습니다. 작성 자료를 새로 불러와주세요.', 'error'); }
    finally { if (generation === consultingReportPdf.generation) { consultingReportPdfBusy = false; updateConsultingReportSourceButtons(); } }
    if (saved) await reloadConsultingReportSource();
}
