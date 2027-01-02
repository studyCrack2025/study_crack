let consultingReportSourceGeneration = 0;
let consultingReportSourceRequest = null;
let consultingReportSource = null;
let consultingReportSourceBusy = false;
let consultingReportSourceDirty = false;
let consultingReportDraft = null;
let consultingReportDraftBusy = false;
let consultingReportDraftTimer = null;
let consultingReportDraftJobId = null;
let consultingReportDraftAction = '';
let consultingReportStage = null;
let consultingReportScoreRequest = 0;
let consultingReportScoreLoading = false;
const consultingReportNode = id => document.getElementById(id);
const consultingReportStages = { strategy: '상담과 전략', scores: '공식 성적', portfolio: '지원 포트폴리오', preview: '보고서 초안', review: '관리자 검수' };
const consultingReportLabels = { safe: '보수적 지원', balanced: '균형 지원', challenge: '도전적 지원', region: '지역', major: '전공', brand: '대학 인지도', employment: '취업', commute: '통학', over_120: '2시간 이상' };
const reportFieldValue = (source, path) => path.split('.').reduce((value, key) => value?.[key], source) ?? null;
const reportTextValue = value => value === true ? '가능' : value === false ? '불가' : value == null || value === '' ? '미입력'
    : Array.isArray(value) ? value.map(reportTextValue).join(' → ') : typeof value === 'object' ? Object.values(value).map(reportTextValue).join(' · ') : consultingReportLabels[value] || String(value);
const reportKstInput = value => value && Number.isFinite(Date.parse(value)) ? new Date(Date.parse(value) + 9 * 3600000).toISOString().slice(0, 16) : '';

function reportSourceMessage(message, state = '') { consultingWorkspaceStatus('consultingReportSourceStatus', message, state); }
function reportSourceElement(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}
function reportSourceSelect(options, selected) {
    const node = document.createElement('select');
    for (const [value, label] of options) node.append(new Option(label, value));
    node.value = String(selected ?? options[0]?.[0] ?? '');
    return node;
}
function reportSourceInput(value, max, textarea = false) {
    const node = document.createElement(textarea ? 'textarea' : 'input');
    node.value = value ?? ''; node.maxLength = max;
    if (textarea) node.rows = 2;
    return node;
}
function reportSourceLabel(text, control) {
    if (!control.matches('input,select,textarea')) {
        const group = reportSourceElement('div'); group.setAttribute('role', 'group'); group.setAttribute('aria-label', text);
        group.append(reportSourceElement('p', text), control); return group;
    }
    control.setAttribute('aria-label', text);
    const node = reportSourceElement('label', text); node.append(control); return node;
}
function reportSourceRemove(row) {
    const button = reportSourceElement('button', '항목 삭제', 'consulting-btn consulting-btn-secondary'); button.type = 'button';
    button.addEventListener('click', () => { row.remove(); markConsultingReportSourceDirty(); }); row.append(button);
}
function reportCalculationBasisChanged(source) {
    return source.sourceStatus.status === 'stale' && source.sourceStatus.reasons?.includes('입시자료·계산 기준');
}

function currentReportStep(source) {
    if (consultingReportNode('consultingReportSummaryVersion').value) return {
        title: '이전 상담 정리', text: '이 버전은 열람용입니다. 보고서를 만들려면 현재 상담 정리로 돌아가세요.',
        action: 'current', label: '현재 상담 정리로 돌아가기'
    };
    const attachment = typeof consultingReportContent === 'undefined' ? source.reportContent : consultingReportContent;
    if (attachment?.externalPdf && attachment.pdf?.current && !consultingReportSourceDirty) {
        const sent = attachment.pdf.approval?.status === 'published';
        return {title:sent ? '보고서 전송 완료' : '외부 PDF가 준비됐습니다',
            text:sent ? '전송 이력과 안내 상태를 확인하세요.' : '담당자별 다운로드와 승인 상태를 확인하세요.',
            action:'review',label:sent ? '전송 이력 보기' : 'PDF 검수하기'};
    }
    const vocational = source.summary?.content?.strategy?.reportType === 'vocational';
    const missing = key => source.readiness.items.find(item => item.key === key && !item.ready);
    const blocked = missing('held') || missing('published') || missing('survey');
    if (blocked) return { title: blocked.label, text: blocked.detail };
    if (!source.canEdit) return { title: '보고서 진행 상태', text: '저장된 자료와 보고서 진행 상태를 확인할 수 있습니다.' };
    if (missing('consultation')) {
        const session = source.consultation;
        if (session?.status === 'completed' || source.workflowState === 'WRITTEN_SESSION_COMPLETED') {
            return { title: '서면상담 완료 기록 확인', text: '완료 상태에 연결된 대화 기록을 확인하지 못했습니다. 선택한 학생의 상담 기록을 확인한 뒤 작성 자료를 새로고침해주세요.', chat: Boolean(session) };
        }
        if (!session) return { title: '상담 완료 기록이 필요합니다', text: '사이트 서면상담을 완료하거나, 상담 정리에서 실제로 진행한 외부 상담을 기록해주세요.' };
        return Date.parse(session.endAt) <= Date.now()
            ? { title: '서면상담 기록을 고정해주세요', text: '상담 시간이 끝났습니다. 대화 화면에서 담당자가 완료 체크리스트를 확인하고 ‘상담 완료 및 기록 고정’을 누르면 초안을 만들 수 있습니다.', chat: true }
            : { title: '서면상담이 끝난 뒤 시작할 수 있어요', text: '상담을 마치면 대화 화면에서 담당자가 ‘상담 완료 및 기록 고정’을 눌러주세요.', chat: true };
    }
    if (consultingReportDraftJobId) {
        const gaps = reportDraftMissingFields();
        return gaps.length
            ? { title: '초안에서 확인할 항목이 있어요', text: [...new Set(gaps.map(row => row.label))].join(' · '), action: 'edit', label: '빠진 항목 확인' }
            : { title: '상담 정리를 검토해주세요', text: '아래 내용을 확인한 뒤 저장하면 지원 플랜과 보고서에 반영합니다. 변경되거나 빠진 부분만 보완하세요.' };
    }
    if (consultingReportSourceDirty) return { title: '상담 정리를 확인하고 저장해주세요', text: '저장한 상담 정리를 지원 플랜과 보고서에 반영합니다.', action: 'edit', label: '상담 정리 보기' };
    if (!source.summary) return source.canDraftConsultation
        ? { title: '서면상담 기록으로 상담 정리', text: '학생과 주고받은 대화와 저장한 상담사 메모에서 결론, 지원 조건, 질문별 답변을 자동으로 정리합니다.', draft: true }
        : { title: '상담 정리를 저장해주세요', text: '상담 결론과 필수 조건, 남은 질문을 확인해주세요.', action: 'edit', label: '상담 정리 작성' };
    if (missing('conversationPlan') && !vocational) return {
        title:'대화에서 나온 지원 조합을 확인해주세요', text:'학생이 마지막으로 선택한 대학과 학과를 확인하고 전략을 확정하세요.',
        action:'conversation', label:'군별 발언 확인'
    };
    if (missing('summary') && source.summary?.content?.strategy?.confirmed === false) return {
        title:'저장한 전략을 확인해주세요', text:'지원 방향과 후보, 꼭 지킬 조건과 외부 상담을 확인한 뒤 전략을 확정하세요.', action:'strategy',label:'지원 전략 검토'
    };
    if (missing('summary')) return {
        title: '상담 정리에 빠진 내용을 확인해주세요',
        text: source.summary.content.strategy?.reportType !== 'vocational' && !source.summary.content.requiredConditions
            ? '반드시 지킬 조건을 적거나 ‘필수 조건 없음’을 누른 뒤 상담 정리를 저장하세요.'
            : missing('summary').detail,
        action: 'edit', label: '상담 정리 보완', draft: source.canDraftConsultation
    };
    if (missing('vocational')) return {title:'전문대 후보의 입력과 확인이 필요합니다',text:missing('vocational').detail,action:'vocational',label:'전문대 지원 정보 입력'};
    if (!vocational && missing('score')) return {
        title: '공식 성적을 확인해주세요',
        text: '조사서의 최신 점수를 성적표와 대조한 뒤 ‘공식 성적 확인·저장’을 눌러주세요.',
        ...(consultingWorkspaceStudent?.permissions?.materials ? { action: 'scores', label: '이 화면에서 성적 검수' } : {})
    };
    const facts = source.reportFacts, content = typeof consultingReportContent === 'undefined' ? source.reportContent : consultingReportContent;
    const waiting = typeof reportFactsWaitingCodes === 'function' ? reportFactsWaitingCodes(facts) : [];
    if (waiting.includes('REPORT_ADMISSION_STATUS_UNAVAILABLE')) return {
        title: '입시자료 연결을 다시 확인해주세요', text: '저장된 상담 정리와 계산 결과는 유지됩니다. 다시 확인해도 같으면 운영팀에 연결 상태 점검을 요청해주세요.',
        action: 'recheck', label: '입시자료 다시 확인'
    };
    if (waiting.length) return { title: '입시자료 확인 후 계산할 수 있어요', text: reportFactsDataMessages[waiting[0]] };
    if (facts?.status === 'running' || typeof consultingReportFactsBusy !== 'undefined' && consultingReportFactsBusy) {
        if (vocational) return {title:'전문대 후보 확인 중',text:'추천 근거와 지원 일정을 확인하고 있습니다.'};
        return { title: '지원 플랜 계산 중', text: '검수 성적과 지원 조건으로 가·나·다군 조합을 계산하고 있습니다.' };
    }
    if (!vocational && reportCalculationBasisChanged(source) && source.readiness.canFreeze) {
        return { title: '후보를 저장하려면 작성 기준을 갱신해주세요',
            text: '저장한 상담 정리와 검수 성적으로 다시 계산합니다. 직접 바꾼 후보와 추가 사례, 고정 상태가 초기화될 수 있습니다.',
            action: 'calculate', label: '작성 기준 갱신 후 다시 계산' };
    }
    if (facts?.clearedUniversitySlots?.length && facts.canCalculate && !content?.record) {
        return { title: '대학이 겹쳤던 자리를 확인해주세요', text: '같은 대학이 들어간 자리를 비웠습니다. 각 자리에서 후보를 고르거나 한 번에 다시 계산하세요.',
            action: 'calculate', label: '빈 자리 다시 계산' };
    }
    if (facts?.universityPolicyUpdateNeeded && facts.canCalculate && !content?.record) {
        return { title: '새 대학별 한도로 다시 계산해주세요', text: '같은 대학에 지원이 몰리지 않도록 가·나·다군 조합을 다시 확인합니다.', action: 'calculate', label: '이 자료로 지원 플랜 다시 계산' };
    }
    if (source.sourceStatus.status === 'current' && facts?.status === 'current') {
        if (facts.record?.result?.strategyReview?.pending) return {title:'합의한 지원 조합과 차이가 있어요',text:'어느 군이 다른지 확인하고 후보를 바꾸거나 상담과 전략에서 합의 내용을 수정하세요.', action:'agreement',label:'합의 대조 보기'};
        if (content?.canAttachPdf && !content.directPdf && !content.pdf?.current) return {
            title:'지원 포트폴리오를 확인했습니다',text:'외부 PDF를 첨부하거나 AI 보고서 자동 생성을 선택하세요.',action:'generate',label:'보고서 준비'
        };
        if (content?.reviewWorkflow && !content.shared && consultingReportContentPollingPaused) return {
            title: '생성 상태를 확인하지 못했어요', text: '다시 요청하기 전에 최근 작업이 접수됐는지 확인해주세요.',
            action: 'refreshContent', label: '생성 상태 다시 확인'
        };
        if (content?.reviewWorkflow && content.canGenerateReview && reportRenderBlocker(content)) return {
            title:'검수 설정을 확인해주세요', text:reportRenderBlocker(content).message, action:'content', label:'검수 설정 보기'
        };
        if (content?.reviewWorkflow && reportRenderStopped(content) && content.canGenerateReview && content.job?.sectionProgress) return {
            title:'검수용 PDF 준비를 이어가세요', text:reportRecoveryHelp(content,content.job.sectionProgress), action:'content',
            label:content.job.finalSaved ? '저장한 본문 확인' : '최종 권고 재시도 확인'
        };
        if (content?.reviewWorkflow && content.status === 'failed' && content.canGenerateReview) return {
            title: content.job?.sectionProgress ? '보고서 작성을 이어갈 수 있어요' : '보고서 본문 생성에 실패했습니다',
            text: content.job?.sectionProgress?.completed?.length ? '저장한 항목을 유지하고 중단된 부분부터 다시 작성합니다.' : reportFailureText(content),
            action:'content', label: content.reviewGeneration?.mode === 'recovery' ? '기존 플랜 복구 확인' : '재시도 확인'
        };
        if (content?.reviewWorkflow && !content.shared && content.canGenerateReview) return {
            title: '첫 검수판을 만들 수 있어요', text: '지원 플랜과 추가할 후보를 확인하세요.',
            action: 'generate', label: '첫 검수판 준비'
        };
        if (content?.shared && content.canGenerateReview && (content.status === 'stale' || content.reviewGeneration?.mode === 'replacement')) return {
            title: '보고서 작성 기준이 변경됐어요', text: '변경 사항을 확인한 뒤 새 검수판을 만들어주세요.',
            action: 'content', label: '변경한 기준 확인'
        };
        if (content?.status === 'failed' && !content.canGenerate && !content.canGenerateReview
            && (content.job?.sectionProgress || content.job?.lastErrorCode === 'AI_PROVIDER_OUTPUT_LIMIT')) return {
            title:'보고서 본문 작성이 중단됐습니다', text:reportFailureText(content), action:'content', label:'작성 상태 확인'
        };
        if (content?.status === 'failed' && !content.canGenerate && !content.canGenerateReview) return {
            title:'보고서 본문 생성에 실패했습니다', text:reportFailureText(content), action:'plans', label:'지원 포트폴리오 확인'
        };
        if (content?.shared && content.job?.sectionProgress && ['pending','processing'].includes(content.status)) return {
            title:'보고서 본문을 작성하고 있어요', text:'완료한 항목은 저장됩니다. 이 화면을 닫아도 작성은 계속됩니다.', action:'review', label:'진행 상황 보기'
        };
        if (content?.shared) return { title: '검수용 보고서 상태', text: 'PDF를 열어 페이지별로 확인하고 수정 요청과 역할별 승인을 남깁니다.', action: 'review', label: 'PDF 검수 보기' };
        if (reportGenerationMode(content) === 'draft') return {
            title: '보고서 본문 초안을 만들 수 있어요', text: '저장된 상담 내용과 지원 플랜으로 초안을 만듭니다. 검수용 PDF는 생성되지 않습니다.',
            action: 'generate', label: content.status === 'failed' ? '본문 초안 생성 재시도' : '본문 초안 생성'
        };
        if (consultingReportStage === 'preview' && ['pending','processing'].includes(content?.status)) {
            return { title: '보고서 본문을 생성하고 있어요', text: '작업이 끝나면 아래에 본문이 표시됩니다.' };
        }
        if (consultingReportStage === 'preview' && content?.status === 'completed') {
            if (content.reviewWorkflow && content.record?.content?.numericalReady === false && !content.strategyTemplate && !vocational) {
                return { title: '보고서 본문 초안이 준비됐어요', text: reportDraftReviewHint(facts.record?.result), action: 'plans', label: '지원 포트폴리오 확인' };
            }
            return { title: '보고서 초안이 준비됐어요', text: '아래에서 초안을 확인한 뒤 관리자 검수로 이동하세요.', action: 'review', label: '관리자 검수 보기' };
        }
        if (content?.record || ['pending', 'processing', 'failed'].includes(content?.status)) {
            return { title: '보고서 본문 상태를 확인해주세요', text: '보고서 본문과 검수 진행 상태를 볼 수 있습니다.', action: 'content', label: '보고서 본문 보기' };
        }
        if (!content?.reviewWorkflow && content?.canGenerate) return { title: '보고서를 생성할 수 있어요',
            text: vocational ? '지원 순서와 대학별 준비 사항을 검토한 뒤 보고서를 생성하세요.' : '플랜 A·B를 검토한 뒤 검수용 보고서를 생성하세요.', action: 'generate', label: '보고서 생성' };
        if (vocational) return {title:'전문대 후보를 확인해주세요',text:'대학별 지원 조건과 확인 자료를 검토해주세요.',action:'plans',label:'지원 순서 보기'};
        return { title: '지원 플랜을 확인해주세요', text: '가·나·다군 조합과 수치 검수 항목을 확인해주세요.', action: 'plans', label: '계산 결과 보기' };
    }
    if (facts?.canCalculate || source.readiness.canFreeze && source.sourceStatus.status !== 'current') {
        if (vocational) return {title:'전문대 지원 순서를 확인해주세요',text:'확정한 대학별 지원 근거와 일정을 보고서에 연결합니다.',action:'calculate',label:'전문대 작성 기준 확인'};
        const changed = source.sourceStatus.status === 'stale';
        return { title: '지원 플랜을 계산해주세요', text: changed
            ? '작성 기준이 바뀌었습니다. 최신 자료를 작성 기준으로 저장하고 다시 계산합니다.'
            : '저장한 상담 정리와 검수 성적으로 가·나·다군 플랜 A와 B를 계산합니다.', action: 'calculate', label: '이 자료로 지원 플랜 계산' };
    }
    return { title: '계산 준비 상태를 확인해주세요', text: '작성 자료 상태에서 검수 항목과 저장된 기준을 확인할 수 있습니다.' };
}

function renderConsultingReportNextStep(busy) {
    const source = consultingReportSource;
    if (!source) return;
    const step = currentReportStep(source), title = consultingReportNode('consultingReportNextTitle');
    const message = consultingReportNode('consultingReportNextMessage'), action = consultingReportNode('consultingReportNextAction');
    const link = consultingReportNode('consultingReportSessionLink');
    if (title.textContent !== step.title) title.textContent = step.title;
    if (message.textContent !== step.text) message.textContent = step.text;
    action.hidden = !step.action;
    if (step.action === 'agreement') action.setAttribute('aria-controls', 'consultingReportAgreementReview');
    else action.removeAttribute('aria-controls');
    action.disabled = busy || step.action === 'calculate' && consultingReportDraftBusy
        || step.action === 'generate' && consultingReportNode('consultingReportGenerateFromPortfolio').disabled;
    if (action.textContent !== (step.label || '')) action.textContent = step.label || '';
    consultingReportNode('consultingReportNextPlans').hidden = step.action !== 'generate';
    link.hidden = !step.chat;
    if (step.chat) link.href = '/2027-jungsi-consulting/written-session?caseId=' + encodeURIComponent(source.caseId);
    else link.removeAttribute('href');
    const start = consultingReportNode('consultingReportDraftStart');
    const showDraft = source.canDraftConsultation && (step.draft || Boolean(consultingReportDraftAction));
    start.hidden = !showDraft || consultingReportDraftBusy || Boolean(consultingReportDraft);
    const draftLabel = { retry: '초안 다시 요청', check: '초안 상태 다시 확인' }[consultingReportDraftAction] || '상담 기록으로 초안 만들기';
    if (start.textContent !== draftLabel) start.textContent = draftLabel;
    consultingReportNode('consultingReportDraftPanel').hidden = !showDraft;
    const content = typeof consultingReportContent === 'undefined' ? source.reportContent : consultingReportContent;
    consultingReportNode('consultingReportContentPanel').hidden = !(source.reportFacts?.record || content?.record || content?.job || content?.canGenerate || content?.canAttachPdf);
    renderConsultingReportStages(source, content);
    const inGeneration = consultingReportStage === 'preview' && content?.reviewWorkflow && content.canGenerateReview
        && ['generate', 'content'].includes(step.action);
    const inReview = consultingReportStage === 'review' && content?.shared === true && step.action === 'review' && content.status === 'completed';
    title.parentElement.hidden = (consultingReportStage === 'preview' && content?.canAttachPdf && !consultingReportUseAI)
        || (consultingReportStage === 'review' && content?.externalPdf) || (inGeneration || inReview) && !reportAdmissionUnavailable(source.reportFacts);
}

function toggleConsultingReportSidebar(expand = consultingReportNode('consultingReportSidebar').hidden) {
    const toggle = consultingReportNode('consultingReportPortfolioToggle');
    consultingReportNode('consultingReportSidebar').hidden = !expand;
    toggle.setAttribute('aria-expanded', String(expand));
    toggle.textContent = expand ? '포트폴리오 접기' : '포트폴리오 보기';
}

function setConsultingReportReviewLayout(sharedReview) {
    const workspace = consultingReportNode('consultingReportWorkspace');
    if (workspace.hasAttribute('data-shared-review') === sharedReview) return;
    workspace.toggleAttribute('data-shared-review', sharedReview);
    const bar = consultingReportNode('consultingReportReviewBar');
    const sidebar = consultingReportNode('consultingReportSidebar');
    const controls = consultingReportNode('consultingReportReviewControls');
    const status = consultingReportNode('consultingReportContentStatus');
    const refresh = consultingReportNode('consultingReportPdfRefresh');
    const toggle = consultingReportNode('consultingReportPortfolioToggle');
    toggle.hidden = !sharedReview;
    consultingReportNode('consultingReportApprovalCount').hidden = !sharedReview;
    consultingReportNode('consultingReportContentPanel').setAttribute('aria-labelledby', sharedReview ? 'consultingReportReviewTitle' : 'consultingReportContentTitle');
    if (sharedReview) {
        bar.insertBefore(controls, toggle);
        bar.append(refresh);
        bar.after(sidebar, status);
        toggleConsultingReportSidebar(false);
    } else {
        const guide = consultingReportNode('consultingReportLegacyReviewGuide');
        guide.before(status);
        guide.after(controls);
        consultingReportNode('consultingReportPdfTitle').parentElement.after(refresh);
        workspace.append(sidebar);
        sidebar.hidden = false;
    }
    if (typeof syncConsultingReviewDock === 'function') syncConsultingReviewDock();
}

function reportReadiness(source, key) {
    return source.readiness.items.some(item => item.key === key && item.ready);
}

function renderConsultingReportStages(source, content) {
    const facts = source.reportFacts, approval = consultingReportApprovalState?.view || content?.approval;
    const pdf = consultingReportPdf?.view || content?.pdf;
    const vocational = source.summary?.content?.strategy?.reportType === 'vocational';
    const strategyReady = reportReadiness(source, 'summary') && reportReadiness(source, 'consultation')
        && !source.readiness.items.some(row => ['vocational','conversationPlan'].includes(row.key) && !row.ready);
    const scoresReady = reportReadiness(source, 'score');
    const unavailable = reportAdmissionUnavailable(facts);
    const currentFacts = facts?.status === 'current' && !unavailable;
    const reportReady = content?.status === 'completed';
    const shortcut = consultingReportNode('consultingReportDirectPdf');
    shortcut.hidden = !content?.canAttachPdf || Boolean(consultingReportNode('consultingReportSummaryVersion').value);
    consultingReportNode('consultingReportDirectPdfButton').disabled = consultingReportSourceDirty || consultingReportSourceBusy
        || consultingReportFactsBusy || consultingReportContentBusy || consultingReportPortfolioBusy || consultingReportPdfBusy || consultingReportApprovalBusy;
    consultingReportNode('consultingReportDirectPdfHint').textContent = consultingReportSourceDirty
        ? '상담 변경 사항을 저장하거나 작성 자료를 새로고침하세요.'
        : '포트폴리오 계산과 AI 작성을 건너뛰고, 첨부한 원본을 검수한 뒤 전송합니다.';
    if (!consultingReportStage) consultingReportStage = content?.externalPdf && pdf?.current ? 'review' : !strategyReady ? 'strategy' : !scoresReady ? 'scores'
        : unavailable || facts?.status === 'stale' ? 'portfolio' : content?.shared ? 'review' : reportReady ? 'preview' : 'portfolio';
    const stages = {
        strategy: strategyReady ? '확인 완료' : '확인 필요',
        scores: scoresReady ? '검수 완료' : '검수 필요',
        portfolio: vocational ? (currentFacts ? '지원 순서 확인' : '후보 확인 필요') : unavailable ? '자료 확인 필요' : facts?.status === 'running' || consultingReportFactsBusy ? '계산 중' : currentFacts ? '조합 확인' : '계산 대기',
        preview: unavailable ? '자료 확인 대기' : content?.status === 'failed' ? '생성 실패' : reportReady ? '생성 완료' : ['pending', 'processing'].includes(content?.status) ? '생성 중' : content?.status === 'stale' ? '다시 생성' : '생성 대기',
        review: pdf?.approval?.status === 'published' ? '전송 완료' : pdf?.approval?.status === 'approved' ? '검수 완료' : reportReady ? '검수 진행' : '검수 대기'
    };
    if (content?.externalPdf && content.record?.content?.directPdf && pdf?.current) {
        if (!strategyReady) stages.strategy = '선택 사항';
        if (!scoresReady) stages.scores = '생략';
        if (!currentFacts) stages.portfolio = '생략';
        stages.preview = '원본 첨부 완료';
    }
    const writing = content?.job?.sectionProgress;
    if (writing && ['pending','processing','failed'].includes(content.status)) {
        const caption = reportRenderStopped(content) ? 'PDF 준비 중단'
            : (writing.completed?.length || 0)+'/'+writing.total+' · '+(content.status==='failed'?'중단':'작성 중');
        stages.preview = caption;
        if (content.shared) stages.review = caption;
    }
    const nav = consultingReportNode('consultingReportSteps');
    if (!nav.childElementCount) for (const [stage, title] of Object.entries(consultingReportStages)) {
        const button = reportSourceElement('button', undefined, 'consulting-report-step');
        button.type = 'button';
        button.dataset.stage = stage;
        button.addEventListener('click', () => selectConsultingReportStage(stage, true));
        button.append(reportSourceElement('strong', title), reportSourceElement('span'));
        nav.append(button);
    }
    for (const button of nav.children) {
        const stage = button.dataset.stage;
        if (stage === 'preview') {
            button.firstElementChild.textContent = content?.canAttachPdf ? '보고서 준비' : consultingReportStages.preview;
            if (content?.canAttachPdf) stages.preview = content.pdf?.current ? 'PDF 교체' : content.directPdf ? '외부 PDF 첨부' : '첨부 또는 AI 생성';
        }
        button.hidden = !content?.canAttachPdf && content?.shared && stage === 'preview' && consultingReportStage !== 'preview';
        button.lastElementChild.textContent = stages[stage];
        button.setAttribute('aria-current', stage === consultingReportStage ? 'step' : 'false');
        button.disabled = stage === 'preview' ? !content?.canAttachPdf && !facts?.record && !content?.record && !content?.job && !content?.canGenerate
            : stage === 'review' && !content?.shared && !content?.record && !pdf?.current;
    }
    const reviewing = consultingReportStage === 'review';
    const sharedReview = reviewing && content?.shared === true;
    const recovery = sharedReview && (content.status === 'failed' || content.canGenerateReview && (content.status === 'stale' || content.reviewGeneration?.mode === 'replacement')) && !pdf?.current;
    consultingReportNode('consultingReportWorkspace').toggleAttribute('data-edit-portfolio', consultingReportStage === 'portfolio');
    setConsultingReportReviewLayout(sharedReview);
    consultingReportNode('consultingReportContentPanel').dataset.review = String(reviewing && !sharedReview);
    for (const pane of consultingReportNode('consultingReportSourceBody').querySelectorAll('[data-report-stage]')) {
        pane.hidden = pane.dataset.reportStage !== consultingReportStage && !(reviewing && (!sharedReview || recovery) && pane.dataset.reportStage === 'preview');
    }
    renderConsultingReportMethod(content);
    if (reviewing && content?.shared && consultingReportPages.artifact && !consultingReportPages.urls.has(consultingReportPages.page)
        && !consultingReportPages.attempted) {
        consultingReportPages.attempted = true;
        void selectConsultingReportPdfPage(consultingReportPages.page, false, true);
    }
    if (content && (reviewing && content.shared || reportWritingActive(content))) scheduleConsultingReportContentPoll();
    const pending = consultingReportNode('consultingStrategyPending');
    pending.hidden = consultingReportStage !== 'strategy' || !pending.childElementCount;
    const summary = consultingReportNode('consultingReportPortfolioSummary');
    const result = facts?.record?.result;
    if (result?.qualitativeReady) {
        summary.replaceChildren(reportSourceElement('h4','전문대 지원 순서'), ...(facts.strategy?.vocational || []).map((row,i) =>
            reportSourceElement('p',(i + 1) + '. ' + row.school + ' · ' + row.major)));
    } else if (result) {
        const units = new Map(result.facts.map(f => [f.admissionUnitId, f]));
        summary.replaceChildren(...['A', 'B'].map(plan => {
            const group = reportSourceElement('section', undefined, 'consulting-report-portfolio-mini');
            group.append(reportSourceElement('h4', `${plan}안`));
            for (const slot of result[`plan${plan}`]?.slots || []) {
                const fact = units.get(slot.factId);
                const reviewed = result.conditionalChoices?.find(c => c.plan === plan && c.group === slot.group);
                const row = reportSourceElement('p');
                const pending = result[`plan${plan}`].missingGroupReasons?.[slot.group] === 'SAVED_UNIVERSITY_OVERLAP' ? ' 중복 조정 · 선택 대기' : ' 선택 대기';
                row.append(reportSourceElement('strong', reportFactGroups[slot.group]), document.createTextNode(reviewed
                    ? ` ${reviewed.university} · ${reviewed.major}` : fact ? ` ${fact.universityName} · ${fact.admissionUnitName}` : pending));
                group.append(row);
            }
            return group;
        }));
        if (!currentFacts) summary.prepend(reportSourceElement('p', '이전 계산 결과', 'consulting-caption'));
    } else summary.replaceChildren(reportSourceElement('p', stages.portfolio, 'consulting-caption'));
    if (pdf?.approval?.status === 'published') {
        const summary = `${pdf.approval.count}인 승인 · 학생 공개 완료`;
        consultingReportNode('consultingReportReviewProgress').textContent = summary;
        consultingReportNode('consultingReportApprovalCount').textContent = summary;
        return;
    }
    const pdfCount = `${pdf?.approval?.count || 0}/${pdf?.approval?.autoPublish ? 2 : 3}`;
    const pairComplete = pdf?.approval?.count === 2 && pdf.approval.pairConsent?.agreedRoles.length === 2;
    consultingReportNode('consultingReportReviewProgress').textContent = pairComplete ? 'PDF 승인 2명 · 2인 발송 동의 완료' : content?.shared ? `PDF ${pdfCount} 승인` : `본문 ${approval?.count || 0}/3 · PDF ${pdfCount}`;
    consultingReportNode('consultingReportApprovalCount').textContent = pairComplete ? '2인 발송 동의 완료' : `승인 ${pdfCount}`;
}

function openConsultingExternalPdf() {
    if (!consultingReportContent?.canAttachPdf || consultingReportNode('consultingReportDirectPdfButton').disabled) return;
    chooseConsultingReportMethod(false);
    selectConsultingReportStage('preview',true);
}
function selectConsultingReportStage(stage, focus = false) {
    if (!consultingReportSource || !Object.hasOwn(consultingReportStages, stage)) return;
    consultingReportStage = stage;
    renderConsultingReportNextStep(consultingReportSourceBusy || consultingReportFactsBusy || consultingReportContentBusy);
    if (focus && stage === 'preview' && !consultingReportNode('consultingReportMethod').hidden) {
        consultingReportNode('consultingReportMethodTitle').focus({preventScroll:true});
        consultingReportNode('consultingReportMethod').scrollIntoView({block:'start'});
        return;
    }
    if (focus) consultingReportNode('consultingReportSourceBody').querySelector(`[data-report-stage="${stage}"] h3`)?.focus();
}

function renderConsultingReportDirections(source, content) {
    const survey = source.appliedSurvey || source.survey;
    const wishes = survey?.preferences?.rankedChoices?.map(choice => [choice.university, choice.track, choice.region].filter(Boolean).join(' · ')).filter(Boolean) || [];
    const conditions = survey?.conditions;
    const details = [
        ['희망 지원', wishes.join(' / ')],
        ['선택 우선순위', survey?.strategy?.priorityOrder?.map(key => consultingReportLabels[key] || key).join(' → ')],
        ['지원 성향', consultingReportLabels[survey?.strategy?.riskTolerance]],
        ['통학 한도', conditions?.commuteLimit ? consultingReportLabels[conditions.commuteLimit] || `${conditions.commuteLimit}분` : ''],
        ['기숙사', typeof conditions?.dormitoryAllowed === 'boolean' ? reportTextValue(conditions.dormitoryAllowed) : ''],
        ['재수', typeof conditions?.repeatStudyAllowed === 'boolean' ? reportTextValue(conditions.repeatStudyAllowed) : ''],
        ['반드시 지킬 조건', content?.requiredConditions]
    ].filter(([, value]) => value);
    consultingReportNode('consultingReportStudentDirection').replaceChildren(details.length ? createConsultingFacts(details) : reportSourceElement('p', '제출 조사서와 상담 기록을 확인해주세요.', 'consulting-caption'));
    const advisor = consultingReportNode('consultingReportAdvisorDirection');
    const empty = source.canDraftConsultation && !source.summary && !consultingReportDraftJobId
        ? '상담 기록 정리가 끝나면 상담사가 권한 방향을 여기에 표시합니다.' : '아직 확인된 상담 결론이 없습니다.';
    advisor.replaceChildren(reportSourceElement('p', content?.conclusion || empty));
    const decisions = [['조정할 수 있는 조건', content?.flexibleConditions], ['판단 근거', content?.rationale], ['지원 성향 근거', content?.riskReason], ['추가 확인', content?.furtherChecks], ['남은 질문', content?.unresolved?.detail]].filter(([, value]) => value);
    if (decisions.length) advisor.append(createConsultingFacts(decisions));
}

function renderConsultingReportOverview(source) {
    renderConsultingReportDirections(source, source.summary?.content);
    const review = source.officialScore, ready = reportReadiness(source, 'score');
    const scores = ready ? review?.scores || source.reportFacts?.record?.result?.scoreAnalysis
        : source.survey?.scores;
    consultingReportNode('consultingReportScoreMeta').textContent = ready
        ? `성적표 확인 완료${review?.verifiedAt ? ' · ' + formatConsultingDate(review.verifiedAt) : ''}`
        : '학생 입력 성적 · 성적표 대조 필요';
    consultingReportNode('consultingReportScoreTable').replaceChildren(scores?.records?.length
        ? renderConsultingScoreTable({ examYear: 2026, examType: 'csat', ...scores,
            records: scores.records.map(({ area, subject, selection, standardScore, percentile, grade }) => ({ area, subject, selection, standardScore, percentile, grade })) })
        : reportSourceElement('p', '표시할 성적이 없습니다.', 'consulting-caption'));
    consultingReportNode('consultingReportOpenScoreReview').hidden = !consultingWorkspaceStudent?.permissions?.materials;
}

function setConsultingReportScoreStatus(message, state = '') {
    consultingWorkspaceStatus('consultingReportScoreStatus', message, state);
}

function closeConsultingReportScoreReview() {
    const host = consultingReportNode('consultingReportScoreReviewHost');
    consultingReportScoreRequest++;
    consultingReportScoreLoading = false;
    consultingReportNode('consultingReportOpenScoreReview').disabled = false;
    if (!host.childElementCount) return;
    consultingReportNode('consultingMaterialVerification').before(consultingReportNode('consultingMaterialAttachments'));
    consultingReportNode('consultingSurveyPrevious').parentElement.before(consultingReportNode('consultingMaterialReviewActions'));
    host.hidden = true;
    if (currentConsultingMaterial) selectConsultingSurveySection(currentConsultingMaterial.surveySection);
}

async function openConsultingReportScoreReview() {
    const source = consultingReportSource;
    if (!source || consultingReportScoreLoading || !consultingWorkspaceStudent?.permissions?.materials) return;
    selectConsultingReportStage('scores');
    const host = consultingReportNode('consultingReportScoreReviewHost');
    if (host.childElementCount) { consultingReportNode('consultingMaterialReviewTitle').focus(); return; }
    const request = ++consultingReportScoreRequest;
    consultingReportScoreLoading = true;
    consultingReportNode('consultingReportOpenScoreReview').disabled = true;
    setConsultingReportScoreStatus('성적표와 입력 자료를 불러오고 있습니다.', 'loading');
    try {
        const loaded = await openConsultingMaterial(source.caseId, consultingWorkspaceStudent.case.serviceHold === true);
        if (request !== consultingReportScoreRequest || consultingReportSource?.caseId !== source.caseId || consultingReportNode('consultingWorkspaceReport').hidden) return;
        if (!loaded || currentConsultingMaterial?.case?.caseId !== source.caseId) throw new Error('성적표를 불러오지 못했습니다. 다시 시도해주세요.');
        const attachments = consultingReportNode('consultingMaterialAttachments');
        const actions = consultingReportNode('consultingMaterialReviewActions');
        host.append(attachments, actions);
        host.hidden = false;
        attachments.hidden = false;
        actions.hidden = !currentConsultingMaterial.canScoreReview;
        consultingReportNode('consultingScoreEditorDetails').open = currentConsultingMaterial.canScoreReview;
        consultingReportNode('consultingMaterialScoreGuide').textContent = '첨부 성적표와 대조하고 공식 성적을 저장해주세요.';
        setConsultingReportScoreStatus(currentConsultingMaterial.canScoreReview ? '' : '현재 단계에서는 성적표를 열람할 수 있습니다.');
        if (currentConsultingMaterial.canScoreReview) consultingReportNode('consultingMaterialReviewTitle').focus();
    } catch (error) { if (request === consultingReportScoreRequest) setConsultingReportScoreStatus(error.message, 'error'); }
    finally {
        if (request === consultingReportScoreRequest) {
            consultingReportScoreLoading = false;
            consultingReportNode('consultingReportOpenScoreReview').disabled = false;
        }
    }
}

function openConsultingReportSummaryEditor() {
    selectConsultingReportStage('strategy');
    consultingReportNode('consultingReportSummaryEditor').hidden = false;
    consultingReportNode('consultingReportSummaryEditor').open = true;
    const field = consultingReportDraftJobId && reportDraftMissingFields()[0]?.field || consultingReportNode('consultingReportSummaryForm').elements.conclusion;
    field.closest('details')?.setAttribute('open', '');
    field.focus();
}

async function followConsultingReportNextStep() {
    const source = consultingReportSource;
    if (!source || consultingReportNode('consultingReportNextAction').disabled) return;
    const { action } = currentReportStep(source);
    if (action === 'conversation') {
        selectConsultingReportStage('strategy');
        const panel = consultingReportNode('consultingStrategyConversation');
        panel.open = true;
        panel.querySelector('summary').focus();
        return;
    }
    if (action === 'strategy') {
        selectConsultingReportStage('strategy');
        strategyField('reportType').focus();
        return;
    }
    if (action === 'vocational') {
        selectConsultingReportStage('strategy');
        consultingReportNode('consultingVocationalChoices').querySelector('input,button')?.focus();
        return;
    }
    if (action === 'edit') return openConsultingReportSummaryEditor();
    if (action === 'recheck') return reloadConsultingReportSource();
    if (action === 'current') {
        if (await loadConsultingReportSource(source.caseId) && !consultingReportNode('consultingWorkspaceReport').hidden) {
            consultingReportNode('consultingReportSummaryEditor').open = false;
            consultingReportNode('consultingReportSourceDetails').open = false;
            consultingReportNode('consultingReportNextTitle').focus();
        }
        return;
    }
    if (action === 'scores') {
        return openConsultingReportScoreReview();
    }
    if (action === 'calculate') {
        selectConsultingReportStage('portfolio');
        if (source.sourceStatus.status === 'current') return calculateConsultingReportFacts();
        return freezeConsultingReportSource(true);
    }
    if (action === 'agreement') {
        selectConsultingReportStage('portfolio');
        const panel = consultingReportNode('consultingReportAgreementReview');
        if (!panel) {
            selectConsultingReportStage('strategy', true);
            return;
        }
        panel.open = true;
        const heading = panel.querySelector('summary');
        heading.focus({ preventScroll: true });
        heading.scrollIntoView({ block: 'center' });
        return;
    }
    if (action === 'plans') selectConsultingReportStage('portfolio', true);
    if (action === 'refreshContent') {
        selectConsultingReportStage('preview', true);
        return refreshConsultingReportContent();
    }
    if (action === 'content') selectConsultingReportStage('preview', true);
    if (action === 'review') selectConsultingReportStage('review', true);
    if (action === 'generate') {
        return generateConsultingReportFromPortfolio();
    }
}

function updateConsultingReportSourceButtons() {
    const calculating = consultingReportPortfolioBusy || (typeof consultingReportPdfBusy !== 'undefined' && consultingReportPdfBusy) || typeof consultingReportApprovalBusy !== 'undefined' && consultingReportApprovalBusy || typeof consultingReportRevisionBusy !== 'undefined' && consultingReportRevisionBusy || typeof consultingReportFactsBusy !== 'undefined' && consultingReportFactsBusy || typeof consultingReportContentBusy !== 'undefined' && consultingReportContentBusy;
    const editable = consultingReportSource?.canEdit === true && !consultingReportSourceBusy && !calculating;
    consultingReportNode('consultingReportReload').disabled = consultingReportSourceBusy || consultingReportPortfolioBusy;
    consultingReportNode('consultingReportSummaryFields').disabled = !editable;
    strategyBoard().disabled = !editable;
    consultingReportNode('consultingReportSaveSummary').disabled = !editable;
    consultingReportNode('consultingReportSummaryVersion').disabled = consultingReportSourceBusy || calculating;
    consultingReportNode('consultingReportFreezeSource').disabled = !editable || consultingReportSourceDirty || !consultingReportSource?.readiness?.canFreeze || !consultingReportSource?.currentSummaryRevision || reportAdmissionUnavailable(consultingReportSource?.reportFacts);
    consultingReportNode('consultingReportDirty').textContent = consultingReportSourceDirty ? '저장하지 않은 변경사항이 있습니다.' : '';
    const draftStart = consultingReportNode('consultingReportDraftStart');
    draftStart.disabled = !editable || !consultingReportSource?.canDraftConsultation || consultingReportDraftBusy;
    const applied = Boolean(consultingReportDraftJobId);
    const apply = consultingReportNode('consultingReportDraftApply'), save = consultingReportNode('consultingReportDraftSave');
    apply.hidden = applied || !consultingReportDraft?.result;
    apply.disabled = !editable || consultingReportDraftBusy || apply.hidden;
    save.hidden = !applied || reportDraftMissingFields().length > 0;
    save.disabled = !editable || save.hidden;
    consultingReportNode('consultingReportDraftEdit').hidden = !applied;
    if (typeof updateConsultingReportFactsButton === 'function') updateConsultingReportFactsButton();
    if (typeof updateConsultingReportContentButtons === 'function') updateConsultingReportContentButtons();
    if (typeof updateConsultingReportRevisionButtons === 'function') updateConsultingReportRevisionButtons();
    if (typeof updateConsultingReportApprovalButtons === 'function') updateConsultingReportApprovalButtons();
    if (typeof updateConsultingReportPdfButtons === 'function') updateConsultingReportPdfButtons();
    updateConsultingReportPortfolioButtons();
    renderConsultingReportNextStep(calculating || consultingReportSourceBusy);
}
function markConsultingReportSourceDirty() {
    if (!consultingReportSource?.canEdit || consultingReportSourceBusy) return;
    if (consultingReportDraftJobId) renderConsultingReportDraft(consultingReportDraft);
    updateStrategyLines();
    consultingReportSourceDirty = true; updateConsultingReportSourceButtons();
}
let consultingReferenceTimer = null;
let consultingReferenceRequest = null;
let consultingReferenceRecord = null;
const consultingReferenceLabels = Object.freeze({
    empty:'미입력', submitted:'입력 완료 · 확인 대기', confirmed:'확정', requested:'재입력 요청 중', unavailable:'상태 확인 필요'
});
function displayConsultingReferenceStatus(node,status,prefix = '') {
    node.textContent = prefix + (Object.hasOwn(consultingReferenceLabels,status) ? consultingReferenceLabels[status] : '상태 확인 필요');
    node.dataset.phase = status === 'confirmed' ? 'completed' : ['requested','unavailable'].includes(status) ? 'attention' : '';
}

function clearConsultingReference(hide = true) {
    clearTimeout(consultingReferenceTimer);
    consultingReferenceRequest?.abort();
    consultingReferenceRequest = null;
    consultingReferenceRecord = null;
    const box = consultingReportNode('consultingReferenceBox');
    if (!box) return;
    box.hidden = hide;
    const button = consultingReportNode('consultingReferenceToggle'), value = consultingReportNode('consultingReferenceValue');
    button.setAttribute('aria-expanded', 'false');
    button.textContent = '진학사 계정 확인';
    value.hidden = true;
    value.textContent = '';
    consultingReportNode('consultingReferenceNotice').textContent = '';
    for (const id of ['consultingReferenceConfirm','consultingReferenceReentry']) {
        const action = consultingReportNode(id);
        action.hidden = true;
        action.disabled = false;
    }
    consultingReportNode('consultingReferenceReentry').textContent = '재입력 알림톡 보내기';
    if (hide) consultingReportNode('consultingReferenceStatus').textContent = '';
}

function renderStudentReference(data,reportAllowed = false) {
    const status = data?.student?.referenceStatus;
    const visible = Boolean(data?.case?.caseId && !data.readOnly && !data.case.serviceHold
        && (reportAllowed || Object.hasOwn(consultingReferenceLabels,status)));
    clearConsultingReference(!visible);
    if (visible && status) displayConsultingReferenceStatus(consultingReportNode('consultingReferenceStatus'),status);
}
function updateStudentReference(status) {
    if (!Object.hasOwn(consultingReferenceLabels,status)) return;
    if (consultingWorkspaceStudent.student.referenceStatus !== status) markConsultingDirectoryChanged();
    consultingWorkspaceStudent.student.referenceStatus = status;
    displayConsultingReferenceStatus(consultingReportNode('consultingReferenceStatus'),status);
}
async function toggleConsultingReference() {
    if (consultingReferenceRequest) { clearConsultingReference(false); return; }
    const student = consultingWorkspaceStudent;
    const caseId = student?.case?.caseId;
    if (!caseId || student.readOnly || consultingReportNode('consultingReferenceBox').hidden) return;
    const button = consultingReportNode('consultingReferenceToggle'), value = consultingReportNode('consultingReferenceValue');
    const notice = consultingReportNode('consultingReferenceNotice');
    const request = new AbortController();
    consultingReferenceRequest = request;
    button.setAttribute('aria-expanded','true');
    button.textContent = '계정 숨기기';
    value.hidden = false; value.textContent = '확인 중…'; notice.textContent = '';
    const stillCurrent = () => !request.signal.aborted && consultingReferenceRequest === request && student === consultingWorkspaceStudent;
    try {
        const result = await requestConsultingAdmin('admin_get_report_reference_id',{caseId,review:true},request.signal);
        if (!stillCurrent()) return;
        if (result.caseId !== caseId || !(result.loginId === null || typeof result.loginId === 'string')) throw new Error();
        updateStudentReference(result.status);
        value.textContent = result.loginId === null
            ? (result.status === 'requested'
                ? '미입력 상태에서 입력 요청 알림톡을 보냈습니다.'
                : '등록한 계정이 없습니다. 보고서는 그대로 전달할 수 있습니다.')
            : result.loginId;
        const reentryButton = consultingReportNode('consultingReferenceReentry');
        if (result.status === 'submitted' && result.loginId && result.version) {
            consultingReferenceRecord = {caseId,version:result.version};
            consultingReportNode('consultingReferenceConfirm').hidden = false;
            reentryButton.textContent = '재입력 알림톡 보내기';
            reentryButton.hidden = result.canRequest !== true;
            notice.textContent = '계정이 유효한지 직접 확인한 뒤 확정해 주세요.';
        } else if (result.status === 'empty' && result.canRequest === true) {
            consultingReferenceRecord = {caseId,version:null};
            reentryButton.textContent = '입력 요청 알림톡 보내기';
            reentryButton.hidden = false;
            notice.textContent = '미입력 상태입니다. 필요하면 진학사 계정 입력 요청 알림톡을 보낼 수 있습니다.';
        } else if (result.status === 'requested') {
            notice.textContent = result.delivery === 'pending' ? '알림톡 발송 대기 중입니다.' :
                result.delivery === 'accepted' ? (result.loginId === null
                    ? '알림톡 발송이 접수됐습니다. 학생이 계정을 입력하면 확인 대기로 바뀝니다.'
                    : '알림톡 발송이 접수됐습니다. 학생이 다시 입력하면 확인 대기로 바뀝니다.') :
                result.delivery === 'skipped' ? '학생 또는 상담 상태가 바뀌어 발송을 건너뛰었습니다.' :
                '알림톡 발송 결과를 확인할 수 없습니다. 발송 내역을 확인해 주세요.';
        }
    } catch {
        if (stillCurrent()) value.textContent = '계정을 확인하지 못했습니다. 보고서 전달에는 영향이 없습니다.';
    }
    if (stillCurrent()) consultingReferenceTimer = setTimeout(() => clearConsultingReference(false),30000);
}

async function reviewConsultingReference(action) {
    const record = consultingReferenceRecord, request = consultingReferenceRequest;
    const student = consultingWorkspaceStudent;
    if (!record || !request || record.caseId !== student?.case?.caseId || student.readOnly || !['request','confirm'].includes(action)) return;
    const send = action === 'request';
    const emptyRequest = send && record.version === null;
    if (send && consultingReportNode('consultingReferenceReentry').hidden) return;
    if (!window.confirm(emptyRequest
        ? '아직 진학사 계정을 입력하지 않은 학생입니다. 신청서에 등록된 연락처로 진학사 계정 입력 요청 알림톡을 보낼까요? 미입력 상태에서는 한 번만 요청할 수 있습니다.'
        : send ? '신청서에 등록된 연락처로 진학사 계정 재입력 알림톡을 보낼까요? 같은 등록 건에는 한 번만 요청할 수 있습니다.' :
        '등록한 계정이 유효한지 직접 확인하셨나요? 현재 계정을 확정합니다.')) return;
    if (request.signal.aborted || consultingReferenceRecord !== record) return;
    consultingReferenceRecord = null;
    clearTimeout(consultingReferenceTimer);
    consultingReportNode('consultingReferenceConfirm').disabled = true;
    consultingReportNode('consultingReferenceReentry').disabled = true;
    consultingReportNode('consultingReferenceValue').textContent = '처리 중…';
    const notice = consultingReportNode('consultingReferenceNotice');
    notice.textContent = '';
    const stillCurrent = () => !request.signal.aborted && consultingReferenceRequest === request && student === consultingWorkspaceStudent;
    markConsultingDirectoryChanged();
    try {
        const result = await requestConsultingAdmin('admin_review_report_reference_id',{...record,action},request.signal);
        if (!stillCurrent()) return;
        const versionOk = emptyRequest ? typeof result.version === 'string' && result.version.length > 0 : result.version === record.version;
        if (result.caseId !== record.caseId || !versionOk || result.status !== (send ? 'requested' : 'confirmed')) throw new Error();
        clearConsultingReference(false);
        updateStudentReference(result.status);
        notice.textContent = emptyRequest
            ? '입력 요청 알림톡을 발송 대기열에 등록했습니다. 계정 확인을 눌러 발송 상태를 확인할 수 있습니다.'
            : send ? '재입력 알림톡을 발송 대기열에 등록했습니다. 계정 확인을 눌러 발송 상태를 확인할 수 있습니다.'
            : '계정을 확정했습니다. 학생이 수정하면 다시 확인해야 합니다.';
    } catch (error) {
        if (!stillCurrent()) return;
        clearConsultingReference(false);
        updateStudentReference('unavailable');
        notice.textContent = error?.status === 409 ? '이미 처리했거나 계정이 바뀌었습니다. 계정 확인을 눌러 최신 상태를 확인해 주세요.' :
            '처리 결과를 확인하지 못했습니다. 계정 확인을 다시 눌러 최신 상태를 확인해 주세요.';
    }
}
function concealStudentReference() {
    if (consultingReferenceRequest) clearConsultingReference(false);
}
document.addEventListener('visibilitychange', () => {
    if (document.hidden) concealStudentReference();
});

function resetConsultingReportSource() {
    closeStrategySearches();
    clearConsultingReference();
    consultingReportSourceGeneration++;
    resetConsultingReportDraft();
    consultingReportSourceRequest?.abort(); consultingReportSourceRequest = null;
    consultingReportSource = null; consultingReportSourceBusy = false; consultingReportSourceDirty = false;
    consultingReportStage = null;
    setConsultingReportReviewLayout(false);
    closeConsultingReportScoreReview();
    setConsultingReportScoreStatus('');
    if (typeof resetConsultingReportFacts === 'function') resetConsultingReportFacts();
    if (typeof resetConsultingReportContent === 'function') resetConsultingReportContent();
    consultingReportNode('consultingReportSummaryForm').reset();
    strategyConfirmed = false;
    strategyEdited = false;
    strategyBaseline = '';
    consultingReportNode('consultingStrategyConversation').refresh = null;
    consultingReportNode('consultingConversationHistory').ontoggle = null;
    consultingReportNode('consultingStrategyFinal').reviewStamp = null;
    consultingReportNode('consultingDecisionOverview').replaceChildren();
    for (const id of ['consultingConversationHistory','consultingDecisionCount','consultingStrategyPending','consultingStrategyFinal','consultingStrategyConversation','consultingStrategyChoices','consultingStrategyExclusions','consultingFollowUps','consultingVocationalChoices','consultingStrategyReviewLine','consultingStrategyTransfer','consultingStrategyLine','consultingLimitsLine','consultingPlanLine','consultingStrategyNotice','consultingFollowUpStatus']) consultingReportNode(id).replaceChildren();
    for (const field of strategyBoard().querySelectorAll('input,textarea')) field.value = '';
    consultingReportNode('consultingReportSummaryEditor').open = false;
    consultingReportNode('consultingReportSourceDetails').open = false;
    for (const details of consultingReportNode('consultingReportSummaryForm').querySelectorAll('details')) details.open = false;
    consultingReportNode('consultingReportContentPanel').hidden = true;
    consultingReportNode('consultingReportSessionLink').removeAttribute('href');
    for (const id of ['consultingReportReadiness', 'consultingReportQuestions', 'consultingReportClarifications', 'consultingReportComparisons', 'consultingReportEvidence', 'consultingReportAppliedValues', 'consultingReportSurveyChangesBody']) consultingReportNode(id).replaceChildren();
    consultingReportNode('consultingReportSourceBody').hidden = true;
    consultingReportNode('consultingWorkspaceReport').setAttribute('aria-busy', 'false');
    consultingReportNode('consultingReportSourceNotice').textContent = '';
    consultingReportNode('consultingReportSummaryMeta').textContent = '';
    consultingReportNode('consultingReportSessionMeta').textContent = '';
    consultingReportNode('consultingReportSurveyChanges').hidden = true;
    consultingReportNode('consultingReportSummaryVersion').replaceChildren(new Option('현재 정리', ''));
    consultingReportNode('consultingReportLegacyTools').hidden = false;
    consultingReportNode('consultingReportLegacyTools').open = false;
    consultingReportNode('consultingStudentReport').disabled = false;
    updateConsultingReportSourceButtons(); reportSourceMessage('');
}

function renderReportSourceQuestions(data, content) {
    const body = consultingReportNode('consultingReportQuestions'); body.replaceChildren();
    const omitted = reportSourceElement('details', undefined, 'consulting-original');
    omitted.append(reportSourceElement('summary', '참고로 분류한 항목'));
    for (const q of data.questions) {
        const saved = content.questions.find(row => row.id === q.id);
        const isOptional = data.optionalQuestionIds?.includes(q.id);
        const row = reportSourceElement('div', undefined, 'consulting-report-source-entry'); row.dataset.questionId = q.id;
        const answer = reportSourceInput(saved?.answer, 2500, true); answer.dataset.answer = '';
        const choices = [['answered', '상담에서 답변함'], ['open', '추가 확인 필요']];
        if (data.canDraftConsultation || isOptional || saved?.status === 'omitted') choices.push(['omitted', '보고서에서 제외']);
        const status = reportSourceSelect(choices, saved?.status ?? (isOptional ? 'omitted' : data.canDraftConsultation ? 'open' : undefined)); status.dataset.answerStatus = '';
        row.append(reportSourceElement('p', q.question), reportSourceLabel('질문에 대한 답변·확인 내용', answer), reportSourceLabel('답변 상태', status));
        (status.value === 'omitted' ? omitted : body).append(row);
    }
    if (!body.children.length) body.append(reportSourceElement('p', '별도로 정리할 질문이 없습니다.'));
    if (omitted.children.length > 1) body.append(omitted);
}

function reportDraftStatus(text, state = '') { consultingWorkspaceStatus('consultingReportDraftStatus', text, state); }
const reportDraftDetailLabels = { flexibleConditions: '조정 가능한 조건', rationale: '상담 판단 근거', furtherChecks: '후속 확인 항목' };

function reportDraftMissingFields() {
    const fields = consultingReportNode('consultingReportSummaryForm').elements, missing = [];
    const requireValue = (field, label) => { if (!field.value.trim()) missing.push({ field, label }); };
    requireValue(fields.conclusion, '상담 결론');
    const vocational = strategyField('reportType').value === 'vocational';
    if (!vocational) requireValue(fields.requiredConditions, '반드시 지킬 조건이 없다면 ‘필수 조건 없음’을 선택하세요.');
    if (fields.unresolvedStatus.value === 'unconfirmed') missing.push({ field: fields.unresolvedStatus, label: '미해결 질문 여부' });
    if (fields.unresolvedStatus.value === 'open') requireValue(fields.unresolvedDetail, '남은 질문');
    if (!vocational && fields.riskTolerance.value !== 'unconfirmed') requireValue(fields.riskReason, '지원 성향을 확인한 이유');
    for (const row of consultingReportNode('consultingReportQuestions').querySelectorAll('[data-question-id]')) {
        if (row.querySelector('[data-answer-status]').value !== 'omitted') requireValue(row.querySelector('[data-answer]'), '질문별 답변');
    }
    return missing;
}

function resetConsultingReportDraft() {
    clearTimeout(consultingReportDraftTimer);
    consultingReportDraftTimer = null;
    consultingReportDraft = null; consultingReportDraftBusy = false; consultingReportDraftJobId = null;
    consultingReportDraftAction = '';
    consultingReportNode('consultingReportSummaryEditor').hidden = false;
    consultingReportNode('consultingReportDraftSources').textContent = '';
    consultingReportNode('consultingReportDraftSources').hidden = true;
    consultingReportNode('consultingReportDraftPreview').hidden = true;
    consultingReportNode('consultingReportDraftItems').replaceChildren();
    reportDraftStatus('');
}

function renderConsultingReportDraft(draft) {
    const root = consultingReportNode('consultingReportDraftItems'), source = consultingReportSource;
    const applied = Boolean(consultingReportDraftJobId);
    const result = applied ? collectConsultingReportSummary() : draft.result;
    if (applied) renderConsultingReportDirections(source, result);
    const expanded = new Set([...root.querySelectorAll('details[open]')].map(node => node.firstChild.textContent));
    const labels = { answered: '답변 확인', open: '추가 확인 필요' };
    root.replaceChildren();
    const appendDraftItem = (parent, label, text) => {
        const item = reportSourceElement('div', undefined, 'consulting-report-draft-item');
        item.append(reportSourceElement('h4', label), reportSourceElement('p', text));
        parent.append(item);
    };
    const portfolio = reviewedPortfolioDraft(draft);
    if (portfolio) {
        for (const row of portfolio.choices) {
            appendDraftItem(root, strategyGroupNames[row.group] + ' 상담 후보',
                [row.school, row.major, '근거 발언 ' + row.refs.length + '건'].filter(Boolean).join(' · '));
        }
        if (source.conversationPlan && !source.conversationPlan.plans?.length) {
            for (const hint of draft.result.portfolio?.choices || []) {
                if (portfolio.choices.some(c => c.group === hint.group && c.refs.some(id => hint.refs.includes(id)))) continue;
                appendDraftItem(root, strategyGroupNames[hint.group] + ' 문맥 확인 필요', [hint.school,hint.major,'근거 발언 ' + hint.refs.length + '건',
                    '다른 발언과 대조가 필요해 자동 입력에서 제외했습니다.'].filter(Boolean).join(' · '));
            }
        }
        const direction = portfolio.orientation;
        if (direction.refs.length) appendDraftItem(root, '지원 전략 제안',
            [consultingReportLabels[direction.direction], direction.stableMode !== 'none' && stableProposalLabel(direction),
                '근거 발언 ' + direction.refs.length + '건'].filter(Boolean).join(' · '));
        if (draft.segments && (portfolio.choices.length || direction.refs.length)) {
            appendDraftItem(root, '최종 의사 확인', '여러 구간에서 찾은 제안입니다. 뒤에 철회하거나 변경한 내용이 있는지 원문을 확인하세요.');
        }
    }
    if (result.conclusion) appendDraftItem(root, '상담 결론', result.conclusion);
    if (result.requiredConditions) appendDraftItem(root, '필수 조건', result.requiredConditions);
    const details = reportSourceElement('details', undefined, 'consulting-original');
    details.append(reportSourceElement('summary', '지원 조건과 판단 근거'));
    for (const [field, label] of Object.entries(reportDraftDetailLabels)) {
        const text = applied ? result[field] : result.decisionDetails?.[field]?.text;
        if (text) appendDraftItem(details, label, text);
    }
    if (details.childElementCount > 1) root.append(details);
    const questions = reportSourceElement('details', undefined, 'consulting-original consulting-report-draft-questions');
    questions.append(reportSourceElement('summary', '질문과 답변'));
    for (const item of result.questions) {
        if (item.status === 'omitted') continue;
        const question = source.questions.find(row => row.id === item.id);
        if (!question) continue;
        const row = reportSourceElement('div', undefined, 'consulting-report-draft-item');
        row.append(reportSourceElement('p', labels[item.status], 'consulting-report-draft-label'),
            reportSourceElement('p', question.question, 'consulting-report-draft-question'), reportSourceElement('p', item.answer));
        questions.append(row);
    }
    if (questions.childElementCount > 1) root.append(questions);
    const open = applied ? (result.unresolved.status === 'open' ? result.unresolved.detail.split('\n').filter(Boolean) : [])
        : result.openIssues.map(item => item.issue);
    if (open.length) {
        const issues = reportSourceElement('ul', undefined, 'consulting-report-draft-issues');
        for (const issue of open) issues.append(reportSourceElement('li', issue));
        const section = reportSourceElement('section');
        section.append(reportSourceElement('h4', '추가로 확인할 내용'), issues);
        root.append(section);
    }
    const refs = reportSourceElement('details', undefined, 'consulting-original');
    const evidence = draft.result.evidence;
    const answers = evidence.filter(item => item.role === 'counselor').length;
    const note = evidence.some(item => item.role === 'note');
    refs.append(reportSourceElement('summary', `초안에 인용된 기록 · 상담사 메시지 ${answers}건 · 메모 ${note ? '인용' : '미인용'}`));
    const role = row => ({ student:'학생',counselor:'상담사',note:row.id === 'NOTE' ? '상담사 메모' : '검토된 외부 기록' }[row.role]);
    for (const item of evidence) {
        const uses = [draft.result.refs?.includes(item.id) && '결론·조건',
            ...Object.entries(draft.result.decisionDetails || {}).filter(([,field]) => field.refs?.includes(item.id)).map(([key]) => reportDraftDetailLabels[key]),
            ...draft.result.questions.filter(q => q.refs?.includes(item.id)).map(q => source.questions.find(r => r.id === q.id)?.question)].filter(Boolean);
        const label = [role(item),item.at && formatConsultingDate(item.at),...uses].filter(Boolean).join(' · ');
        if (item.role === 'note' || !item.excerpt) refs.append(reportSourceElement('p', label));
        else {
            const near = reportSourceElement('details');
            near.append(reportSourceElement('summary',label));
            near.append(reportSourceElement('p',item.excerpt));
            refs.append(near);
        }
    }
    if (draft.result.revisions?.length) {
        const revisions = reportSourceElement('details',undefined,'consulting-original');
        revisions.append(reportSourceElement('summary','구간별 차이 ' + draft.result.revisions.length + '건 · 최종 의사 확인 필요'));
        for (const item of draft.result.revisions) {
            const label = ({conclusion:'상담 결론',requiredConditions:'필수 조건',...reportDraftDetailLabels})[item.label] ||
                source.questions.find(q => q.id === item.label)?.question || '상담 의견';
            appendDraftItem(revisions,label,'앞 구간 · ' + item.before + '\n' + item.segment + '번째 구간 · ' + item.after);
        }
        root.prepend(revisions);
    }
    if (evidence.length) root.append(refs);
    else root.append(reportSourceElement('p', '인용할 수 있는 상담 기록이 없습니다. 결론과 답변을 확인하세요.', 'consulting-caption'));
    for (const node of root.querySelectorAll('details')) node.open = expanded.has(node.firstChild.textContent);
    consultingReportNode('consultingReportDraftPreview').hidden = false;
    consultingReportNode('consultingReportDraftTitle').textContent = applied ? '상담 정리 · 저장 전' : '자동 정리 제안';

}

function requestConsultingReportDraft() {
    if (!consultingReportSource?.canDraftConsultation || consultingReportNode('consultingReportDraftStart').disabled) return;
    return pollConsultingReportDraft(consultingReportSource, consultingReportSourceGeneration, consultingReportDraftAction || 'queue');
}

async function pollConsultingReportDraft(source, generation, action = 'initial', started = Date.now()) {
    const { caseId } = source;
    const current = () => generation === consultingReportSourceGeneration && consultingReportSource === source;
    const editor = consultingReportNode('consultingReportSummaryEditor');
    const fresh = () => !source.summary && !consultingReportSourceDirty && !source.currentSummaryRevision;
    const request = async () => {
        const draft = await requestConsultingAdmin('admin_get_report_consultation_draft', { caseId }, consultingReportSourceRequest.signal);
        if (!current()) return null;
        if (draft.caseId !== caseId || draft.summaryRevision !== source.currentSummaryRevision || draft.surveyDigest !== source.surveyDigest) {
            throw new Error('상담 정리나 조사서가 바뀌었습니다. 작성 자료를 새로고침해주세요.');
        }
        return draft;
    };
    const queue = retry => requestConsultingAdmin('admin_queue_report_consultation_draft', { caseId, retry }, consultingReportSourceRequest.signal);
    if (!current()) return;
    consultingReportDraftBusy = true;
    if (action !== 'poll') {
        if (fresh()) { editor.open = false; editor.hidden = true; }
        updateConsultingReportSourceButtons();
        reportDraftStatus('완료한 서면상담의 정리 상태를 확인하고 있습니다.');
    }
    consultingReportDraftAction = 'check';
    try {
        if (action === 'queue' || action === 'retry') await queue(action === 'retry');
        if (!current()) return;
        let draft = await request();
        if (!draft || !current()) return;
        if (draft.status === 'not_requested' && action === 'initial' && fresh()) {
            reportDraftStatus('상담사 답변과 저장된 메모로 초안을 요청하고 있습니다.');
            await queue(false);
            if (!current()) return;
            draft = await request();
            if (!draft || !current()) return;
        }
        const coverage = draft.inputCoverage;
        const sources = consultingReportNode('consultingReportDraftSources');
        sources.hidden = !coverage;
        if (coverage) sources.textContent = `자동 정리 자료 · 상담사 메시지 ${coverage.counselorMessages}건 · 학생 메시지 ${coverage.studentMessages}건 · 상담사 메모 ${coverage.hasNote ? '포함' : '없음'}`;
        if (draft.segments) {
            const {done,count,range} = draft.segments;
            const active = done < count && range ? ' · ' + (draft.status === 'failed' ? '중단' : '확인 중') + ' ' + range.from + '–' + range.through + '번째 발언' : '';
            sources.hidden = false;
            sources.textContent += ' · ' + count + '구간 중 ' + done + '구간 완료' + active;
        }
        if (draft.status === 'completed' && draft.result && draft.jobId) {
            consultingReportDraft = draft;
            if (fresh() && !consultingReportSourceBusy && !draft.result.requiresReview) fillConsultingReportDraft();
            else {
                renderConsultingReportDraft(draft);
                reportDraftStatus(draft.result.requiresReview ? '긴 상담을 나눠 정리했습니다. 구간별 근거에서 마지막 합의와 변경 내용을 대조한 뒤 빈 항목만 채워주세요.'
                    : '기존 내용을 유지했습니다. 아래 제안을 확인하고 비어 있는 항목만 채울 수 있습니다.');
            }
        } else if (draft.errorCode === 'AI_DISABLED') {
            reportDraftStatus('자동 정리 기능이 꺼져 있습니다. 운영 설정을 확인한 뒤 상태를 다시 확인하세요.', 'error');
        } else if (['pending', 'processing'].includes(draft.status)) {
            const elapsed = Date.now() - started;
            const delayed = Math.max(elapsed, Date.now() - (Date.parse(draft.requestedAt) || started)) >= 180000;
            const waiting = draft.status === 'pending';
            let status = '상담사 답변과 메모를 정리하고 있습니다.';
            if (waiting) status = draft.attempts > 0 ? '상담 정리 재처리를 기다리고 있습니다.' : '상담 기록을 접수했습니다. 처리 시작을 기다리고 있습니다.';
            if (waiting && delayed && draft.attempts === 0) status += ' 아직 처리가 시작되지 않았습니다. 보고서 자동 처리 일정을 확인해주세요.';
            if (elapsed >= 600000) {
                reportDraftStatus(status + ' 자동 확인을 멈췄습니다. 상태를 다시 확인해도 중복 요청되지 않습니다.', 'error');
                return;
            }
            if (delayed) editor.hidden = false;
            reportDraftStatus(status + (delayed ? ' 처리가 지연되고 있어 계속 확인합니다. 필요하면 아래에서 먼저 작성할 수 있습니다.' : ' 완료되면 자동으로 채워집니다.'));
            consultingReportDraftTimer = setTimeout(() => {
                consultingReportDraftTimer = null;
                void pollConsultingReportDraft(source, generation, 'poll', started);
            }, delayed ? 20000 : waiting ? 10000 : 5000);
        } else if (['failed', 'stale'].includes(draft.status)) {
            consultingReportDraftAction = 'retry';
            const message = draft.status === 'stale' ? '원자료가 바뀌어 이전 초안을 사용할 수 없습니다.'
                : draft.errorCode?.startsWith('AI_CONSULTATION_DRAFT_INVALID') ? '초안의 내용이나 근거를 검증하지 못했습니다.' : '상담 정리 초안을 만들지 못했습니다.';
            reportDraftStatus(message + (draft.segments?.done ? ' 마친 구간은 보관했습니다. 중단된 구간부터 다시 요청할 수 있습니다.' : ' 기록을 다시 입력하지 않고 초안을 재요청할 수 있습니다.'), 'error');
        } else if (draft.status === 'not_requested') {
            consultingReportDraftAction = 'queue';
            reportDraftStatus('저장한 내용을 유지하고 상담 기록으로 보완할 수 있습니다.');
        } else reportDraftStatus('초안을 확인하지 못했습니다. 작성 자료를 새로고침해주세요.', 'error');
    } catch (error) {
        if (current()) reportDraftStatus(error.message || '초안 상태를 확인하지 못했습니다.', 'error');
    } finally {
        if (current() && !consultingReportDraftTimer) {
            editor.hidden = false;
            consultingReportDraftBusy = false;
            updateConsultingReportSourceButtons();
        }
    }
}

function conversationChoiceLabel(item) {
    return [strategyGroupNames[item.group], item.school, item.campus, item.major, item.track].filter(Boolean).join(' · ');
}

function conversationMatch(current, proposed) {
    const key = text => (text || '').normalize('NFKC').replace(/\s/g,'').toLowerCase();
    const school = text => key(text).replace(/여자대학교$/u,'여대').replace(/대학교$/u,'대');
    return school(current.school) === school(proposed.school) &&
        ['major','campus','track','unitId'].every(k => !proposed[k] || key(current[k]) === key(proposed[k]));
}

function conversationButton(text, click, accessible, primary = false) {
    const node = reportSourceElement('button',text,'consulting-btn consulting-btn-' + (primary ? 'primary' : 'secondary'));
    node.type = 'button';
    if (accessible) node.setAttribute('aria-label',accessible);
    node.addEventListener('click',click);
    return node;
}

function markConversationDecision(status) {
    const control = status.nextElementSibling;
    control.dataset.checked = status.dataset.decision;
    control.textContent = strategyGroupNames[status.dataset.planGroup] + ' 확인 완료';
    control.disabled = true;
}

function conversationEvidence(value = '') {
    return value.replace(/상담 원문 M\d+(?:, M\d+)*/gu, match => '서면상담 발언 ' + match.match(/M\d+/gu).length + '건');
}

function conversationSpeaker(row) {
    return [row.role === 'student' ? '학생' : '상담사', row.at && formatConsultingDate(row.at)].filter(Boolean).join(' · ');
}

function renderConversationPlan(source) {
    const review = source.conversationPlan;
    const panel = consultingReportNode('consultingStrategyConversation');
    const history = consultingReportNode('consultingConversationHistory');
    panel.replaceChildren();
    panel.refresh = null;
    history.ontoggle = null;
    history.replaceChildren();
    history.open = false;
    history.hidden = panel.hidden = !review || !source.canEdit;
    if (panel.hidden) return;
    const el = reportSourceElement;
    const plans = review.plans || [];
    const pref = review.preference;
    const choices = consultingReportNode('consultingStrategyChoices');
    const rowsFor = group => [...choices.children].filter(row=>row.dataset.group === group);
    const initial = readStrategyRows('consultingStrategyChoices');
    const previous = source.reportFacts?.record?.result;
    const locks = source.reportFacts?.portfolio?.locks || [];
    const selected = (list,group) => list.filter(x=>x.group === group && x.status === 'agreed');
    const signature = items => JSON.stringify(items.map(({school,major,campus,track,unitId})=>[school,major,campus,track,unitId]));
    const sourceByGroup = new Map();
    const storedOrigins = new Map(initial.filter(x=>x.status === 'agreed' && /^상담안 [ABC] · /u.test(x.evidence)).map(x=>[x.group,x.evidence.split(' · ')[0]]));
    const byGroup = new Map();
    const groupNames = Object.entries(strategyGroupNames);
    const proposals = el('div',undefined,'consulting-decision-list');
    const cards = el('div',undefined,'consulting-decision-list');
    const progress = el('p','','consulting-decision-progress');
    progress.setAttribute('aria-live','polite');
    let preview = pref && !pref.superseded ? plans.find(p=>p.key === pref.key) : null;
    let showAll = false;
    const decision = (plan,group) => plan?.decisions.find(d=>d.group === group);
    const short = item => [item.school,item.campus,item.major,item.track].filter(Boolean).join(' ');
    const describe = d => d?.choices.map(short).join(' / ') || (d ? '후보 확인 필요' : '언급 없음');
    const notice = el('p','','consulting-caption');
    panel.append(el('summary','상담안 비교와 군별 결정'),notice,proposals,progress,cards);
    panel.open = review.needsReview && !review.reviewed;
    notice.textContent = plans.length ? [pref && !pref.superseded ? '학생이 상담안 ' + pref.key + ' 선택' : '학생 선택 확인 필요',
        '합의한 후보를 먼저 배치합니다. 다른 상담안은 대안으로 비교하며 아래 ‘후보 검색·직접 입력과 보고서 배치’에서 순서를 바꿀 수 있습니다.'].join(' · ')
        : '학생이 동의한 후보만 선택하세요. 학과가 정해지지 않았다면 대학만 지정할 수 있습니다.';
    if (review.reviewed && review.hasOptions === false) panel.append(el('p','저장된 이전 전략입니다. 대안까지 비교하려면 전략을 다시 확인·저장하고 작성 기준을 새로 확정해 주세요.','consulting-caption'));
    const extracted = review.appliedLimits;
    if (extracted?.length) panel.append(el('p','저장된 제외·철회 조건 · ' + extracted.map(c=>[Object.fromEntries(groupNames)[c.group],short(c)].filter(Boolean).join(' ')).join(' / '),'consulting-caption'));
    if (review.unclear) panel.append(el('p','범위가 불명확하거나 합의와 충돌하는 조건이 있습니다. 꼭 지킬 조건과 군별 합의를 확인하세요.','consulting-caption'));
    function compare() {
        if (!plans.length) return;
        proposals.replaceChildren();
        const common = groupNames.filter(([g])=>plans.length > 1 && plans.every(p=>decision(p,g)?.choices.length && !decision(p,g)?.comparison?.length &&
            describe(decision(p,g)) === describe(decision(plans[0],g))));
        if (common.length) {
            const toggle = conversationButton(showAll ? '차이만 보기' : '전체 조합 보기',()=>{showAll=!showAll;compare();proposals.querySelector('button').focus();});
            const line = el('div',undefined,'consulting-strategy-actions');
            line.append(el('span','공통 · ' + common.map(([g,n])=>n+' '+describe(decision(plans[0],g))).join(' · ')),toggle);
            proposals.append(line);
        }
        for (const plan of plans) {
            const entry = el('section',undefined,'consulting-proposal');
            const heading = el('div');
            heading.append(el('strong','상담안 ' + plan.key),el('p',plan.purpose || (plan.role === 'student' ? '학생 제안' : '상담사 제안'),'consulting-caption'));
            entry.append(heading);
            const fields = el('div',undefined,'consulting-proposal-fields');
            for (const [group,name] of groupNames) {
                if (!showAll && common.some(([g])=>g === group)) continue;
                const d = decision(plan,group);
                const cell = el('div');
                cell.append(el('span',name,'consulting-caption'),el('p',describe(d)));
                if (d?.comparison?.length) cell.append(el('small','비교 대상 · '+d.comparison.map(short).join(', ')));
                fields.append(cell);
            }
            const button = conversationButton('미리보기',()=>{
                preview = preview === plan ? null : plan;
                for (const [key,node] of byGroup) node.editor.open = false;
                renderPreview();
            },'상담안 '+plan.key+' 미리보기');
            button.dataset.preview = plan.key;
            entry.append(fields,button);
            proposals.append(entry);
        }
        renderPreview();
    }
    function editGroup(group, item) {
        const detail = consultingReportNode('consultingStrategyPlan');
        const rows = rowsFor(group);
        let row = item && rows.find(r=>conversationMatch(r.readStrategyRow(),item));
        if (!row && !item) row = rows.find(r=>r.readStrategyRow().status === 'review') || rows[0];
        if (!row && choices.childElementCount >= 12) return strategyNotice('기존 후보를 정리한 뒤 추가해주세요.',true);
        detail.open = true;
        const input = row ? row.querySelector('.consulting-choice-search input') : addStrategyRow({group,...item,status:'review'},true);
        if (!row) changeReportStrategy();
        if (item && input) {
            input.value = item.school;
            input.dispatchEvent(new Event('input'));
        }
        input?.focus();
    }
    function choose(group,item,origin) {
        const rows = rowsFor(group);
        const matches = item && rows.filter(r=>r.readStrategyRow().status !== 'withdrawn' && conversationMatch(r.readStrategyRow(),item));
        const prior = matches?.filter(r=>r.readStrategyRow().status === 'agreed');
        const match = prior?.length === 1 ? prior[0] : matches?.length === 1 ? matches[0] : null;
        if (item && !match && matches.length) return strategyNotice('같은 대학의 후보가 여러 개입니다. 학과와 전형을 지정해주세요.',true);
        if (item && !match && choices.childElementCount >= 12) return strategyNotice('기존 후보를 정리한 뒤 선택해주세요.',true);
        for (const row of rows) {
            const status = row.querySelector('[data-strategy-key="status"]');
            if (row === match) status.value = 'agreed';
            else if (status.value === 'agreed') status.value = 'review';
        }
        if (item && !match) addStrategyRow({...item,status:'agreed',evidence:[origin,item.refs?.length && '상담 원문 '+item.refs.join(', ')].filter(Boolean).join(' · ')},true);
        changeReportStrategy();
        approve(group,origin);
    }
    function approve(group,origin) {
        const card = byGroup.get(group);
        if (selected(readStrategyRows('consultingStrategyChoices'),group).length > 1) {
            strategyNotice('같은 군에 두 개 이상 합의가 있습니다. 하나만 남겨주세요.',true);
            return;
        }
        const proposed = decision(preview,group);
        if (!origin && proposed?.choices.some(item=>selected(readStrategyRows('consultingStrategyChoices'),group).some(x=>conversationMatch(x,item)))) origin = '상담안 '+preview.key;
        markConversationDecision(card.status);
        if (origin) sourceByGroup.set(group,origin);
        card.editor.open = false;
        card.title.focus({preventScroll:true});
        strategyNotice('');
        panel.refresh();
    }
    function restore(group) {
        for (const row of rowsFor(group)) { row.closeChoiceSearch(); row.remove(); }
        for (const item of initial.filter(x=>x.group === group)) addStrategyRow(item,true);
        sourceByGroup.delete(group);
        const card = byGroup.get(group);
        delete card.keep.dataset.checked;
        delete card.status.dataset.decision;
        changeReportStrategy();
        card.title.focus({preventScroll:true});
    }
    function detailFor(group) {
        const recent = review.decisions?.find(row=>row.group === group);
        const proposed = decision(preview,group);
        const later = recent && (!preview || Number(recent.proof.id.slice(1)) > Number(preview.id.slice(1)));
        if (later && recent.proof.role === 'student' && ['change','request','withdrawal'].includes(recent.kind)) return recent;
        if (preview) return proposed;
        if (review.decisions) return recent;
        const prior = review.latest.find(entry=>entry.group === group);
        if (!prior) return null;
        const {last,before,reply} = prior;
        return {choices:last.choices.filter(item=>item.group === group),proof:last,before,context:reply ? [reply] : [],
            kind:last.flags.includes('change') || reply?.flags.includes('change') ? 'change' : 'mention'};
    }
    function renderPreview() {
        for (const button of proposals.querySelectorAll('[data-preview]')) {
            const active = preview?.key === button.dataset.preview;
            button.setAttribute('aria-pressed',String(active));
            button.textContent = active ? '미리보기 해제' : '미리보기';
        }
        for (const [group,card] of byGroup) {
            const {proof,editor,options} = card;
            const name = strategyGroupNames[group];
            const d = detailFor(group);
            proof.replaceChildren(el('summary','관련 발언 보기'));
            const excerpts = [d?.before,d?.proof,...(d?.context || []),preview?.key === pref?.key && pref?.proof].filter(Boolean);
            if (d && preview && d !== decision(preview,group)) excerpts.unshift(decision(preview,group)?.proof);
            const later = review.decisions?.find(row=>row.group === group && preview && Number(row.proof.id.slice(1)) > Number(preview.id.slice(1)));
            if (later && later !== d) excerpts.push(later.proof);
            for (const row of excerpts.filter(Boolean).sort((a,b)=>Number(a.id.slice(1))-Number(b.id.slice(1)))) {
                proof.append(el('strong',conversationSpeaker(row)),el('p',row.text));
            }
            proof.open = false;
            proof.hidden = !excerpts.length;
            options.replaceChildren();
            const origin = d && d === decision(preview,group) ? '상담안 '+preview.key : '';
            for (const item of d?.choices || []) {
                const line = el('div',undefined,'consulting-decision-option');
                const actions = el('div',undefined,'consulting-decision-buttons');
                const adopt = conversationButton(item.major ? '이 후보 선택' : '대학만 지정',()=>choose(group,item,origin),conversationChoiceLabel(item)+' '+(item.major ? '이 후보 선택' : '대학만 지정'),true);
                adopt.checkMatch = current => {adopt.hidden = current.some(x=>conversationMatch(x,item));};
                actions.append(adopt,conversationButton(item.major ? '다른 전형 찾기' : '학과 찾기',()=>editGroup(group,item),name+' '+item.school+' 학과 찾기'));
                line.append(el('strong',short(item)),actions);
                options.append(line);
            }
            editor.firstChild.textContent = d?.choices.length ? '변경 검토' : '후보 조정';
        }
        panel.refresh?.();
    }
    for (const [group,name] of groupNames) {
        if (!review.groups.includes(group) && !plans.length) continue;
        const card = el('section',undefined,'consulting-decision-card');
        card.setAttribute('aria-label',name+' 결정');
        const title = el('h4',name);
        title.tabIndex = -1;
        const status = el('p');
        status.dataset.planGroup = group;
        const delta = el('p','','consulting-decision-delta');
        const reason = el('p','','consulting-caption');
        const external = el('p','','consulting-decision-warning');
        const keep = conversationButton('',()=>approve(group));
        const undo = conversationButton('되돌리기',()=>restore(group),name+' 되돌리기');
        const editor = el('details');
        const options = el('div',undefined,'consulting-decision-list');
        const proof = el('details');
        const controls = el('div',undefined,'consulting-decision-buttons');
        const clearMajor = conversationButton('학과 지정 해제',()=>{
            const current = selected(readStrategyRows('consultingStrategyChoices'),group)[0];
            if (!current) return;
            const row = rowsFor(group).find(x=>x.readStrategyRow().status === 'agreed');
            row.closeChoiceSearch();
            row.remove();
            addStrategyRow({...current,major:'',track:'',unitId:''},true);
            changeReportStrategy();
            approve(group,'직접 조정');
        },name+' 학과 지정 해제');
        controls.append(conversationButton('검색·직접 입력',()=>editGroup(group),name+' 검색·직접 입력'),clearMajor,
            conversationButton('합의 없음',()=>choose(group,null,'합의 없음'),name+' 합의 없음으로 변경'),
            conversationButton('미결로 남김',()=>{
                delete keep.dataset.checked;
                keep.disabled = false;
                sourceByGroup.delete(group);
                panel.refresh();
                title.focus();
            },name+' 미결로 남김'));
        editor.append(el('summary','변경 검토'),options,controls);
        editor.addEventListener('toggle',()=>{
            if (editor.open) for (const other of byGroup.values()) if (other.editor !== editor) other.editor.open = false;
        });
        const top = el('div',undefined,'consulting-decision-header');
        top.append(title,status,keep,undo);
        const more = el('div',undefined,'consulting-decision-more');
        more.append(editor,proof);
        card.append(top,delta,reason,external,more);
        cards.append(card);
        byGroup.set(group,{title,status,keep,undo,delta,reason,editor,options,proof,external,clearMajor,card});
    }
    if (review.alertCount || !review.groups.length) {
        const alerts = el('details',undefined,'consulting-decision-warning');
        alerts.append(el('summary','추가 확인 · '+(review.alertCount ? '변경·첨부 '+review.alertCount+'건' : '모집군 확인 필요')));
        for (const row of review.alerts || []) alerts.append(el('p',conversationSpeaker(row)+' · '+(row.flags.includes('attachment') ? '상담창에서 첨부 확인' : row.text.slice(0,130))));
        panel.append(alerts);
    }
    panel.refresh = () => {
        const list = readStrategyRows('consultingStrategyChoices');
        const records = readStrategyRows('consultingFollowUps').filter(r=>r.applied);
        let pending = 0, changed = 0;
        const differences = [];
        for (const [group,card] of byGroup) {
            const {status,keep,undo,delta,reason,options,external,clearMajor} = card;
            const name = strategyGroupNames[group];
            const current = selected(list,group);
            const d = detailFor(group);
            const related = records.filter(r=>[r.before,r.after,r.agreement,r.pending,r.studentText].join(' ').replace(/\s/g,'').includes(name));
            const recordKey = JSON.stringify(related.map(r=>[r.at,r.before,r.after,r.agreement,r.pending,r.studentText]));
            const id = signature(current)+recordKey;
            if (status.dataset.decision !== id) {
                const start = status.dataset.decision === undefined;
                status.dataset.decision = id;
                delete keep.dataset.checked;
                sourceByGroup.delete(group);
                if (start && review.reviewed) markConversationDecision(status);
            }
            const done = keep.dataset.checked === id;
            const modified = signature(current) !== signature(selected(initial,group));
            if (!done) pending++;
            if (modified) changed++;
            card.card.dataset.done = String(done);
            const matching = d?.choices.find(item=>current.some(x=>conversationMatch(x,item)));
            const origin = sourceByGroup.get(group) || (!modified && storedOrigins.get(group));
            const label = d && d === decision(preview,group) ? '상담안 ' + preview.key : d?.proof.role === 'student' ? '학생 발언' : '상담사 제안';
            if (preview && d?.choices.length && !matching) differences.push(name);
            status.textContent = (current.map(short).join(' / ') || '합의 후보 없음') + (origin ? ' · '+origin : '');
            keep.disabled = done;
            if (!done) keep.textContent = name + (current.length ? ' 유지' : ' 합의 없음 확인');
            undo.hidden = !modified && JSON.stringify(initial.filter(x=>x.group === group)) === JSON.stringify(list.filter(x=>x.group === group));
            clearMajor.hidden = current.length !== 1 || !current[0].major;
            for (const btn of options.querySelectorAll('button')) btn.checkMatch?.(current);
            const suffix = matching && !matching.major && current[0]?.major ? '학과 변경 언급 없음 · 기존 학과 유지' : matching ? '현재 선택과 일치' : '';
            delta.textContent = !d ? (preview ? '이 안에서 언급 없음 · 현재 선택 유지' : '상담안을 선택해 비교하세요.') :
                [label, d.kind === 'withdrawal' && '철회 의사 확인', d.kind === 'change' && '변경·철회 확인', d.kind === 'question' && '질문 · 학생 선택 확인 필요',
                    matching ? suffix : d.choices.length ? '→ '+describe(d)+(d.choices.length > 1 ? ' · 선택 필요' : !d.choices[0].major ? ' · 학과 미정' : '') : '최종 의사 확인 필요'].filter(Boolean).join(' · ');
            reason.textContent = [d?.comparison?.length && '비교 대상 '+d.comparison.map(short).join(', '),
                d?.choices.length && preview?.purpose && d === decision(preview,group) && !matching && preview.purpose,
                !done && (related.length ? '외부 상담과 대조 필요' : '확인 필요')].filter(Boolean).join(' · ');
            const conflicts = [];
            for (const plan of ['A','B']) {
                const slot = previous?.['plan'+plan]?.slots?.find(x=>x.group === group);
                const fact = slot && previous.facts.find(x=>x.admissionUnitId === slot.factId);
                const locked = locks.includes(plan+'.'+group);
                const manual = previous?.['plan'+plan]?.selectionBasis?.[group] === 'retained';
                if (!fact || (!locked && !manual) || !current.length) continue;
                const old = {school:fact.universityName,major:fact.admissionUnitName,campus:fact.campusName,unitId:slot.factId,track:fact.trackName};
                if (!current.some(item=>conversationMatch(old,item))) conflicts.push(plan+'안 '+(locked?'고정':'직접 선택')+' · '+short(old)+'과 대조 필요');
            }
            external.textContent = [...conflicts,...related.map(r=>['외부 상담',r.at && formatConsultingDate(r.at),r.before,r.after || r.agreement || r.studentText].filter(Boolean).join(' → '))].join(' / ');
            external.hidden = !external.textContent;
        }
        const origins = new Set([...sourceByGroup.values()].filter(x=>x.startsWith('상담안')));
        const tally = [origins.size > 1 && '직접 조정한 조합','변경 '+changed+'군','유지 '+(byGroup.size-changed)+'군','미확인 '+pending+'건'].filter(Boolean).join(' · ');
        progress.textContent = preview ? '상담안 '+preview.key+' 미리보기 · '+(differences.length ? differences.join('·')+' 변경 검토' : '변경 제안 없음') : tally;
        consultingReportNode('consultingDecisionCount').textContent = tally;
    };
    compare();
    if (!plans.length) renderPreview();
    const button = conversationButton;
    history.append(el('summary','원자료 · 대화 내역 '+review.count+'건'));
    const actions = reportSourceElement('div',undefined,'consulting-strategy-actions');
    const turns = reportSourceElement('div',undefined,'consulting-report-source-stack');
    const message = reportSourceElement('p','','consulting-caption');
    const renderPage = page => {
        turns.replaceChildren();
        for (const turn of page.rows) {
            const card = reportSourceElement('div',undefined,'consulting-report-source-entry');
            card.append(el('strong',conversationSpeaker(turn)),el('p',turn.text));
            turns.append(card);
        }
        const offset = page.next === null ? page.total - page.rows.length : page.next - page.rows.length;
        message.textContent = (page.all ? '전체 대화' : '관련 대화') + ' ' + page.total + '건 · ' + (page.rows.length ? (page.total-offset-page.rows.length+1)+' ~ '+(page.total-offset) : '없음');
        actions.replaceChildren(button(page.all ? '관련 대화 보기' : '전체 대화 보기', () => loadPage(0,!page.all)));
        if (page.next !== null) actions.append(button('이전 발언', () => loadPage(page.next,page.all)));
        if (offset > 0) actions.append(button('이후 발언', () => loadPage(Math.max(0,offset-24),page.all)));
    };
    const loadPage = async (planOffset,allMessages) => {
        const transcriptHash = source.consultation.transcriptHash;
        for (const control of actions.children) control.disabled = true;
        try {
            const response = await requestConsultingAdmin('admin_get_report_consultation_draft', { caseId:source.caseId, transcriptHash, planOffset, allMessages }, consultingReportSourceRequest.signal);
            if (consultingReportSource !== source) return;
            if (response.caseId !== source.caseId || response.transcriptHash !== transcriptHash || !response.conversationPlan) throw new Error('상담 기록을 다시 확인해주세요.');
            renderPage(response.conversationPlan);
        } catch (error) {
            if (consultingReportSource === source) message.textContent = error.message || '발언을 불러오지 못했습니다.';
        } finally {
            for (const control of actions.children) control.disabled = false;
        }
    };
    history.append(actions,message,turns);
    history.ontoggle = () => { if (history.open && !actions.childElementCount) renderPage(review); };
}

function stableProposalLabel(orientation) {
    return '안정 ' + {min:'최소',max:'최대',exact:'정확히'}[orientation.stableMode] + ' ' + orientation.stableCount + '곳';
}

function reviewedPortfolioDraft(draft) {
    const portfolio = draft.result.portfolio;
    const conversation = consultingReportSource?.conversationPlan;
    if (!conversation) return portfolio;
    if (conversation.plans?.length) return null;
    const choices = [];
    for (const { group, last, reply } of conversation.latest) {
        if (conversation.alerts?.some(row => row.flags.includes('change') && Number(row.id.slice(1)) > Number(last.id.slice(1)))) continue;
        if (last.flags.includes('change') || reply?.flags.includes('change') && !reply.groups.length) continue;
        const focus = conversation.decisions?.find(d=>d.group === group);
        if (focus && ['change','withdrawal','question'].includes(focus.kind)) continue;
        const candidates = focus ? focus.choices : last.choices.filter(item => item.group === group);
        if (candidates.length === 1) choices.push(candidates[0]);
    }
    if (!portfolio && !choices.length) return null;
    return { orientation:{ direction:'unconfirmed',stableMode:'none',refs:[] }, ...portfolio, choices };
}

function applyReportPortfolioDraft(draft) {
    const proposal = reviewedPortfolioDraft(draft);
    if (!proposal || strategyConfirmed || consultingReportSource?.conversationPlan?.plans?.length || strategyField('reportType').value === 'vocational') return;
    const choices = readStrategyRows('consultingStrategyChoices');
    let changed = false;
    for (const item of proposal.choices) {
        if (choices.length >= 12 || choices.some(row => row.group === item.group && row.school === item.school && row.major === item.major)) continue;
        const choice = { group:item.group, school:item.school, major:item.major, campus:item.campus || '', status:'review', evidence:'상담 원문 ' + item.refs.join(', ') };
        addStrategyRow(choice,true);
        choices.push(choice);
        changed = true;
    }
    const d = proposal.orientation;
    if (!draft.segments && d.direction !== 'unconfirmed' && strategyField('direction').value === 'unconfirmed' && !strategyField('directionReason').value.trim()) {
        strategySummary().riskTolerance.value = strategyField('direction').value = d.direction;
        strategySummary().riskReason.value = strategyField('directionReason').value = '서면상담에서 확인한 지원 방향 · ' + consultingReportLabels[d.direction];
        changed = true;
    }
    if (!draft.segments && d.stableMode !== 'none' && strategyField('stableMode').value === 'none' && !strategyEdited) {
        strategyField('stableMode').value = d.stableMode;
        strategyField('stableCount').value = String(d.stableCount);
        changed = true;
    }
    if (changed) changeReportStrategy();
}

function applyConsultingReportDraft() {
    if (consultingReportNode('consultingReportDraftApply').disabled) return;
    if (consultingReportDraft?.result?.requiresReview && !confirm('앞뒤 발언과 구간별 차이를 대조했나요? 비어 있는 항목만 채우고, 다른 부분은 직접 수정해주세요.')) return;
    fillConsultingReportDraft();
    openConsultingReportSummaryEditor();
}

function fillConsultingReportDraft() {
    const draft = consultingReportDraft, source = consultingReportSource;
    if (!draft?.result || !source?.canDraftConsultation || consultingReportDraftJobId || consultingReportSourceBusy) return;
    const form = consultingReportNode('consultingReportSummaryForm');
    const summary = collectConsultingReportSummary();
    const proposals = new Map(draft.result.questions.map(question => [question.id, question]));
    const optional = new Set(draft.optionalQuestionIds || []);
    const questionText = new Map(source.questions.map(question => [question.id, question.question]));
    summary.questions = summary.questions.map(row => {
        if (row.answer.trim() || row.status === 'omitted') return row;
        const proposed = proposals.get(row.id);
        if (proposed) return { id: row.id, status: proposed.status, answer: proposed.answer };
        return optional.has(row.id) ? { ...row, status: 'omitted' } : row;
    });
    const open = summary.questions.filter(row => row.status === 'open').map(row => questionText.get(row.id));
    const unresolved = [...new Set([...open, ...draft.result.openIssues.map(item => item.issue)].filter(Boolean))];
    const added = {
        conclusion: draft.result.conclusion,
        requiredConditions: draft.result.requiredConditions
    };
    if (form.elements.unresolvedStatus.value !== 'none') {
        const allIssues = unresolved.join('\n');
        if (allIssues.length > 2500 && !form.elements.unresolvedDetail.value.trim()) {
            reportDraftStatus('미결 내용이 2,500자를 넘습니다. 전체 항목을 검토해 직접 요약한 뒤 다시 선택해주세요.', 'error');
            editStrategySummary(form.elements.unresolvedStatus);
            return;
        }
        added.unresolvedDetail = allIssues;
    }
    for (const field of Object.keys(reportDraftDetailLabels)) {
        const proposal = draft.result.decisionDetails?.[field]?.text;
        if (proposal) added[field] = proposal;
    }
    for (const [key, value] of Object.entries(added)) if (!form.elements[key].value.trim()) form.elements[key].value = value;
    if (form.elements.unresolvedStatus.value === 'unconfirmed') {
        form.elements.unresolvedStatus.value = form.elements.unresolvedDetail.value.trim() ? 'open' : 'none';
    }
    renderReportSourceQuestions(source, summary);
    applyReportPortfolioDraft(draft);
    consultingReportDraftJobId = draft.jobId;
    updateConsultingReportSummaryFields();
    markConsultingReportSourceDirty();
    reportDraftStatus(reviewedPortfolioDraft(draft)?.choices.length ? '상담 후보와 원문 근거를 확인하세요. 반영할 후보는 상담에서 정한 조합에서 학생과 합의로 선택하고 전략을 확정하세요.'
        : '상담 기록으로 초안을 채웠습니다. 검토 후 저장하면 보고서 작성에 사용됩니다.', 'success');
}

function reportClarificationEditor(descriptor, value) {
    if (descriptor.type === 'boolean') { const node = reportSourceSelect([['false', '불가'], ['true', '가능']], String(value ?? false)); return { node, read: () => node.value === 'true' }; }
    if (descriptor.type === 'commute') { const node = reportSourceSelect([['30', '30분'], ['60', '1시간'], ['90', '1시간 30분'], ['120', '2시간'], ['over_120', '2시간 이상']], value || '90'); return { node, read: () => node.value }; }
    if (descriptor.type === 'priority') {
        const node = reportSourceElement('div', undefined, 'consulting-report-source-grid');
        const axes = ['region', 'major', 'brand', 'employment', 'commute'];
        for (let i = 0; i < axes.length; i++) {
            const select = reportSourceSelect(axes.map(axis => [axis, consultingReportLabels[axis]]), value?.[i] || axes[i]);
            select.dataset.previous = select.value;
            select.addEventListener('change', () => {
                const other = [...node.querySelectorAll('select')].find(candidate => candidate !== select && candidate.value === select.value);
                if (other) { other.value = select.dataset.previous; other.dataset.previous = other.value; }
                select.dataset.previous = select.value;
            });
            node.append(reportSourceLabel(`${i + 1}순위`, select));
        }
        return { node, read: () => [...node.querySelectorAll('select')].map(select => select.value) };
    }
    const node = reportSourceInput(value || '', descriptor.type === 'short' ? 80 : 3500, descriptor.type !== 'short'); return { node, read: () => node.value };
}

function addConsultingReportClarification(saved) {
    const data = consultingReportSource; if (!data) return;
    const body = consultingReportNode('consultingReportClarifications');
    if (body.children.length >= data.fields.length) return reportSourceMessage('추가할 수 있는 항목을 모두 확인했습니다.');
    const row = reportSourceElement('div', undefined, 'consulting-report-source-entry'); row.dataset.clarification = '';
    const field = reportSourceSelect(data.fields.map(f => [f.field, f.label]), saved?.field || data.fields.find(f => ![...body.children].some(r => r.querySelector('[data-change-field]')?.value === f.field))?.field);
    field.dataset.changeField = '';
    const original = reportSourceElement('p');
    const editor = reportSourceElement('div');
    const resolution = reportSourceSelect([['unresolved', '확인 필요'], ['survey', '조사서 답변 유지'], ['consultation', '상담에서 확인한 값 적용']], saved?.resolution); resolution.dataset.resolution = '';
    const reason = reportSourceInput(saved?.reason, 1500, true); reason.dataset.changeReason = '';
    const populate = value => {
        const descriptor = data.fields.find(f => f.field === field.value);
        original.textContent = `학생의 현재 답변 · ${reportTextValue(reportFieldValue(data.survey, field.value))}`;
        const control = reportClarificationEditor(descriptor, value ?? reportFieldValue(data.survey, field.value));
        editor.replaceChildren(reportSourceLabel('상담에서 확인한 값', control.node)); row.readValue = control.read;
    };
    field.addEventListener('change', () => { populate(); resolution.value = 'unresolved'; });
    row.append(reportSourceLabel('확인할 항목', field), original, editor, reportSourceLabel('보고서에 적용할 기준', resolution), reportSourceLabel('확인 근거·변경 이유', reason));
    reportSourceRemove(row); body.append(row); populate(saved?.value);
    if (!saved) markConsultingReportSourceDirty();
}

function addConsultingReportComparison(saved) {
    const data = consultingReportSource; if (!data) return;
    const body = consultingReportNode('consultingReportComparisons');
    if (body.children.length >= 6) return reportSourceMessage('비교 후보는 최대 6개까지 정리할 수 있습니다.');
    const row = reportSourceElement('div', undefined, 'consulting-report-source-entry'); row.dataset.comparison = '';
    const unit = reportSourceSelect([['', '직접 비교 메모'], ...data.candidates.map(c => [c.unitId, c.label])], saved?.unitId); unit.dataset.unit = '';
    const label = reportSourceInput(saved?.label, 160); label.dataset.comparisonLabel = '';
    const reason = reportSourceInput(saved?.reason, 1500, true); reason.dataset.comparisonReason = '';
    const update = () => { label.readOnly = Boolean(unit.value); if (unit.value) label.value = data.candidates.find(c => c.unitId === unit.value)?.label || ''; };
    unit.addEventListener('change', update); update();
    row.append(reportSourceLabel('분석 후보 선택', unit), reportSourceLabel('비교할 대학·학과 또는 선택', label), reportSourceLabel('비교 이유', reason));
    reportSourceRemove(row); body.append(row); if (!saved) markConsultingReportSourceDirty();
}

function renderReportSourceValues(data, content) {
    const body = consultingReportNode('consultingReportAppliedValues'); body.replaceChildren();
    const rows = content.clarifications.map(c => ({ label: data.fields.find(f => f.field === c.field)?.label || c.field, before: reportFieldValue(data.survey, c.field),
        after: c.resolution === 'consultation' ? c.value : reportFieldValue(data.survey, c.field), reason: c.resolution === 'unresolved' ? '확인 필요 · ' + c.reason : c.reason }));
    if (content.riskTolerance !== 'unconfirmed') rows.unshift({ label: '지원 성향', before: data.survey?.strategy?.riskTolerance, after: content.riskTolerance, reason: content.riskReason });
    for (const row of rows) body.append(reportSourceElement('p', `${row.label}\n조사서: ${reportTextValue(row.before)}\n보고서 적용: ${reportTextValue(row.after)}\n확인 근거: ${row.reason}`));
    if (!rows.length) body.textContent = '지원 조건·희망 지원은 현재 조사서 답변을 유지합니다. 저장한 상담 결론과 질문별 답변을 함께 참고합니다.';
}

function updateConsultingReportSummaryFields() {
    const fields = consultingReportNode('consultingReportSummaryForm').elements;
    consultingReportNode('consultingReportExternalFields').hidden = fields.channel.value === 'site';
    consultingReportNode('consultingReportUnresolvedField').hidden = fields.unresolvedStatus.value !== 'open' && !fields.unresolvedDetail.value;
    consultingReportNode('consultingReportNoRequiredConditions').hidden = Boolean(fields.requiredConditions.value.trim());
}

function setConsultingReportNoRequiredConditions() {
    const field = consultingReportNode('consultingReportSummaryForm').elements.requiredConditions;
    if (field.matches(':disabled') || field.value.trim()) return;
    field.value = '없음';
    updateConsultingReportSummaryFields();
    markConsultingReportSourceDirty();
    field.focus();
}

function renderConsultingReportSource(data, revision) {
    renderStudentReference(consultingWorkspaceStudent, data.canViewReportReference === true && data.caseId === consultingWorkspaceStudent?.case?.caseId);
    if (!data.reportContent?.directPdf && reportAdmissionUnavailable(data.reportFacts) && ['preview', 'review'].includes(consultingReportStage)) consultingReportStage = 'portfolio';
    consultingReportSource = data; consultingReportSourceDirty = false; consultingReportDraftJobId = null;
    const environment = consultingReportNode('consultingReportEnvironment');
    if (environment) {
        const production = isReportProductionFromDev(data);
        environment.hidden = !['DEV','PROD'].includes(data.stage);
        environment.dataset.state = production ? 'stale' : '';
        environment.textContent = production
            ? '운영 접수 · PROD — 개발 화면에서 열었지만 저장과 보고서 생성은 운영에 반영됩니다. 개발 버전을 시험하려면 목록에서 개발 접수(DEV)를 선택하세요.'
            : data.stage === 'DEV' ? '개발 접수 · DEV — 이 보고서는 개발 환경에서 처리됩니다.' : '운영 접수 · PROD';
    }
    const form = consultingReportNode('consultingReportSummaryForm'), content = data.summary?.content || data.emptySummary;
    form.reset();
    const values = { channel: content.meeting.channel, completedAt: reportKstInput(content.meeting.completedAt), meetingEvidence: content.meeting.evidence,
        conclusion: content.conclusion, requiredConditions: content.requiredConditions, flexibleConditions: content.flexibleConditions, riskTolerance: content.riskTolerance, riskReason: content.riskReason,
        unresolvedStatus: content.unresolved.status, unresolvedDetail: content.unresolved.detail, rationale: content.rationale, furtherChecks: content.furtherChecks, internalMemo: content.internalMemo,
        manualEvidence: content.evidenceRefs.find(ref => ref.kind === 'manual')?.reference || '' };
    for (const [name, value] of Object.entries(values)) form.elements[name].value = value;
    for (const [key, value] of Object.entries(content.planC)) form.elements['planC_' + key].value = value;
    form.elements.meetingConfirmed.checked = content.meeting.confirmed;
    const savedExternal = content.meeting.channel !== 'site';
    const completedSite = data.consultation?.status === 'completed' && !savedExternal;
    const external = consultingReportNode('consultingReportExternalMeeting');
    external.hidden = completedSite;
    external.open = savedExternal;
    updateConsultingReportSummaryFields();
    if (!form.dataset.reportSourceBound) {
        form.dataset.reportSourceBound = 'true';
        form.addEventListener('input', event => {
            if (event.target.name === 'requiredConditions') updateConsultingReportSummaryFields();
            if (event.target.name === 'riskTolerance') strategyField('direction').value = event.target.value;
            if (event.target.name === 'riskReason') strategyField('directionReason').value = event.target.value;
            if (event.target.name !== 'internalMemo') strategyConfirmed = false;
            markConsultingReportSourceDirty();
        });
        form.addEventListener('change', event => {
            if (event.target.tagName === 'TEXTAREA') return;
            if (['channel', 'unresolvedStatus'].includes(event.target.name)) updateConsultingReportSummaryFields();
            markConsultingReportSourceDirty();
        });
    }
    const versions = consultingReportNode('consultingReportSummaryVersion'); versions.replaceChildren(new Option('현재 정리', ''));
    for (const item of data.history) versions.append(new Option(`상담 정리 ${item.revision} · ${formatConsultingDate(item.savedAt)}`, String(item.revision)));
    versions.value = revision === undefined ? '' : String(revision);
    consultingReportNode('consultingReportSummaryMeta').textContent = data.summary ? `${revision === undefined ? '저장된 현재 버전' : '이전 버전 · 읽기 전용'} ${data.summary.revision} · ${formatConsultingDate(data.summary.savedAt)}` : '아직 저장한 상담 정리가 없습니다.';
    const sessionMeta = consultingReportNode('consultingReportSessionMeta');
    const consultationReady = data.readiness.items.find(item => item.key === 'consultation')?.ready ?? completedSite;
    sessionMeta.hidden = !consultationReady;
    sessionMeta.textContent = consultationReady ? (savedExternal ? '외부 상담 완료' : '사이트 서면상담 완료') : '';
    const readiness = consultingReportNode('consultingReportReadiness'); readiness.replaceChildren();
    for (const item of data.readiness.items) { const row = document.createElement('li'); row.dataset.ready = String(item.ready); row.append(reportSourceElement('strong', `${item.ready ? '확인됨' : '확인 필요'} · ${item.label}`), reportSourceElement('span', item.detail)); readiness.append(row); }
    const notice = consultingReportNode('consultingReportSourceNotice'); notice.dataset.state = data.sourceStatus.status;
    notice.textContent = data.sourceStatus.status === 'stale' ? `기준 고정 후 변경된 자료: ${data.sourceStatus.reasons.join(', ')}. 변경 내용을 확인하고 작성 기준을 다시 고정해주세요.`
        : data.sourceStatus.status === 'unverified' ? '입시자료의 현재 상태를 확인하지 못했습니다. 이전에 고정한 기준을 최신 자료로 간주하지 않습니다.'
            : data.frozen ? `작성 기준 ${data.frozen.revision} · ${formatConsultingDate(data.frozen.frozenAt)}에 저장한 자료입니다.`
                : '상담 정리와 필수 자료를 확인한 뒤 작성 기준을 고정할 수 있습니다. 점수·컷·확률의 검수는 별도로 필요합니다.';
    const changes = consultingReportNode('consultingReportSurveyChangesBody'); changes.replaceChildren();
    for (const item of data.differences) changes.append(reportSourceElement('p', `${item.field.join(' · ')}\n상담 정리 당시: ${reportTextValue(item.before)}\n현재 답변: ${reportTextValue(item.after)}`));
    consultingReportNode('consultingReportSurveyChanges').hidden = !data.differences.length;
    renderReportSourceQuestions(data, content);
    consultingReportNode('consultingReportClarifications').replaceChildren(); for (const item of content.clarifications) addConsultingReportClarification(item);
    consultingReportNode('consultingReportComparisons').replaceChildren(); for (const item of content.comparisons) addConsultingReportComparison(item);
    const evidence = consultingReportNode('consultingReportEvidence'); evidence.replaceChildren();
    const refs = content.evidenceRefs.filter(ref => ref.kind === 'message').map(ref => ref.reference);
    const options = new Map((data.evidenceOptions || []).map(item => [item.id, item.label]));
    for (const id of refs) if (!options.has(id)) options.set(id, '이전에 연결한 상담 근거');
    for (const [id, text] of options) {
        const label = reportSourceElement('label', undefined, 'consulting-report-source-evidence'), input = document.createElement('input'); input.type = 'checkbox'; input.value = id; input.checked = refs.includes(id); input.dataset.evidenceRef = '';
        label.append(input, document.createTextNode(text)); evidence.append(label);
    }
    renderStrategyBoard(data, content, completedSite);
    renderReportSourceValues(data, content);
    if (revision !== undefined) consultingReportNode('consultingReportSummaryEditor').open = true;
    consultingReportNode('consultingStudentReport').disabled = Boolean(data.pipelineVersion);
    consultingReportNode('consultingReportLegacyTools').hidden = Boolean(data.pipelineVersion);
    consultingReportNode('consultingReportSourceBody').hidden = false;
    renderConsultingReportOverview(data);
    if (typeof renderConsultingReportFacts === 'function') renderConsultingReportFacts(data.reportFacts);
    if (typeof renderConsultingReportContent === 'function') { resetConsultingReportContent(true); renderConsultingReportContent(data.reportContent); }
    updateConsultingReportSourceButtons();
}

function collectConsultingReportSummary() {
    const f = consultingReportNode('consultingReportSummaryForm'), value = name => f.elements[name].value;
    return { ...collectReportStrategy(), meeting: { channel: value('channel'), completedAt: value('completedAt') ? new Date(value('completedAt') + ':00+09:00').toISOString() : '', evidence: value('meetingEvidence'), confirmed: f.elements.meetingConfirmed.checked },
        conclusion: value('conclusion'), requiredConditions: value('requiredConditions'), flexibleConditions: value('flexibleConditions'), riskTolerance: value('riskTolerance'), riskReason: value('riskReason'),
        unresolved: { status: value('unresolvedStatus'), detail: value('unresolvedDetail') },
        questions: [...consultingReportNode('consultingReportQuestions').querySelectorAll('[data-question-id]')].map(row => ({ id: row.dataset.questionId, answer: row.querySelector('[data-answer-status]').value === 'omitted' ? '' : row.querySelector('[data-answer]').value, status: row.querySelector('[data-answer-status]').value })),
        clarifications: [...consultingReportNode('consultingReportClarifications').children].map(row => ({ field: row.querySelector('[data-change-field]').value, resolution: row.querySelector('[data-resolution]').value, value: row.readValue(), reason: row.querySelector('[data-change-reason]').value })),
        comparisons: [...consultingReportNode('consultingReportComparisons').children].map(row => ({ unitId: row.querySelector('[data-unit]').value, label: row.querySelector('[data-comparison-label]').value, reason: row.querySelector('[data-comparison-reason]').value })),
        planC: Object.fromEntries(['vocational', 'medical', 'differentTrack', 'differentRegion'].map(key => [key, value('planC_' + key)])),
        rationale: value('rationale'), furtherChecks: value('furtherChecks'), internalMemo: value('internalMemo'), evidenceRefs: [
            ...(value('manualEvidence').trim() ? [{ kind: 'manual', reference: value('manualEvidence') }] : []),
            ...(consultingReportSource.summary?.content.evidenceRefs.filter(ref => ref.kind === 'manual').slice(1) || []),
            ...[...consultingReportNode('consultingReportEvidence').querySelectorAll('input:checked')].map(input => ({ kind: 'message', reference: input.value }))] };
}

async function loadConsultingReportSource(caseId, revision, successMessage = '', preserve = false) {
    renderStudentReference(consultingWorkspaceStudent);
    const generation = ++consultingReportSourceGeneration;
    resetConsultingReportDraft();
    consultingReportSourceRequest?.abort(); consultingReportSourceRequest = new AbortController();
    const request = consultingReportSourceRequest;
    const panel = consultingReportNode('consultingWorkspaceReport'); panel.setAttribute('aria-busy', 'true');
    consultingReportSourceBusy = true; updateConsultingReportSourceButtons(); reportSourceMessage('보고서 작성 자료를 확인하고 있습니다.');
    try {
        const data = await requestConsultingAdmin('admin_get_report_source_workspace', { caseId, ...(revision === undefined ? {} : { summaryRevision: revision }) }, request.signal);
        if (generation !== consultingReportSourceGeneration) return false;
        if (data.caseId !== caseId || !Array.isArray(data.readiness?.items) || !Array.isArray(data.questions) || !Array.isArray(data.fields) || !Array.isArray(data.history) || !data.emptySummary || !/^sha256:[a-f0-9]{64}$/.test(data.surveyDigest || '')) throw new Error('작성 자료의 응답 형식을 확인할 수 없습니다.');
        renderConsultingReportSource(data, revision);
        reportSourceMessage(successMessage || (data.canEdit ? '' : '현재 자료를 읽기 전용으로 확인하고 있습니다.'), 'success');
        if (data.canDraftConsultation && currentReportStep(data).draft) void pollConsultingReportDraft(data, generation);
        return true;
    } catch (error) {
        if (generation !== consultingReportSourceGeneration) return false;
        if (!preserve) { consultingReportSource = null; consultingReportNode('consultingReportSourceBody').hidden = true; }
        else if (consultingReportSource) consultingReportSource.canEdit = false;
        reportSourceMessage((successMessage ? successMessage + ' 최신 자료를 다시 불러오지는 못했습니다. ' : '') + (error.message || '작성 자료를 불러오지 못했습니다. 최신 서버와 조회 권한을 확인한 뒤 다시 시도해주세요.'), 'error');
        return false;
    } finally {
        if (generation === consultingReportSourceGeneration) { consultingReportSourceBusy = false; panel.setAttribute('aria-busy', 'false'); updateConsultingReportSourceButtons(); }
    }
}

async function reloadConsultingReportSource() {
    const id = consultingReportNode('consultingReportCaseId').value;
    if (!id || consultingReportSourceBusy || consultingReportSourceDirty && !confirm('저장하지 않은 변경사항을 버리고 최신 자료를 불러올까요?')) return;
    return loadConsultingReportSource(id);
}
async function changeConsultingReportSummaryVersion() {
    if (consultingReportSourceBusy) return;
    const version = consultingReportNode('consultingReportSummaryVersion'), selected = version.value;
    if (consultingReportSourceDirty && !confirm('저장하지 않은 변경사항을 버리고 다른 버전을 볼까요?')) { version.value = ''; return; }
    return loadConsultingReportSource(consultingReportNode('consultingReportCaseId').value, selected ? Number(selected) : undefined);
}
async function saveConsultingReportSummary(reviewedTranscriptHash) {
    const current = consultingReportSource; if (!current?.canEdit || consultingReportSourceBusy) return;
    const generation = consultingReportSourceGeneration, summary = collectConsultingReportSummary();
    consultingReportSourceBusy = true; updateConsultingReportSourceButtons(); reportSourceMessage('상담 정리를 저장하고 있습니다.');
    try {
        const result = await requestConsultingAdmin('admin_save_report_consultation_summary', { caseId: current.caseId, expectedCaseRevision: current.caseRevision,
            expectedSummaryRevision: current.currentSummaryRevision, expectedSurveyDigest: current.surveyDigest, summary,
            ...(typeof reviewedTranscriptHash === 'string' ? { reviewedTranscriptHash } : {}),
            ...(consultingReportDraftJobId ? { consultationDraftJobId: consultingReportDraftJobId } : {}) });
        if (generation !== consultingReportSourceGeneration) return;
        consultingReportSourceDirty = false;
        const message = result.unchanged ? `내용이 같아 기존 상담 정리를 유지했습니다. (버전 ${result.revision})` : `상담 정리를 저장했습니다. (버전 ${result.revision})`;
        const loaded = await loadConsultingReportSource(current.caseId, undefined, message, true);
        if (loaded && !consultingReportNode('consultingWorkspaceReport').hidden) {
            const summaryReady = consultingReportSource.readiness.items.find(item => item.key === 'summary')?.ready ?? true;
            if (summaryReady) consultingReportNode('consultingReportSummaryEditor').open = false;
            consultingReportNode('consultingReportNextTitle').focus();
        }
        return loaded;
    } catch (error) { if (generation === consultingReportSourceGeneration) {
        if (error.status === 409) await showStrategyConflict(current);
        if (generation !== consultingReportSourceGeneration) return;
        const message = error.code === 'INVALID_REPORT_SOURCE_INPUT' && (summary.strategy || summary.followUps) && reportChoiceLegacySources.has(current)
            ? '상담 정리를 저장하지 못했습니다. 입력한 내용을 따로 보관해 주세요. ' + reportChoiceUpdateMessage(current)
            : error.message || '저장하지 못했습니다. 입력을 확인해주세요.';
        if (error.status !== 409) strategyNotice(message,true);
        reportSourceMessage((error.status === 409 ? '다른 화면이나 원자료가 변경되었습니다. 입력은 보존했습니다. 최신 자료를 확인해주세요. ' : '') + message, 'error'); } }
    finally { if (generation === consultingReportSourceGeneration) { consultingReportSourceBusy = false; updateConsultingReportSourceButtons(); } }
}
async function freezeConsultingReportSource(calculate = false) {
    const current = consultingReportSource;
    if (!current || consultingReportNode('consultingReportFreezeSource').disabled) return;
    const question = calculate && current.summary?.content?.strategy?.reportType === 'vocational'
        ? '상담 정리와 확인한 전문대 후보, 전형별 지원 근거와 일정을 작성 기준으로 고정할까요?'
        : calculate
        ? '저장한 상담 정리와 검수 성적을 보고서 작성 기준으로 저장하고 지원 플랜을 계산할까요?'
        : '저장한 상담 정리와 현재 자료를 새 보고서의 작성 기준으로 고정할까요?';
    const warning = reportCalculationBasisChanged(current) ? '직접 바꾼 후보와 추가 사례, 고정 상태가 초기화될 수 있습니다.\n' : '';
    if (!confirm(warning + question)) return;
    const generation = consultingReportSourceGeneration; consultingReportSourceBusy = true; updateConsultingReportSourceButtons(); reportSourceMessage('작성 기준을 고정하고 있습니다.');
    try {
        const result = await requestConsultingAdmin('admin_freeze_report_source', { caseId: current.caseId, expectedCaseRevision: current.caseRevision,
            expectedSummaryRevision: current.currentSummaryRevision, expectedSourceDigest: current.sourceDigest, confirmed: true });
        if (generation !== consultingReportSourceGeneration) return;
        consultingReportNode('consultingStudentReport').disabled = true;
        const loaded = await loadConsultingReportSource(current.caseId, undefined, `작성 기준 ${result.frozen.revision}을 확인했습니다.`, true);
        if (calculate && loaded && !consultingReportNode('consultingWorkspaceReport').hidden
            && consultingReportSource?.caseId === current.caseId && consultingReportSource.frozen?.revision === result.frozen.revision
            && consultingReportSource.sourceStatus.status === 'current') await calculateConsultingReportFacts();
    } catch (error) { if (generation === consultingReportSourceGeneration) reportSourceMessage(error.message || '작성 기준을 고정하지 못했습니다. 최신 자료를 확인해주세요.', 'error'); }
    finally { if (generation === consultingReportSourceGeneration) { consultingReportSourceBusy = false; updateConsultingReportSourceButtons(); } }
}
window.addEventListener('studycrack:session-ended', resetConsultingReportSource);
window.addEventListener('pagehide', resetConsultingReportSource);

const strategyBoard = () => consultingReportNode('consultingReportStrategyBoard');
const strategyField = name => strategyBoard().querySelector('[name="' + name + '"]');
const strategySummary = () => consultingReportNode('consultingReportSummaryForm').elements;
const strategyTypeLabels = {regular:'4년제',vocational:'전문대 전용',mixed:'4년제 + 전문대'};
const strategyGroupNames = { ga:'가군', na:'나군', da:'다군' };
const strategyChannels = { phone:'전화', chat:'메신저', video:'화상', visit:'대면', other:'기타' };
const strategyParties = { student:'학생 본인', guardian:'보호자', both:'학생과 보호자' };
let strategyConfirmed = false;
let strategyEdited = false;
let strategyBaseline = '';

function strategyNotice(message, error = false) {
    consultingWorkspaceStatus('consultingStrategyNotice', message, error ? 'error' : '');
}

function strategyInput(row, key, label, control, wide) {
    control.dataset.strategyKey = key;
    const wrap = reportSourceLabel(label, control);
    if (wide) wrap.classList.add('consulting-report-source-wide');
    row.append(wrap);
    return control;
}

function strategyRowValues(row) {
    const entry = {};
    for (const field of row.querySelectorAll('[data-strategy-key]')) {
        entry[field.dataset.strategyKey] = field.type === 'checkbox' ? field.checked : field.value.trim();
    }
    return entry;
}

function readStrategyRows(id) {
    return [...consultingReportNode(id).children].map(row => row.readStrategyRow());
}

function closeStrategySearches() {
    for (const row of consultingReportNode('consultingStrategyChoices').children) row.closeChoiceSearch?.();
}

function removeStrategyRow(row, title, after, actions = row) {
    const remove = reportSourceElement('button', title, 'consulting-btn consulting-btn-secondary');
    remove.type = 'button';
    remove.addEventListener('click', () => {
        if (!confirm(title + '할까요? 저장 전까지는 기존 기록이 유지됩니다.')) return;
        const panel = row.parentElement.parentElement;
        const trigger = row.dataset.group ? panel.querySelector('[data-add-choice="' + row.dataset.group + '"]')
            : panel.querySelector('button:not([disabled])');
        row.closeChoiceSearch?.();
        row.remove();
        after();
        trigger?.focus();
    });
    actions.append(remove);
}

function addStrategyRow(item, isChoice) {
    const row = reportSourceElement('div', undefined, 'consulting-report-source-entry consulting-report-source-grid');
    const group = strategyGroupNames[item.group];
    const heading = isChoice ? reportSourceElement('div', undefined, 'consulting-choice-heading consulting-report-source-wide') : row;
    let unitId = item.unitId || '';
    let search;
    if (isChoice) {
        row.dataset.group = item.group;
        heading.append(reportSourceElement('strong', group + ' 상담 후보'));
        const status = strategyInput(heading, 'status', '학생과 확인한 상태', reportSourceSelect([['review', '검토 중'], ['agreed', '학생과 합의'], ['withdrawn', '철회']], item.status));
        row.append(heading);
        const select = conversationButton('이 후보로 변경',()=>{
            const other = [...row.parentNode.children].filter(x=>x !== row && x.dataset.group === item.group && x.readStrategyRow().status === 'agreed');
            if (!row.readStrategyRow().school) return strategyNotice('대학을 먼저 선택해주세요.',true);
            for (const old of other) old.querySelector('[data-strategy-key="status"]').value = 'review';
            status.value = 'agreed';
            changeReportStrategy();
            const panel = consultingReportNode('consultingStrategyConversation');
            const pending = panel.querySelector('[data-plan-group="'+item.group+'"]');
            if (pending && !panel.hidden) {
                panel.open = true;
                pending.nextElementSibling.focus();
            } else status.focus();
        },group+' 이 후보로 변경');
        select.hidden = true;
        select.dataset.replaceStrategy = item.group;
        heading.append(select);
        const keys = ['school','major','campus','track'];
        search = createReportChoiceSearch(row, item.group, choice => {
            const previous = strategyRowValues(row);
            const changed = keys.some(key => previous[key] !== choice[key]) || (unitId && unitId !== choice.unitId);
            if (changed) status.value = 'review';
            for (const key of keys) row.querySelector('[data-strategy-key="' + key + '"]').value = choice[key];
            unitId = choice.unitId;
            changeReportStrategy();
            status.focus({ preventScroll: true });
        });
        row.addEventListener('input', event => {
            if (!keys.includes(event.target.dataset.strategyKey)) return;
            if (status.value === 'agreed') status.value = 'review';
            unitId = '';
            row.closeChoiceSearch();
        });
    }
    const school = strategyInput(row,'school', isChoice ? group + ' 대학' : '제외 대학',reportSourceInput(item.school, 140));
    strategyInput(row,'major', isChoice ? '학과·모집단위' : '제외 학과·모집단위',reportSourceInput(item.major, 140));
    strategyInput(row,'campus','캠퍼스',reportSourceInput(item.campus, 140));
    if (isChoice) strategyInput(row,'track','전형',reportSourceInput(item.track,140));
    else {
        const names = ['자연/공학','상경계열','인문사회','사범/교대','예체능','간호/보건','의학','치의학','한의학','약학','수의학'];
        if (item.track && !names.includes(item.track)) names.push(item.track);
        strategyInput(row,'track','제외 계열',reportSourceSelect([['','별도 지정 없음'],...names.map(name => [name,name])],item.track || ''));
    }
    if (isChoice) strategyInput(row, 'evidence', '근거가 된 발언·시각 (담당자용)', reportSourceInput(conversationEvidence(item.evidence), 350, true), true);
    row.readStrategyRow = () => {
        const values = strategyRowValues(row);
        if (isChoice && item.evidence && values.evidence === conversationEvidence(item.evidence)) values.evidence = item.evidence;
        return isChoice ? { ...values, group:item.group, unitId } : values;
    };
    removeStrategyRow(row,isChoice ? '후보 삭제' : '제외 조건 삭제', () => changeReportStrategy(),heading);
    consultingReportNode(isChoice ? 'consultingStrategyChoices' : 'consultingStrategyExclusions').append(row);
    return search || school;
}

function addStrategyFollowUp(item, audit) {
    const row = reportSourceElement('details', undefined, 'consulting-report-source-entry');
    const title = reportSourceElement('summary');
    const grid = reportSourceElement('div', undefined, 'consulting-report-source-grid');
    row.append(title, grid);
    const at = reportSourceElement('input');
    at.type = 'datetime-local';
    at.value = reportKstInput(item.at);
    strategyInput(grid, 'at', '상담 완료 시각 (한국시간)', at);
    strategyInput(grid, 'channel', '상담 방식', reportSourceSelect(Object.entries(strategyChannels), item.channel));
    const party = strategyInput(grid,'party','상담 상대', reportSourceSelect(Object.entries(strategyParties), item.party));
    for (const [key, label] of [
        ['agreement','새로 합의한 내용 (담당자용)'], ['before','변경 전 후보·조건 (담당자용)'], ['after','변경 후 후보·조건 (담당자용)'],
        ['pending','확인할 사항 (학생용 미결 항목)'], ['studentText','보고서에 반영할 문장 (학생용)'], ['memo','내부 메모 (담당자용)']
    ]) strategyInput(grid, key, label, reportSourceInput(item[key], key === 'memo' ? 1500 : 600, true), key === 'studentText' || key === 'memo');
    const applied = reportSourceElement('input');
    applied.type = 'checkbox'; applied.checked = item.applied === true;
    strategyInput(grid,'applied','학생과 확인한 학생용 문장·미결 항목을 반영',applied,true).parentElement.classList.add('consulting-strategy-check');
    const preview = reportSourceElement('p', '', 'consulting-caption');
    row.append(preview);
    if (audit) row.append(reportSourceElement('p','저장 ' + formatConsultingDate(audit.createdAt) + ' · 최근 수정 ' + formatConsultingDate(audit.updatedAt), 'consulting-caption'));
    row.readStrategyRow = () => {
        const values = strategyRowValues(grid);
        const formatted = values.at && Date.parse(values.at + '+09:00');
        return { ...values, id:item.id, at: values.at === reportKstInput(item.at) ? item.at : formatted ? new Date(formatted).toISOString() : '' };
    };
    const update = () => {
        applied.disabled = party.value === 'guardian';
        if (applied.disabled) applied.checked = false;
        const data = row.readStrategyRow();
        title.textContent = [at.value.replace('T',' ') || '일시 입력', strategyChannels[data.channel], strategyParties[data.party], data.applied ? '반영 선택' : '기록만'].join(' · ');
        preview.textContent = applied.disabled ? '보호자의 의견은 기록만 가능합니다. 학생 본인의 의사를 먼저 확인하세요.'
            : [data.agreement, [data.before,data.after].filter(Boolean).join(' → '), data.applied ? '학생용 문장과 미결 항목만 보고서에 반영합니다. 지원 조건과 조합은 아래에서 직접 수정하세요.' : '학생에게 보이지 않습니다.'].filter(Boolean).join('\n');
    };
    grid.addEventListener('input', update); grid.addEventListener('change', update);
    removeStrategyRow(row, '이 후속 기록 삭제', () => changeReportStrategy(true));
    consultingReportNode('consultingFollowUps').append(row);
    update();
    return row;
}

function reviewedStrategyNotes(rows) {
    return JSON.stringify((rows || []).filter(x => x.applied).map(({id, at, channel, party, studentText, pending}) =>
        [id, at, channel, party, studentText, pending]).sort(([a],[b]) => a.localeCompare(b)));
}

function collectReportStrategy() {
    const current = consultingReportSource?.summary?.content;
    const followUps = readStrategyRows('consultingFollowUps');
    const sections = followUps.length || current?.followUps ? { followUps } : {};
    if (!current?.strategy && !strategyEdited && !strategyConfirmed) return sections;
    const val = name => strategyField(name).value.trim();
    const bool = name => val(name) ? val(name) === 'true' : null;
    sections.strategy = {
        reportType:val('reportType'), vocational:typeof readVocationalChoices === 'function' ? readVocationalChoices() : current?.strategy?.vocational || [],
        priority:val('priority'), stableMode:val('stableMode'), stableCount:Number(val('stableCount')),
        plan:val('strategyPlan'), ...(val('comparison') !== 'auto' && val('reportType') !== 'vocational' ? {comparison:val('comparison')} : {}), regions:val('regions').split(/[,，]/).map(x => x.trim()).filter(Boolean),
        origin:val('origin'), commuteLimit:val('strategyCommute') ? Number(val('strategyCommute')) : null,
        dormitoryAllowed:bool('dormitoryAllowed'), repeatStudyAllowed:bool('repeatStudyAllowed'),
        choices:readStrategyRows('consultingStrategyChoices'), exclusions:readStrategyRows('consultingStrategyExclusions'),
        custom:val('direction') === 'custom', confirmed:strategyConfirmed
    };
    return sections;
}

function strategyTransferMessage(type, choices) {
    const base = consultingReportSource?.summary?.content;
    const savedType = base?.strategy?.reportType || 'regular';
    const vocational = typeof readVocationalChoices === 'function' ? readVocationalChoices() : [];
    const suspended = type === 'vocational' ? choices : type === 'regular' ? vocational : [];
    const changes = [];
    if (savedType !== type) {
        changes.push(strategyTypeLabels[savedType] + ' → ' + strategyTypeLabels[type] + ' · 저장 전');
        if (consultingReportSource?.frozen) changes.push('저장 후 기존 작성 기준과 후보, 보고서 검수가 다시 필요합니다. 공개한 보고서는 유지됩니다.');
        if (type === 'mixed') changes.push('4년제 지원 조합과 별도로 전문대 두 곳까지 넣을 수 있습니다.');
        if (type === 'vocational') changes.push('가·나·다군과 합격확률을 빼고 전형별 지원 근거와 일정을 담습니다.');
        if (type === 'regular') changes.push('가·나·다군 조합과 안정 지원 개수를 다시 확인해주세요.');
    }
    if (suspended.length) {
        changes.push('이번 보고서에서 제외하고 상담 기록에 보관할 후보 ' + suspended.length + '개 · ' +
            suspended.map(x => [x.school || '미입력',x.major].filter(Boolean).join(' ')).join(', ') + '. 이전 유형을 선택하면 다시 편집할 수 있습니다.');
    }
    if (!base?.strategy && type === 'regular' && (base?.planC?.vocational === 'allow' || /전문대/.test(base?.conclusion || ''))) {
        changes.push('상담에서 전문대가 언급됐습니다. 학생과 합의한 범위를 확인하고 보고서 유형을 선택해주세요.');
    }
    const label = consultingReportNode('consultingStrategyTransfer');
    const message = changes.join('\n');
    if (message !== label.textContent) label.textContent = message;
    label.hidden = !message;
}

function updateStrategyLines() {
    const node = consultingReportNode;
    const vocational = strategyField('reportType').value === 'vocational';
    const label = name => strategyField(name).selectedOptions[0]?.textContent;
    const text = (id, values) => { node(id).textContent = values.filter(Boolean).join(' · '); };
    const limit = strategyField('stableMode').value !== 'none' && !vocational;
    strategyField('stableCount').disabled = !limit;
    strategyBoard().querySelectorAll('[data-regular-strategy]').forEach(el => { el.hidden = vocational; });
    const surveyDirection = consultingReportSource?.survey?.strategy?.riskTolerance;
    const selectedDirection = strategyField('direction').value === 'unconfirmed' && consultingReportLabels[surveyDirection]
        ? '조사서 · ' + consultingReportLabels[surveyDirection] : label('direction');
    const direction = strategyField('direction').value === 'unconfirmed' && !consultingReportLabels[surveyDirection] ? '희망 전략 확인 필요' : selectedDirection;
    text('consultingStrategyLine', [direction, label('priority'), limit && '안정 ' + label('stableMode') + ' ' + label('stableCount')]);
    const advisor = strategySummary().conclusion.value.trim().split(/[\n。]|(?<=\.)\s/u)[0];
    const pref = consultingReportSource?.conversationPlan?.preference;
    const wishes = (consultingReportSource?.appliedSurvey || consultingReportSource?.survey)?.preferences?.rankedChoices?.map(c=>c.university).filter(Boolean) || [];
    const overview = node('consultingDecisionOverview');
    const lines = [['학생 희망',[direction,!vocational && pref && !pref.superseded && '상담안 '+pref.key,wishes.join(' · ')].filter(Boolean).join(' · ')],
        ['상담 요점',advisor ? advisor.slice(0,90)+(advisor.length>90?'…':'') : '상담 결론 확인 필요']];
    overview.replaceChildren(...lines.map(([title,body])=>{
        const line = reportSourceElement('div');
        line.append(reportSourceElement('strong',title),reportSourceElement('p',body));
        return line;
    }));
    const choices = readStrategyRows('consultingStrategyChoices');
    const conversation = consultingReportNode('consultingStrategyConversation');
    conversation.hidden = vocational || !consultingReportSource?.conversationPlan || !consultingReportSource?.canEdit;
    const count = node('consultingDecisionCount');
    count.hidden = conversation.hidden;
    if (!conversation.hidden) conversation.refresh?.();
    const sidebar = node('consultingStrategyPending');
    sidebar.replaceChildren();
    const active = choices.filter(x=>x.status === 'agreed');
    for (const button of node('consultingStrategyChoices').querySelectorAll('[data-replace-strategy]')) {
        const row = button.closest('[data-group]').readStrategyRow();
        button.hidden = row.status === 'withdrawn' || !row.school || active.filter(x=>x.group === row.group).length <= Number(row.status === 'agreed');
        button.setAttribute('aria-label',conversationChoiceLabel(row)+' 이 후보로 변경');
    }
    if (!vocational && !conversation.hidden) {
        sidebar.append(reportSourceElement('h4','이번에 반영할 조합'));
        for (const [group,name] of Object.entries(strategyGroupNames)) {
            const item = active.find(x=>x.group === group);
            const pending = conversation.querySelector('[data-plan-group="'+group+'"]')?.nextElementSibling;
            const line = [name,item?.school || '합의 없음',item?.major,pending && !pending.disabled && '확인 필요'];
            sidebar.append(reportSourceElement('p',line.filter(Boolean).join(' · ')));
        }
    }
    sidebar.hidden = consultingReportStage !== 'strategy' || !sidebar.childElementCount;
    node('consultingStrategyFinal').hidden = true;
    node('consultingStrategyFinal').reviewStamp = null;
    strategyTransferMessage(strategyField('reportType').value, choices);
    text('consultingPlanLine',Object.entries(strategyGroupNames).map(([group,name]) => {
        const selected = choices.filter(x => x.group === group && x.status !== 'withdrawn');
        return name + ' ' + (selected.map(x => [x.school || '대학 입력', x.major, x.status === 'review' ? '(검토)' : ''].filter(Boolean).join(' ')).join(' / ') || '미정');
    }));
    const exclusions = readStrategyRows('consultingStrategyExclusions');
    const surveyLimits = (consultingReportSource?.appliedSurvey || consultingReportSource?.survey)?.conditions;
    const commute = strategyField('strategyCommute').value || surveyLimits?.commuteLimit;
    const limits = [strategyField('regions').value, commute && '편도 ' + (consultingReportLabels[commute] || commute + '분'),
        strategyField('dormitoryAllowed').value && '기숙사 ' + label('dormitoryAllowed'), exclusions.length && '제외 ' + exclusions.map(x=>[x.school,x.major,x.track].filter(Boolean).join(' ')).filter(Boolean).join(', ').slice(0,80),
        strategySummary().requiredConditions.value.slice(0,80)].filter(Boolean);
    text('consultingLimitsLine',limits.length ? limits : ['조사서 기준']);
    const records = readStrategyRows('consultingFollowUps');
    const applied = records.filter(r => r.applied);
    text('consultingExternalCount',['후속 ' + records.length + '건', '반영 선택 ' + applied.length + '건']);
    const missing = reportDraftMissingFields();
    const issues = applied.filter(n => n.pending).length + Number(strategySummary().unresolvedStatus.value === 'open');
    text('consultingStrategyReviewLine',[strategyConfirmed ? '전략 확정' : '전략 확인 전','미결 ' + issues + '건',
        missing.length && '작성 필요 ' + [...new Set(missing.map(m => m.label))].join(', '), applied.length && '외부 기록의 학생용 내용과 변경 조건을 확인하세요.']);
}

function changeReportStrategy(noteOnly = false) {
    if (noteOnly !== true || reviewedStrategyNotes(readStrategyRows('consultingFollowUps')) !== reviewedStrategyNotes(consultingReportSource?.summary?.content?.followUps)) {
        strategyConfirmed = false;
        strategyEdited = true;
    }
    markConsultingReportSourceDirty();
}

function editStrategySummary(field) {
    const editor = consultingReportNode('consultingReportSummaryEditor');
    editor.hidden = false;
    editor.open = true;
    for (let parent = field.parentElement; parent && parent !== editor; parent = parent.parentElement) {
        if (parent.tagName === 'DETAILS') parent.open = true;
    }
    field.focus();
}

async function confirmReportStrategy(commit = false) {
    const current = consultingReportSource;
    if (!current?.canEdit || consultingReportSourceBusy) return;
    const missing = reportDraftMissingFields();
    if (missing.length) {
        strategyNotice(missing[0].label + ' 항목을 먼저 확인해주세요.', true);
        editStrategySummary(missing[0].field);
        return;
    }
    const checks = readStrategyRows('consultingFollowUps').filter(r => r.applied).map(x =>
        [x.before && '변경 전 ' + x.before, x.after && '변경 후 ' + x.after, x.studentText, x.pending && '미결 ' + x.pending].filter(Boolean).join('\n'));
    const conversation = current.conversationPlan;
    const useTranscript = Boolean(conversation?.needsReview && strategyField('reportType').value !== 'vocational');
    if (useTranscript) {
        const choices = readStrategyRows('consultingStrategyChoices').filter(row => row.status === 'agreed');
        const decisions = [];
        if (!conversation.groups.length) decisions.push('군별 구분이 불명확합니다. 대화와 직접 입력한 조합을 대조하세요.');
        for (const group of Object.keys(strategyGroupNames)) {
            const selected = choices.filter(row => row.group === group);
            if (selected.length > 1) {
                consultingReportNode('consultingStrategyPlan').open = true;
                strategyNotice(strategyGroupNames[group] + ' 합의 후보가 여러 개입니다. 최종 후보 하나를 선택해주세요.',true);
                return;
            }
            decisions.push(selected.length ? conversationChoiceLabel(selected[0]) : strategyGroupNames[group] + ' · 합의 후보 없이 계산');
        }
        const panel = consultingReportNode('consultingStrategyConversation');
        const pending = [...panel.querySelectorAll('[data-plan-group]')].find(row => row.nextElementSibling.dataset.checked !== row.dataset.decision);
        if (pending) {
            panel.open = true;
            pending.nextElementSibling.focus();
            strategyNotice(strategyGroupNames[pending.dataset.planGroup] + ' 대화와 반영할 합의 여부를 먼저 확인해주세요.',true);
            return;
        }
        checks.push('대화의 변경·철회와 아래 반영 내역을 대조해주세요. 검토 중인 후보는 합의에 포함되지 않습니다.\n' + decisions.join('\n'));
    }
    const transfer = consultingReportNode('consultingStrategyTransfer').textContent;
    const final = consultingReportNode('consultingStrategyFinal');
    const regular = strategyField('reportType').value !== 'vocational';
    const lines = [strategyField('reportType').selectedOptions[0].textContent,transfer,
        ...['consultingStrategyLine','consultingLimitsLine'].map(id=>consultingReportNode(id).textContent),
        regular && useTranscript && consultingReportNode('consultingDecisionCount').textContent,
        regular && '보고서 배치 · '+strategyField('strategyPlan').selectedOptions[0].textContent,
        regular && 'B 비교 우선순위 · '+strategyField('comparison').selectedOptions[0].textContent,
        regular && !useTranscript && consultingReportNode('consultingPlanLine').textContent, ...checks].filter(Boolean);
    const stamp = JSON.stringify([current.caseRevision,current.currentSummaryRevision,collectConsultingReportSummary(),lines]);
    if (commit !== true || final.hidden || final.reviewStamp !== stamp) {
        final.reviewStamp = stamp;
        final.replaceChildren(reportSourceElement('h4','저장할 전략 확인'));
        for (const line of lines) final.append(reportSourceElement('p',line));
        const actions = reportSourceElement('div',undefined,'consulting-strategy-actions');
        const accept = conversationButton('확인 후 저장',()=>confirmReportStrategy(true),null,true);
        actions.append(accept,conversationButton('계속 수정',()=>{
            final.hidden = true;
            consultingReportNode('consultingStrategyConfirm').focus();
        }));
        final.append(actions);
        final.hidden = false;
        final.tabIndex = -1;
        final.focus();
        return;
    }
    final.hidden = true;
    final.reviewStamp = null;
    strategyConfirmed = true;
    strategyEdited = true;
    const saved = await saveConsultingReportSummary(useTranscript ? current.consultation.transcriptHash : undefined);
    if (saved && consultingReportSource?.caseId === current.caseId && !consultingReportSourceDirty && consultingReportSource?.summary?.content?.strategy?.confirmed) {
        if (consultingReportSource.readiness.canFreeze) selectConsultingReportStage('portfolio', true);
        else strategyNotice('전략을 저장했습니다. 다음 단계의 확인 필요 항목을 검토해주세요.');
    } else if (consultingReportSource === current) {
        strategyConfirmed = false;
        updateStrategyLines();
    }
}

async function saveReportRecordOnly() {
    const current = consultingReportSource;
    if (!current?.canEdit || consultingReportSourceBusy) return;
    const followUps = readStrategyRows('consultingFollowUps');
    const saved = current.summary?.content || current.emptySummary;
    const status = (text,state) => consultingWorkspaceStatus('consultingFollowUpStatus',text,state);
    if (reviewedStrategyNotes(followUps) !== reviewedStrategyNotes(saved.followUps)) {
        return status('보고서 반영 선택이나 학생용 내용이 바뀌었습니다. 변경점 검토 후 전략 반영을 선택해주세요.', 'error');
    }
    const summary = { ...saved, questions:saved.questions.map(({id,answer,status}) => ({id,answer,status})), followUps };
    const generation = consultingReportSourceGeneration;
    consultingReportSourceBusy = true;
    updateConsultingReportSourceButtons();
    try {
        const result = await requestConsultingAdmin('admin_save_report_consultation_summary', { caseId:current.caseId, expectedCaseRevision:current.caseRevision,
            expectedSummaryRevision:current.currentSummaryRevision, expectedSurveyDigest:current.surveyDigest, summary, recordsOnly:true });
        if (generation !== consultingReportSourceGeneration) return;
        current.currentSummaryRevision = result.revision;
        current.caseRevision = result.caseRevision;
        current.summary = { ...current.summary, revision:result.revision, savedAt:result.savedAt, content:{...saved,followUps} };
        consultingReportNode('consultingReportSummaryMeta').textContent = '저장된 현재 버전 ' + result.revision + ' · ' + formatConsultingDate(result.savedAt);
        consultingReportSourceDirty = strategyBaseline !== summaryWithoutRecords();
        status('후속 기록을 저장했습니다. 작성 중인 다른 항목은 그대로 남아 있습니다.', 'success');
    } catch (err) {
        if (generation === consultingReportSourceGeneration) {
            status(err.message || '후속 기록을 저장하지 못했습니다.', 'error');
            if (err.status === 409) await showStrategyConflict(current);
        }
    } finally {
        if (generation === consultingReportSourceGeneration) { consultingReportSourceBusy = false; updateConsultingReportSourceButtons(); }
    }
}

function summaryWithoutRecords() {
    const { followUps, ...rest } = collectConsultingReportSummary();
    return JSON.stringify(rest);
}

async function showStrategyConflict(current) {
    try {
        const latest = await requestConsultingAdmin('admin_get_report_source_workspace', {caseId:current.caseId});
        if (consultingReportSource !== current) return;
        const a = current.summary?.content || {}, b = latest.summary?.content || {};
        const changes = Object.keys(b).filter(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
        const labels = {strategy:'지원 전략',followUps:'외부 기록',conclusion:'상담 결론',questions:'질문별 답변',unresolved:'미결 사항',requiredConditions:'필수 조건',meeting:'본 상담',riskTolerance:'지원 성향'};
        const display = [...new Set(changes.map(k => labels[k] || '기타 상담 입력'))].join(', ');
        strategyNotice('입력을 유지했습니다. 다른 화면에서 바뀐 항목은 ' + (display || '원자료 또는 진행 상태') + '입니다. 최신 버전과 대조해주세요.', true);
    } catch { /* 원래 오류를 유지합니다. */ }
}

function renderStrategyBoard(data,content,completedSite) {
    const board = strategyBoard();
    const strategy = content.strategy || {};
    strategyConfirmed = Boolean(strategy.confirmed);
    strategyEdited = false;
    const values = {reportType:strategy.reportType || 'regular', direction:strategy.custom ? 'custom' : content.riskTolerance, directionReason:content.riskReason,
        priority:strategy.priority || 'survey', stableMode:strategy.stableMode || 'none', stableCount:strategy.stableCount ?? 0,
        strategyPlan:strategy.plan || 'auto', comparison:strategy.comparison || 'auto', regions:(strategy.regions || []).join(', '), strategyCommute:strategy.commuteLimit,
        origin:strategy.origin,repeatStudyAllowed:strategy.repeatStudyAllowed,dormitoryAllowed:strategy.dormitoryAllowed};
    const keys = new Set((data.conversationPlan?.plans || []).map(row=>row.key));
    for (const option of strategyField('comparison').options) {
        option.hidden = /^[ABC]$/.test(option.value) && !keys.has(option.value) && values.comparison !== option.value;
    }
    for (const [name,val] of Object.entries(values)) strategyField(name).value = val ?? '';
    board.querySelectorAll('details').forEach(el => { el.open = false; });
    closeStrategySearches();
    for (const id of ['consultingStrategyChoices','consultingStrategyExclusions','consultingFollowUps']) consultingReportNode(id).replaceChildren();
    for (const choice of strategy.choices || []) addStrategyRow(choice,true);
    for (const exclusion of strategy.exclusions || []) addStrategyRow(exclusion,false);
    for (const item of content.followUps || []) addStrategyFollowUp(item,data.summary?.followUpHistory?.find(x => x.id === item.id));
    renderConversationPlan(data);
    consultingReportNode('consultingExternalMain').hidden = completedSite;
    consultingReportNode('consultingExternalPanel').hidden = !content.followUps?.length;
    consultingReportNode('consultingFollowUpStatus').textContent = '';
    consultingReportNode('consultingStrategyBackground').open = false;
    strategyNotice('');
    if (typeof renderVocationalChoices === 'function') renderVocationalChoices(strategy);
    updateStrategyLines();
    strategyBaseline = summaryWithoutRecords();
    if (board.dataset.bound) return;
    board.dataset.bound = 'yes';
    const changed = event => {
        if (event.target.closest('.consulting-choice-search')) return;
        const name = event.target.name;
        if (event.type === 'change' && event.target.tagName !== 'SELECT') return;
        if (name === 'reportType') {
            closeStrategySearches();
            if (typeof updateVocationalVisibility === 'function') updateVocationalVisibility();
        }
        if (name === 'direction') strategySummary().riskTolerance.value = event.target.value === 'custom' ? 'unconfirmed' : event.target.value;
        if (name === 'directionReason') strategySummary().riskReason.value = event.target.value;
        changeReportStrategy(Boolean(event.target.closest('#consultingFollowUps')));
    };
    board.addEventListener('input', changed);
    board.addEventListener('change', changed);
    board.querySelectorAll('[data-add-choice]').forEach(button => button.addEventListener('click', () => {
        addStrategyRow({group:button.dataset.addChoice},true).focus(); changeReportStrategy();
    }));
    consultingReportNode('consultingAddExclusion').addEventListener('click', () => { addStrategyRow({},false).focus(); changeReportStrategy(); });
    consultingReportNode('consultingAddExternal').addEventListener('click', () => {
        const panel = consultingReportNode('consultingExternalPanel');
        panel.hidden = false; panel.open = true; panel.querySelector('summary').focus();
    });
    consultingReportNode('consultingExternalMain').addEventListener('click', () => editStrategySummary(strategySummary().channel));
    consultingReportNode('consultingExternalFollow').addEventListener('click', () => {
        const row = addStrategyFollowUp({id:'EXT_' + crypto.randomUUID(), at:new Date().toISOString().slice(0,16) + ':00.000Z'});
        row.open = true; row.querySelector('input').focus(); changeReportStrategy(true);
    });
    consultingReportNode('consultingSaveExternal').addEventListener('click', saveReportRecordOnly);
    consultingReportNode('consultingReviewExternal').addEventListener('click', () => {
        const records = readStrategyRows('consultingFollowUps').filter(x => x.applied);
        strategyNotice(records.length ? '반영할 문장과 미결 항목을 확인한 뒤, 합의한 변경점을 지원 방향·조합·조건에 직접 입력하고 전략을 확정하세요.\n' +
            records.map(x => [x.before,x.after].filter(Boolean).join(' → ') + '\n' + [x.studentText,x.pending].filter(Boolean).join('\n')).join('\n')
            : '반영 선택한 외부 기록이 없습니다. 기존 반영을 취소한 경우 전략을 다시 확정하세요.');
        consultingReportNode('consultingStrategyDirection').open = true;
        strategyField('direction').focus();
    });
    consultingReportNode('consultingEditDecision').addEventListener('click', () => editStrategySummary(reportDraftMissingFields()[0]?.field || strategySummary().conclusion));
    consultingReportNode('consultingStrategyConfirm').addEventListener('click', confirmReportStrategy);
}
