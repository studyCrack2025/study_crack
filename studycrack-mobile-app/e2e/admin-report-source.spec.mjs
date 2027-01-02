import { agendaFixture } from './support/consulting-agenda.mjs';
import { expect, test } from '@playwright/test';
import { openNativeDisclosure } from './support/disclosure.mjs';

const caseId = 'CASE_123e4567-e89b-12d3-a456-426614174000';
async function openReportStage(page, stage) {
    const button = page.locator(`#consultingReportSteps [data-stage="${stage}"]`);
    if (await button.getAttribute('aria-current') !== 'step') await button.click();
    await expect(button).toHaveAttribute('aria-current', 'step');
}

async function openReportDetails(page, id = 'consultingReportSummaryEditor') {
    await openReportStage(page, 'strategy');
    await openNativeDisclosure(page.locator('#' + id));
}

async function fillReportConclusion(page, value) {
    await openReportDetails(page);
    const conclusion = page.locator('#consultingReportSummaryForm').getByLabel('상담 결론', { exact: true });
    await expect(conclusion).toBeVisible();
    await conclusion.fill(value);
}

async function prepare(page, options = {}) {
    const source = async path => { const response = await page.request.get('/' + path); expect(response.ok(), path).toBe(true); return response.text(); };
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<html><body></body></html>' }));
    if (options.reloadReview) await page.reload();
    else await page.goto('http://localhost');
    const html = (await source('admin_index.html')).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*>/gi, '');
    await page.setContent(html);
    for (const path of ['css/admin_theme.css', 'css/admin_consulting.css']) await page.addStyleTag({ content: await source(path) });
    await page.evaluate(({ caseId, options, agenda }) => {
        window.CONFIG = { api: { consulting: '/synthetic/consulting' } };
        const applicationId = caseId.replace('CASE_', 'APP_'), responseId = 'SOURCE_RESPONSE_SYNTHETIC';
        const empty = { meeting: { channel: 'site', completedAt: '', evidence: '', confirmed: false }, conclusion: '', requiredConditions: '', flexibleConditions: '', riskTolerance: 'unconfirmed', riskReason: '',
            unresolved: { status: 'unconfirmed', detail: '' }, questions: [], clarifications: [], comparisons: [], planC: { vocational: 'confirm', medical: 'confirm', differentTrack: 'confirm', differentRegion: 'confirm' }, rationale: '', furtherChecks: '', internalMemo: '', evidenceRefs: [] };
        const content = { ...structuredClone(empty), conclusion: '통학을 유지하며 한 군의 안정 지원을 확보합니다.', requiredConditions: '재수 불가', unresolved: { status: 'none', detail: '' },
            questions: [{ id: 'Q_synthetic', question: '가·나·다군 지원 조합', answer: '한 군의 안정 지원을 확인했습니다.', status: 'answered' }] };
        const summary = { revision: 1, savedAt: '2026-12-08T03:00:00.000Z', savedBy: 'operator', content };
        const ws = { caseId, caseRevision: 7, stage: 'DEV', pipelineVersion: null, workflowState: 'WRITTEN_SESSION_COMPLETED', canEdit: !options.readOnly, summary,
            currentSummaryRevision: 1, emptySummary: empty, questions: [{ id: 'Q_synthetic', question: '가·나·다군 지원 조합' }], surveyDigest: 'sha256:' + 'a'.repeat(64), sourceDigest: 'sha256:' + 'b'.repeat(64),
            survey: { conditions: { dormitoryAllowed: false, repeatStudyAllowed: false, commuteLimit: '90' }, preferences: { rankedChoices: [{ university: '합성 대학', track: '경영' }] }, strategy: { riskTolerance: 'balanced' } },
            differences: [], fields: [{ field: 'conditions.dormitoryAllowed', label: '기숙사 이용', type: 'boolean' }, { field: 'preferences.rankedChoices.0.university', label: '1지망 대학', type: 'short' }], candidates: [],
            readiness: { canFreeze: true, numericalReady: false, items: [{ key: 'survey', label: '현재 제출 조사서', ready: true, blocking: true, detail: '현재 제출본 확인' }, { key: 'admission', label: '입시자료·예측 모델', ready: false, blocking: false, detail: '수치 품질 검수 필요' }] },
            frozen: null, sourceStatus: { status: 'not_frozen', reasons: [] }, history: [{ revision: 1, savedAt: summary.savedAt }], evidenceOptions: [{ id: '01K00000000000000000000001', label: '학생 · 기숙사 이용도 검토할 수 있어요.' }],
            consultation: { status: 'completed', endAt: '2026-12-07T01:30:00.000Z', transcriptHash: 'a'.repeat(64) } };
        if (options.conversationPlan) {
            ws.conversationPlan = options.conversationPlan;
            ws.readiness.items.push({ key:'conversationPlan',ready:false,blocking:true,label:'군별 대화 대조',detail:'확인 필요' });
            ws.readiness.canFreeze = false;
            if (options.priorChoice) content.strategy = { confirmed:true,choices:[options.priorChoice].flat(),reportType:'regular' };
        }
        window.__reportSource = { ws, calls: [], versions: [structuredClone(summary)], deferGet: options.deferGet, failSave: false, failGet: false };
        if (['ended', 'external'].includes(options.completion)) {
            ws.workflowState = 'WRITTEN_SESSION_BOOKED';
            ws.consultation = options.completion === 'ended' ? { status: 'review', endAt: '2026-12-07T01:30:00.000Z' } : null;
            ws.readiness.items.push({ key: 'consultation', label: '상담 완료 기록', ready: false, blocking: true, detail: '완료 기록 확인 필요' });
            ws.readiness.canFreeze = false;
        }
        if (options.draft) {
            window.__reportSource.draftStatus = options.draftStatus;
            ws.canDraftConsultation = true;
            ws.summary = null; ws.currentSummaryRevision = 0; ws.history = [];
            ws.readiness.items.push({ key: 'summary', label: '상담 정리', ready: false, blocking: true, detail: '상담 정리 저장 필요' });
            ws.readiness.canFreeze = false;
            ws.questions = [...ws.questions, { id: 'Q_open', question: '기숙사 이용을 확인했나요?' }, { id: 'Q_optional', question: '지원 전략' }];
            ws.optionalQuestionIds = ['Q_optional'];
        }
        if (options.scoreReview && !options.sharedReview) {
            ws.readiness.items.push({ key: 'score', label: '성적 검수', ready: false, blocking: true, detail: '현재 성적 확인 필요' });
            ws.readiness.canFreeze = false;
        }
        if (options.facts) {
            const facts = ['ga', 'na', 'da'].map((group, i) => ({ admissionUnitId: 'UNIT_TEST_00' + i, universityId: 'UNIV_TEST_' + i, universityName: i === 0 && !options.generationMode ? '<svg onload=alert(1)> 대학' : `합성대학교 ${i}`, admissionUnitName: '긴 모집단위 이름을 정확하게 확인하는 합성학과', campusName: '합성캠퍼스', admissionGroup: group,
                convertedScore: 0, maximumScore: 1000, expectedCutoff: i === 2 ? null : { low: 700, point: 710, high: 720 }, cutoffStatistic: i === 2 ? 'unconfirmed' : 'registered_70pct', scoreDelta: i === 2 ? null : -710,
                probability: i === 2 ? null : { low: 0, point: 0, high: 10 }, reportRisk: { label: i === 2 ? '판단 보류' : '위험', band: i === 2 ? 'unknown' : 'risky', wide: true } }));
            const plan = { slots: facts.map(f => ({ group: f.admissionGroup, factId: f.admissionUnitId })), complete: true, riskSatisfied: false, reasonCodes: ['RISK_ALLOCATION_NOT_SATISFIED'] };
            const result = { status: 'partial', numericalReady: false, facts, baseline: { factIds: facts.map(f => f.admissionUnitId) }, planA: plan,
                planB: { ...plan, slots: plan.slots.map(slot => ({ ...slot })), reasonCodes: ['TWO_DIFFERENT_ALTERNATIVES_UNAVAILABLE'] }, planC: { alternatives: [], reasonCodes: ['VOCATIONAL_VERIFIED_ALTERNATIVE_UNAVAILABLE'] },
                scoreAnalysis: { records: [{ area: 'english', subject: '영어', selection: null, grade: 2 }] }, coverage: { evaluated: 3373, eligibleConverted: 3000, regularPlanPool: 2800, exclusions: [{ code: 'EDUCATION_REGIME_UNCONFIRMED', count: 10 }] }, warnings: ['COMMUTE_AND_HOUSING_REVIEW_REQUIRED', 'CUTOFF_OR_PROBABILITY_NOT_AVAILABLE'],
                preferenceGaps: [{ priority: 1, matchingEligibleCount: 0, reasonCodes: ['PREFERRED_UNIT_UNAVAILABLE'] }], universityPolicy: { duplicatePreferenceRank: null, preferredUniversityId: null, preferredUniversityName: null } };
            if (options.planCAlternatives) {
                const recordId = 'U_' + 'c'.repeat(16), factId = 'UNIT_REF_' + recordId.toUpperCase();
                facts.push({ ...facts[0], admissionUnitId: factId, universityId: 'UNIV_PLAN_C_0',
                    universityName: '예시대학교(ERICA)', admissionUnitName: '약학과', campusName: 'ERICA캠퍼스(안산)', trackName: '수능(일반전형)',
                    convertedScore: 895.6, scoreScope: 'converted_score', scoreDelta: -73.28, probability: null, expectedCutoff: null,
                    referenceComparison: {
                        contractVersion: 'reviewed-admission-reference-v1', status: 'calculator_estimate', displayPrecision: 'standard',
                        recordId, major: '약학과', convertedScore: 895.6, passReference: 968.88, registered70Reference: 975.6,
                        referenceYear: null, targetYear: 2027, bundleDigest: 'sha256:' + '2'.repeat(64), probability: null, referenceBounds: null,
                        indexRange: null, referenceIndex: 2, empiricallyCalibrated: false, personalEligibilityApproved: false, publicationReady: false,
                        offerEstimate: { scope: 'converted_score', policy: 'consulting-offer-estimate-1.1.0', percent: 2, low: 2, high: 5 }
                    } });
                facts.push({ ...facts[1], admissionUnitId: 'UNIT_PLAN_C_1', universityId: 'UNIV_PLAN_C_1', universityName: '가온대학교',
                    admissionUnitName: '경영학과', campusName: '본교', trackName: '일반전형', convertedScore: 718.25, scoreDelta: 8.25,
                    probability: { low: 52, point: 60, high: 68 }, reportRisk: { label: '적정', band: 'appropriate', wide: false } });
                result.planC = { alternatives: [{ factId, status: 'discussion_required' }, { factId: 'UNIT_PLAN_C_1', status: 'conditional' }], reasonCodes: [] };
            }
            Object.assign(ws, { frozen: { revision: 1, frozenAt: summary.savedAt }, pipelineVersion: 'prepared', sourceStatus: { status: 'current', reasons: [] },
                reportFacts: { status: options.staleFacts ? 'stale' : 'not_calculated', canCalculate: !options.readOnly && !options.staleFacts, sourceRevision: 1, sourceDigest: ws.sourceDigest, revision: 0, record: null } });
            window.__reportSource.factResult = result;
            if (options.withFactsResult) Object.assign(ws.reportFacts, { revision: 1, status: options.staleFacts ? 'stale' : 'current', record: { revision: 1, sourceRevision: 1, calculatedAt: summary.savedAt, result } });
        }
        if (options.unfrozen) Object.assign(ws, { frozen: null, pipelineVersion: null, sourceStatus: { status: 'not_frozen', reasons: [] },
            reportFacts: { status: 'not_calculated', canCalculate: false, sourceRevision: 0, sourceDigest: null, revision: 0, record: null } });
        if (options.planReview) ws.reportFacts.canRegenerate = true;
        if (options.portfolio) {
            if (options.agreementPending) {
                ws.reportFacts.strategy = { reportType:'regular', regions:[], choices:[
                    {group:'na', school:'경희대학교', major:'골프산업학과', status:'agreed'}
                ] };
                ws.reportFacts.record.result.strategyReview = { target:'B', pending:true, agreed:1,
                    plans:['A','B'].map(plan=>({plan, stable:1, stableMet:true, matched:0,
                        rows:[{group:'na', unitId:null, status:'unmatched'}]})) };
            }
            if (options.consulted) {
                const active=ws.reportFacts.record.result;
                active.planB.consultation={key:'C',partial:true,changed:['ga'],adjusted:['na']};
                active.recommendationContext={strictHome:true,commuteReview:true,homeKnown:true,
                    basis:{[active.baseline.factIds[1]]:['primaryMajor','lifeArea']},
                    attempts:[{key:'C',school:'경북대학교',group:'ga',reason:'selected',schoolOnly:true},
                        {key:'A',school:'경희대학교',group:'na',reason:'majorNeeded',schoolOnly:true,riskOnly:true}]};
            }
            if (options.cutoff) {
                const result=ws.reportFacts.record.result, fact=result.facts[3];
                ws.reportFacts.canEditCutoffs=true;
                fact.admissionGroup='ga';
                result.planA.slots[0].factId=result.planB.slots[0].factId=result.baseline.factIds[0]=fact.admissionUnitId;
                result.planC.alternatives=[];
            }
            if (options.baseline) ws.reportFacts.baseline={included:options.baseline==='included',canEdit:options.baseline==='included',
                rows:ws.reportFacts.record.result.baseline.factIds.map(id=>({currentId:id,originalId:id}))};
            ws.reportFacts.canEditPortfolio = true;
            ws.reportFacts.portfolio = { locks: [], exclusions: [] };
            const index = options.legacyPortfolio ? 0 : 1;
            window.__reportSource.portfolioCandidate = { ...window.__reportSource.factResult.facts[index], admissionUnitId: options.legacyPortfolio ? 'UNIT_NEW_GA' : 'UNIT_NEW_NA',
                universityId: 'UNIV_NEW', universityName: '새로운대학교', admissionUnitName: '경영학과', trackName: '일반전형', convertedScore: 833.25 };
            if (options.allocation) {
                const workspace = ws.reportFacts, active = workspace.record.result;
                const old = active.facts[1], candidate = window.__reportSource.portfolioCandidate;
                Object.assign(active.facts[0],{universityName:'숙명여자대학교',admissionUnitName:'경영학부'});
                Object.assign(active.facts[2],{universityName:'국민대학교',admissionUnitName:'KMU International Business School'});
                Object.assign(old,{universityName:'이화여자대학교',admissionUnitName:'계열별 통합선발(인문)',trackName:'일반전형',campusName:'서울'});
                Object.assign(candidate,{universityName:'가천대학교',admissionUnitName:'건축공학과',campusName:'글로벌캠퍼스(성남)',trackName:'수능(일반전형1)'});
                Object.assign(candidate,{reportRisk:{band:'stable',label:'안정'},probability:{low:80,point:84,high:88}});
                workspace.strategy = { reportType:'regular', stableMode:'exact', stableCount:0, regions:[], choices:[
                    {group:'na', school:old.universityName, major:old.admissionUnitName, status:'agreed'}
                ] };
                const projection = changed => {
                    const plans = ['A','B'].map(plan=>{
                        const swap=changed && plan==='A';
                        return {plan,stable:Number(swap),met:swap,slots:[
                            {group:'ga',point:59,band:'neutral'}, {group:'na',point:swap?84:2,band:swap?'stable':'risky'}, {group:'da',point:25,band:'challenge'}
                        ]};
                    });
                    return {allocation:{basis:'balanced',floor:25,required:60,unit:'%',plans},
                        strategyReview:{target:'A',pending:changed,agreed:1,plans:plans.map(({plan,stable})=>({plan,stable,stableMet:!stable,
                            matched:stable?0:1,rows:[{group:'na',unitId:stable?null:old.admissionUnitId,status:stable?'unmatched':'selected'}]}))}};
                };
                workspace.allocation=projection(false).allocation;
                active.strategyReview=projection(false).strategyReview;
                window.__reportSource.projection=projection(true);
            }
        }
        if (options.legacyPortfolio) {
            const { factResult } = window.__reportSource;
            const cleared = [{ plan: 'A', group: 'na' }, { plan: 'B', group: 'ga' }, { plan: 'B', group: 'da' }]
                .map(slot => ({ ...slot, universityName: '겹쳤던대학교', wasLocked: false }));
            factResult.facts[1].universityName = '겹쳤던대학교';
            for (const { plan, group } of cleared) {
                const target = factResult[`plan${plan}`];
                target.slots.find(slot => slot.group === group).factId = null;
                target.complete = false;
                (target.missingGroupReasons ||= {})[group] = 'SAVED_UNIVERSITY_OVERLAP';
            }
            Object.assign(ws.reportFacts, { clearedUniversitySlots: cleared, universityPolicyUpdateNeeded: true });
        }
        if (options.withContent) {
            const ws = window.__reportSource.ws, result = window.__reportSource.factResult;
            ws.reportContent = { canGenerate: !options.readOnly, status: 'not_generated', sourceDigest: ws.sourceDigest, factsDigest: 'sha256:' + 'b'.repeat(64), job: null, record: null };
            if (options.draftOnly) {
                Object.assign(window.__reportSource, { revisions: [], openCount: 0 });
                Object.assign(ws.reportContent, {
                    reviewWorkflow: true, shared: false, canGenerateReview: false, blockedCode: null,
                    reportType: 'regular', strategyTemplate: false, reviewLock: null, planC: [], canRequestRevision: false, openRevisionCount: 0,
                    reviewGeneration: { mode: 'initial', changes: [], canChangePlanC: false }
                });
            }
            if (options.contentStatus) Object.assign(ws.reportContent, { status: options.contentStatus, canGenerate: ['failed', 'stale'].includes(options.contentStatus), job: { jobId: 'REPORT_CONTENT_SYNTHETIC', status: options.contentStatus, attempts: 1, lastErrorCode: options.contentStatus === 'failed' ? 'AI_PROVIDER_HTTP_401' : null } });
            if (options.contentStatus === 'completed') ws.reportContent.record = { revision: 1, model: 'gpt-5-mini', content: { numericalReady: true, warnings: [], evidence: [{ id: 'S001', kind: 'consultation', path: 'conclusion', value: '<img src=x onerror=alert(1)> 상담에서 확인한 전공 우선' }],
                pages: ['전략 요약', '점수 분석', '성적 기준 지원 범위', '플랜 A', '플랜 B', '최종 판단 기준'].map((title, i) => ({ page: i + 1, key: ['cover', 'scoreAnalysis', 'baseline', 'planA', 'planB', 'conclusion'][i], title, paragraphs: [{ text: '<b>안정 지원과 전공 조건을 확인합니다.</b>', sourceRefs: ['S001'], factRefs: [] }], candidates: [2, 3, 4].includes(i) ? result.facts : [], ...(i === 1 ? { scores: result.scoreAnalysis.records } : {}), ...(i === 5 ? { planC: { paragraphs: [], candidates: [] } } : {}) })), unresolvedItems: [], disclaimer: '실제 합격을 보장하지 않습니다.' } };
        }
        if (options.withRevisions) {
            const state = window.__reportSource, content = state.ws.reportContent;
            content.canRequestRevision = !options.readOnly; content.record.contentDigest = 'sha256:' + 'c'.repeat(64);
            content.record.content.evidence.push({ id: 'S002', kind: 'survey', path: 'strategy.priorityOrder', value: '전공과 통학을 우선합니다.' });
            state.revisions = []; state.openCount = 0;
            state.addRevision = (input, status = 'pending') => {
                const n = state.revisions.length + 1, id = 'REVISION_' + n.toString(16).padStart(40, '0');
                const row = { requestId: id, requestKey: `REPORT#REVISION#REQUEST#2026-12-08T03:00:00.000Z#${id}`, createdAt: '2026-12-08T03:00:00.000Z', status,
                    baseContentRevision: input.baseContentRevision || content.record.revision, baseContentDigest: input.baseContentDigest || content.record.contentDigest,
                    input: { target: input.target || 'planA', paragraphIndex: input.paragraphIndex ?? null, category: input.category || 'consultation_reflection', scope: input.scope || 'section', issue: input.issue || '상담 내용 반영이 부족합니다.', instruction: input.instruction || '상담 근거로 설명을 보완해주세요.', sourceRefs: input.sourceRefs || ['S001'] },
                    jobId: 'REPORT_CONTENT_' + n.toString(16).padStart(40, '0'), idempotencyKey: input.idempotencyKey, supersedes: input.supersedes || null };
                if (options.sharedReview) {
                    row.reviewFileId = input.artifactId || input.draftRequestId;
                    const page = { cover:1, scoreAnalysis:2, baseline:3, planA:4, planB:content.record.content.pages[4].paragraphs[input.paragraphIndex]?.role === 'change_reason' ? 4 : 5, conclusion:6 }[row.input.target];
                    row.reviewLocation = { page, label:input.label || (row.input.target === 'planA' ? 'A안 나군 카드' : row.input.target === 'planB' ? 'B안 변경 이유' : '전략 요약') };
                }
                state.revisions.unshift(row); state.openCount++; return row;
            };
            if (options.revisionStatus) state.addRevision({}, options.revisionStatus);
            state.completeRevision = () => { const row = state.revisions[0]; row.status = 'review_required'; row.resultContentRevision = content.record.revision + 1; row.outcome = { response: { status: 'addressed', explanation: '통학 조건과 전공 우선을 명확하게 반영했습니다.' }, changedTargets: ['planA'] }; content.record.revision++; content.record.contentDigest = 'sha256:' + 'd'.repeat(64); content.record.content.pages[3].paragraphs[0].text = '상담에서 확인한 통학 조건과 전공 우선을 설명에 반영합니다.'; };
            if (options.revisionStatus === 'review_required') state.completeRevision();
        }
        if (options.withApprovals) {
            const state = window.__reportSource, content = state.ws.reportContent;
            content.record.contentDigest ||= 'sha256:' + 'c'.repeat(64);
            const ownRole = options.approverRole === 'none' ? null : options.approverRole || 'CEO';
            state.approvedRoles = options.approvedRoles || [];
            state.approvalView = () => ({ target: { id: state.approvalTarget || 'sha256:' + 'f'.repeat(64), contentRevision: content.record.revision, contentDigest: content.record.contentDigest },
                status: state.approvalBlocked ? 'blocked' : state.approvedRoles.length === 3 ? 'approved' : 'awaiting_approvals', count: state.approvalBlocked ? 0 : state.approvedRoles.length,
                ownRole, canApprove: !options.readOnly && Boolean(ownRole) && !state.approvalBlocked && !state.approvedRoles.includes(ownRole), canWithdraw: !options.readOnly && state.approvedRoles.includes(ownRole),
                blockers: state.approvalBlocked ? [{ code: 'REPORT_APPROVAL_OPEN_REVISIONS', message: '처리하지 않은 수정 요청이 있습니다.' }] : [],
                roles: ['CEO', 'CTO', 'CMO'].map(role => ({ role, own: role === ownRole, status: !state.approvalBlocked && state.approvedRoles.includes(role) ? 'approved' : 'pending', approvedAt: state.approvedRoles.includes(role) ? '2026-12-08T03:05:00.000Z' : null })),
                renderRequest: state.approvedRoles.length === 3 ? { requestId: 'REPORT_RENDER_SYNTHETIC', status: 'awaiting_renderer', eligible: !state.approvalBlocked } : null,
                history: state.approvalHistory || [], nextCursor: null, studentPublicationAllowed: false });
            content.approval = state.approvalView();
            state.syncApprovals = () => { content.approval = state.approvalView(); };
        }
        if (options.withPdf) {
            const state = window.__reportSource, content = state.ws.reportContent;
            const file = { artifactId: 'ARTIFACT_123e4567-e89b-12d3-a456-426614174001', requestId: 'REPORT_RENDER_' + 'a'.repeat(40), contentRevision: 1, templateVersion: 'jungsi-six-page-1.0.0', pageCount: 6, bytes: 160000, pdfSha256: 'sha256:' + 'a'.repeat(64), createdAt: '2026-12-08T03:05:00Z', current: true };
            state.pdfFile = file;
            state.pdf = { status: options.pdfStatus || 'pending', targetId: 'sha256:' + 'f'.repeat(64), canQueue: !options.readOnly && options.pdfStatus === 'awaiting_renderer', current: options.pdfStatus === 'ready' ? file : null,
                lastArtifact: options.pdfStatus === 'historical' ? { ...file, current: false } : null, history: ['ready', 'historical'].includes(options.pdfStatus) ? [{ ...file, current: options.pdfStatus === 'ready' }] : [], nextCursor: null,
                job: { status: options.pdfStatus || 'pending', lastErrorCode: options.pdfStatus === 'failed' ? 'PDF_LAYOUT_OVERFLOW' : null, errorPages: options.pdfStatus === 'failed' ? [4] : [] }, studentPublicationAllowed: false };
            if (options.pdfStatus === 'historical') state.pdf.status = 'content_approval_required';
            if (options.pdfApproval) {
                state.pdfApprovedRoles = options.pdfApprovedRoles || [];
                state.pairRoles = options.pairRoles || [];
                state.pairRevision = 0;
                state.pdfComplete = () => state.pdfApprovedRoles.length === 3 || (state.pdfApprovedRoles.length === 2 && state.pdfApprovedRoles.every(r => state.pairRoles.includes(r)));
                state.pdfOwnRole = options.pdfOwnRole === undefined ? 'CMO' : options.pdfOwnRole;
                state.pdfApprovalView = () => ({ autoPublish: options.autoPublish === true, target: { id: state.pdfApprovalTarget || 'sha256:' + '8'.repeat(64), artifactId: file.artifactId, pdfSha256: file.pdfSha256, contentRevision: file.contentRevision },
                    status: state.pdfPublished ? 'published' : state.pdfBlocked ? 'blocked' : state.pdfComplete() ? 'approved' : 'awaiting_approvals', count: state.pdfBlocked ? 0 : state.pdfApprovedRoles.length, ownRole: state.pdfOwnRole,
                    canApprove: !options.readOnly && Boolean(state.pdfOwnRole) && !state.pdfPublished && !state.pdfBlocked && !state.pdfApprovedRoles.includes(state.pdfOwnRole),
                    canWithdraw: !options.readOnly && !state.pdfPublished && state.pdfApprovedRoles.includes(state.pdfOwnRole), canPublish: !options.readOnly && Boolean(state.pdfOwnRole) && !state.pdfPublished && !state.pdfBlocked && state.pdfComplete(),
                    pairConsent: !options.autoPublish && !state.pdfBlocked && state.pdfApprovedRoles.length === 2 ? {
                        agreedRoles: [...state.pairRoles], revision: state.pairRevision,
                        canChange: !options.readOnly && !state.pdfPublished && state.pdfApprovedRoles.includes(state.pdfOwnRole)
                    } : null,
                    roles: ['CEO', 'CTO', 'CMO'].map(role => ({ role, own: role === state.pdfOwnRole, status: !state.pdfBlocked && state.pdfApprovedRoles.includes(role) ? 'approved' : 'pending', approvedAt: state.pdfApprovedRoles.includes(role) ? '2026-12-08T03:05:00.000Z' : null })),
                    blockers: state.pdfBlocked ? [{ message: '현재 PDF를 다시 확인해주세요.' }] : [], notifications: state.pdfPublished ? ['inapp', 'kakao', 'email'].map(channel => options.autoPublish
                        ? {channel, status:'pending'} : { channel, status: channel === 'email' ? 'dead_letter' : 'sent', code: channel === 'email' ? 'NOTIFICATION_DELIVERY_UNCERTAIN' : null }) : [] });
                state.syncPdfApproval = () => { state.pdf.approval = state.pdfApprovalView(); };
                state.syncPdfApproval();
            }
            if (options.pdfCorrection) { state.pdf.correction = { latest: { version: 1 }, active: null, canStart: true, changes: [] }; state.pdfPublished = true; state.syncPdfApproval(); }
            content.pdf = state.pdf;
            if (options.sharedReview) {
                Object.assign(content, { reviewWorkflow: true, shared: true, canGenerateReview: true, planC: [], reviewLock: null });
                Object.assign(file, { templateVersion: 'jungsi-six-page-5.0.0', contentDigest: content.record.contentDigest });
                for (const reportPage of content.record.content.pages) reportPage.candidates.forEach((fact, index) => { fact.reference = `F00${index + 1}`; });
                if (options.feedback) {
                    content.record.content.pages[0].paragraphs[0].role = 'recommendation';
                    content.record.content.pages[4].paragraphs = [
                        {role:'benefit',text:'전공 선택의 폭이 넓어집니다.',sourceRefs:['S001'],factRefs:['F001']},
                        {role:'change_reason',text:'상담에서 확인한 전공을 우선해 나군을 조정합니다.',sourceRefs:['S001'],factRefs:['F002']}
                    ];
                }
                const plan = content.record.content.pages[3];
                plan.paragraphs = plan.candidates.map(fact => ({ text:'해당 전형의 기준선과 상담 조건을 연결한 카드입니다.', role:'rationale', sourceRefs:['S001'], factRefs:[fact.reference] }));
            }
        }
        if (options.externalUpload) ws.reportContent.canAttachPdf = true;
        if (options.generationMode) {
            const initial = options.generationMode === 'initial';
            const existing = options.generationMode === 'existing';
            const content = ws.reportContent;
            content.reviewGeneration = { mode:options.generationMode, changes:existing || initial ? [] : ['source','facts'], canChangePlanC:true };
            content.planC = [{id:'TEST_PLAN_C',label:'합성 대학교 · 융합소프트웨어전공',included:existing}];
            content.canGenerateReview = !existing;
            if (!existing) {
                Object.assign(content, { shared:!initial, status:initial?'not_generated':'stale', record:null, job:null });
                Object.assign(content.pdf, {status:'not_queued',current:null,approval:null});
            }
        }
        if (options.directPdf) {
            Object.assign(ws,{summary:null,currentSummaryRevision:null,frozen:null,sourceStatus:{status:'not_frozen'}});
            ws.readiness.canFreeze = false;
            ws.readiness.items = ws.readiness.items.filter(i=>i.key!=='summary');
            Object.assign(ws.reportFacts,{status:'not_calculated',record:null,canCalculate:false,calculationBlockers:['REPORT_ADMISSION_STATUS_UNAVAILABLE']});
            Object.assign(ws.reportContent,{directPdf:true,canGenerate:false,canGenerateReview:false,planC:[],sourceDigest:null,factsDigest:null,
                attachmentBasis:{sourceDigest:'sha256:'+'c'.repeat(64),factsDigest:'sha256:'+'d'.repeat(64)}});
        }
        if (options.roleLock) {
            Object.assign(ws.reportContent,{status:'failed',record:null,canGenerateReview:true,
                reviewGeneration:{mode:'retry',changes:[],canChangePlanC:false},reviewLock:options.initialLock || null,
                job:{jobId:'REPORT_CONTENT_SYNTHETIC',status:'failed',attempts:1,retriesRemaining:2,lastErrorCode:'AI_PROVIDER_OUTPUT_LIMIT'}});
            Object.assign(window.__reportSource.pdf,{current:null,job:null});
        }
        if (options.exhaustedDraft) {
            Object.assign(ws.reportContent, {shared:false, status:'failed', canGenerate:false, canGenerateReview:true,
                job:{jobId:'REPORT_CONTENT_FAILED', status:'failed', attempts:1, retriesRemaining:0, lastErrorCode:'AI_CONTENT_UNSUPPORTED_CLAIM',
                    validationIssue:{section:'planA',paragraph:1,reason:'university_name'}},
                reviewGeneration:{mode:'recovery',riskPlans:['A'],changes:[],canChangePlanC:false}});
            ws.reportContent.planC[0].included = true;
        }
        window.__reportSource.admissionOffline = options.admissionOffline;
        if (options.directPdf) ws.readiness.items.push({key:'summary',label:'상담 정리',ready:false,blocking:true,detail:'미작성'});
        else if (options.admissionOffline || options.sharedReview && options.scoreReview) {
            for (const key of ['score','consultation','summary']) ws.readiness.items.push({ key, label:key, ready:true, blocking:true, detail:'확인 완료' });
        }
        window.apiFetch = async (_url, request) => {
            const input = JSON.parse(request.body), state = window.__reportSource; state.calls.push(input);
            let data = {};
            if (input.type === 'counselor_list_written_agenda') data = agenda;
            else if (input.type === 'admin_list_consulting_students') data = { items: [{ recordStage:options.productionFromDev?'PROD':'DEV', referenceStatus: options.referenceStatus, applicationId, sourceResponseId: responseId, phase: 'report', studentNameMask: '합*생', phoneMask: '010-****-0000', stateLabel: '상담 완료', nextAction: '상담 정리', updatedAt: summary.savedAt }], nextCursor: null };
            else if (input.type === 'admin_get_consulting_student') data = { application: { applicationId, applicationState: 'CLAIMED', revision: 0, expectedAmount: 300000 }, contact: { studentName: '합성 학생' },
                profile: options.scoreReview ? { status:'ready', review:'approved', rankedChoices:[],
                    scoreSource: state.ws.officialScore?.scores ? 'verified' : 'student',
                    scores: state.ws.officialScore?.scores || { examYear:2026, examType:'csat', records:[] } } : null,
                student: { referenceStatus: options.referenceStatus, applicationId, sourceResponseId: responseId, phase: 'report', stateLabel: options.exhaustedDraft ? '본문 생성 중' : '상담 완료', nextAction: '상담 정리', updatedAt: summary.savedAt }, case: { caseId, workflowState: state.ws.workflowState }, permissions: { report: true, materials: Boolean(options.scoreReview) } };
            else if (input.type === 'admin_get_v2_material_detail') {
                const scores = { examYear: 2026, examType: 'csat', records: [
                    ['korean', '국어', '언어와매체', 126, 91], ['math', '수학', '미적분', 130, 94], ['english', '영어', ''],
                    ['inquiry', '물리학Ⅰ', '', 65, 93], ['inquiry', '화학Ⅰ', '', 64, 92], ['korean_history', '한국사', '']
                ].map(([area, subject, selection, standardScore, percentile]) => ({ area, subject, selection, standardScore, percentile, grade: 2 })) };
                data = { case: { caseId, workflowState: state.ws.workflowState }, canReviewScores: true, scoreReviewDigest: 'sha256:' + '1'.repeat(64),
                    verification: { status: 'pending', studentInput: scores },
                    files: [], submission: { revision: 1, submittedAt: summary.savedAt, snapshot: { ...state.ws.survey, formVersion: 4, scores } } };
            } else if (input.type === 'admin_review_v2_scores') {
                state.ws.officialScore = { verifiedAt: summary.savedAt, scores: input.data.verifiedInput };
                state.ws.readiness.items.find(item => item.key === 'score').ready = true;
                state.ws.readiness.canFreeze = true;
                state.ws.caseRevision++;
                data = { changed: true };
            } else if (input.type === 'admin_get_report_pdf_workspace') {
                if (state.deferPdf) await new Promise(resolve => { state.resolvePdf = resolve; });
                if (state.failPdf) throw new Error('PDF 상태를 조회하지 못했습니다.');
                data = { caseId, caseRevision: state.ws.caseRevision, ...structuredClone(state.pdf) };
            } else if (input.type === 'admin_queue_report_pdf') {
                state.pdf.status = 'pending'; state.pdf.canQueue = false; data = { caseId, ...structuredClone(state.pdf) };
            } else if (input.type === 'admin_start_external_report_pdf' && options.externalUpload) {
                Object.assign(state.pdfFile,{bytes:input.data.bytes,pdfSha256:input.data.pdfSha256,pageCount:2,templateVersion:'external-pdf-1.0.0'});
                data = { requestId:'upload1',url:'https://synthetic.s3.ap-northeast-2.amazonaws.com/generated_reports/synthetic-student/DEV-'+state.pdfFile.artifactId+'.pdf?signed=put',headers:{'content-type':'application/pdf'} };
            } else if (input.type === 'admin_finish_external_report_pdf' && options.externalUpload) {
                const file=state.pdfFile;
                Object.assign(state.ws.reportContent,{externalPdf:true,shared:true,status:'completed',record:{revision:1,content:{externalPdf:true,directPdf:Boolean(options.directPdf),pages:[]}},reviewGeneration:{mode:'replacement',changes:['externalPdf']}});
                state.syncPdfApproval();
                Object.assign(state.pdf.approval,{externalPdf:true,canApprove:false});
                Object.assign(state.pdf,{status:'ready',current:file,lastArtifact:file,history:[]});
                data={caseId,artifactId:file.artifactId,pageCount:file.pageCount};
            } else if (input.type === 'admin_record_report_pdf_download' && options.externalUpload) {
                const a=state.pdf.approval;
                a.roles.find(r=>r.own).downloadedAt='2026-12-08T03:00:00.000Z';
                a.canApprove=true;
                data={caseId,targetId:a.target.id};
            } else if (input.type === 'admin_preview_report_pdf') {
                data = { caseId, artifactId: input.data.artifactId, pdfSha256: state.pdfFile.pdfSha256, current: state.pdf.status === 'ready', expiresIn: 60, url: state.badPdfUrl || `https://synthetic.s3.ap-northeast-2.amazonaws.com/generated_reports/synthetic-student/DEV-${input.data.artifactId}.pdf?signed=1` };
            } else if (input.type === 'admin_preview_report_pdf_page' && options.sharedReview) {
                if (state.admissionOffline) throw Object.assign(new Error('서버 내부 오류가 발생했습니다.'), { status: 500, code: 'INTERNAL_SERVER_ERROR' });
                data = { caseId, artifactId: state.pdfFile.artifactId, pdfSha256: state.pdfFile.pdfSha256, page: input.data.page, pdf: btoa('%PDF-1.4\n% synthetic transport only\n%%EOF') };
            } else if (input.type === 'admin_change_report_review_lock' && options.sharedReview) {
                const previous=state.ws.reportContent.reviewLock;
                if (options.roleLock) {
                    const owned = input.data.action === 'resume' ? previous?.mine && input.data.expectedLock === previous.lockRef
                        : input.data.action === 'start' && !previous;
                    if (owned) state.ws.reportContent.reviewLock = {owner:'[내 계정] CTO',role:'CTO',mine:true,
                        lockRef:(previous?'b':'a').repeat(64),expiresAt:new Date(Date.now()+600000).toISOString()};
                    data={caseId,owned,lock:state.ws.reportContent.reviewLock};
                } else {
                    const owned = input.data.action === 'start' && !state.reviewLockedElsewhere;
                    if (!state.reviewLockedElsewhere) state.ws.reportContent.reviewLock = owned ? { owner: '합성 관리자', expiresAt: new Date(Date.now() + 600000).toISOString() } : null;
                    data = { caseId, owned, lock: state.ws.reportContent.reviewLock };
                }
            } else if (input.type === 'admin_queue_report_revision_batch' && options.sharedReview) {
                for (const row of state.revisions) if (input.data.requestKeys.includes(row.requestKey)) row.status = 'pending';
                data = { jobId: 'REPORT_CONTENT_GROUPED', status: 'pending' };
            } else if (input.type === 'admin_resend_report_pdf_notifications') {
                const approval = state.pdf.approval;
                for (const n of approval.notifications) {
                    if (!input.data.tokens.includes(n.resendToken)) continue;
                    n.history = [{ status:n.status, requestedAt:'2027-01-02T03:00:00Z', acceptedAt:n.acceptedAt }];
                    Object.assign(n, { status:'pending', resendCount:1, requestedAt:'2027-01-03T03:00:00Z', resendToken:null });
                }
                data = { caseId, caseRevision:state.ws.caseRevision, approval:structuredClone(approval) };
            } else if (['admin_approve_report_pdf', 'admin_set_report_pdf_pair_consent', 'admin_withdraw_report_pdf_approval', 'admin_publish_report_pdf'].includes(input.type)) {
                if (state.deferPdfMutation) await new Promise(resolve => { state.resolvePdfMutation = resolve; });
                if (state.failPdfMutation) throw new Error('승인 상태가 바뀌었습니다.');
                if (input.type === 'admin_approve_report_pdf') {
                    state.pdfApprovedRoles = [...new Set([...state.pdfApprovedRoles, state.pdfOwnRole])];
                    if (options.autoPublish && input.data.publishOnSecondApproval && state.pdfApprovedRoles.length === 2) state.pdfPublished = true;
                }
                if (input.type === 'admin_set_report_pdf_pair_consent') {
                    state.pairRoles = state.pairRoles.filter(r => r !== state.pdfOwnRole);
                    if (input.data.agreed) state.pairRoles.push(state.pdfOwnRole);
                    state.pairRevision++;
                }
                if (input.type === 'admin_withdraw_report_pdf_approval') { state.pairRoles = []; state.pdfApprovedRoles = []; state.pdfApprovalTarget = 'sha256:' + '9'.repeat(64); }
                if (input.type === 'admin_publish_report_pdf') state.pdfPublished = true;
                state.ws.caseRevision++; state.syncPdfApproval(); data = { caseId, caseRevision: state.ws.caseRevision, approval: structuredClone(state.pdf.approval) };
            }
            else if (input.type === 'admin_start_report_pdf_correction') { if (state.failCorrectionStart) throw new Error('정정 시작 응답을 확인하지 못했습니다.'); state.pdf.correction.active = { correctionId: 'CORRECTION_' + 'c'.repeat(40), status: 'draft', baseVersion: 1, reason: input.data.reason, category: input.data.category }; state.pdf.correction.canStart = false; state.pdfPublished = false; state.pdfApprovedRoles = []; state.pdfApprovalTarget = 'sha256:' + '7'.repeat(64); state.syncPdfApproval(); state.ws.canEdit = true; state.ws.caseRevision++; data = { caseId, correction: structuredClone(state.pdf.correction.active) }; }
            else if (input.type === 'admin_get_report_reference_id') data = {caseId:input.data.caseId,
                loginId: options.referenceStatus === 'empty' ? null : 'demo_27', status:options.referenceStatus, version:'review-v1', canRequest:true};
            else if (input.type === 'admin_review_report_reference_id') {
                if (options.referenceConflict) throw Object.assign(new Error('stale'), { status:409 });
                options.referenceStatus = input.data.action === 'request' ? 'requested' : 'confirmed';
                data = {caseId:input.data.caseId, version:'review-v1',status:options.referenceStatus};
            }
            else if (input.type === 'admin_get_report_source_workspace') {
                if (state.deferGet) await new Promise(resolve => { state.resolveGet = () => { state.deferGet = false; resolve(); }; });
                if (state.failGet) throw Object.assign(new Error('자료를 다시 불러오지 못했습니다.'), { status: 503 });
                data = structuredClone(state.ws);
                if (options.collegeDirectory) data.collegeDirectory = options.collegeDirectory;
                if (options.productionFromDev) Object.assign(data, { stage:'PROD', fromDevelopment:true, manualEntryMode: options.productionFromDev });
                if (options.referenceView) data.canViewReportReference = true;
                if (state.admissionOffline) {
                    data.sourceStatus.status = 'unverified';
                    Object.assign(data.reportFacts, { status:'stale', canCalculate:false, calculationBlockers:['REPORT_ADMISSION_STATUS_UNAVAILABLE'] });
                    Object.assign(data.reportContent, { status:'stale', record:null, canGenerate:false, canGenerateReview:false });
                    const pdf = data.reportContent.pdf;
                    Object.assign(pdf, { status:'stale', lastArtifact:{ ...pdf.current, current:false }, current:null });
                }
                if (input.data.summaryRevision) { data.summary = structuredClone(state.versions.find(v => v.revision === input.data.summaryRevision)); data.canEdit = false; }
            } else if (input.type === 'admin_queue_report_consultation_draft') {
                state.draftStatus = 'completed';
                data = { status: 'pending' };
            } else if (input.type === 'admin_get_report_consultation_draft' && input.data.planOffset !== undefined) {
                data = { caseId, transcriptHash:ws.consultation.transcriptHash, conversationPlan:{...ws.conversationPlan,all:input.data.allMessages} };
            } else if (input.type === 'admin_get_report_consultation_draft') {
                const status = state.draftStatus || (options.existingDraft ? 'completed' : 'not_requested');
                const base = { caseId, status, summaryRevision: state.ws.currentSummaryRevision, surveyDigest: state.ws.surveyDigest };
                if (options.mismatch) base.surveyDigest = 'sha256:' + '9'.repeat(64);
                if (options.deferDraft && !state.draftReleased) await new Promise(resolve => {
                    state.releaseDraft = () => { state.draftReleased = true; resolve(); };
                });
                data = status !== 'completed' ? { ...base, errorCode: options.draftError, requestedAt: options.requestedAt, attempts: options.attempts } : { ...base,
                    inputCoverage: { studentMessages: 4, counselorMessages: 3, hasNote: true },
                    jobId: 'REPORT_CONTENT_CONSULTATION_DRAFT', optionalQuestionIds: state.ws.optionalQuestionIds,
                    result: { conclusion: '통학을 우선합니다.', requiredConditions: options.noConditions ? '' : '통학 90분 이내', openIssues: [],
                        ...(options.portfolioDraft ? { portfolio: { choices:[{group:'ga',school:'숙명여대',major:'',refs:['M1']}],
                            orientation:{direction:'challenge',stableMode:'exact',stableCount:1,refs:['M1']} } } : {}),
                        decisionDetails: { flexibleConditions: { text: '계열은 관련 전공까지 검토합니다.', refs: ['NOTE'] },
                            rationale: { text: '전공보다 통학 조건이 우선입니다.', refs: ['NOTE'] },
                            furtherChecks: { text: '모집요강에서 계열별 지원 조건을 확인합니다.', refs: ['NOTE'] } },
                        questions: [{ id: 'Q_synthetic', status: 'answered', answer: '한 군은 안정 지원을 봅니다.' },
                            { id: 'Q_open', status: 'open', answer: '기숙사 조건을 확인해야 합니다.' }],
                        evidence: [{ id: 'M2', role: 'counselor', excerpt: '안정 지원을 봅니다.' }, { id: 'NOTE', role: 'note', excerpt: '비공개 메모 원문' }] } };
            } else if (input.type === 'admin_queue_report_content') {
                if (state.deferContent) await new Promise(resolve => { state.resolveContent = resolve; });
                state.ws.caseRevision++; Object.assign(state.ws.reportContent, { canGenerate: false, status: 'pending', job: { jobId: 'REPORT_CONTENT_SYNTHETIC', status: 'pending', attempts: 0 } });
                if (options.sharedReview) {
                    if (options.externalUpload) state.ws.reportContent.canAttachPdf=false;
                    Object.assign(state.ws.reportContent,{shared:true,canGenerateReview:false,reviewGeneration:{mode:'running',canChangePlanC:false},record:null});
                    Object.assign(state.pdf,{status:'pending',lastArtifact:state.pdf.current,current:null});
                }
                data = { jobId: 'REPORT_CONTENT_SYNTHETIC', status: 'pending', unchanged: false };
            } else if (input.type === 'admin_get_report_content') {
                if (state.failContentGet) throw Object.assign(new Error('생성 상태를 확인할 수 없습니다.'), { status: 503 });
                data = { ...structuredClone(state.ws.reportContent), caseId, caseRevision: state.ws.caseRevision };
            } else if (input.type === 'admin_get_report_content_approvals') {
                if (state.deferApprovalGet) await new Promise(resolve => { state.resolveApprovalGet = resolve; });
                if (state.failApprovalGet) throw Object.assign(new Error('승인 조회를 마치지 못했습니다.'), { status: 503 });
                state.syncApprovals(); data = { caseId, caseRevision: state.ws.caseRevision, ...structuredClone(state.approvalView()) };
            } else if (['admin_approve_report_content', 'admin_withdraw_report_content_approval'].includes(input.type)) {
                if (state.deferApprovalWrite) await new Promise(resolve => { state.resolveApprovalWrite = resolve; });
                if (state.failApprovalWrite) throw Object.assign(new Error('본문이 변경되었습니다.'), { status: 409 });
                if (input.type === 'admin_approve_report_content') state.approvedRoles = [...new Set([...state.approvedRoles, state.approvalView().ownRole])];
                else { state.approvedRoles = []; state.approvalTarget = 'sha256:' + '1'.repeat(64); }
                (state.approvalHistory ||= []).unshift({ event: input.type === 'admin_approve_report_content' ? 'REPORT_CONTENT_APPROVED' : 'REPORT_CONTENT_APPROVAL_WITHDRAWN', role: state.approvalView().ownRole, contentRevision: state.ws.reportContent.record.revision, createdAt: '2026-12-08T03:05:00.000Z', reason: input.data.reason || null });
                state.ws.caseRevision++; state.syncApprovals();
                if (state.loseApprovalResponse) { state.loseApprovalResponse = false; throw Object.assign(new Error('처리 결과의 응답을 받지 못했습니다.'), { status: 503 }); }
                data = { caseId, caseRevision: state.ws.caseRevision, unchanged: false, approval: structuredClone(state.approvalView()) };
            } else if (input.type === 'admin_get_report_revision_workspace') {
                if (state.deferRevisionList) await new Promise(resolve => { state.resolveRevisionList = resolve; });
                if (state.failRevisionList) throw Object.assign(new Error('수정 요청을 조회하지 못했습니다.'), { status: 503 });
                const size = options.memoPageSize || (options.sharedReview ? 12 : 1);
                const offset = input.data.cursor ? state.revisions.findIndex(r => r.requestKey === input.data.cursor) + 1 : 0;
                const items = state.revisions.slice(offset, offset + size);
                data = { caseId, caseRevision: state.ws.caseRevision, currentContentRevision: state.ws.reportContent.record?.revision ?? state.lastContentRevision ?? 0, openCount: state.openCount, items: structuredClone(items), nextCursor: offset + size < state.revisions.length ? items.at(-1).requestKey : null, hasPending: items.some(r => ['pending', 'processing'].includes(r.status)) };
            } else if (input.type === 'admin_request_report_revision') {
                if (state.deferRevisionSubmit) await new Promise(resolve => { state.resolveRevisionSubmit = resolve; });
                let row = state.revisions.find(r => r.idempotencyKey === input.data.idempotencyKey), unchanged = Boolean(row);
                if (!row) { row = state.addRevision(input.data, ['score_or_cutoff', 'candidate_or_plan'].includes(input.data.category) ? 'requires_recalculation' : input.data.category === 'layout' ? 'requires_layout_review' : options.sharedReview ? 'draft' : 'pending'); state.ws.caseRevision++; }
                if (options.withApprovals) { state.approvalBlocked = true; state.approvedRoles = []; state.approvalTarget = 'sha256:' + '2'.repeat(64); state.syncApprovals(); }
                if (state.loseRevisionResponse) { state.loseRevisionResponse = false; throw Object.assign(new Error('응답을 확인하지 못했습니다. 같은 요청으로 다시 시도해주세요.'), { status: 503 }); }
                data = { request: structuredClone(row), unchanged };
            } else if (input.type === 'admin_get_report_revision_detail') {
                const row = state.revisions.find(r => r.requestKey === input.data.requestKey);
                data = { caseId, request: structuredClone(row), currentContentRevision: state.ws.reportContent.record.revision, canEdit: !options.readOnly, requiresReapply: row.status === 'reapply_required',
                    comparison: row.outcome ? { baseContentRevision: row.baseContentRevision, resultContentRevision: row.resultContentRevision, numbersUnchanged: true, changedTargets: row.outcome.changedTargets, response: row.outcome.response,
                        evidence: state.ws.reportContent.record.content.evidence, diff: row.outcome.diff || [{ target: 'planA', paragraphIndex: 0, before: { text: '기존 <img src=x onerror=alert(1)> 설명', sourceRefs: ['S001'] }, after: { text: '상담에서 확인한 통학 조건과 전공 우선을 설명에 반영합니다.', sourceRefs: ['S001', 'S002'] } }] } : null };
            } else if (input.type === 'admin_resolve_report_revision') {
                const row = state.revisions.find(r => r.requestKey === input.data.requestKey); row.status = input.data.action === 'withdrawn' ? 'withdrawn' : 'resolved'; row.resolution = { reason: input.data.reason }; state.openCount--; data = { request: structuredClone(row) };
            } else if (input.type === 'admin_save_report_consultation_summary') {
                if (state.deferSave) await new Promise(resolve => { state.resolveSave = resolve; });
                if (state.failSave) throw Object.assign(new Error('상담 정리 또는 원자료가 변경되었습니다.'), { status: 409 });
                const revision = state.ws.currentSummaryRevision + 1;
                const saved = structuredClone(input.data.summary); saved.questions = saved.questions.map(q => ({ ...q, question: state.ws.questions.find(source => source.id === q.id).question }));
                state.ws.summary = { revision, savedAt: '2026-12-08T03:01:00.000Z', savedBy: 'operator', content: saved };
                state.ws.currentSummaryRevision = revision; state.ws.caseRevision++;
                if (state.ws.conversationPlan && input.data.reviewedTranscriptHash === state.ws.consultation.transcriptHash && saved.strategy?.confirmed) {
                    state.ws.conversationPlan.reviewed = true;
                    state.ws.readiness.items = state.ws.readiness.items.filter(item => item.key !== 'conversationPlan');
                    state.ws.readiness.canFreeze = !state.ws.readiness.items.some(item => item.blocking && !item.ready);
                }
                const summaryCheck = state.ws.readiness.items.find(item => item.key === 'summary');
                if (summaryCheck && saved.conclusion && saved.requiredConditions && saved.unresolved.status !== 'unconfirmed') {
                    summaryCheck.ready = true;
                    state.ws.readiness.canFreeze = !state.ws.readiness.items.some(item => item.blocking && !item.ready);
                }
                state.versions.push(structuredClone(state.ws.summary)); state.ws.history.unshift({ revision, savedAt: state.ws.summary.savedAt });
                if (state.failRefreshAfterSave) state.failGet = true;
                data = { caseId, revision, savedAt:state.ws.summary.savedAt, caseRevision: state.ws.caseRevision, unchanged: false };
            } else if (input.type === 'admin_freeze_report_source') {
                state.ws.frozen = { revision: 1, frozenAt: '2026-12-08T03:02:00.000Z', references: {} }; state.ws.pipelineVersion = 'prepared'; state.ws.sourceStatus.status = 'current';
                if (options.unfrozen || options.checkReview === 'old') {
                    state.ws.caseRevision++;
                    Object.assign(state.ws.reportFacts, { canCalculate: true, sourceRevision: state.ws.frozen.revision, sourceDigest: state.ws.sourceDigest });
                }
                data = { caseId, frozen: state.ws.frozen, unchanged: false };
            } else if (input.type === 'admin_list_report_portfolio_candidates' && input.data.mode === 'strategy') {
                const { group, query, offset } = input.data;
                if (options.denyStrategySearch) throw Object.assign(new Error('검색 거절'), { status: 403, code: 'FORBIDDEN' });
                if (query === '이전검색') await new Promise(resolve => { state.releaseStrategySearch = resolve; });
                if (query === '조회실패') throw Object.assign(new Error('검색 실패'), { status: 503 });
                const majors = query === '연세대' ? ['사학과', ...Array.from({ length: 19 }, (_, i) => '예시학과 ' + (i + 1)), '국어국문학과']
                    : query === '다른군' ? [] : [query === '이전검색' ? '이전학과' : '사학과'];
                const items = majors.slice(offset, offset + 20).map((major, i) => ({
                    unitId: 'UNIT_REF_U_' + group.toUpperCase() + '_' + (offset + i), group, university: '연세대학교',
                    major, campus: '모집단위별 캠퍼스 확인 대기', displayCampus: '신촌캠퍼스', track: '일반전형', requirements: ['학생부']
                }));
                data = { items, total: majors.length, nextOffset: majors.length > offset + 20 ? offset + 20 : null, otherGroups: majors.length ? [] : ['na'] };
            } else if (input.type === 'admin_list_report_portfolio_candidates') {
                const candidate = state.portfolioCandidate;
                const allowed = { unitId: candidate.admissionUnitId, university: candidate.universityName, major: candidate.admissionUnitName,
                    campus: candidate.campusName, track: candidate.trackName };
                if (options.checkReview || options.pendingList) Object.assign(allowed, { hold:'pending', requirements:[options.checkReview === 'old' ? '자료 확인' : '점수 기준'] });
                data = { schools: [{ name: allowed.university, key: 'UNIV_' + 'd'.repeat(32), count: 1 }], items: options.legacyPortfolio ? [{ ...allowed, unitId: 'UNIT_BLOCKED_GA', university: '겹쳤던대학교', universityLimitReached: true }, allowed] : options.scoreOnly ? [allowed, { ...allowed, unitId: 'UNIT_SCORE_NA', major: '참고학과' }] : [allowed], nextOffset: null };
            } else if (input.type === 'admin_edit_report_portfolio') {
                const { action, plan, group } = input.data, workspace = state.ws.reportFacts;
                if (action === 'select' && options.selectionConflict) throw Object.assign(new Error('작성 자료 변경'), {status:409, code:'REPORT_SOURCE_CONFLICT'});
                if (action.startsWith('cutoff')) {
                    const result=workspace.record.result, fact=result.facts[3], r=fact.referenceComparison;
                    const line=input.data.line ?? 968.88, restore=input.data.line===null;
                    const percent=restore?2:62, label=restore?'위험':'적정';
                    if(action==='cutoffPreview') {
                        data={score:895.6,percent,line,label,previewDigest:'checked-'+line,plans:['A','B'],example:true};
                    } else {
                        if(input.data.previewDigest!=='checked-'+line) throw new Error('다시 확인해주세요.');
                        if(restore){delete fact.cutoffEdit;delete r.originalPass;}
                        else {fact.cutoffEdit={estimate:{percent:2}};r.originalPass=968.88;}
                        Object.assign(r,{passReference:line,referenceIndex:percent,displayPrecision:'cut'});
                        Object.assign(r.offerEstimate,{percent,low:Math.max(percent-3,2),high:percent+3});
                        state.ws.caseRevision++;
                        workspace.record.revision=++workspace.revision;
                        data={result,revision:workspace.revision};
                    }
                } else if (action.startsWith('baseline')) {
                    const result = workspace.record.result;
                    const row = workspace.baseline.rows[1];
                    const candidate = input.data.unitId === row.originalId ? result.facts[1] : {...state.portfolioCandidate,scoreDelta:12.25,expectedCutoff:{low:810,point:821,high:832},probability:{low:81,point:84,high:87},reportRisk:{band:'stable',label:'안정'}};
                    if (action === 'baselineSearch') {
                        data = {total:2,nextOffset:null,items:[
                            {unitId:'UNIT_DISABLED_001',university:'비교대',major:'무용과',hold:'practical_review'},
                            {unitId:candidate.admissionUnitId,university:candidate.universityName,major:candidate.admissionUnitName,
                                campus:candidate.campusName,track:candidate.trackName,risk:'안정',score:833.25,delta:12.25}
                        ]};
                    } else if (action === 'baselinePreview') {
                        data = {candidate,changedBand:true,restore:input.data.unitId===row.originalId,previewDigest:'sha256:'+'1'.repeat(64)};
                    } else {
                        if (state.failBaseline) throw Object.assign(new Error('지원 범위가 바뀌었습니다.'),{status:409});
                        if (input.data.currentId!==row.currentId || input.data.position!==0 || group!=='na' || input.data.expectedFactsRevision!==workspace.revision) throw Error('사례 불일치');
                        if (!result.facts.some(x=>x.admissionUnitId===candidate.admissionUnitId)) result.facts.push(candidate);
                        row.currentId=result.baseline.factIds[1]=input.data.unitId;
                        row.reason=input.data.reason;
                        state.ws.caseRevision++;
                        workspace.record.revision=++workspace.revision;
                        data={result,revision:workspace.revision};
                    }
                } else if (action === 'trial') {
                    data = { trialOnly: true, percent: 64, riskBand: 'neutral' };
                } else if (input.data.manual && ['preview','select'].includes(action)) {
                    if (options.manualRejected) throw Object.assign(new Error('상담 정리의 입력 형식을 확인해주세요.'), { code:'INVALID_REPORT_SOURCE_INPUT' });
                    if (input.data.manual.school === '새로운대학교') {
                        throw Object.assign(new Error('기존 자료와 일치합니다.'), { code: 'REPORT_PORTFOLIO_ALREADY_LISTED' });
                    }
                    const m = input.data.manual, id = 'MAN_' + 'a'.repeat(32);
                    const candidate = { universityName: m.school, admissionUnitName: m.major, admissionGroup: group, convertedScore: m.score,
                        admissionUnitId: 'UNIT_REF_'+id.toUpperCase(), reportRisk: { label: '적정' }, scoreScope: 'converted_score',
                        probability: null, expectedCutoff: null, referenceComparison: {
                            manual: m, identityScope: 'manual_report', contractVersion: 'manual-report-reference-v1', status: 'calculator_estimate',
                            school: m.school, major: m.major, recordId: id, convertedScore: m.score, passReference: m.pass, registered70Reference: m.registered70,
                            referenceYear: null, targetYear: 2027, bundleDigest: 'sha256:'+'2'.repeat(64), probability: null, referenceBounds: null,
                            indexRange: null, referenceIndex: 67, empiricallyCalibrated: false, personalEligibilityApproved: false, publicationReady: false,
                            offerEstimate: {scope: 'converted_score', policy: 'consulting-offer-estimate-1.1.0', percent: 67, low: 64, high: 70} } };
                    if (action === 'preview') data = { candidate, previewDigest: 'test-preview', plan: { complete:true, riskSatisfied:!options.riskConflict } };
                    else {
                        const result = structuredClone(workspace.record.result);
                        result.facts.push(candidate);
                        result['plan'+plan].slots.find(s => s.group === group).factId = candidate.admissionUnitId;
                        workspace.record = { ...workspace.record, result, revision: ++workspace.revision };
                        state.ws.caseRevision++;
                        data = { result, revision: workspace.revision };
                    }
                } else if (action === 'lock') {
                    workspace.portfolio.locks.push(`${plan}.${group}`);
                    workspace.canRegenerate = false;
                    data = { portfolio: structuredClone(workspace.portfolio), caseRevision: ++state.ws.caseRevision };
                } else if (options.checkReview && ['preview','keepConditional'].includes(action)) {
                    const candidate = state.portfolioCandidate;
                    const review = { university:candidate.universityName, major:candidate.admissionUnitName, campus:candidate.campusName,
                        requirements:options.checkReview === 'old' ? [] : ['점수 기준'], reason:'기존 70% 컷이 없습니다. 별도 참고선은 비교에만 사용합니다.',
                        sourceUrl:'https://example.invalid/fileDown.do', canKeep:options.checkReview !== 'old', status:'comparable',
                        scope:'admission_score', score:811.23, pass:801.44, registered70:null, comparison70:803.15 };
                    const unitId = input.data.unitId;
                    if (action === 'preview') data = { scorePreview:{unitId,group,convertedScore:review.score,review}, ...(review.canKeep ? {previewDigest:'review-v1'} : {}) };
                    else {
                        const revised = structuredClone(workspace.record.result);
                        revised.conditionalChoices = [{plan,group,unitId,...review}];
                        workspace.record = {...workspace.record,result:revised,revision:++workspace.revision};
                        state.ws.caseRevision++;
                        data = {result:revised,revision:workspace.revision};
                    }
                } else if (action === 'preview' && input.data.unitId === 'UNIT_SCORE_NA' && input.data.includeScoreOnly === true) {
                    data = { scorePreview: { unitId: 'UNIT_SCORE_NA', group, convertedScore: 811.23 } };
                } else if (action === 'preview' || action === 'recommend') {
                    data = { candidate: state.portfolioCandidate, plan: { riskSatisfied: true }, ...state.projection };
                } else if (action === 'select') {
                    const revised = structuredClone(workspace.record.result);
                    revised.facts.push(state.portfolioCandidate);
                    if (options.allocation) {
                        workspace.allocation=state.projection.allocation;
                        revised.strategyReview=state.projection.strategyReview;
                        revised.planA.riskSatisfied=true;
                    }
                    const slot = revised[`plan${plan}`].slots.find(item => item.group === group);
                    if (input.data.excludePrevious) workspace.portfolio.exclusions.push({ plan, group, unitId: slot.factId, label: '이전 나군 후보' });
                    slot.factId = input.data.unitId;
                    if (workspace.clearedUniversitySlots) {
                        workspace.clearedUniversitySlots = workspace.clearedUniversitySlots.filter(item => item.plan !== plan || item.group !== group);
                        delete revised[`plan${plan}`].missingGroupReasons[group];
                    }
                    workspace.record = { ...workspace.record, result: revised, revision: ++workspace.revision };
                    state.ws.reportContent.factsDigest = 'sha256:' + '8'.repeat(64);
                    state.ws.caseRevision++;
                    data = { result: revised, revision: workspace.revision };
                }
            } else if (input.type === 'admin_calculate_report_facts') {
                if (state.deferFacts) await new Promise(resolve => { state.resolveFacts = resolve; });
                if (state.failFacts) throw Object.assign(new Error('원자료가 변경되어 결과를 저장하지 않았습니다.'), { status: 409 });
                state.ws.caseRevision++;
                const revision = (state.ws.reportFacts.revision || 0) + 1;
                if (Object.hasOwn(input.data, 'duplicatePreferenceRank')) {
                    const rank = input.data.duplicatePreferenceRank;
                    state.factResult.universityPolicy = { duplicatePreferenceRank: rank, preferredUniversityId: rank ? 'UNIV_TEST_0' : null,
                        preferredUniversityName: rank ? state.ws.survey.preferences.rankedChoices[rank - 1].university : null };
                }
                Object.assign(state.ws.reportFacts, { status: 'current', revision, record: { revision, sourceRevision: 1, calculatedAt: summary.savedAt, result: state.factResult } });
                if (input.data.regenerate) state.ws.reportContent.factsDigest = 'sha256:' + 'e'.repeat(64);
                if (state.failRefreshAfterFacts) state.failGet = true;
                data = { revision, unchanged: false, result: state.factResult };
            }
            return { json: async () => ({ success: true, data }) };
        };
    }, { caseId, options, agenda: agendaFixture() });
    for (const file of ['js/admin/navigation.js', 'js/admin_ui.js', 'js/admin/consulting.js', 'js/admin/consulting-intake.js', 'js/admin/consulting-materials.js', 'js/admin/consulting-report-facts.js', 'js/admin/consulting-report-content.js', 'js/admin/consulting-report-revision.js', 'js/admin/consulting-report-approval.js', 'js/admin/consulting-report-pdf.js', 'js/admin/consulting-report-vocational.js', 'js/admin/consulting-report-choice-search.js', 'js/admin/consulting-report-source.js', 'js/admin/directory-grid.js', 'js/admin/consulting-agenda.js', 'js/admin/consulting-workspace.js']) await page.addScriptTag({ content: await source(file) });
    await page.locator('a[onclick="showSection(\'consulting\')"]').click();
    // 진학사 계정 자동 검증 임시 중지
    // if (options.referenceStatus === 'submitted') {
    //     const badge = page.locator('.directory-reference');
    //     await expect(badge).toContainText('진학사 · 입력 완료');
    //     await expect(badge).not.toContainText('demo_27');
    // }
    await page.getByRole('button', { name: '학생 상세', exact: true }).click();
    const reportTab = page.locator('[data-student-tab="report"]');
    if (['ended', 'external'].includes(options.completion)) await reportTab.click();
    await expect(reportTab).toHaveAttribute('aria-current', 'page');
    if (!options.deferGet) {
        await expect(page.locator('#consultingReportSourceBody')).toBeVisible();
        if (options.admissionOffline || options.directPdf) return;
        if (options.generationMode === 'initial') await openReportStage(page,'portfolio');
        else if (options.withApprovals || options.withPdf) await openReportStage(page, 'review');
        else if (options.withContent && !options.planReview && !options.portfolio) await openReportStage(page, 'preview');
        else if (options.facts && !options.draft) await openReportStage(page, 'portfolio');
    }
}

test('자료 로딩 중 편집을 잠그고 입력은 자동 저장하지 않으며 명시적 저장에만 버전을 전달한다', async ({ page }) => {
    await prepare(page, { deferGet: true });
    await expect(page.locator('#consultingReportSummaryFields')).toHaveAttribute('disabled', '');
    await expect(page.getByLabel('상담 결론', { exact: true })).toBeDisabled();
    await expect(page.locator('#consultingReportSaveSummary')).toBeDisabled();
    await page.evaluate(() => window.__reportSource.resolveGet());
    await expect(page.getByLabel('상담 결론', { exact: true })).toBeEnabled();
    await page.clock.install(); await fillReportConclusion(page, '수도권 통학을 우선합니다.'); await page.clock.fastForward(10000);
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_save_report_consultation_summary'))).toHaveLength(0);
    await expect(page.locator('#consultingReportFreezeSource')).toBeDisabled();
    await page.locator('#consultingReportSaveSummary').click();
    await expect(page.locator('#consultingReportSourceStatus')).toContainText('상담 정리를 저장했습니다. (버전 2)');
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_save_report_consultation_summary'));
    expect(calls).toHaveLength(1); expect(calls[0].data).toMatchObject({ caseId, expectedCaseRevision: 7, expectedSummaryRevision: 1, summary: { conclusion: '수도권 통학을 우선합니다.' } });
});

test('읽기 전용 관리자는 내용과 준비 상태를 확인하고 저장·기준 고정을 실행할 수 없다', async ({ page }) => {
    await prepare(page, { readOnly: true });
    await openReportDetails(page, 'consultingReportSourceDetails');
    await openReportDetails(page);
    await expect(page.locator('#consultingReportReadiness')).toContainText('수치 품질 검수 필요');
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('통학을 유지하며 한 군의 안정 지원을 확보합니다.');
    await expect(page.locator('#consultingReportSaveSummary')).toBeDisabled();
    await page.evaluate(() => { window.saveConsultingReportSummary(); window.freezeConsultingReportSource(); });
    expect(await page.evaluate(() => window.__reportSource.calls.some(c => c.type === 'admin_save_report_consultation_summary' || c.type === 'admin_freeze_report_source'))).toBe(false);
});

test('조사서 원답변을 보존하고 적용값·근거를 명시한 뒤 기준 고정 확인을 받는다', async ({ page }) => {
    await prepare(page);
    await openReportDetails(page);
    await page.getByText('조사서와 다르게 확인한 내용', { exact: true }).click();
    await page.getByRole('button', { name: '변경 확인 항목 추가' }).click();
    const row = page.locator('[data-clarification]');
    await expect(row).toContainText('학생의 현재 답변 · 불가');
    await row.getByLabel('상담에서 확인한 값').selectOption('true');
    await row.getByLabel('보고서에 적용할 기준').selectOption('consultation');
    await row.getByLabel('확인 근거·변경 이유').fill('기숙사 이용 가능을 확인했습니다.');
    await page.locator('#consultingReportSaveSummary').click();
    await openReportDetails(page, 'consultingReportSourceDetails');
    await expect(page.locator('#consultingReportAppliedValues')).toContainText('보고서 적용: 가능');
    expect(await page.evaluate(() => window.__reportSource.ws.survey.conditions.dormitoryAllowed)).toBe(false);
    page.once('dialog', dialog => dialog.dismiss()); await page.locator('#consultingReportFreezeSource').click();
    expect(await page.evaluate(() => window.__reportSource.calls.some(c => c.type === 'admin_freeze_report_source'))).toBe(false);
    page.once('dialog', dialog => dialog.accept()); await page.locator('#consultingReportFreezeSource').click();
    await expect(page.locator('#consultingReportSourceNotice')).toContainText('작성 기준 1');
    await expect(page.locator('#consultingStudentReport')).toBeDisabled();
    const request = await page.evaluate(() => window.__reportSource.calls.find(c => c.type === 'admin_freeze_report_source'));
    expect(request.data).toMatchObject({ caseId, expectedCaseRevision: 8, expectedSummaryRevision: 2, confirmed: true });
});

test('저장 충돌과 저장 후 조회 실패는 입력을 보존하고 자동 재전송하지 않는다', async ({ page }) => {
    await prepare(page);
    await fillReportConclusion(page, '충돌해도 보존할 정리');
    await page.evaluate(() => { window.__reportSource.failSave = true; });
    await page.locator('#consultingReportSaveSummary').click();
    await expect(page.locator('#consultingReportSourceStatus')).toContainText('입력은 보존');
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('충돌해도 보존할 정리');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_save_report_consultation_summary'))).toHaveLength(1);
    await page.evaluate(() => { window.__reportSource.failSave = false; window.__reportSource.failRefreshAfterSave = true; });
    await page.locator('#consultingReportSaveSummary').click();
    await expect(page.locator('#consultingReportSourceStatus')).toContainText('최신 자료를 다시 불러오지는 못했습니다');
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('충돌해도 보존할 정리');
    await expect(page.locator('#consultingReportFreezeSource')).toBeDisabled();
});

test('원자료 변경과 과거 상담 버전을 표시하고 저장하지 않은 입력은 확인 없이 버리지 않는다', async ({ page }) => {
    await prepare(page);
    await fillReportConclusion(page, '새 상담 결론'); await page.locator('#consultingReportSaveSummary').click();
    await expect(page.locator('#consultingReportSummaryMeta')).toContainText('버전 2');
    await openReportDetails(page, 'consultingReportSourceDetails');
    await page.locator('#consultingReportSummaryVersion').selectOption('1');
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('통학을 유지하며 한 군의 안정 지원을 확보합니다.');
    await expect(page.locator('#consultingReportSaveSummary')).toBeDisabled();
    await page.locator('#consultingReportSummaryVersion').selectOption('');
    await fillReportConclusion(page, '아직 저장하지 않은 결론');
    page.once('dialog', dialog => dialog.dismiss()); await page.getByRole('button', { name: '작성 자료 새로고침' }).click();
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('아직 저장하지 않은 결론');
    await page.evaluate(() => { const s = window.__reportSource.ws; s.sourceStatus = { status: 'stale', reasons: ['조사서', '입시자료·예측 모델'] }; s.differences = [{ field: ['preferences', 'additionalPreference'], before: '이전 답변', after: '<svg onload=alert(1)>' }]; });
    page.once('dialog', dialog => dialog.accept()); await page.getByRole('button', { name: '작성 자료 새로고침' }).click();
    await expect(page.locator('#consultingReportSourceNotice')).toContainText('기준 고정 후 변경된 자료');
    await page.locator('#consultingReportSurveyChanges summary').click();
    await expect(page.locator('#consultingReportSurveyChangesBody')).toContainText('<svg onload=alert(1)>');
    await expect(page.locator('#consultingWorkspaceReport svg')).toHaveCount(0);
});

test('외부 상담의 실제 완료 시각을 한국시간으로 변환하고 직접 확인과 근거를 저장한다', async ({ page }) => {
    await prepare(page, { completion: 'external' });
    await openReportDetails(page);
    await openReportDetails(page, 'consultingReportExternalMeeting');
    await expect(page.getByLabel('외부 상담 실제 완료 시각 (한국시간)')).toBeHidden();
    await page.getByLabel('상담 방식', { exact: true }).selectOption('phone');
    await page.getByLabel('외부 상담 실제 완료 시각 (한국시간)').fill('2026-12-07T10:30');
    await page.getByLabel('직접 정리한 근거', { exact: true }).fill('전화로 지원 방향을 정리했습니다.');
    await page.getByLabel('외부 상담을 실제로 마쳤으며').check(); await page.locator('#consultingReportSaveSummary').click();
    await expect(page.locator('#consultingReportSummaryMeta')).toContainText('버전 2');
    const request = await page.evaluate(() => window.__reportSource.calls.find(c => c.type === 'admin_save_report_consultation_summary'));
    expect(request.data.summary.meeting).toEqual({ channel: 'phone', completedAt: '2026-12-07T01:30:00.000Z', evidence: '전화로 지원 방향을 정리했습니다.', confirmed: true });
});

test('세션 종료 이후 도착한 저장 응답은 학생 정보나 정리 입력을 복원하지 않는다', async ({ page }) => {
    await prepare(page);
    await fillReportConclusion(page, '나중에 돌아오면 안 되는 내용');
    await page.evaluate(() => { window.__reportSource.deferSave = true; }); await page.locator('#consultingReportSaveSummary').click();
    await expect(page.locator('#consultingReportSaveSummary')).toBeDisabled();
    await page.evaluate(() => { window.dispatchEvent(new Event('studycrack:session-ended')); window.__reportSource.resolveSave(); });
    await expect(page.locator('#consultingReportSourceBody')).toBeHidden(); await expect(page.locator('#consultingReportSourceStatus')).toBeEmpty();
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('');
});

test('긴 상담 내용과 입력 폼은 모바일·데스크톱에서 넘치지 않고 주요 버튼에 접근한다', async ({ page }, testInfo) => {
    await prepare(page);
    await fillReportConclusion(page, '지원 방향과 통학 조건을 함께 확인합니다. '.repeat(60));
    for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.locator('#consultingWorkspaceReport').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        expect(await page.locator('#consultingReportSaveSummary').evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
        await page.screenshot({ path: testInfo.outputPath(`report-source-${width}.png`), fullPage: true });
    }
});

test('계산은 고정 기준만 전송하고 성적·라인·A/B/C에서 0과 미확인 수치·통계 종류를 구분한다', async ({ page }) => {
    await prepare(page, { facts: true }); await page.locator('#consultingReportCalculateFacts').click();
    const root = page.locator('#consultingReportFactsResult');
    await expect(root).toContainText('전체 평가 3,373개'); await expect(root).toContainText('등록자 기준선');
    await expect(root).toContainText('0 / 1,000'); await expect(root).toContainText('0%'); await expect(root).toContainText('판단 보류');
    await expect(root.getByRole('columnheader')).toHaveText(['과목·선택', '표준점수', '백분위', '등급']);
    const english = root.getByRole('row').filter({ has: page.getByRole('cell', { name: '영어', exact: true }) });
    await expect(english.getByRole('cell')).toHaveText(['영어', '—', '—', '2']);
    await expect(root.locator('.consulting-report-review-summary')).toContainText('1지망 · 합성 대학 · 경영');
    await expect(root.locator('.consulting-report-review-summary')).toContainText('이 대학·지역·계열 조합의 모집단위가 현재 입시자료에 없습니다.');
    await expect(root).toContainText('실제 통학 시간'); await expect(root).toContainText('플랜 A'); await expect(root).toContainText('플랜 B'); await expect(root).toContainText('플랜 C');
    await expect(root).toContainText('<svg onload=alert(1)> 대학'); await expect(root.locator('svg')).toHaveCount(0);
    const sent = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_calculate_report_facts'));
    expect(sent).toHaveLength(1); expect(Object.keys(sent[0].data).sort()).toEqual(['caseId', 'expectedCaseRevision', 'expectedSourceDigest', 'expectedSourceRevision']);
});

test('플랜 C 대안 카드는 화면 폭에 맞춰 간격을 유지하고 학생 의향·조건부 검토와 점수·계산 근거를 구분한다', async ({ page }, testInfo) => {
    await prepare(page, { facts: true, withFactsResult: true, portfolio: true, planCAlternatives: true });
    const section = page.locator('#consultingReportFactsResult > section').filter({
        has: page.getByRole('heading', { name: '플랜 C · 조건부 다른 경로', exact: true })
    });
    await expect(section).toBeVisible();
    const cards = section.getByRole('article');
    await expect(cards).toHaveCount(2);
    const review = cards.filter({ hasText: '약학과' }), conditional = cards.filter({ hasText: '경영학과' });
    for (const width of [1512, 375, 320]) {
        await page.setViewportSize({ width, height: 950 });
        await section.scrollIntoViewIfNeeded();
        await expect(review.getByText('가군 · 학생 의향 추가 확인 필요', { exact: true })).toBeVisible();
        await expect(conditional.getByText('나군 · 허용 범위 안의 조건부 검토', { exact: true })).toBeVisible();
        for (const text of ['위험', '895.60', '968.88', '-73.28점', '약 2%']) await expect(review.getByText(text, { exact: true })).toBeVisible();
        for (const text of ['적정', '718.25 / 1,000', '60%']) await expect(conditional.getByText(text, { exact: true })).toBeVisible();
        for (const card of [review, conditional]) {
            await expect(card.locator('details')).toHaveJSProperty('open', false);
            if (width === 1512) expect(await card.evaluate(el => el.getBoundingClientRect().height)).toBeLessThan(220);
        }
        const gap = await cards.evaluateAll(nodes => {
            const [first, second] = nodes.map(node => node.getBoundingClientRect());
            return Math.max(second.top - first.bottom, second.left - first.right);
        });
        expect(gap).toBeGreaterThanOrEqual(8);
        for (const area of [section, review, conditional]) {
            expect(await area.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        }
        await section.screenshot({ path: testInfo.outputPath('report-plan-c-' + width + '.png'), scale: 'css' });
        const details = review.locator('details');
        await expect(details.locator('summary')).toHaveText('계산 근거');
        await openNativeDisclosure(details);
        await expect(details.getByText('환산점수 범위 2~5%', { exact: true })).toBeVisible();
        await expect(details).not.toContainText(/70%|975.60점/);
        await expect(conditional.locator('details')).toHaveJSProperty('open', false);
        expect(await section.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await details.locator('summary').click();
        await expect(details).toHaveJSProperty('open', false);
    }
});

test('확률 단계와 환산점수 표시 자릿수를 구분하고 잘못된 확률 응답은 보류한다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true });
    for (const [point, percent, qualifier, band, label, text] of [[79.999, 79, 'approximate', 'appropriate', '적정', '약 79%'], [0, 1, 'less_than', 'risky', '위험', '1% 미만'], [100, 99, 'more_than', 'stable', '안정', '99% 초과'], [80, 0, 'approximate', 'stable', '안정', '판단 보류']]) {
        await page.evaluate(({ point, percent, qualifier, band, label }) => {
            const workspace = window.__reportSource.ws.reportFacts, fact = workspace.record.result.facts[0];
            fact.convertedScore = 743.123456; fact.probability = { low: point, point, high: point }; fact.reportRisk = { band, label, wide: false };
            fact.forecast = { status: 'available', validationState: 'passed', riskBand: band, probability: { percent, qualifier } };
            renderConsultingReportFacts(workspace);
        }, { point, percent, qualifier, band, label });
        const card = page.locator('#consultingReportFactsResult .consulting-report-fact-card').first();
        await expect(card).toContainText('743.12 / 1,000'); await expect(card).not.toContainText('743.123456'); await expect(card.locator('.consulting-report-fact-risk')).toHaveText(label);
        await expect(card.locator('dl > div').nth(2).locator('dd')).toHaveText(text);
        await expect(card.locator('details')).toHaveJSProperty('open', false);
        await openNativeDisclosure(card.locator('details'));
        await expect(card.locator('details')).toContainText('신뢰구간이 아닙니다.');
        await card.locator('summary').click();
        for (const width of [320, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        }
    }
});

test('입결 지수는 두 기준선·5단계와 함께 표시하고 미검수·손상 수치는 숨긴다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true });
    for (const [point, band, label] of [[82.7, 'stable', '안정'], [65, 'appropriate', '적정'], [45, 'neutral', '중립'], [25, 'challenge', '도전'], [1, 'risky', '위험'], [null, null, '판단 보류'], [80.5, 'invalid', '판단 보류']]) {
        await page.evaluate(({ point, band, label }) => {
            const workspace = window.__reportSource.ws.reportFacts, fact = workspace.record.result.facts[0];
            fact.possibilityPoint = point; fact.probability = null; fact.expectedCutoff = null;
            fact.reportRisk = { band, label, wide: false };
            fact.possibility = { contractVersion: 'cut-reference-public-v1', policyVersion: 'cut-reference-possibility-1.0.0', basis: 'cut_reference_heuristic',
                status: point === null ? 'unavailable' : 'available', validationState: point === null ? 'not_available' : 'passed', probability: null, empiricallyCalibrated: false,
                index: point === null ? null : { points: Math.floor(point) }, riskBand: band, reasonCodes: point === null ? ['CUT_REFERENCE_REVIEW_REQUIRED'] : [],
                admissionUnitId: fact.admissionUnitId, sourceYear: 2026, targetYear: 2027, publicationDigest: 'sha256:'+'a'.repeat(64), referenceDigest: 'sha256:'+'b'.repeat(64) };
            fact.referenceLines = point === null ? null : { passLine: 60, registered70Line: 65, sourceYear: 2026, targetYear: 2027 };
            renderConsultingReportFacts(workspace);
        }, { point, band, label });
        const card = page.locator('#consultingReportFactsResult .consulting-report-fact-card').first();
        await expect(card.locator('.consulting-report-fact-risk')).toHaveText(label);
        await expect(card.locator('dl > div').nth(3).locator('dd')).toHaveText(label === '판단 보류' ? '판단 보류' : `약 ${Math.floor(point)}점 / 100`);
        await expect(card.locator('dl > div').nth(3).locator('dd')).not.toContainText('%');
        if (label !== '판단 보류') { await expect(card).toContainText('2026학년도 입결'); await expect(card).toContainText('실제 합격률이 아닙니다'); }
        else for (const index of [1, 2]) await expect(card.locator('dl > div').nth(index).locator('dd')).toHaveText('판단 보류');
        for (const width of [320, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await card.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true); }
    }
});

test('계산 중 입력·재실행을 잠그고 세션 종료 뒤 늦게 도착한 결과를 노출하지 않는다', async ({ page }) => {
    await prepare(page, { facts: true }); await page.evaluate(() => { window.__reportSource.deferFacts = true; });
    await page.locator('#consultingReportCalculateFacts').click(); await expect(page.locator('#consultingReportCalculateFacts')).toBeDisabled();
    await expect(page.getByLabel('상담 결론', { exact: true })).toBeDisabled();
    await page.evaluate(() => { window.dispatchEvent(new Event('studycrack:session-ended')); window.__reportSource.resolveFacts(); });
    await expect(page.locator('#consultingReportFactsResult')).toBeEmpty(); await expect(page.locator('#consultingReportFactsStatus')).toBeEmpty();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_calculate_report_facts'))).toHaveLength(1);
});

test('읽기 전용·오래된 기준·저장 전 수정은 계산을 막고 실패는 자동 재전송하지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, readOnly: true }); await expect(page.locator('#consultingReportCalculateFacts')).toBeDisabled();
    await prepare(page, { facts: true, withFactsResult: true, staleFacts: true }); await expect(page.locator('#consultingReportFactsStatus')).toContainText('이전 기준'); await expect(page.locator('#consultingReportCalculateFacts')).toBeDisabled();
    await prepare(page, { facts: true });
    await fillReportConclusion(page, '저장 전 변경'); await expect(page.locator('#consultingReportCalculateFacts')).toBeDisabled();
    await page.evaluate(() => { window.__reportSource.failFacts = true; }); await page.locator('#consultingReportSaveSummary').click();
    await openReportStage(page, 'portfolio');
    await expect(page.locator('#consultingReportCalculateFacts')).toBeEnabled(); await page.locator('#consultingReportCalculateFacts').click();
    await expect(page.locator('#consultingReportFactsStatus')).toContainText('원자료가 변경');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_calculate_report_facts'))).toHaveLength(1);
});

test('입시자료 미준비와 조회 불가를 구분하고 상담 정리를 유지한 채 계산을 대기한다', async ({ page }) => {
    await prepare(page, { facts: true });
    await openReportDetails(page);
    const cases = [['REPORT_DATA_RELEASE_NOT_READY', '상담 정리는 계속 저장'], ['REPORT_ADMISSION_STATUS_UNAVAILABLE', '입시자료 상태를 확인하지 못했습니다'], ['REPORT_NUMERICAL_BACKEND_UPDATE_REQUIRED', '공통 계산 기준']];
    for (const [code, text] of cases) {
        await page.evaluate(code => { const w = window.__reportSource.ws.reportFacts; w.canCalculate = false; w.calculationBlockers = [code]; renderConsultingReportFacts(w); }, code);
        await expect(page.locator('#consultingReportFactsStatus')).toContainText(text); await expect(page.locator('#consultingReportCalculateFacts')).toBeDisabled();
        await expect(page.getByLabel('상담 결론', { exact: true })).toBeEditable(); await page.evaluate(() => calculateConsultingReportFacts());
    }
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_calculate_report_facts'))).toHaveLength(0);
    await page.evaluate(() => { const w = window.__reportSource.ws.reportFacts; w.canCalculate = true; w.calculationBlockers = []; renderConsultingReportFacts(w); });
    await expect(page.locator('#consultingReportCalculateFacts')).toBeEnabled(); await expect(page.locator('#consultingReportFactsStatus')).toContainText('고정한 기준으로 계산');
});

test('자료 상태 확인 전의 이전 결과는 오래된 기준 경고와 함께 보존한다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true, staleFacts: true });
    await page.evaluate(() => { const w = window.__reportSource.ws.reportFacts; w.calculationBlockers = ['REPORT_ADMISSION_STATUS_UNAVAILABLE']; renderConsultingReportFacts(w); });
    await expect(page.locator('#consultingReportFactsStatus')).toContainText('이전 기준'); await expect(page.locator('#consultingReportFactsStatus')).toContainText('입시자료 상태');
    await expect(page.locator('#consultingReportFactsResult')).not.toBeEmpty(); await expect(page.locator('#consultingReportCalculateFacts')).toBeDisabled();
});

test('점수·플랜 결과는 모바일과 데스크톱에서 가로 넘침 없이 확인하고 표만 스크롤한다', async ({ page }, testInfo) => {
    await prepare(page, { facts: true, withFactsResult: true });
    for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.locator('#consultingWorkspaceReport').evaluate(n => n.scrollWidth <= n.clientWidth + 1)).toBe(true);
        expect(await page.locator('#consultingReportCalculateFacts').evaluate(n => n.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
        await page.locator('#consultingReportFactsPanel').scrollIntoViewIfNeeded();
        await page.screenshot({ path: testInfo.outputPath(`report-facts-${width}.png`), fullPage: true });
    }
});


test('본문 생성 요청은 고정한 자료 참조만 보내며 대기 상태를 보여준다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true });
    await page.getByRole('button', { name: 'AI 보고서 본문 생성', exact: true }).click();
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_queue_report_content'));
    expect(calls).toHaveLength(1); expect(calls[0].data).toEqual({ caseId, expectedCaseRevision: 7, sourceDigest: 'sha256:' + 'b'.repeat(64), factsDigest: 'sha256:' + 'b'.repeat(64), retry: false });
    await expect(page.locator('#consultingReportGenerateContent')).toBeDisabled();
});
test('완성 본문은 여섯 페이지와 계산 후보·근거를 표시하고 HTML을 실행하지 않는다', async ({ page }, testInfo) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed' });
    await expect(page.locator('.consulting-report-content-page')).toHaveCount(6);
    await expect(page.locator('#consultingReportContentResult img')).toHaveCount(0);
    await page.locator('.consulting-report-content-paragraph summary').first().click();
    await expect(page.locator('.consulting-report-content-paragraph details').first()).toContainText('<img src=x');
    await expect(page.locator('#consultingReportContentResult')).toContainText('실제 합격을 보장하지 않습니다.');
    expect(await page.locator('#consultingReportContentPanel').evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await page.locator('#consultingReportContentPanel').screenshot({ path: testInfo.outputPath('report-content-review.png') });
});
test('저장하지 않은 상담 변경은 새 생성을 잠그며 본문 상태 조회로 입력을 덮어쓰지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true });
    await fillReportConclusion(page, '아직 저장하지 않은 상담 결론');
    await openReportStage(page, 'preview');
    await expect(page.locator('#consultingReportGenerateContent')).toBeDisabled();
    await page.getByRole('button', { name: '생성 상태 확인', exact: true }).click();
    await openReportStage(page, 'strategy');
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('아직 저장하지 않은 상담 결론');
});
test('생성 대기 자동 조회는 상태만 확인하고 일시적 오류 후 간격을 늘려 복구한다', async ({ page }) => {
    await page.clock.install(); await prepare(page, { facts: true, withContent: true, contentStatus: 'pending' });
    await expect(page.locator('#consultingReportEnvironment')).toContainText('개발 접수 · DEV');
    const before = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_get_report_source_workspace').length);
    await page.clock.fastForward(11000);
    await expect.poll(() => page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_get_report_content').length)).toBe(1);
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_get_report_source_workspace').length)).toBe(before);
    await page.evaluate(() => { window.__reportSource.failContentGet = true; });
    await page.clock.fastForward(11000); await expect(page.locator('#consultingReportContentStatus')).toContainText('확인할 수 없습니다');
    const count = await page.evaluate(() => window.__reportSource.calls.length);
    await page.clock.fastForward(4000);
    expect(await page.evaluate(() => window.__reportSource.calls.length)).toBe(count);
    await page.evaluate(()=>{window.__reportSource.failContentGet=false;window.__reportSource.ws.reportContent.status='processing';});
    await page.clock.fastForward(5000);
    await expect(page.locator('#consultingReportContentStatus')).toContainText('작성하고 있습니다');
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
    expect(await memoCalls(page,'admin_get_report_source_workspace')).toHaveLength(before);
});
test('실패 원인을 보여주고 재시도 요청을 구분한다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'failed' });
    await expect(page.locator('#consultingReportContentStatus')).toContainText('AI 인증 설정');
    await page.getByRole('button', { name: '현재 기준으로 다시 생성', exact: true }).click();
    expect(await page.evaluate(() => window.__reportSource.calls.find(c => c.type === 'admin_queue_report_content').data.retry)).toBe(true);
});
test('생성 요청 중 로그아웃하면 늦은 응답으로 본문과 개인정보가 복구되지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true });
    await page.evaluate(() => { window.__reportSource.deferContent = true; });
    await page.locator('#consultingReportGenerateContent').click();
    await expect(page.getByLabel('상담 결론', { exact: true })).toBeDisabled();
    await page.evaluate(() => { window.dispatchEvent(new Event('studycrack:session-ended')); window.__reportSource.resolveContent(); });
    await expect(page.locator('#consultingReportContentResult')).toBeEmpty();
    await expect(page.locator('#consultingReportGenerateContent')).toBeDisabled();
});


test('자연어 수정 요청은 선택한 본문·항목·근거와 설명만 전송하고 숫자를 보내지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true });
    await page.locator('#consultingReportRevisionComposer').evaluate(e => { e.open = true; });
    await page.getByLabel('발견한 문제', { exact: true }).fill('상담에서 전공 우선으로 확인했는데 설명이 부족합니다.');
    await page.getByLabel('원하는 수정 방향', { exact: true }).fill('상담 결론에 맞게 선정 이유를 보완해주세요.');
    await page.getByRole('combobox', { name: '수정할 항목', exact: true }).selectOption('planA');
    await page.getByLabel('상담 정리 · 상담 결론', { exact: true }).check();
    await page.getByRole('button', { name: '수정 요청 보내기', exact: true }).click();
    await expect(page.locator('#consultingReportRevisionStatus')).toContainText('수정 요청을 보관');
    const sent = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_request_report_revision'));
    expect(sent).toHaveLength(1); expect(sent[0].data).toMatchObject({ caseId, baseContentRevision: 1, baseContentDigest: 'sha256:' + 'c'.repeat(64), target: 'planA', category: 'consultation_reflection', sourceRefs: ['S001'], supersedes: null });
    expect(Object.keys(sent[0].data)).not.toContain('probability'); await expect(page.locator('.consulting-report-content-page')).toHaveCount(6);
});
test('응답 유실 재전송은 같은 요청 키를 유지하고 저장된 요청을 중복 생성하지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true });
    await page.locator('#consultingReportRevisionComposer').evaluate(e => { e.open = true; });
    await page.getByLabel('발견한 문제', { exact: true }).fill('조사서 내용 반영이 부족합니다.');
    await page.getByLabel('원하는 수정 방향', { exact: true }).fill('선택 기준을 명확하게 설명해주세요.');
    await page.getByLabel('상담 정리 · 상담 결론', { exact: true }).check();
    await page.evaluate(() => { window.__reportSource.loseRevisionResponse = true; });
    await page.locator('#consultingReportRevisionSubmit').click(); await expect(page.locator('#consultingReportRevisionStatus')).toContainText('응답을 확인하지 못했습니다');
    await page.locator('#consultingReportRevisionSubmit').click(); await expect(page.locator('#consultingReportRevisionStatus')).toContainText('수정 요청을 보관');
    const sent = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_request_report_revision'));
    expect(sent).toHaveLength(2); expect(sent[0].data.idempotencyKey).toBe(sent[1].data.idempotencyKey); expect(await page.evaluate(() => window.__reportSource.revisions.length)).toBe(1);
});
test('수정 전후 문단·근거와 수치 유지 표시를 확인하고 처리 사유를 남긴다', async ({ page }, testInfo) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true, revisionStatus: 'review_required' });
    await page.getByRole('button', { name: '요청·변경 내용 보기', exact: true }).click();
    await expect(page.locator('#consultingReportRevisionDetail')).toContainText('수정 전'); await expect(page.locator('#consultingReportRevisionDetail')).toContainText('수정 후');
    await expect(page.locator('#consultingReportRevisionDetail')).toContainText('환산점수·예상컷·확률을 유지'); await expect(page.locator('#consultingReportRevisionDetail img')).toHaveCount(0);
    await expect(page.locator('[data-side="before"]')).toContainText('<img src=x');
    for (const width of [320, 1280]) { await page.setViewportSize({ width, height: 900 }); expect(await page.locator('#consultingReportRevisionDetail').evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true); await page.locator('#consultingReportRevisionDetail').screenshot({ path: testInfo.outputPath(`report-revision-comparison-${width}.png`) }); }
    await page.getByRole('button', { name: '수정 결과 확인 완료', exact: true }).click(); await expect(page.locator('#consultingReportRevisionStatus')).toContainText('처리 사유를 작성');
    await page.getByLabel('수정 요청 처리 사유', { exact: true }).fill('현재 본문과 상담 근거를 직접 검토했습니다.'); page.once('dialog', d => d.accept());
    await page.getByRole('button', { name: '수정 결과 확인 완료', exact: true }).click(); await expect(page.locator('#consultingReportRevisionDetail')).toContainText('확인 완료');
});
test('본문이 바뀌면 입력을 보존하고 명시적으로 최신 기준을 선택하기 전에는 전송을 막는다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true });
    await page.locator('#consultingReportRevisionComposer').evaluate(e => { e.open = true; });
    await page.getByLabel('발견한 문제', { exact: true }).fill('아직 보내지 않은 수정 요청입니다.');
    await page.evaluate(() => { const c = window.__reportSource.ws.reportContent; c.record.revision = 2; c.record.contentDigest = 'sha256:' + 'e'.repeat(64); });
    await page.getByRole('button', { name: '생성 상태 확인', exact: true }).click();
    await expect(page.getByLabel('발견한 문제', { exact: true })).toHaveValue('아직 보내지 않은 수정 요청입니다.'); await expect(page.locator('#consultingReportRevisionSubmit')).toBeDisabled();
    await page.getByRole('button', { name: '최신 본문을 기준으로 다시 작성', exact: true }).click(); await expect(page.locator('#consultingReportRevisionBase')).toContainText('본문 2'); await expect(page.locator('#consultingReportRevisionSubmit')).toBeEnabled();
});
test('수정 요청 자동 조회는 입력을 덮어쓰지 않고 조회 실패 뒤 연속 오류를 멈춘다', async ({ page }) => {
    await page.clock.install(); await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true, revisionStatus: 'pending' });
    await expect.poll(() => page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_get_report_revision_workspace').length)).toBe(1);
    await page.clock.fastForward(11000); await expect.poll(() => page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_get_report_revision_workspace').length)).toBe(2);
    await page.evaluate(() => { window.__reportSource.failRevisionList = true; }); await page.clock.fastForward(11000); await expect(page.locator('#consultingReportRevisionStatus')).toContainText('조회하지 못했습니다');
    const count = await page.evaluate(() => window.__reportSource.calls.length); await page.clock.fastForward(60000); expect(await page.evaluate(() => window.__reportSource.calls.length)).toBe(count);
});
test('이전 요청을 현재 본문으로 재적용할 때 설명과 연결 대상을 유지한다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true, revisionStatus: 'reapply_required' });
    await page.getByRole('button', { name: '요청·변경 내용 보기', exact: true }).click(); await page.getByRole('button', { name: '현재 본문으로 다시 요청', exact: true }).click();
    await expect(page.getByLabel('발견한 문제', { exact: true })).toHaveValue('상담 내용 반영이 부족합니다.');
    await page.getByRole('button', { name: '수정 요청 보내기', exact: true }).click();
    expect(await page.evaluate(() => window.__reportSource.calls.find(c => c.type === 'admin_request_report_revision').data.supersedes)).toContain('REPORT#REVISION#REQUEST#');
});
test('수정 요청 중 로그아웃은 입력·상세를 지우고 늦은 응답이 복구하지 못한다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true });
    await page.locator('#consultingReportRevisionComposer').evaluate(e => { e.open = true; }); await page.getByLabel('발견한 문제', { exact: true }).fill('상담 내용 확인'); await page.getByLabel('원하는 수정 방향', { exact: true }).fill('설명을 명확히 해주세요.'); await page.getByLabel('상담 정리 · 상담 결론', { exact: true }).check();
    await page.evaluate(() => { window.__reportSource.deferRevisionSubmit = true; }); await page.locator('#consultingReportRevisionSubmit').click(); await expect(page.getByLabel('발견한 문제', { exact: true })).toBeDisabled();
    await page.evaluate(() => { window.dispatchEvent(new Event('studycrack:session-ended')); window.__reportSource.resolveRevisionSubmit(); });
    await expect(page.locator('#consultingReportRevisionPanel')).toBeHidden(); await expect(page.locator('#consultingReportRevisionDetail')).toBeEmpty(); await expect(page.getByLabel('발견한 문제', { exact: true })).toHaveValue('');
});
test('읽기 전용 관리자는 비교를 볼 수 있고 수정·완료 처리는 실행할 수 없다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true, revisionStatus: 'review_required', readOnly: true });
    await page.getByRole('button', { name: '요청·변경 내용 보기', exact: true }).click(); await expect(page.locator('#consultingReportRevisionDetail')).toContainText('수정 후'); await expect(page.getByRole('button', { name: '수정 결과 확인 완료', exact: true })).toHaveCount(0); await expect(page.locator('#consultingReportRevisionSubmit')).toBeDisabled();
});


test('같은 본문의 본인 역할만 승인하고 세 번째 승인 뒤 제작 대기를 표시한다', async ({ page }, testInfo) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withApprovals: true, approvedRoles: ['CTO', 'CMO'] });
    await expect(page.locator('#consultingReportApprovalMeta')).toContainText('본문 1 · 2/3 승인 · 내 역할 CEO');
    await expect(page.locator('#consultingReportApproveContent')).toBeDisabled();
    await page.locator('#consultingReportApprovalConfirmed').check(); await page.locator('#consultingReportApproveContent').click();
    await expect(page.locator('#consultingReportApprovalMeta')).toContainText('3/3 승인'); await expect(page.locator('#consultingReportApprovalNext')).toContainText('PDF 제작 요청을 기록');
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_approve_report_content'));
    expect(calls).toHaveLength(1); expect(calls[0].data).toEqual({ caseId, targetId: 'sha256:' + 'f'.repeat(64), confirmed: true });
    expect(calls[0].data.role).toBeUndefined(); await expect(page.locator('#consultingReportApproveContent')).toBeHidden();
    for (const width of [320, 1280]) { await page.setViewportSize({ width, height: 900 }); expect(await page.locator('#consultingReportApprovalPanel').evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true); await page.locator('#consultingReportApprovalPanel').screenshot({ path: testInfo.outputPath(`report-approval-${width}.png`) }); }
});
test('승인 철회는 사유와 최종 확인을 요구하고 모든 역할의 새 승인을 기다린다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withApprovals: true, approvedRoles: ['CEO', 'CTO', 'CMO'] });
    await expect(page.locator('#consultingReportWithdrawApproval')).toBeDisabled();
    await page.getByLabel('승인 철회 사유', { exact: true }).fill('<img src=x onerror=alert(1)> 상담 근거 재검토');
    page.once('dialog', d => d.dismiss()); await page.locator('#consultingReportWithdrawApproval').click();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_withdraw_report_content_approval'))).toHaveLength(0);
    page.once('dialog', d => d.accept()); await page.locator('#consultingReportWithdrawApproval').click();
    await expect(page.locator('#consultingReportApprovalMeta')).toContainText('0/3 승인'); await expect(page.locator('#consultingReportApprovalStatus')).toContainText('세 명 모두 다시 확인');
    await page.locator('.consulting-report-approval-ledger summary').click(); await expect(page.locator('#consultingReportApprovalHistory')).toContainText('<img src=x'); await expect(page.locator('#consultingReportApprovalHistory img')).toHaveCount(0);
});
test('원자료나 미전송 수정 요청을 편집하는 동안 승인할 수 없고 미해결 요청도 표시한다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true, withApprovals: true });
    await page.locator('#consultingReportApprovalConfirmed').check();
    await fillReportConclusion(page, '아직 저장하지 않은 내용'); await openReportStage(page, 'review');
    await expect(page.locator('#consultingReportApproveContent')).toBeDisabled();
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withRevisions: true, withApprovals: true, approvedRoles: ['CTO'] });
    await page.locator('#consultingReportRevisionComposer').evaluate(e => { e.open = true; }); await page.getByLabel('발견한 문제', { exact: true }).fill('상담 내용 반영 오류'); await expect(page.locator('#consultingReportApproveContent')).toBeDisabled();
    await page.getByLabel('원하는 수정 방향', { exact: true }).fill('조사서와 상담 결론에 맞춰 설명해주세요.'); await page.getByLabel('상담 정리 · 상담 결론', { exact: true }).check(); await page.locator('#consultingReportRevisionSubmit').click();
    await expect(page.locator('#consultingReportApprovalBlockers')).toContainText('처리하지 않은 수정 요청'); await expect(page.locator('#consultingReportApprovalMeta')).toContainText('0/3 승인');
});
test('승인 상태 조회만으로 표시된 본문을 바꾸거나 읽지 않은 새 본문을 승인하지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withApprovals: true });
    await page.locator('#consultingReportApprovalConfirmed').check();
    await page.evaluate(() => { const c = window.__reportSource.ws.reportContent; c.record.revision = 2; c.record.contentDigest = 'sha256:' + '9'.repeat(64); window.__reportSource.approvalTarget = 'sha256:' + '8'.repeat(64); });
    await page.locator('#consultingReportApprovalRefresh').click(); await expect(page.locator('#consultingReportApprovalBlockers')).toContainText('표시된 본문과 현재 승인 대상이 다릅니다'); await expect(page.locator('#consultingReportApproveContent')).toBeDisabled();
    await page.locator('#consultingReportRefreshContent').click(); await expect(page.locator('#consultingReportContentStatus')).toContainText('본문 2'); await expect(page.locator('#consultingReportApprovalConfirmed')).not.toBeChecked();
    await page.locator('#consultingReportApprovalConfirmed').check(); await expect(page.locator('#consultingReportApproveContent')).toBeEnabled();
});
test('응답이 유실되면 자동 재승인하지 않고 상태 조회로 성공 여부를 확인한다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withApprovals: true });
    await page.evaluate(() => { window.__reportSource.loseApprovalResponse = true; }); await page.locator('#consultingReportApprovalConfirmed').check(); await page.locator('#consultingReportApproveContent').click();
    await expect(page.locator('#consultingReportApprovalStatus')).toContainText('승인 상태를 새로고침'); await expect(page.locator('#consultingReportApproveContent')).toBeDisabled();
    await page.locator('#consultingReportApprovalRefresh').click(); await expect(page.locator('#consultingReportApprovalMeta')).toContainText('1/3 승인');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_approve_report_content'))).toHaveLength(1);
});
test('승인 처리 중 중복 클릭과 자료 편집을 막고 로그아웃 뒤 늦은 응답을 버린다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withApprovals: true });
    await page.evaluate(() => { window.__reportSource.deferApprovalWrite = true; }); await page.locator('#consultingReportApprovalConfirmed').check(); await page.locator('#consultingReportApproveContent').click();
    await expect(page.locator('#consultingReportSummaryFields')).toHaveAttribute('disabled', ''); await expect(page.getByLabel('상담 결론', { exact: true })).toBeDisabled(); await expect(page.locator('#consultingReportApproveContent')).toBeDisabled(); await expect(page.locator('#consultingReportCalculateFacts')).toBeDisabled(); await expect(page.locator('#consultingReportRefreshContent')).toBeDisabled();
    await page.evaluate(() => { window.dispatchEvent(new Event('studycrack:session-ended')); window.__reportSource.resolveApprovalWrite(); });
    await expect(page.locator('#consultingReportApprovalPanel')).toBeHidden(); await expect(page.locator('#consultingReportApprovalRoles')).toBeEmpty(); await expect(page.locator('#consultingReportApprovalConfirmed')).not.toBeChecked();
});
test('승인자 이외의 계정은 세 명의 상태를 조회하며 승인·철회 동작을 실행하지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, withContent: true, contentStatus: 'completed', withApprovals: true, approverRole: 'none', readOnly: true, approvedRoles: ['CEO'] });
    await expect(page.locator('#consultingReportApprovalMeta')).toContainText('조회 전용'); await expect(page.locator('#consultingReportApprovalOwnActions')).toBeHidden();
    await expect(page.locator('#consultingReportApprovalRoles article')).toHaveCount(3);
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_approve_report_content'))).toHaveLength(0);
});

const pdfOptions = { facts: true, withFactsResult: true, withContent: true, contentStatus: 'completed', withApprovals: true, approvedRoles: ['CEO', 'CTO', 'CMO'], withPdf: true };

test('입시자료 연결이 복구되면 저장된 플랜과 검수판을 새로 생성하지 않고 다시 연다', async ({ page }) => {
    await prepare(page, { ...pdfOptions, withRevisions:true, sharedReview:true, pdfStatus:'ready', admissionOffline:true });
    const next = page.locator('#consultingReportNextAction');
    await expect(page.locator('#consultingReportSteps [data-stage="portfolio"]')).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('#consultingReportSteps [data-stage="preview"]')).toBeHidden();
    await expect(page.locator('#consultingReportPortfolioSummary')).toContainText('이전 계산 결과');
    await expect(page.locator('#consultingReportFreezeSource')).toBeDisabled();
    await expect(page.locator('#consultingReportGenerateContent')).toBeDisabled();
    await expect(page.locator('#consultingReportReviewStart')).toBeDisabled();
    await expect(next).toHaveText('입시자료 다시 확인');
    const reads = () => page.evaluate(() => window.__reportSource.calls.map(c => c.type).filter(t => t.includes('report')));
    expect(await reads()).not.toContain('admin_preview_report_pdf_page');
    await openReportStage(page, 'review');
    await expect(page.locator('#consultingReportPageStatus')).toContainText('이전 PDF 페이지를 열지 못했습니다');
    await expect(page.locator('#consultingReportPageItems')).toContainText('열람 전용');
    await expect(page.locator('#consultingReportContentStatus')).toContainText('입시자료를 다시 확인');
    const before = await reads();
    await page.evaluate(() => { window.__reportSource.admissionOffline = false; });
    await next.click();
    await expect(page.locator('#consultingReportNextTitle')).toHaveText('검수용 보고서 상태');
    await expect(page.locator('#consultingReportPortfolioSummary')).not.toContainText('이전 계산 결과');
    await expect(next).toBeHidden();
    await expect(page.locator('#consultingReportPageFrame')).toBeVisible();
    await openReportStage(page, 'portfolio');
    await expect(next).toHaveText('PDF 검수 보기');
    await next.click();
    await expect(page.locator('#consultingReportPageStatus')).toContainText('현재 검수판');
    const recovery = (await reads()).slice(before.length);
    expect(recovery.filter(t => t !== 'admin_get_report_revision_workspace')).toEqual(['admin_get_report_source_workspace','admin_preview_report_pdf_page']);
});

test('입시자료를 재확인해 작성 기준이 달라진 경우에는 재계산을 기다린다', async ({ page }) => {
    await prepare(page, { ...pdfOptions, withRevisions:true, sharedReview:true, pdfStatus:'ready', admissionOffline:true });
    const next = page.locator('#consultingReportNextAction');
    await expect(next).toHaveText('입시자료 다시 확인');
    await page.evaluate(() => {
        const state = window.__reportSource, ws = state.ws;
        state.admissionOffline = false;
        state.lastContentRevision = ws.reportContent.record.revision;
        ws.sourceStatus = { status:'stale', reasons:['입시자료·예측 모델'] };
        Object.assign(ws.reportFacts, { status:'stale', canCalculate:false, calculationBlockers:[] });
        Object.assign(ws.reportContent, { status:'stale', canGenerateReview:false, record:null });
        Object.assign(ws.reportContent.pdf, { status:'stale', current:null });
        state.calls = [];
    });
    await next.click();
    await expect(next).toHaveText('이 자료로 지원 플랜 계산');
    await expect(page.locator('#consultingReportGenerateContent')).toBeDisabled();
    await expect(page.locator('#consultingReportPortfolioSummary')).toContainText('이전 계산 결과');
    const writes = await page.evaluate(() => window.__reportSource.calls.filter(c => !c.type.startsWith('admin_get_')));
    expect(writes).toEqual([]);
});
test('승인 PDF의 대기부터 완료까지 조회하며 추가 제작이나 학생 발송을 하지 않는다', async ({ page }) => {
    await page.clock.install(); await prepare(page, pdfOptions);
    await expect(page.locator('#consultingReportPdfStatus')).toContainText('대기 중');
    await page.evaluate(() => { const s = window.__reportSource; s.pdf.status = 'ready'; s.pdf.current = s.pdfFile; s.pdf.history = [s.pdfFile]; });
    await page.clock.fastForward(11000);
    await expect(page.locator('#consultingReportPdfCurrent')).toContainText('6페이지');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_queue_report_pdf' || /publish|notification/.test(c.type)))).toHaveLength(0);
});
test('구형 승인 건의 제작 요청은 한 번만 제출하고 대기 상태로 전환한다', async ({ page }) => {
    await prepare(page, { ...pdfOptions, pdfStatus: 'awaiting_renderer' });
    await page.locator('#consultingReportPdfQueue').click(); await expect(page.locator('#consultingReportPdfStatus')).toContainText('대기 중');
    await expect(page.locator('#consultingReportPdfQueue')).toBeHidden();
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_queue_report_pdf'));
    expect(calls).toHaveLength(1); expect(calls[0].data.confirmed).toBe(true);
});
test('저장된 현재 PDF는 선택한 파일만 새 창으로 열고 다운로드도 같은 식별자를 사용한다', async ({ page }) => {
    await prepare(page, { ...pdfOptions, pdfStatus: 'ready' });
    await page.evaluate(() => { window.__pdfOpened = []; window.open = () => ({ opener: window, location: { replace: url => window.__pdfOpened.push(url) }, close: () => {} }); });
    await page.locator('#consultingReportPdfCurrent').getByRole('button', { name: 'PDF 미리보기', exact: true }).click();
    await expect(page.locator('#consultingReportPdfStatus')).toContainText('아직 학생에게 전송되지 않았습니다');
    await page.locator('#consultingReportPdfCurrent').getByRole('button', { name: 'PDF 다운로드', exact: true }).click();
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_preview_report_pdf'));
    expect(calls.map(c => c.data.inline)).toEqual([true, false]); expect(calls[0].data.artifactId).toBe(calls[1].data.artifactId);
    expect(await page.evaluate(() => window.__pdfOpened.length)).toBe(2);
});
const sharedLayout = { ...pdfOptions, sharedReview:true, withRevisions:true, scoreReview:true, pdfApproval:true, pdfStatus:'ready' };

test('가로 검수판은 생성 설정과 분리되고 새로고침 및 확대 후에도 현재 쪽과 상단 선택을 유지한다', async ({ page }, testInfo) => {
    await page.setViewportSize({ width:1512, height:827 });
    await prepare(page, {...sharedLayout,generationMode:'existing'});
    const frame = page.locator('#consultingReportPageFrame'), dock = page.locator('#consultingStudentDock');
    const toggle = page.locator('#consultingProfileToggle'), sidebar = page.locator('#consultingReportSidebar');
    const review = page.getByRole('region', { name:'보고서 페이지 검수' });
    await expect(frame).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded','false');
    await expect(page.locator('#consultingReportGenerateContent')).toBeHidden();
    await expect(page.locator('#consultingReportReviewControls')).toBeVisible();
    await expect(page.locator('#consultingReportApprovalCount')).toHaveText('승인 0/3');
    await expect(sidebar).toBeHidden();
    await page.getByRole('button', {name:'포트폴리오 보기', exact:true}).click();
    await expect(sidebar).toBeVisible();
    await expect(sidebar).toContainText('가군');
    await page.getByRole('button', {name:'포트폴리오 접기', exact:true}).click();
    await toggle.click();
    await expect(page.locator('#consultingStudentProfile')).toBeVisible();
    await page.getByRole('button', { name:'PDF 상태 확인', exact:true }).click();
    await expect(toggle).toHaveAttribute('aria-expanded','true');
    await toggle.click();
    await review.getByRole('combobox', {name:'페이지'}).selectOption('4');
    await expect(frame).toHaveAttribute('title', '4페이지 · A안·B안 지원 조합');
    const src = await frame.getAttribute('src');
    await page.locator('#consultingReportPagePrevious').evaluate(button => button.scrollIntoView({block:'start'}));
    const normal = await frame.boundingBox(), comments = await page.locator('#consultingReportPageComments').boundingBox();
    expect(normal.width).toBeGreaterThan(740);
    expect(normal.width / normal.height).toBeCloseTo(297 / 210, 2);
    expect(comments.x).toBeGreaterThan(normal.x + normal.width);
    const header = await dock.boundingBox();
    expect(header.height).toBeLessThan(80);
    expect((await page.locator('#consultingReportPagePrevious').boundingBox()).y).toBeGreaterThanOrEqual(header.y + header.height);
    await page.screenshot({path:testInfo.outputPath('shared-landscape.png'), scale:'css'});
    await review.getByRole('button', {name:'크게 보기'}).click();
    await expect(page.locator('#consultingReportPageComments')).toBeHidden();
    expect((await frame.boundingBox()).width).toBeGreaterThan(normal.width + 250);
    await review.getByRole('button', {name:'원래 크기'}).click();
    await expect(frame).toHaveAttribute('src', src);
    await openReportStage(page,'portfolio');
    await expect(sidebar).toBeHidden();
    await expect(page.locator('#consultingReportFactsResult [data-portfolio-slot]')).toHaveCount(6);
    await expect(page.locator('#consultingReportFactsResult [data-portfolio-slot="A.na"]')).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded','true');
    await page.getByRole('button',{name:'플랜 C 변경',exact:true}).click();
    const choice = page.locator('#consultingReportReviewPlanC').getByRole('checkbox');
    await expect(choice).toBeChecked();
    await expect(page.locator('#consultingReportGenerateContent')).toBeHidden();
    await choice.uncheck();
    await expect(page.getByRole('button',{name:'변경한 기준으로 새로 만들기'})).toBeVisible();
    await choice.check();
    await expect(page.locator('#consultingReportGenerateContent')).toBeHidden();
    await expect(review).toBeHidden();
    await openReportStage(page,'review');
    await expect(toggle).toHaveAttribute('aria-expanded','false');
    await expect(frame).toHaveAttribute('src', src);
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type.includes('queue_report') || c.type.includes('publish_report')))).toEqual([]);
});

test('모바일 가로 검수판은 쪽 이동·확대·피드백 왕복 시 화면 너비와 입력을 유지한다', async ({ page }, testInfo) => {
    await prepare(page, sharedLayout);
    const review = page.getByRole('region', { name:'보고서 페이지 검수' });
    const frame = review.locator('iframe'), comments = review.locator('#consultingReportPageComments');
    const previous = review.getByRole('button', { name:'이전', exact:true });
    await expect(frame).toBeVisible();
    for (const width of [768,390,320]) {
        await page.setViewportSize({ width, height:800 });
        await previous.evaluate(button=>button.scrollIntoView({block:'start'}));
        const paper = await frame.boundingBox(), side = await comments.boundingBox();
        expect(paper.width / paper.height).toBeCloseTo(297 / 210, 2);
        expect(side.y).toBeGreaterThanOrEqual(paper.y + paper.height);
        expect(await page.locator('#consultingWorkspaceReport').evaluate(el=>el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({path:testInfo.outputPath('shared-'+width+'.png'),scale:'css'});
    }
    await review.getByRole('button', { name:'다음', exact:true }).click();
    await expect(frame).toHaveAttribute('title', '2페이지 · 성적과 반영 유불리');
    await page.getByRole('button', {name:'검수 시작', exact:true}).click();
    await review.getByRole('button', { name:'크게 보기' }).click();
    expect((await frame.boundingBox()).width).toBeGreaterThan(600);
    await review.getByRole('button', { name:/이 페이지 피드백/ }).click();
    await expect(comments).toBeFocused();
    await comments.getByRole('button',{name:/수정 요청$/}).first().click();
    const issue = comments.getByLabel('발견한 문제', {exact:true});
    await issue.fill('검토 중인 내용');
    await comments.getByRole('button',{ name:/PDF로 돌아가기/ }).click();
    await expect(review.getByRole('combobox', { name:'페이지' })).toBeFocused();
    await review.getByRole('button',{ name:/이 페이지 피드백/ }).click();
    await expect(issue).toHaveValue('검토 중인 내용');
    await expect(frame).toHaveAttribute('title', '2페이지 · 성적과 반영 유불리');
    expect(await review.evaluate(el=>el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c=>c.type==='admin_preview_report_pdf_page').map(c=>c.data.page))).toEqual([1,2]);
});

test('공통 PDF에서 나군 카드의 메모를 저장한 뒤 선택한 메모로만 재생성한다', async ({ page }) => {
    await prepare(page, { facts:true,withFactsResult:true,withContent:true,contentStatus:'completed',withRevisions:true,withPdf:true,pdfStatus:'ready',pdfApproval:true,sharedReview:true });
    const review = page.getByRole('region', { name:'보고서 페이지 검수' });
    const frame = review.locator('iframe');
    await expect(frame).toHaveAttribute('title', '1페이지 · 전략 요약');
    await review.getByRole('combobox', { name:'페이지' }).selectOption('4');
    await expect(frame).toHaveAttribute('title', '4페이지 · A안·B안 지원 조합');
    const edit=review.getByRole('button', { name:/^A안 나군 .*수정 요청$/ });
    await expect(edit).toBeDisabled();
    await page.getByRole('button', { name:'검수 시작', exact:true }).click();
    await expect(edit).toBeEnabled();
    await edit.click();
    const composer=review.locator('#consultingReportRevisionComposer');
    await expect(composer).toHaveAttribute('open','');
    await expect(composer.locator('summary').first()).toBeInViewport();
    await expect(composer.getByLabel('대상 문단')).toHaveValue('1');
    await composer.getByLabel('발견한 문제').fill('나군 후보를 선택한 근거가 읽기 어렵습니다.');
    await composer.getByLabel('원하는 수정 방향').fill('확정된 전공 조건과 나군의 역할을 한 문장으로 표현해주세요.');
    const saveMemo = composer.getByRole('button', { name:'수정 메모 저장', exact:true });
    await expect(saveMemo).toBeEnabled();
    await saveMemo.scrollIntoViewIfNeeded();
    await expect(saveMemo).toBeInViewport({ ratio: 0.95 });
    await saveMemo.click();
    await expect.poll(() => page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_request_report_revision').length)).toBe(1);
    await expect(review.getByRole('list', { name:'보고서 수정 요청 이력' })).toContainText('4페이지 · A안 나군 카드 · 저장한 메모');
    const generate=review.getByRole('button',{name:'메모 1건 반영해 수정본 만들기',exact:true});
    await expect(generate).toBeEnabled();
    await generate.click();
    const calls=await page.evaluate(()=>window.__reportSource.calls);
    expect(calls.filter(c=>c.type==='admin_preview_report_pdf_page').map(c=>c.data.page)).toEqual([1,4]);
    expect(calls.find(c=>c.type==='admin_request_report_revision').data).toMatchObject({target:'planA',paragraphIndex:1,category:'wording',scope:'section'});
    expect(calls.filter(c=>c.type==='admin_queue_report_revision_batch')).toHaveLength(1);
    expect(calls.some(c=>c.type==='admin_queue_report_content')).toBe(false);
    expect(calls.some(c=>c.type==='admin_publish_report_pdf')).toBe(false);
});

const feedbackOptions = { ...sharedLayout, feedback:true };
const memoCalls = (page, type) => page.evaluate(action => window.__reportSource.calls.filter(c => c.type === action).map(c=>c.data), type);

test('쪽별 메모는 4쪽 B안의 실제 문단과 근거를 연결하고 다른 쪽에서 돌아와도 입력을 보존한다', async ({page}, testInfo) => {
    await page.setViewportSize({width:390,height:844});
    await prepare(page, feedbackOptions);
    const review = page.locator('#consultingReportPageReview'), editor = review.locator('#consultingReportRevisionComposer');
    const select = review.getByRole('combobox',{name:'페이지',exact:true});
    await page.getByRole('button',{name:'검수 시작',exact:true}).click();
    await select.selectOption('4');
    await review.getByRole('button',{name:/^B안 나군 .*수정 요청$/}).click();
    await expect(editor).toBeVisible();
    await expect(review.locator('#consultingReportRevisionList')).toBeHidden();
    await expect(editor.locator('#consultingReportMemoOptions')).not.toHaveAttribute('open','');
    await expect(editor.locator('#consultingReportMemoOriginal')).toContainText('나군을 조정');
    const issue = editor.getByLabel('발견한 문제');
    await issue.fill('선택 기준이 모호합니다.');
    await editor.getByLabel('원하는 수정 방향').fill('전공을 우선하는 이유를 추가해주세요.');
    await select.selectOption('5');
    await expect(editor).toBeHidden();
    await expect(review.getByText('전공 선택의 폭이 넓어집니다.')).toBeVisible();
    await review.getByRole('button',{name:'4쪽 메모 이어 쓰기'}).click();
    await expect(select).toHaveValue('4');
    await expect(issue).toHaveValue('선택 기준이 모호합니다.');
    await editor.scrollIntoViewIfNeeded();
    await page.screenshot({path:testInfo.outputPath('feedback-390.png'),scale:'css'});
    await openNativeDisclosure(editor.locator('#consultingReportMemoOptions'));
    await editor.getByLabel('수정 종류').selectOption('survey_reflection');
    const save = editor.getByRole('button',{name:'수정 메모 저장'});
    await save.click();
    await expect(review.locator('#consultingReportRevisionStatus')).toContainText('조사서 근거');
    expect(await memoCalls(page,'admin_request_report_revision')).toHaveLength(0);
    await editor.getByRole('checkbox',{name:/기초조사서/}).check();
    await save.click();
    await expect(review.locator('#consultingReportMemoSelection')).toContainText('1/8건');
    const calls = await memoCalls(page,'admin_request_report_revision');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({target:'planB',paragraphIndex:1,sourceRefs:['S002'],category:'survey_reflection',scope:'section',artifactId:expect.any(String)});
    expect(await memoCalls(page,'admin_queue_report_revision_batch')).toHaveLength(0);
});

test('쪽별 메모는 다른 파일을 제외하고 더 보기 후 최대 8건만 선택해 한 번 요청한다', async ({page}) => {
    await prepare(page,{...feedbackOptions,memoPageSize:6});
    await page.evaluate(() => {
        const s=window.__reportSource;
        for (let i=0;i<9;i++) s.addRevision({artifactId:s.pdfFile.artifactId,target:i<3?'planA':i<6?'planB':'cover',paragraphIndex:i%3,issue:'메모 '+i},'draft');
        s.addRevision({artifactId:s.pdfFile.artifactId,target:'cover',paragraphIndex:2,issue:'중복 위치'},'draft');
        s.addRevision({artifactId:'OLD',target:'cover',paragraphIndex:2,issue:'이전 판'},'draft');
    });
    const review = page.locator('#consultingReportPageReview');
    await page.getByRole('button',{name:'검수 시작',exact:true}).click();
    await review.getByRole('button',{name:/전체 메모/}).click();
    await review.getByRole('button',{name:'수정 요청 새로고침'}).click();
    const list = review.getByRole('list',{name:'보고서 수정 요청 이력'});
    await expect(list.locator('li')).toHaveCount(6);
    await expect(list.locator('li').filter({hasText:'이전 판'}).getByRole('checkbox')).toHaveCount(0);
    const boxes = list.getByRole('checkbox');
    await boxes.nth(0).check();
    await boxes.nth(1).click();
    await expect(boxes.nth(1)).not.toBeChecked();
    await expect(review.getByRole('status').filter({hasText:'같은 문단'})).toBeVisible();
    await review.getByRole('button',{name:'이전 수정 요청 더 보기'}).click();
    await expect(boxes).toHaveCount(10);
    await expect(boxes.nth(0)).toBeChecked();
    for (let i=2;i<=8;i++) await boxes.nth(i).check();
    await boxes.nth(9).click();
    await expect(boxes.nth(9)).not.toBeChecked();
    await expect(review.locator('#consultingReportMemoSelection')).toContainText('8/8건');
    await page.getByRole('button',{name:'검수 종료',exact:true}).click();
    await expect(boxes.first()).toBeDisabled();
    const generate = review.locator('#consultingReportRevisionBatch');
    await expect(generate).toBeDisabled();
    await page.getByRole('button',{name:'검수 시작',exact:true}).click();
    await generate.click();
    await expect(review.locator('#consultingReportMemoSelection')).toContainText('만들고 있습니다');
    const calls=await memoCalls(page,'admin_queue_report_revision_batch');
    expect(calls).toHaveLength(1);
    expect(new Set(calls[0].requestKeys).size).toBe(8);
});

test('쪽별 메모는 수정본이 도착하면 실제 변경된 첫 쪽을 열고 근거와 전후 문장을 비교한다', async ({page},testInfo) => {
    await page.setViewportSize({width:1512,height:827});
    await prepare(page,feedbackOptions);
    const review = page.locator('#consultingReportPageReview');
    const detail = review.locator('#consultingReportRevisionDetail');
    await page.evaluate(() => {
        const s = window.__reportSource, record = s.ws.reportContent.record;
        const note = s.addRevision({artifactId:s.pdfFile.artifactId, paragraphIndex:1, target:'planB', issue:'나군 선택 이유가 분명하지 않습니다.'}, 'partially_addressed');
        const before = record.content.pages[4].paragraphs[1];
        const after = {...before,text:'나군에서 전공을 먼저 비교하고 통학 여건은 추가로 확인합니다.',sourceRefs:['S002']};
        note.resultContentRevision = 2;
        note.outcome = {changedTargets:['planB'],response:{status:'partially_addressed', explanation:'전공 조건을 반영했습니다. 통학 시간은 확인이 필요합니다.'},diff:[{target:'planB',paragraphIndex:1,before,after}]};
        record.content.pages[4].paragraphs[1] = after;
        const held = s.addRevision({artifactId:s.pdfFile.artifactId,paragraphIndex:0,target:'cover'},'unresolved');
        held.outcome = {changedTargets:[],response:{status:'unresolved', explanation:'추가 근거가 필요합니다.'},diff:[]};
        record.revision = 2;
        record.contentDigest = 'sha256:'+'d'.repeat(64);
        Object.assign(s.pdfFile,{artifactId:'ARTIFACT_123e4567-e89b-12d3-a456-426614174002', contentRevision:2,contentDigest:record.contentDigest,pdfSha256:'sha256:'+'e'.repeat(64)});
    });
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    await expect(review.locator('iframe')).toHaveAttribute('title',/^4페이지/);
    await expect(detail).toContainText('일부 반영');
    await expect(detail).toContainText('나군 선택 이유가 분명하지 않습니다.');
    await expect(detail.locator('[data-side="before"]')).toContainText('전공을 우선해');
    await expect(detail.locator('[data-side="after"]')).toContainText('통학 여건');
    await expect(detail.locator('[data-side="after"]')).toContainText('기초조사서');
    await expect(detail.getByLabel('수정 요청 처리 사유')).toBeDisabled();
    for (const width of [1512,768,390,320]) {
        await page.setViewportSize({width,height:844});
        await detail.evaluate(element=>element.scrollIntoView({block:'start'}));
        expect(await review.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({path:testInfo.outputPath('comparison-'+width+'.png'),scale:'css'});
    }
    await detail.getByRole('button',{name:'목록으로'}).click();
    await review.getByRole('listitem').filter({hasText:'보류'}).getByRole('button',{name:'수정 전후 비교'}).click();
    await expect(detail).toContainText('본문 변경 없이');
    await expect(detail.locator('[data-side]')).toHaveCount(0);
    expect(await memoCalls(page,'admin_approve_report_pdf')).toHaveLength(0);
    expect(await memoCalls(page,'admin_publish_report_pdf')).toHaveLength(0);
});

test('쪽별 메모는 같은 본문이라도 파일이 교체되면 입력을 보존하고 이전 판 저장을 막는다',async ({page})=>{
    await prepare(page,feedbackOptions);
    const review = page.locator('#consultingReportPageReview');
    await page.getByRole('button',{name:'검수 시작',exact:true}).click();
    await review.getByRole('button',{name:/권고 근거 수정 요청/}).click();
    await review.getByLabel('발견한 문제').fill('지우지 않을 메모');
    await page.evaluate(()=>Object.assign(window.__reportSource.pdfFile,{artifactId:'ARTIFACT_123e4567-e89b-12d3-a456-426614174002',pdfSha256:'sha256:'+'b'.repeat(64)}));
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    await expect(review.locator('#consultingReportRevisionBase')).toContainText('검수판이 바뀌어');
    await expect(review.getByLabel('발견한 문제')).toHaveValue('지우지 않을 메모');
    await expect(review.getByRole('button',{name:'수정 메모 저장'})).toBeDisabled();
    expect(await memoCalls(page,'admin_request_report_revision')).toHaveLength(0);
});

test('쪽별 메모는 출력 실패 초안에서만 저장하고 재계산·서식 요청은 묶음에 넣지 않는다', async ({page}) => {
    await prepare(page, {...feedbackOptions,pdfStatus:'failed'});
    const review = page.locator('#consultingReportPageReview');
    await page.evaluate(()=>{
        const s = window.__reportSource;
        s.pdf.draftRequestId = s.pdfFile.requestId;
        s.pdf.lastArtifact = {...s.pdfFile,current:false};
    });
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    await expect(review.locator('iframe')).toBeHidden();
    await expect(review.getByText(/출력에 실패한 최신 본문/)).toBeVisible();
    await page.getByRole('button',{name:'검수 시작',exact:true}).click();
    for (const [category, label] of [['score_or_cutoff','재계산 필요'],['layout','서식·배치 별도 검토'],['wording','저장한 메모']]) {
        await review.getByRole('button',{name:'이 페이지',exact:true}).click();
        await review.getByRole('button',{name:'권고 근거 수정 요청',exact:true}).click();
        const editor = review.locator('#consultingReportRevisionComposer');
        await editor.getByLabel('발견한 문제').fill('서식 및 텍스트를 확인해주세요.');
        await editor.getByLabel('원하는 수정 방향').fill('핵심 내용을 먼저 설명해주세요.');
        await openNativeDisclosure(editor.locator('#consultingReportMemoOptions'));
        await editor.getByLabel('수정 종류').selectOption(category);
        await editor.getByRole('button',{name:'수정 메모 저장'}).click();
        await expect(review.getByRole('listitem').first()).toContainText(label);
    }
    await expect(review.getByRole('checkbox',{name:'새 PDF에 반영'})).toHaveCount(1);
    await review.locator('#consultingReportRevisionBatch').click();
    const batches = await memoCalls(page,'admin_queue_report_revision_batch');
    expect(batches).toHaveLength(1);
    expect(batches[0]).toMatchObject({artifactId:null,draftRequestId:expect.stringMatching(/^REPORT_RENDER_/)});
    expect(batches[0].requestKeys).toHaveLength(1);
});

test('공통 PDF 파일 카드와 원본 열기 안내는 검수판·승인본·학생 전송본을 구분한다', async ({page}) => {
    await prepare(page, sharedLayout);
    await page.evaluate(() => { window.open = () => ({ opener:window, location:{replace:()=>{}}, close:()=>{} }); });
    const card = page.locator('#consultingReportPdfCurrent'), status = page.locator('#consultingReportPdfStatus');
    for (const [label, message] of [['현재 검수판','현재 검수판 PDF'],['현재 승인본','현재 승인본 PDF'],['학생 전송본','학생에게 전송한 PDF']]) {
        if (label !== '현재 검수판') {
            await page.evaluate(published => {
                const s = window.__reportSource;
                s.pdfApprovedRoles = ['CEO','CTO','CMO'];
                s.pdfPublished = published;
                s.syncPdfApproval();
            }, label === '학생 전송본');
            await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
        }
        await expect(card).toContainText(label);
        await card.getByRole('button',{name:'PDF 미리보기',exact:true}).click();
        await expect(status).toContainText(message);
    }
});

test('검수판 최초 생성은 선택한 플랜 C와 함께 한 번만 요청하고 생성 중 재요청을 막는다',async ({page},testInfo)=>{
    await page.setViewportSize({width:390,height:844});
    await prepare(page,{...sharedLayout,generationMode:'initial'});
    await page.locator('#consultingReportGenerateFromPortfolio').click();
    const panel=page.locator('[data-report-stage="preview"]');
    const create=panel.getByRole('button',{name:'첫 검수용 PDF 만들기',exact:true});
    await expect(panel.locator('#consultingReportRevisionPanel')).toBeHidden();
    await expect(panel.locator('#consultingReportReviewControls')).toBeHidden();
    await expect(panel.locator('#consultingReportContentStatus')).toBeEmpty();
    await expect(page.locator('#consultingReportNextAction')).toBeHidden();
    await panel.getByRole('checkbox',{name:/합성 대학교/}).check();
    await expect(create).toBeEnabled();
    expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await panel.evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.screenshot({path:testInfo.outputPath('first-pdf-390.png'),scale:'css'});
    await page.evaluate(()=>{window.__reportSource.deferContent=true;});
    await create.click();
    await expect.poll(async()=> (await memoCalls(page,'admin_queue_report_content')).length).toBe(1);
    await expect(create).toBeDisabled();
    await page.evaluate(()=>window.__reportSource.resolveContent());
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    await expect(page.locator('#consultingReportGenerateContent')).toBeHidden();
    await openReportStage(page,'portfolio');
    await expect(page.locator('#consultingReportGenerateFromPortfolio')).toBeHidden();
    expect(await memoCalls(page,'admin_queue_report_content')).toEqual([expect.objectContaining({planC:['TEST_PLAN_C'],retry:false,reviewSession:expect.any(String)})]);
    expect(await memoCalls(page,'admin_queue_report_revision_batch')).toHaveLength(0);
});

test('검수판 최초 생성 버튼은 완료 후 사라지고 플랜 C 변경 확인을 거쳐야 새 본문을 만든다',async ({page},testInfo)=>{
    await page.setViewportSize({width:320,height:800});
    await prepare(page,{...sharedLayout,generationMode:'existing'});
    await openReportStage(page,'portfolio');
    await page.getByRole('button',{name:'플랜 C 변경',exact:true}).click();
    const panel=page.locator('[data-report-stage="preview"]');
    const create=page.locator('#consultingReportGenerateContent');
    await expect(create).toBeHidden();
    await panel.getByRole('checkbox',{name:/합성 대학교/}).uncheck();
    await expect(create).toHaveText('변경한 기준으로 새로 만들기');
    await expect(panel.locator('#consultingReportGenerationHint')).toContainText('다시 승인');
    expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await panel.evaluate(el=>el.scrollIntoView({block:'center'}));
    await page.screenshot({path:testInfo.outputPath('plan-change-320.png'),scale:'css'});
    page.once('dialog',d=>d.dismiss()); await create.click();
    expect(await memoCalls(page,'admin_change_report_review_lock')).toHaveLength(0);
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
    page.once('dialog',d=>d.accept()); await create.click();
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    expect(await memoCalls(page,'admin_queue_report_content')).toEqual([expect.objectContaining({planC:[],retry:false})]);
});

test('검수판 작성 자료 변경 시 바뀐 기준과 재승인을 안내하고 자동 생성하지 않는다',async ({page})=>{
    await prepare(page,{...sharedLayout,generationMode:'replacement'});
    const notice=page.locator('#consultingReportGenerationHint');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('작성 자료 · 성적·지원 플랜');
    await expect(page.getByRole('button',{name:'변경한 기준으로 새로 만들기',exact:true})).toBeEnabled();
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
});

test('검수판 출력 재시도는 기존 본문으로 PDF만 요청하고 최초 생성과 수정 요청을 보내지 않는다',async ({page})=>{
    await prepare(page,{...sharedLayout,pdfStatus:'failed'});
    await page.evaluate(()=>{
        const s=window.__reportSource;
        s.pdf.canQueue=true;
        s.pdf.job.lastErrorCode='PDF_RENDER_TIMEOUT';
        s.ws.reportContent.canGenerateReview=false;
    });
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    await page.getByRole('button',{name:'검수 시작',exact:true}).click();
    await page.getByRole('button',{name:'기존 본문으로 PDF 출력 재시도',exact:true}).click();
    await expect(page.locator('#consultingReportPdfStatus')).toContainText('기다리고 있습니다');
    expect(await memoCalls(page,'admin_queue_report_pdf')).toEqual([expect.objectContaining({confirmed:true,reviewSession:expect.any(String)})]);
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
    expect(await memoCalls(page,'admin_queue_report_revision_batch')).toHaveLength(0);
});

test('검수용 본문 실패 원인을 표시하고 다른 탭의 검수가 끝난 뒤 다시 생성한다', async ({ page }) => {
    await prepare(page, { facts:true, withFactsResult:true, withContent:true, contentStatus:'completed', withPdf:true, pdfStatus:'failed', sharedReview:true });
    const pdfStatus = page.locator('#consultingReportPdfStatus');
    await expect(pdfStatus).toContainText('4페이지의 내용이 서식 범위를 넘었습니다.');

    await page.evaluate(() => {
        const state = window.__reportSource;
        state.reviewLockedElsewhere = true;
        Object.assign(state.ws.reportContent, { status:'failed', record:null, reviewLock:{ owner:'다른 합성 관리자', expiresAt:new Date(Date.now() + 600000).toISOString() },
            job:{ jobId:'REPORT_CONTENT_SYNTHETIC', status:'failed', attempts:1, lastErrorCode:'AI_CONTENT_UNSUPPORTED_CLAIM' } });
        state.pdf.job = null;
    });
    await page.getByRole('button', { name:'PDF 상태 확인', exact:true }).click();
    await expect(pdfStatus).toContainText('본문 생성에 실패했습니다. 수치·표현 검사를 통과하지 못했습니다.');
    await expect(pdfStatus).toContainText('AI_CONTENT_UNSUPPORTED_CLAIM');

    const generate = page.getByRole('button', { name:'본문 생성 재시도', exact:true });
    const contentStatus = page.locator('#consultingReportContentStatus');
    await generate.click();
    await expect(contentStatus).toContainText('다른 관리자나 다른 탭에서 검수 중입니다.');
    await expect(page.locator('#consultingReportContentPanel')).toHaveAttribute('aria-busy','false');
    const requests = () => page.evaluate(() => window.__reportSource.calls.filter(call => call.type === 'admin_queue_report_content'));
    expect(await requests()).toHaveLength(0);

    await page.evaluate(() => { window.__reportSource.reviewLockedElsewhere = false; });
    await generate.click();
    await expect(contentStatus).toContainText('생성 대기 중입니다.');
    const queued = await requests();
    expect(queued).toHaveLength(1);
    expect(queued[0].data).toMatchObject({ retry:true, reviewSession:expect.any(String) });
});

test('다른 관리자가 새 PDF를 만드는 동안 기존 판을 읽고 완료되면 새 본문과 잠금 상태를 함께 확인한다', async ({ page }) => {
    await page.clock.install();
    await prepare(page, { facts:true, withFactsResult:true, withContent:true, contentStatus:'completed', withRevisions:true, withPdf:true, pdfStatus:'ready', pdfApproval:true, pdfApprovedRoles:['CEO'], sharedReview:true });
    const review = page.getByRole('region', { name:'보고서 페이지 검수' });
    const frame = review.locator('iframe');
    const status = review.getByRole('status').first();
    await expect(frame).toHaveAttribute('title', '1페이지 · 전략 요약');
    const firstFile = await frame.getAttribute('src');
    await expect(status).toContainText('현재 검수판 · 본문 1');

    await page.evaluate(() => {
        const state = window.__reportSource;
        state.ws.reportContent.reviewLock = { owner:'다른 합성 관리자', expiresAt:new Date(Date.now() + 600000).toISOString() };
        state.pdf.lastArtifact = { ...state.pdfFile, current:false };
        state.pdf.current = null;
        state.pdf.status = state.pdf.job.status = 'processing';
        state.pdf.approval = { ...state.pdf.approval, status:'blocked', target:null, canApprove:false, count:0 };
    });
    await page.clock.runFor(21000);
    await expect(frame).toHaveAttribute('src', firstFile);
    await expect(status).toContainText('이전 생성본 · 본문 1');
    await expect(page.locator('#consultingReportReviewHolder')).toContainText('다른 합성 관리자님이 검수 중');

    await page.evaluate(() => {
        const state = window.__reportSource, record = state.ws.reportContent.record;
        record.revision = 2;
        record.contentDigest = 'sha256:' + 'd'.repeat(64);
        record.content.pages[3].paragraphs[1].text = '새 판에 반영한 나군 지원 근거입니다.';
        Object.assign(state.pdfFile, { contentRevision:2, contentDigest:record.contentDigest, artifactId:'ARTIFACT_123e4567-e89b-12d3-a456-426614174002', pdfSha256:'sha256:' + 'b'.repeat(64) });
        state.pdf.current = state.pdfFile;
        state.pdf.status = state.pdf.job.status = 'ready';
        state.pdfApprovedRoles = [];
        state.pdfApprovalTarget = 'sha256:' + '9'.repeat(64);
        state.syncPdfApproval();
    });
    await page.clock.runFor(11000);
    await expect(status).toContainText('현재 검수판 · 본문 2');
    await expect(frame).not.toHaveAttribute('src', firstFile);
    await review.getByRole('combobox', { name:'페이지' }).selectOption('4');
    await expect(review.getByText('새 판에 반영한 나군 지원 근거입니다.')).toBeVisible();
    await expect(review.getByRole('button', { name:/^A안 나군 .*수정 요청$/ })).toBeDisabled();
    await expect(page.locator('#consultingReportPdfApprovalMeta')).toContainText('0/3 승인');

    const getContentCallCount = () => page.evaluate(() => window.__reportSource.calls.filter(call => call.type === 'admin_get_report_content').length);
    const beforeFailure = await getContentCallCount();
    await page.evaluate(() => { window.__reportSource.failContentGet = true; });
    await page.clock.fastForward(21000);
    await expect(page.locator('#consultingReportContentStatus')).toContainText('확인할 수 없습니다');
    expect(await getContentCallCount()).toBe(beforeFailure + 1);

    await page.clock.fastForward(60000);
    expect(await getContentCallCount()).toBe(beforeFailure + 1);

    await page.evaluate(() => { window.__reportSource.failContentGet = false; });
    await page.getByRole('button', { name: 'PDF 상태 확인', exact: true }).click();
    await expect(page.locator('#consultingReportContentStatus')).toContainText('본문 2');
    expect(await getContentCallCount()).toBe(beforeFailure + 2);

    await page.clock.fastForward(21000);
    await expect.poll(getContentCallCount).toBe(beforeFailure + 3);
});

test('페이지 넘침은 해당 페이지와 수정 방향을 안내하고 무한 제작을 막는다', async ({ page }) => {
    await prepare(page, { ...pdfOptions, pdfStatus: 'failed' });
    await expect(page.locator('#consultingReportPdfStatus')).toContainText('4페이지'); await expect(page.locator('#consultingReportPdfStatus')).toContainText('승인을 다시');
    await expect(page.locator('#consultingReportPdfQueue')).toBeHidden();
});
test('이전 생성본은 최신 승인본으로 표시하지 않고 읽기 전용 관리자는 제작할 수 없다', async ({ page }) => {
    await prepare(page, { ...pdfOptions, pdfStatus: 'historical', readOnly: true });
    await expect(page.locator('#consultingReportPdfCurrent')).toContainText('이전 생성본'); await expect(page.locator('#consultingReportPdfCurrent')).not.toContainText('현재 승인본');
    await expect(page.locator('#consultingReportPdfQueue')).toBeHidden();
});
test('조회 실패나 학생 전환 이후의 늦은 응답으로 파일 열기가 다시 활성화되지 않는다', async ({ page }) => {
    await prepare(page, { ...pdfOptions, pdfStatus: 'ready' });
    await page.evaluate(() => { window.__reportSource.failPdf = true; }); await page.locator('#consultingReportPdfRefresh').click();
    await expect(page.locator('#consultingReportPdfCurrent').getByRole('button', { name: 'PDF 미리보기' })).toBeDisabled();
    await page.evaluate(() => { window.__reportSource.failPdf = false; window.__reportSource.deferPdf = true; window.refreshConsultingReportPdf(); });
    await page.evaluate(() => { window.resetConsultingReportSource(); window.__reportSource.resolvePdf(); });
    await expect(page.locator('#consultingReportPdfPanel')).toBeHidden();
});
test('PDF 파일 확인은 작은 화면에서도 넘치지 않고 외부 파일 주소는 거절한다', async ({ page }, testInfo) => {
    await prepare(page, { ...pdfOptions, pdfStatus: 'ready' });
    for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.locator('#consultingReportPdfPanel').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await page.locator('#consultingReportPdfPanel').screenshot({ path: testInfo.outputPath(`pdf-${width}.png`) });
    }
    await page.evaluate(() => { window.__reportSource.badPdfUrl = 'https://example.invalid/stolen.pdf'; window.open = () => ({ opener: null, close() {}, location: { replace() { throw new Error('Unsafe navigation'); } } }); });
    await page.locator('#consultingReportPdfCurrent').getByRole('button', { name: 'PDF 미리보기' }).click();
    await expect(page.locator('#consultingReportPdfStatus')).toContainText('주소를 확인하지 못했습니다');
});

test('PDF를 직접 확인한 본인만 승인하고 같은 파일의 세 번째 승인 후 명시적으로 학생 전송한다', async ({ page }, testInfo) => {
    await page.addInitScript(() => { window.open = () => ({ opener: null, location: { replace() {} }, close() {} }); });
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, contentStatus: 'completed', withRevisions: true, withApprovals: true, withPdf: true, pdfStatus: 'ready', pdfApproval: true, pdfApprovedRoles: ['CEO', 'CTO'] });
    const approve = page.locator('#consultingReportPdfApprove'), publish = page.locator('#consultingReportPdfPublish'), confirmed = page.locator('#consultingReportPdfConfirmed');
    await expect(approve).toBeDisabled(); await expect(publish).toBeDisabled(); await expect(confirmed).toBeDisabled();
    await page.locator('#consultingReportPdfCurrent').getByRole('button', { name: 'PDF 미리보기', exact: true }).click(); await confirmed.check(); await approve.click();
    await expect(page.locator('#consultingReportPdfApprovalMeta')).toContainText('3/3 승인'); await expect(publish).toBeEnabled();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_publish_report_pdf'))).toHaveLength(0);
    const vote = await page.evaluate(() => window.__reportSource.calls.find(c => c.type === 'admin_approve_report_pdf'));
    expect(Object.keys(vote.data).sort()).toEqual(['caseId', 'confirmed', 'targetId']);
    page.once('dialog', dialog => dialog.accept()); await publish.click(); await expect(publish).toBeDisabled();
    await expect(page.locator('#consultingReportPdfApprovalStatus')).toContainText('학생 페이지에 공개');
    await expect(page.locator('#consultingReportPdfDelivery')).toContainText('카카오톡'); await expect(page.locator('#consultingReportPdfDelivery')).toContainText('중복 방지를 위해 자동 재발송 중지');
    for (const width of [320, 1280]) { await page.setViewportSize({ width, height: 1000 }); expect(await page.locator('#consultingReportPdfApproval').evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true); await page.locator('#consultingReportPdfApproval').screenshot({ path: testInfo.outputPath(`pdf-final-approval-${width}.png`) }); }
});
test('PDF 승인 철회는 새 승인 세대를 만들며 파일 교체·저장 전 수정·읽기 전용은 전송을 잠근다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, contentStatus: 'completed', withRevisions: true, withApprovals: true, withPdf: true, pdfStatus: 'ready', pdfApproval: true, pdfApprovedRoles: ['CEO', 'CTO', 'CMO'] });
    await expect(page.locator('#consultingReportPdfPublish')).toBeEnabled();
    await page.locator('#consultingReportPdfWithdrawReason').fill('최종 PDF의 주의 문구를 다시 확인합니다.'); page.once('dialog', dialog => dialog.accept()); await page.locator('#consultingReportPdfWithdraw').click();
    await expect(page.locator('#consultingReportPdfApprovalMeta')).toContainText('0/3 승인'); await expect(page.locator('#consultingReportPdfPublish')).toBeDisabled(); await expect(page.locator('#consultingReportPdfConfirmed')).toBeDisabled();
    await page.evaluate(() => { const s = window.__reportSource; s.pdfApprovedRoles = ['CEO', 'CTO', 'CMO']; s.syncPdfApproval(); }); await page.locator('#consultingReportPdfRefresh').click();
    await expect(page.locator('#consultingReportPdfPublish')).toBeEnabled();
    await fillReportConclusion(page, '새 상담 내용은 저장한 뒤 재검수합니다.');
    await openReportStage(page, 'review');
    await expect(page.locator('#consultingReportPdfPublish')).toBeDisabled();
});
test('PDF 전송 실패와 로그아웃 뒤 늦은 응답은 자동 재전송이나 학생 상세 복원으로 이어지지 않는다', async ({ page }) => {
    await page.clock.install();
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, contentStatus: 'completed', withRevisions: true, withApprovals: true, withPdf: true, pdfStatus: 'ready', pdfApproval: true, pdfApprovedRoles: ['CEO', 'CTO', 'CMO'] });
    await page.evaluate(() => { window.__reportSource.failPdfMutation = true; }); page.once('dialog', dialog => dialog.accept()); await page.locator('#consultingReportPdfPublish').click();
    await expect(page.locator('#consultingReportPdfApprovalStatus')).toContainText('PDF 상태 확인'); await page.clock.fastForward('00:01:00');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_publish_report_pdf'))).toHaveLength(1);
    await page.evaluate(() => { window.__reportSource.failPdfMutation = false; window.__reportSource.deferPdfMutation = true; }); await page.locator('#consultingReportPdfRefresh').click();
    page.once('dialog', dialog => dialog.accept()); await page.locator('#consultingReportPdfPublish').click(); await page.evaluate(() => { window.dispatchEvent(new Event('studycrack:session-ended')); window.__reportSource.resolvePdfMutation(); });
    await expect(page.locator('#consultingReportPdfPanel')).toBeHidden();
});
test('읽기 전용 계정은 PDF와 세 역할 승인 상태만 조회하며 전송하지 못한다', async ({ page }) => {
    await prepare(page, { readOnly: true, facts: true, withFactsResult: true, withContent: true, contentStatus: 'completed', withRevisions: true, withApprovals: true, withPdf: true, pdfStatus: 'ready', pdfApproval: true, pdfApprovedRoles: ['CEO', 'CTO', 'CMO'], pdfOwnRole: null });
    await expect(page.locator('#consultingReportPdfApprovalMeta')).toContainText('조회 전용'); await expect(page.locator('#consultingReportPdfPublish')).toBeDisabled(); await expect(page.locator('#consultingReportPdfApprove')).toBeHidden();
});

test('2인 승인 후 공개된 PDF는 초안이 만료돼도 열람할 수 있고 생략된 알림과 정정 양식을 구분한다', async ({page}, testInfo) => {
    await prepare(page, {...sharedLayout, pdfCorrection:true, pdfOwnRole:'CTO', pdfApprovedRoles:['CEO','CTO'], pairRoles:['CEO','CTO']});
    await page.evaluate(() => {
        const state = window.__reportSource;
        Object.assign(state.ws.reportContent,{status:'stale',record:null,canGenerateReview:false});
        state.pdf.status = 'stale';
        Object.assign(state.pdf.approval,{
            published:{artifactId:state.pdfFile.artifactId, version:1},
            pairConsent:null,
            notifications:['inapp','kakao','email'].map(channel=>({channel,status:'skipped'}))
        });
    });
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    const pdf = page.locator('#consultingReportPdfPanel');
    await expect(pdf.locator('#consultingReportPdfStatus')).toContainText('학생 공개본 1판');
    await expect(page.locator('#consultingReportApprovalCount')).toHaveText('2인 승인 · 학생 공개 완료');
    await expect(page.locator('#consultingReportReviewStart')).toBeHidden();
    await expect(page.locator('#consultingReportReviewBar').getByRole('button',{name:'PDF 상태 확인',exact:true})).toBeEnabled();
    await expect(page.locator('#consultingReportContentStatus')).not.toContainText('현재 자료와 다른 기준');
    await expect(pdf.locator('#consultingReportPageStatus')).toHaveText('학생 공개본 · 1/6페이지');
    await expect(pdf.locator('#consultingReportPageSelect option:checked')).toHaveText('1. 학생 공개본');
    await pdf.locator('#consultingReportPageNext').click();
    await expect(pdf.locator('#consultingReportPageStatus')).toHaveText('학생 공개본 · 2/6페이지');
    await expect(pdf.locator('#consultingReportPageItems')).toContainText('학생이 보는 PDF');
    await expect(pdf.locator('#consultingReportPdfApprovalRoles')).not.toContainText('검수 대기');
    await expect(pdf.locator('#consultingReportPdfApprovalMeta')).toContainText('2인 승인 완료');
    await expect(pdf.locator('#consultingReportPdfApprovalStatus')).toContainText('알림 3건은 발송되지 않았습니다');
    await expect(pdf.locator('#consultingReportPdfApprovalStatus')).toContainText('자동으로 다시 보내지 않습니다');
    await expect(pdf.locator('#consultingReportPdfDelivery li').filter({hasText:'미발송'})).toHaveCount(3);
    await expect(pdf.locator('#consultingReportPdfPublish')).toBeHidden();
    const form = pdf.locator('#consultingReportCorrectionPanel');
    const reason = form.getByRole('textbox',{name:/정정 사유/});
    const category = form.getByRole('combobox',{name:'정정 종류'});
    const start = form.getByRole('button',{name:'정정 작업 시작'});
    await expect(start).toBeDisabled();
    await category.selectOption('layout');
    await reason.fill('지원 학과 이름의 줄바꿈 위치를 바로잡습니다.');
    await expect(start).toBeEnabled();
    for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:960});
        await expect(form).toBeVisible();
        const box=await form.boundingBox(), input=await reason.boundingBox(), select=await category.boundingBox(), button=await start.boundingBox();
        expect(input.width).toBeGreaterThan(box.width * 0.55);
        expect(input.height).toBeGreaterThanOrEqual(100);
        expect(select.height).toBeGreaterThanOrEqual(44);
        expect(button.y).toBeGreaterThanOrEqual(input.y+input.height);
        if(width<400) expect(input.y).toBeGreaterThan(select.y+select.height);
        expect(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
        const delivery = pdf.locator('#consultingReportPdfApproval');
        for (const [panel, name] of [[form, 'correction'], [delivery, 'delivery']]) {
            await panel.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
            await panel.screenshot({path:testInfo.outputPath(`published-${name}-${width}.png`),scale:'css'});
        }
    }
    expect(await memoCalls(page,'admin_start_report_pdf_correction')).toHaveLength(0);
    expect(await memoCalls(page,'admin_publish_report_pdf')).toHaveLength(0);
});

test('공개 후 정정은 사유·기준 버전만 보내고 원본 보존과 새 승인 순서를 안내한다', async ({ page }, testInfo) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, contentStatus: 'completed', withRevisions: true, withApprovals: true, withPdf: true, pdfStatus: 'ready', pdfApproval: true, pdfApprovedRoles: ['CEO', 'CTO', 'CMO'], pdfCorrection: true });
    const start = page.locator('#consultingReportCorrectionStart'); await expect(start).toBeDisabled();
    await page.locator('#consultingReportCorrectionInput').fill('상담에서 확인한 전공 우선순위의 설명을 바로잡습니다.'); await expect(start).toBeEnabled(); page.once('dialog', dialog => dialog.accept()); await start.click();
    await expect(page.locator('#consultingReportCorrectionMeta')).toContainText('정정 작업 중'); await expect(page.locator('#consultingReportCorrectionReason')).toContainText('전공 우선순위'); await expect(page.locator('#consultingReportCorrectionGuide')).toContainText('본문 3인 승인'); await expect(page.locator('#consultingReportCorrectionGuide')).toContainText('2인 발송'); await expect(page.locator('#consultingReportPdfPublish')).toBeDisabled();
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_start_report_pdf_correction')); expect(calls).toHaveLength(1); expect(calls[0].data.baseReportVersion).toBe(1); expect(calls[0].data.reason).toContain('설명을 바로잡습니다'); expect(Object.keys(calls[0].data).sort()).toEqual(['baseReportVersion','caseId','category','confirmed','expectedCaseRevision','idempotencyKey','reason']);
    for (const width of [320,1280]) { await page.setViewportSize({ width, height: 1000 }); expect(await page.locator('#consultingReportCorrectionPanel').evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true); await page.locator('#consultingReportCorrectionPanel').screenshot({ path: testInfo.outputPath(`report-correction-admin-${width}.png`) }); }
});
test('정정 시작 응답 유실은 입력과 요청 키를 유지하고 자동으로 다시 전송하지 않는다', async ({ page }) => {
    await page.clock.install(); await prepare(page, { facts: true, withFactsResult: true, withContent: true, contentStatus: 'completed', withRevisions: true, withApprovals: true, withPdf: true, pdfStatus: 'ready', pdfApproval: true, pdfApprovedRoles: ['CEO','CTO','CMO'], pdfCorrection: true });
    await page.locator('#consultingReportCorrectionInput').fill('오류가 확인된 지원 우선순위의 설명을 바로잡습니다.'); await page.evaluate(() => { window.__reportSource.failCorrectionStart = true; }); page.once('dialog', dialog => dialog.accept()); await page.locator('#consultingReportCorrectionStart').click(); await expect(page.locator('#consultingReportCorrectionStatus')).toContainText('정정 시작 응답'); await page.clock.fastForward('00:01:00'); expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_start_report_pdf_correction').length)).toBe(1);
    await page.evaluate(() => { window.__reportSource.failCorrectionStart = false; }); page.once('dialog', dialog => dialog.accept()); await page.locator('#consultingReportCorrectionStart').click(); const calls=await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_start_report_pdf_correction')); expect(calls).toHaveLength(2); expect(calls[1].data).toEqual(calls[0].data);
});

test('정식 보고서도 현행식·기존자료·70% 단독의 기준과 범위를 보존하고 가짜 확률을 거절한다', async ({ page }, testInfo) => {
    await prepare(page, { facts: true, withFactsResult: true });
    await page.evaluate(() => {
        const ws=window.__reportSource.ws.reportFacts;
        ws.record.result.facts.forEach((fact,i)=>{
            const id='U_'+String(i+1).padStart(16,'0'),one=i===2,prior=i===1;
            fact.admissionUnitId='UNIT_REF_'+id.toUpperCase();fact.convertedScore=250;fact.maximumScore=null;fact.sourceMajor=fact.admissionUnitName;fact.trackName='일반전형';fact.probability=null;fact.expectedCutoff=null;
            fact.referenceComparison={contractVersion:'reviewed-admission-reference-v1',recordId:id,bundleDigest:'sha256:'+'e'.repeat(64),status:prior?'prior_data_two_estimates':one?'historical70_only':'current_two_references',
                school:fact.universityName,major:fact.admissionUnitName,convertedScore:250,passReference:one?null:240,registered70Reference:260,referenceIndex:one?null:50,referenceYear:prior?null:one?2026:2025,targetYear:2027,
                probability:null,empiricallyCalibrated:false,personalEligibilityApproved:false,publicationReady:false,
                ...(i===0?{offerEstimate:{policy:'consulting-offer-estimate-1.1.0',scope:'csat_component',low:69,percent:72,high:75}}:{}),
                referenceBounds:prior||one?null:{kind:'cut_assumption_range',pass:{low:239,high:241},registered70:{low:259,high:261}},indexRange:prior||one?null:{kind:'cut_assumption_range',low:49,high:51}};
        });
        for(const plan of [ws.record.result.planA,ws.record.result.planB])plan.slots.forEach((s,i)=>{s.factId=ws.record.result.facts[i].admissionUnitId;});
        ws.record.result.baseline.factIds=ws.record.result.facts.map(f=>f.admissionUnitId);renderConsultingReportFacts(ws);
    });
    const cards=page.locator('#consultingReportFactsResult .consulting-report-fact-card');
    const basis = cards.first().locator('details');
    await openNativeDisclosure(basis);
    await expect(basis).toContainText('올해 환산식 기준'); await expect(basis).toContainText('2025학년도 입결 참고'); await expect(basis).toContainText('239~241');
    await expect(cards.first()).toContainText('합격 가능성'); await expect(cards.first()).toContainText('약 72%'); await expect(basis).toContainText('69~75%');
    await expect(cards.first()).not.toContainText('50 / 100'); await expect(cards.first()).not.toContainText('연결 번호'); await basis.locator('summary').click();
    await expect(cards.nth(1)).toContainText('기존 입결 기준'); await expect(cards.nth(1)).toContainText('참고 지수'); await expect(cards.nth(1)).toContainText('50 / 100');
    await expect(cards.nth(1)).not.toContainText('생성연도'); await expect(cards.nth(1)).not.toContainText('합격 가능성');
    await expect(cards.nth(2)).toContainText('과거 입결'); await expect(cards.nth(2).locator('dl > div').nth(3).locator('dd')).toHaveText('—');
    await expect(cards.nth(2)).not.toContainText('합격 가능성'); await expect(cards.first().locator('svg')).toHaveCount(0);
    for(const width of [375,1440]){await page.setViewportSize({width,height:1000});await cards.first().scrollIntoViewIfNeeded();expect(await cards.first().evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);await page.screenshot({path:testInfo.outputPath(`formal-reviewed-${width}.png`)});}
    await page.evaluate(()=>{const ws=window.__reportSource.ws.reportFacts;ws.record.result.facts[0].referenceComparison.probability=.95;renderConsultingReportFacts(ws);});
    await expect(cards.first()).toContainText('전형과 입결 자료의 일치 여부를 다시 확인해주세요.');await expect(cards.first()).not.toContainText('250');
    await page.evaluate(()=>{const ws=window.__reportSource.ws.reportFacts;const r=ws.record.result.facts[0].referenceComparison;r.probability=null;r.offerEstimate.high=76;renderConsultingReportFacts(ws);});
    await expect(cards.first()).toContainText('전형과 입결 자료의 일치 여부를 다시 확인해주세요.');await expect(cards.first()).not.toContainText('약 72%');
});

test('상담에서 확인한 희망 대학만 예외로 적용하고 새로고침 후 저장된 한도를 표시한다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true });
    const policy = page.locator('#consultingReportUniversityPolicy');
    await expect(page.locator('#consultingReportUniversityRule')).toContainText('최대 1장');
    await openNativeDisclosure(policy);
    await policy.getByRole('combobox', { name: '두 장 허용 대학' }).selectOption('1');
    await policy.getByRole('button', { name: '예외 적용 후 다시 계산', exact: true }).click();
    await expect(page.locator('#consultingReportUniversityRule')).toHaveText('플랜별 합성 대학 최대 2장 · 그 외 대학 1장');
    await expect(page.locator('#consultingReportFactsStatus')).toContainText('계산 결과 2');
    await page.getByRole('button', { name: '작성 자료 새로고침' }).click();
    await expect(page.locator('#consultingWorkspaceReport')).toHaveAttribute('aria-busy', 'false');
    await expect(page.locator('#consultingReportUniversityRule')).toContainText('합성 대학 최대 2장');
    await openNativeDisclosure(policy);
    await expect(policy.getByRole('combobox', { name: '두 장 허용 대학' })).toHaveValue('1');
    await policy.getByRole('combobox', { name: '두 장 허용 대학' }).selectOption('');
    await policy.getByRole('button', { name: '예외 적용 후 다시 계산', exact: true }).click();
    await expect(page.locator('#consultingReportUniversityRule')).toContainText('최대 1장');
    const all = await page.evaluate(() => window.__reportSource.calls.filter(item => item.type === 'admin_calculate_report_facts'));
    expect(all.map(item => item.data.duplicatePreferenceRank)).toEqual([1, null]);
});

test('시간만 끝난 상담과 완료 상태의 기록 불일치를 구분하고 대화로 연결한다', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-12-12T02:00:00Z'));
    await prepare(page, { completion: 'ended' });
    await expect(page.locator('#consultingReportNextTitle')).toHaveText('서면상담 기록을 고정해주세요');
    await expect(page.locator('#consultingReportNextMessage')).toContainText('상담 완료 및 기록 고정');
    await expect(page.getByRole('link', { name: '서면상담 대화 열기', exact: true })).toHaveAttribute('href', '/2027-jungsi-consulting/written-session?caseId=' + caseId);
    await expect(page.locator('#consultingReportDraftStart')).toBeHidden();
    await expect(page.getByLabel('상담 결론', { exact: true })).toBeHidden();
    await expect(page.getByLabel('외부 상담 실제 완료 시각 (한국시간)')).toBeHidden();
    await page.evaluate(() => { window.__reportSource.ws.workflowState = 'WRITTEN_SESSION_COMPLETED'; });
    await page.getByRole('button', { name: '작성 자료 새로고침' }).click();
    await expect(page.locator('#consultingReportNextTitle')).toHaveText('서면상담 완료 기록 확인');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save|freeze|calculate/.test(call.type)))).toHaveLength(0);
});

test('같은 보고서 화면에서 성적표를 열어 공식 성적을 저장하고 다음 작업을 확인한다', async ({ page }) => {
    await prepare(page, { scoreReview: true });
    await expect(page.locator('#consultingStudentProfile')).toContainText('학생 입력');
    await expect(page.locator('#consultingReportNextTitle')).toHaveText('공식 성적을 확인해주세요');
    await page.getByRole('button', { name: '이 화면에서 성적 검수', exact: true }).click();
    await expect(page.locator('#consultingWorkspaceMaterials')).toBeHidden();
    const save = page.locator('#consultingReportScoreReviewHost').getByRole('button', { name: '공식 성적 확인·저장', exact: true });
    await expect(save).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await save.click();
    await expect(page.locator('#consultingReportScoreMeta')).toContainText('성적표 확인 완료');
    await expect(page.locator('#consultingStudentProfile')).toContainText('성적표 검수');
    await expect(page.locator('#consultingStudentProfile')).toContainText('126 / 91 / 2');
    await expect(page.locator('#consultingReportScoreTable')).toContainText('표준점수 126');
    await expect(page.locator('#consultingReportNextAction')).toHaveText('이 자료로 지원 플랜 계산');
});

test('이전 정리에서 현재 정리로 돌아가 빠진 필수 조건을 보완할 수 있다', async ({ page }) => {
    await prepare(page, { scoreReview: true });
    await page.evaluate(() => {
        const { ws } = window.__reportSource;
        ws.summary.content.requiredConditions = '';
        ws.readiness.items.push({ key: 'summary', ready: false });
    });
    await openReportDetails(page, 'consultingReportSourceDetails');
    await page.locator('#consultingReportSummaryVersion').selectOption('1');
    await expect(page.locator('#consultingReportSaveSummary')).toBeDisabled();
    await page.getByRole('button', { name: '현재 상담 정리로 돌아가기' }).click();
    await expect(page.locator('#consultingReportSummaryVersion')).toHaveValue('');
    await expect(page.locator('#consultingReportNextMessage')).toContainText('필수 조건 없음');
    await page.getByRole('button', { name: '상담 정리 보완' }).click();
    await page.getByRole('button', { name: '필수 조건 없음', exact: true }).click();
    await expect(page.getByLabel('반드시 지킬 조건')).toHaveValue('없음');
    await expect(page.locator('#consultingReportDirty')).toContainText('저장하지 않은');
    await expect(page.getByRole('button', { name: '보고서 생성', exact: true })).toBeHidden();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save|freeze|calculate/.test(call.type)))).toHaveLength(0);
});

test('완료된 상담의 기존 초안을 먼저 열람하고 새 생성이나 저장은 하지 않는다', async ({ page }) => {
    await prepare(page, { draft: true, existingDraft: true });
    await expect(page.locator('#consultingReportSessionMeta')).toHaveText('사이트 서면상담 완료');
    await expect(page.locator('#consultingReportDraftPreview')).toBeVisible();
    await expect(page.locator('#consultingReportDraftStart')).toBeHidden();
    await expect(page.getByLabel('상담 결론', { exact: true })).toBeHidden();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save|freeze|calculate/.test(call.type)))).toHaveLength(0);
});

test('성적 검수로 작성 자료를 다시 읽기 전에 초안 수정 내용이 사라지는 것을 경고한다', async ({ page }) => {
    await prepare(page, { draft: true, existingDraft: true, scoreReview: true });
    await expect(page.locator('#consultingReportDraftSave')).toBeVisible();
    await fillReportConclusion(page, '상담사의 새 결론');
    await openReportStage(page, 'scores');
    await page.getByRole('button', { name: '성적표 대조·정정', exact: true }).click();
    let message;
    page.once('dialog', async dialog => { message = dialog.message(); await dialog.dismiss(); });
    await page.locator('#consultingReportScoreReviewHost').getByRole('button', { name: '공식 성적 확인·저장', exact: true }).click();
    expect(message).toContain('상담 정리를 먼저 저장');
    await openReportStage(page, 'strategy');
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('상담사의 새 결론');
});

test('기존 자동 정리를 편집기를 열지 않고 확인 저장하고 저장본을 우선한다', async ({ page }) => {
    await prepare(page, { draft: true, existingDraft: true });
    await expect(page.locator('#consultingReportDraftSave')).toBeEnabled();
    await expect(page.locator('#consultingReportSummaryEditor')).not.toHaveAttribute('open');
    await page.getByRole('button', { name: '검토한 상담 정리 저장' }).click();
    await expect(page.locator('#consultingReportSourceStatus')).toContainText('상담 정리를 저장했습니다.');
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(call => /draft|save|queue|freeze/.test(call.type)));
    expect(calls.map(call => call.type)).toEqual(['admin_get_report_consultation_draft', 'admin_save_report_consultation_summary']);
    expect(calls[1].data.summary).toMatchObject({ conclusion: '통학을 우선합니다.', requiredConditions: '통학 90분 이내',
        unresolved: { status: 'open', detail: '기숙사 이용을 확인했나요?' }, internalMemo: '' });
    await expect(page.locator('#consultingReportAdvisorDirection')).toContainText('통학을 우선합니다.');
});

test('자동 정리에서 미확인 조건만 확인하고 나머지 답변을 유지한다', async ({ page }) => {
    await prepare(page, { draft: true, noConditions: true });
    await expect(page.locator('#consultingReportDraftSave')).toBeHidden();
    await page.getByRole('button', { name: '빠진 항목 확인' }).click();
    await expect(page.getByLabel('반드시 지킬 조건')).toBeFocused();
    await page.getByRole('button', { name: '필수 조건 없음', exact: true }).click();
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('통학을 우선합니다.');
    await expect(page.locator('#consultingReportDraftSave')).toBeVisible();
    expect(await page.evaluate(() => window.__reportSource.calls.some(call => /save|freeze/.test(call.type)))).toBe(false);
});

test('대기 중 빈 양식을 감추고 오래 기다린 상담은 직접 수정한 결론과 제외 상태를 유지한다', async ({ page }) => {
    await page.clock.install();
    await prepare(page, { draft: true, draftStatus: 'pending' });
    await expect(page.locator('#consultingReportDraftStatus')).toContainText('처리 시작');
    await expect(page.locator('#consultingReportSummaryEditor')).toBeHidden();
    await page.clock.fastForward(181000);
    await expect(page.locator('#consultingReportDraftStatus')).toContainText('지연');
    await fillReportConclusion(page, '상담사 확인 결론');
    await page.locator('[data-question-id="Q_synthetic"] [data-answer-status]').selectOption('omitted');
    await page.evaluate(() => { window.__reportSource.draftStatus = 'completed'; });
    await page.clock.fastForward(21000);
    await page.getByRole('button', { name: '빈 항목만 초안으로 채우기' }).click();
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('상담사 확인 결론');
    await expect(page.getByLabel('반드시 지킬 조건')).toHaveValue('통학 90분 이내');
    await expect(page.locator('[data-question-id="Q_synthetic"] [data-answer-status]')).toHaveValue('omitted');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save/.test(call.type)))).toHaveLength(0);
});

test('자동 확인 종료 후에도 접수만 된 초안을 다시 요청하지 않고 완료 결과를 복원한다', async ({ page }) => {
    await page.clock.install();
    await prepare(page, { draft: true, draftStatus: 'pending', attempts: 0 });
    const status = page.locator('#consultingReportDraftStatus');
    await expect(status).toContainText('처리 시작');
    await page.clock.fastForward(601000);
    await expect(status).toContainText('자동 확인을 멈췄습니다');
    await expect(status).toContainText('보고서 자동 처리 일정');
    await page.evaluate(() => { window.__reportSource.draftStatus = 'completed'; });
    await page.getByRole('button', { name: '초안 상태 다시 확인' }).click();
    await expect(page.locator('#consultingReportAdvisorDirection')).toContainText('통학을 우선합니다.');
    await expect(page.locator('#consultingReportDraftSave')).toBeVisible();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save/.test(call.type)))).toHaveLength(0);
});

test('자동 정리가 중지된 경우 대기 화면에 가두지 않고 기존 입력을 보존한다', async ({ page }) => {
    await prepare(page, { draft: true, draftStatus: 'pending', draftError: 'AI_DISABLED' });
    await expect(page.locator('#consultingReportDraftStatus')).toContainText('꺼져 있습니다');
    await fillReportConclusion(page, '상담 후 확인한 조건');
    await page.getByLabel('미해결 질문 여부').selectOption('none');
    await page.evaluate(() => { window.__reportSource.draftStatus = 'completed'; });
    await page.getByRole('button', { name: '초안 상태 다시 확인' }).click();
    await expect(page.locator('#consultingReportDraftStatus')).toContainText('기존 내용을 유지했습니다');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => call.type === 'admin_get_report_consultation_draft'))).toHaveLength(2);
    await page.getByRole('button', { name: '빈 항목만 초안으로 채우기' }).click();
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('상담 후 확인한 조건');
    await expect(page.getByLabel('미해결 질문 여부')).toHaveValue('none');
    await expect(page.locator('#consultingReportSummaryForm [name=unresolvedDetail]')).toHaveValue('');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save/.test(call.type)))).toHaveLength(0);
});

test('자동 정리 실패는 숨기거나 자동 재요청하지 않고 직접 재요청하면 복구한다', async ({ page }) => {
    await prepare(page, { draft: true, draftStatus: 'failed', draftError: 'AI_CONSULTATION_DRAFT_INVALID' });
    await expect(page.locator('#consultingReportDraftStatus')).toContainText('검증하지 못했습니다');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save/.test(call.type)))).toHaveLength(0);
    await page.getByRole('button', { name: '초안 다시 요청' }).click();
    await expect(page.locator('#consultingReportDraftSave')).toBeVisible();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue/.test(call.type)).map(call => call.data))).toEqual([{ caseId, retry: true }]);
});

test('조사서가 변경되면 이전 초안을 자동으로 반영하지 않는다', async ({ page }) => {
    await prepare(page, { draft: true, existingDraft: true, mismatch: true });
    await expect(page.locator('#consultingReportDraftStatus')).toContainText('새로고침');
    await expect(page.locator('#consultingReportDraftPreview')).toBeHidden();
    await openReportDetails(page);
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save/.test(call.type)))).toHaveLength(0);
});

test('늦게 돌아온 초안 상태는 다른 자료에 적용하거나 작업을 새로 요청하지 않는다', async ({ page }) => {
    await prepare(page, { draft: true, deferDraft: true });
    await expect.poll(() => page.evaluate(() => !!window.__reportSource.releaseDraft)).toBe(true);
    await page.evaluate(() => {
        const state = window.__reportSource;
        state.ws.canDraftConsultation = false;
        state.ws.canEdit = false;
    });
    await page.getByRole('button', { name: '작성 자료 새로고침' }).click();
    await expect(page.locator('#consultingReportSourceStatus')).toContainText('읽기 전용');
    await page.evaluate(() => window.__reportSource.releaseDraft());
    await expect(page.locator('#consultingReportDraftPanel')).toBeHidden();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue|save/.test(call.type)))).toHaveLength(0);
});

test('대화에서 제안한 군별 학교와 안정 개수를 채우고 합의는 담당자가 확인한다', async ({page}) => {
    await prepare(page, { draft:true, facts:true, unfrozen:true, portfolioDraft:true });
    await expect(page.locator('#consultingReportDraftPreview')).toContainText('숙명여대');
    await openReportDetails(page, 'consultingStrategyPlan');
    const row = page.locator('#consultingStrategyChoices');
    await expect(row.getByLabel('가군 대학', {exact:true})).toHaveValue('숙명여대');
    await expect(row.getByLabel('학생과 확인한 상태')).toHaveValue('review');
    await expect(row.getByLabel('근거가 된 발언·시각 (담당자용)')).toHaveValue('서면상담 발언 1건');
    expect(await page.locator('#consultingReportStrategyBoard [name=stableCount]').inputValue()).toBe('1');
    expect(await page.locator('#consultingReportStrategyBoard [name=stableMode]').inputValue()).toBe('exact');
    expect(await page.evaluate(() => window.__reportSource.calls.some(call => call.type === 'admin_save_report_consultation_summary'))).toBe(false);
});

test('서면상담 초안을 검토·저장한 뒤 한 번에 기준을 고정하고 플랜을 계산한다', async ({ page }) => {
    await prepare(page, { draft: true, facts: true, unfrozen: true });
    await expect(page.locator('[data-question-id="Q_optional"]')).toBeHidden();
    await expect(page.getByLabel('상담 결론', { exact: true })).toBeHidden();
    await expect(page.locator('#consultingReportDraftPreview')).toContainText('통학을 우선합니다.');
    await expect(page.locator('#consultingReportAdvisorDirection')).toContainText('통학을 우선합니다.');
    await expect(page.locator('#consultingReportDraftSources')).toContainText('상담사 메시지 3건 · 학생 메시지 4건 · 상담사 메모 포함');
    await expect(page.locator('#consultingReportDraftItems')).toContainText('상담사 메시지 1건 · 메모 인용');
    await expect(page.locator('#consultingReportDraftItems')).not.toContainText('비공개 메모 원문');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(call => /queue_report_consultation/.test(call.type)).map(call => call.data))).toEqual([{ caseId, retry: false }]);
    const preview = page.locator('#consultingReportDraftPreview');
    await expect(preview.getByRole('heading', { name: '상담 결론' })).toBeVisible();
    await expect(preview.getByText('전공보다 통학 조건이 우선입니다.')).toBeHidden();
    await preview.getByText('지원 조건과 판단 근거', { exact: true }).click();
    await expect(preview.getByText('전공보다 통학 조건이 우선입니다.')).toBeVisible();
    await openReportDetails(page);
    await expect(page.locator('#consultingReportExternalMeeting')).toBeHidden();
    await page.getByText('추가 지원 조건·성향', { exact: true }).click();
    await page.getByLabel('조정할 수 있는 조건').fill('상담사가 확인한 조건 우선');
    await expect(page.locator('#consultingReportDraftApply')).toBeHidden();
    await expect(page.locator('#consultingReportAdvisorDirection')).toContainText('상담사가 확인한 조건 우선');
    await expect(page.getByLabel('상담 결론', { exact: true })).toHaveValue('통학을 우선합니다.');
    await expect(page.getByLabel('미해결 질문 여부')).toHaveValue('open');
    await expect(page.locator('[data-question-id="Q_synthetic"] [data-answer]')).toHaveValue('한 군은 안정 지원을 봅니다.');
    expect(await page.evaluate(() => window.__reportSource.calls.some(call => call.type === 'admin_save_report_consultation_summary'))).toBe(false);
    await page.locator('#consultingReportSaveSummary').click();
    const saved = await page.evaluate(() => window.__reportSource.calls.find(call => call.type === 'admin_save_report_consultation_summary').data);
    expect(saved.consultationDraftJobId).toBe('REPORT_CONTENT_CONSULTATION_DRAFT');
    expect(saved.summary.questions).toContainEqual({ id: 'Q_optional', status: 'omitted', answer: '' });
    expect(saved.summary).toMatchObject({ flexibleConditions: '상담사가 확인한 조건 우선', rationale: '전공보다 통학 조건이 우선입니다.',
        furtherChecks: '모집요강에서 계열별 지원 조건을 확인합니다.' });
    const calculate = page.getByRole('button', { name: '이 자료로 지원 플랜 계산', exact: true });
    page.once('dialog', dialog => dialog.dismiss());
    await calculate.click();
    expect(await page.evaluate(() => window.__reportSource.calls.some(call => /freeze|calculate/.test(call.type)))).toBe(false);
    page.once('dialog', dialog => dialog.accept());
    await calculate.click();
    await expect(page.locator('#consultingReportNextTitle')).toHaveText('지원 플랜을 확인해주세요');
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(call => /freeze|calculate|queue_report_content/.test(call.type)));
    expect(calls.map(call => call.type)).toEqual(['admin_freeze_report_source', 'admin_calculate_report_facts']);
    expect(calls[0].data).toMatchObject({ expectedCaseRevision: 8, expectedSummaryRevision: 1, confirmed: true });
    expect(calls[1].data).toMatchObject({ expectedCaseRevision: 9, expectedSourceRevision: 1, expectedSourceDigest: 'sha256:' + 'b'.repeat(64) });
    await page.getByRole('button', { name: '계산 결과 보기' }).click();
    await expect(page.locator('#consultingReportFactsTitle')).toBeFocused();
});

test('플랜 재추천은 본문을 생성하지 않고 확정 버튼만 최신 플랜으로 본문을 요청한다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, planReview: true });
    await page.getByRole('button', { name: '다른 플랜 A·B 추천' }).click();
    await expect(page.locator('#consultingReportFactsStatus')).toContainText('계산 결과 2');
    const calls = await page.evaluate(() => window.__reportSource.calls);
    expect(calls.find(call => call.type === 'admin_calculate_report_facts').data).toMatchObject({ regenerate: true, expectedFactsRevision: 1 });
    expect(calls.some(call => call.type === 'admin_queue_report_content')).toBe(false);
    const next = page.locator('.consulting-report-next');
    await next.getByRole('button', { name: '계산 결과 보기' }).click();
    await expect(page.locator('#consultingReportFactsTitle')).toBeFocused();
    await next.getByRole('button', { name: '보고서 생성', exact: true }).click();
    const generation = await page.evaluate(() => window.__reportSource.calls.find(call => call.type === 'admin_queue_report_content').data);
    expect(generation.factsDigest).toBe('sha256:' + 'e'.repeat(64));
});

test('점수 참고 후보로 바꾸면 직전 채택 버튼을 없애고 환산점수만 비교한다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, portfolio: true, scoreOnly: true });
    const before = await page.evaluate(() => window.__reportSource.ws.reportFacts.record);
    await page.locator('[data-portfolio-slot="B.na"]').getByRole('button', { name: 'B안 나군 후보 바꾸기', exact: true }).click();
    const edit = page.getByRole('dialog', { name: 'B안 나군 후보 비교' });
    await edit.getByRole('list', { name: '모집군 대학 목록' }).getByRole('button', { name: '새로운대학교' }).click();
    const units = edit.getByRole('list', { name: '대학·학과 검색 결과' });
    await units.getByRole('button', { name: /경영학과.*점수 비교/ }).click();
    await expect(edit.getByRole('button', { name: '이 후보 저장' })).toBeVisible();
    await edit.getByLabel('대학·캠퍼스·학과', { exact: true }).fill('참고학과');
    await edit.getByRole('button', { name: '검색', exact: true }).click();
    await units.getByRole('button', { name: /참고학과.*점수 비교/ }).click();
    const reference = edit.locator('#consultingReportPortfolioComparison article').filter({ hasText: '수능 점수 참고' });
    await expect(reference).toContainText('참고학과');
    await expect(reference).toContainText('811.23점');
    await expect(reference).toContainText('이전 서버에서 점수만 받았습니다');
    await expect(edit.getByRole('button',{name:'작성 기준 새로고침'})).toBeVisible();
    await expect(reference.locator('dd')).toHaveCount(1);
    await expect(reference).not.toContainText(/합격률|합격 가능성|70%|안정|적정|상향/);
    await expect(edit.getByRole('button', { name: /이 후보 저장|이 후보 추천에서 제외/ })).toHaveCount(0);
    expect(await page.evaluate(() => window.__reportSource.ws.reportFacts.record)).toEqual(before);
});

test('위험 배분과 상담 합의 차이를 따로 보여주고 A안 나군 교체를 저장한다', async ({page},testInfo)=>{
    await prepare(page,{facts:true,withFactsResult:true,withContent:true,portfolio:true,allocation:true});
    await openReportStage(page,'portfolio');
    const overview=page.locator('.consulting-allocation');
    await expect(overview).toContainText('균형형 · 각 안에서 세 군 모두 25% 이상, 한 군 이상 60% 이상');
    await expect(overview).toContainText('나군 25% 미만 · 60% 이상인 군 없음');
    await expect(overview).toContainText('안정은 80% 이상');
    await expect(overview).toContainText('합의 일치');
    const checks=page.locator('.consulting-report-review-summary');
    await expect(checks.getByRole('heading',{name:'확정 전 직접 확인'})).toBeVisible();
    const ready=checks.locator('details').filter({hasText:'자동 확인 완료'});
    await ready.locator('summary').click();
    await expect(ready.getByText('가·나·다군 구성',{exact:true})).toBeVisible();
    await expect(overview.locator('.consulting-agreement-item').getByText(/이화여자대학교/)).toHaveCount(1);
    await page.locator('[data-portfolio-slot="A.na"]').getByRole('button',{name:'A안 나군 후보 바꾸기'}).click();
    const editor=page.getByRole('dialog',{name:'A안 나군 후보 비교'});
    await editor.getByRole('list',{name:'모집군 대학 목록'}).getByRole('button',{name:'가천대학교'}).click();
    await editor.getByRole('list',{name:'대학·학과 검색 결과'}).getByRole('button',{name:/건축공학과.*점수 비교/}).click();
    const impact=editor.locator('.consulting-allocation-preview');
    await expect(impact).toContainText('A안 나군 → 가천대학교 · 건축공학과');
    await expect(impact).toContainText('글로벌캠퍼스(성남) · 수능(일반전형1)');
    await expect(impact).toContainText('2% 위험 → 84% 안정');
    await expect(impact).toContainText('A안 · 위험 배분 충족');
    await expect(impact.locator('.consulting-allocation-card')).toHaveAttribute('data-met','true');
    await expect(impact).toContainText('안정 0개 → 1개');
    await expect(impact).toContainText('상담에서 정한 안정 개수와 다름');
    await expect(impact).toContainText('합의와 다른 자리 · A안 나군 · 이화여자대학교');
    const save=editor.getByRole('button',{name:'이 후보 저장',exact:true});
    for (const width of [1440,390,320]) {
        await page.setViewportSize({width,height:850});
        await expect(save).toBeEnabled();
        await expect(save).toBeInViewport();
        expect(await editor.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
        expect(await impact.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
        const body=editor.locator('.consulting-comparison-body');
        expect(await body.evaluate(n=>n.getBoundingClientRect().bottom<=n.nextElementSibling.getBoundingClientRect().top+1)).toBe(true);
        await body.evaluate(n=>n.scrollTop=0);
        if (width!==390) await editor.screenshot({path:testInfo.outputPath('preview-'+width+'.png'),scale:'css'});
    }
    await save.click();
    await expect(editor).not.toBeVisible();
    await expect(overview).toContainText('현재 후보 · 가천대학교 · 건축공학과');
    await expect(overview).toContainText('학생과 합의한 후보 · 이화여자대학교');
    await expect(overview.locator('summary')).toBeVisible();
    const plans=overview.locator('.consulting-allocation-list');
    await expect(plans.first()).toContainText('가천대학교');
    await expect(plans.last()).toContainText('이화여자대학교');
    await page.getByRole('button',{name:'작성 자료 새로고침'}).click();
    await expect(overview).toContainText('현재 후보 · 가천대학교');
    for (const width of [320,1440]) {
        await page.setViewportSize({width,height:850});
        expect(await overview.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
        const top=overview.getByRole('heading',{name:'전형 확정 전 확인'});
        await top.evaluate(n=>n.scrollIntoView({block:'center'}));
        await expect(top).toBeInViewport();
        if (width===320) {
            await overview.locator('.consulting-allocation-card').first().evaluate(n=>n.scrollIntoView({block:'center'}));
            await page.screenshot({path:testInfo.outputPath('overview-320.png'),scale:'css'});
        } else {
            await overview.screenshot({path:testInfo.outputPath('overview-1440.png'),scale:'css'});
        }
    }
    expect(await page.evaluate(()=>window.__reportSource.calls.filter(c=>c.type==='admin_edit_report_portfolio').map(c=>c.data.action))).toEqual(['preview','select']);
});

test('가군 고정 후 나군 후보만 검색·비교·교체하고 저장한 구성으로 초안을 요청한다', async ({ page }, testInfo) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, portfolio: true });
    await expect(page.locator('#consultingStudentProgress')).toBeVisible();
    const slot = page.locator('[data-portfolio-slot="A.ga"]');
    await slot.getByRole('button', { name: 'A안 가군 고정', exact: true }).click();
    await expect(slot).toContainText('고정됨');
    await expect(slot.getByRole('button', { name: 'A안 가군 후보 바꾸기', exact: true })).toHaveCount(0);
    const row = page.locator('[data-portfolio-slot="B.na"]');
    const originalHeight = await row.evaluate(node => node.offsetHeight);
    await row.getByRole('button', { name: 'B안 나군 후보 바꾸기', exact: true }).click();
    const edit = page.getByRole('dialog', { name: 'B안 나군 후보 비교' });
    await expect(edit).toBeVisible();
    expect(await row.evaluate(node => node.offsetHeight)).toBe(originalHeight);
    await edit.getByRole('list', { name: '모집군 대학 목록' }).getByRole('button', { name: '새로운대학교' }).click();
    await edit.getByRole('list', { name: '대학·학과 검색 결과' }).getByRole('button', { name: /경영학과.*점수 비교/ }).click();
    await expect(edit.getByRole('button', { name: '이 후보 저장' })).toBeVisible();
    await edit.getByLabel('대학·캠퍼스·학과', { exact: true }).fill('새로운대 경영');
    await expect(edit.getByRole('button', { name: '이 후보 저장' })).toHaveCount(0);
    await edit.getByRole('button', { name: '검색', exact: true }).click();
    await edit.getByRole('list', { name: '대학·학과 검색 결과' }).getByRole('button', { name: '새로운대학교 경영학과 합성캠퍼스 일반전형 점수 비교' }).click();
    await expect(edit.locator('#consultingReportPortfolioComparison')).toContainText('833.25');
    const before = await page.evaluate(() => {
        const { planA, planB } = window.__reportSource.ws.reportFacts.record.result;
        return { A: planA.slots.map(slot => slot.factId), B: planB.slots.map(slot => slot.factId) };
    });
    await edit.getByLabel('현재 후보를 이 자리의 추천에서 제외', { exact: true }).check();
    await edit.getByRole('button', { name: '이 후보 저장', exact: true }).click();
    await expect(page.locator('#consultingReportPortfolioSummary')).toContainText('새로운대학교 · 경영학과');
    const after = await page.evaluate(() => {
        const { planA, planB } = window.__reportSource.ws.reportFacts.record.result;
        return { A: planA.slots.map(slot => slot.factId), B: planB.slots.map(slot => slot.factId) };
    });
    expect(after).toEqual({ A: before.A, B: [before.B[0], 'UNIT_NEW_NA', before.B[2]] });
    await page.getByRole('button', { name: '작성 자료 새로고침' }).click();
    await expect(slot).toContainText('고정됨');
    await expect(page.locator('#consultingReportPortfolioSummary')).toContainText('새로운대학교 · 경영학과');
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await page.locator('#consultingWorkspaceReport').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('portfolio-selected-mobile.png'), fullPage: true });
    await page.getByRole('button', { name: '이 포트폴리오로 보고서 생성', exact: true }).click();
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    const requests = await page.evaluate(() => window.__reportSource.calls);
    expect(requests.find(call => call.type === 'admin_edit_report_portfolio' && call.data.action === 'select').data)
        .toMatchObject({ plan: 'B', group: 'na', unitId: 'UNIT_NEW_NA', excludePrevious: true, expectedFactsRevision: 1 });
    expect(requests.find(call => call.type === 'admin_queue_report_content').data.factsDigest).toBe('sha256:' + '8'.repeat(64));
});

test('이전 중복 조합의 빈 자리에서 검색과 재추천을 열고 그 자리에 새 대학을 저장한다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, portfolio: true, legacyPortfolio: true });
    const slot = page.locator('[data-portfolio-slot="B.ga"]');
    const other = page.locator('[data-portfolio-slot="B.na"]');
    await expect(slot).toContainText('겹쳤던대학교 중복으로 비운 자리');
    await expect(other).toContainText('겹쳤던대학교');
    await expect(page.locator('#consultingReportPortfolioSummary')).toContainText('가군 중복 조정 · 선택 대기');
    await page.setViewportSize({ width: 320, height: 900 });

    const opener = slot.getByRole('button', { name: 'B안 가군 후보 선택', exact: true });
    await opener.click();
    const editor = page.getByRole('dialog', { name: 'B안 가군 후보 비교' });
    await expect(editor).toBeVisible();
    await expect(opener).toHaveAttribute('aria-expanded', 'true');
    expect(await editor.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await editor.getByRole('button', { name: '후보 비교 닫기', exact: true }).click();
    await expect(opener).toBeFocused();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
    await opener.click();

    await editor.getByRole('button', { name: '검색', exact: true }).click();
    const blocked = editor.getByRole('listitem').filter({ hasText: '겹쳤던대학교' });
    await expect(blocked).toContainText('B안에서 이 대학의 지원 한도를 채웠습니다.');
    await expect(blocked.getByRole('button')).toHaveCount(0);
    await editor.getByRole('button', { name: '이 자리 다시 추천', exact: true }).click();
    const comparison = editor.locator('#consultingReportPortfolioComparison');
    await expect(comparison).toContainText('새로운대학교');
    await expect(comparison).toContainText('833.25');
    await comparison.getByRole('button', { name: '이 후보 저장', exact: true }).click();
    await expect(slot).toContainText('새로운대학교');
    await expect(slot.getByRole('button', { name: 'B안 가군 후보 바꾸기', exact: true })).toBeFocused();
    await expect(other).toContainText('겹쳤던대학교');
    await expect(page.locator('#consultingReportPortfolioSummary')).toContainText('가군 새로운대학교');
    const calls = await page.evaluate(() => window.__reportSource.calls);
    expect(calls.find(call => call.type === 'admin_list_report_portfolio_candidates').data).toMatchObject({ plan: 'B', group: 'ga' });
    expect(calls.filter(call => call.type === 'admin_edit_report_portfolio').map(({ data }) => [data.action, data.plan, data.group]))
        .toEqual([['recommend', 'B', 'ga'], ['select', 'B', 'ga']]);
});

// 진학사 계정 자동 검증 임시 중지
// function referenceReview(page) {
//     const box = page.getByRole('region', { name: '진학사 계정 검수', exact: true });
//     const open = box.getByRole('button', { name: '진학사 계정 확인', exact: true });
//     return { box, open };
// }

// test('보고서 관리자만 진학사 계정을 별도로 확인하고 가린다', async ({page}) => {
//     await prepare(page,{referenceView:true});
//     const { box, open } = referenceReview(page);
//     await expect(open).toBeVisible();
//     expect(await page.evaluate(()=>window.__reportSource.calls.some(c=>c.type==='admin_get_report_reference_id'))).toBe(false);
//     await open.click();
//     await expect(box).toContainText('demo_27');
//     await expect(page.locator('#consultingReportSummaryForm')).not.toContainText('demo_27');
//     await box.getByRole('button', { name: '계정 숨기기', exact: true }).click();
//     await expect(box).not.toContainText('demo_27');
// });

// for (const [action,name,label] of [['confirm','확정','확정'],['request','재입력 알림톡 보내기','재입력 요청 중']]) {
//     test('진학사 목록 상태와 관리자 처리 · ' + name, async ({page}) => {
//         await prepare(page,{referenceView:true,referenceStatus:'submitted'});
//         const { box, open } = referenceReview(page);
//         await expect(box).toContainText('입력 완료 · 확인 대기');
//         await open.click();
//         await expect(box).toContainText('demo_27');
//         const button = box.getByRole('button',{name,exact:true});
//         page.once('dialog',dialog=>dialog.dismiss());
//         await button.click();
//         await expect(button).toBeVisible();
//         page.once('dialog',dialog=>dialog.accept());
//         await button.click();
//         await expect(box.locator('#consultingReferenceStatus')).toHaveText(label);
//         await expect(box).not.toContainText('demo_27');
//         await expect(button).toBeHidden();
//         const calls = await page.evaluate(()=>window.__reportSource.calls.filter(c=>c.type==='admin_review_report_reference_id'));
//         expect(calls).toHaveLength(1);
//         expect(calls[0].data).toEqual({caseId:expect.any(String),version:'review-v1',action});
//         await open.click();
//         await expect(box).toContainText('demo_27');
//         await expect(button).toBeHidden();
//     });
// }
// test('진학사 미입력 시 확정하지 않는다',async ({page})=>{
//     await prepare(page,{referenceView:true,referenceStatus:'empty'});
//     const { box, open } = referenceReview(page);
//     await expect(box).toContainText('미입력');
//     await open.click();
//     await expect(box).toContainText('등록한 계정이 없습니다');
//     await expect(box.getByRole('button',{name:'확정'})).toBeHidden();
// });
// test('진학사 동시 수정 후 재조회가 필요하다',async ({page})=>{
//     await prepare(page,{referenceView:true,referenceStatus:'submitted',referenceConflict:true});
//     const { box, open } = referenceReview(page);
//     await open.click();
//     page.once('dialog',dialog=>dialog.accept());
//     await box.getByRole('button',{name:'확정'}).click();
//     await expect(box).toContainText('최신 상태');
//     await expect(box).not.toContainText('demo_27');
//     await expect(box.getByRole('button',{name:'확정'})).toBeHidden();
// });

test('직접 입력한 후보는 두 컷과 지원 조건을 확인한 뒤 해당 자리만 교체한다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, portfolio: true });
    const slot = page.locator('[data-portfolio-slot="B.na"]');
    const open = () => slot.getByRole('button', { name: 'B안 나군 후보 바꾸기', exact: true }).click();
    await open();
    const edit = page.getByRole('dialog', { name: 'B안 나군 후보 비교' });
    const manual = edit.getByRole('button', { name: '직접 입력', exact: true });
    await manual.click();
    const field = key => edit.locator('#consultingReportManualForm [name="' + key + '"]');
    const calculate = edit.getByRole('button', { name: '합격 가능성 계산' });
    const select = edit.getByRole('button', { name: '이 후보 저장', exact: true });
    const changes = () => page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_edit_report_portfolio').map(c => c.data));
    await field('school').fill('가상해양대학교');
    await field('major').fill('해양시험학과');
    await field('score').fill('705.0');
    await field('pass').fill('700');
    await field('registered70').fill('699');
    await calculate.click();
    await expect(edit).toContainText('높아야 합니다');
    expect(await changes()).toEqual([]);
    await field('registered70').fill('710');
    await calculate.click();
    await expect(edit.locator('#consultingReportPortfolioComparison')).toContainText('67%');
    await edit.getByRole('button', { name: '입력값 수정' }).click();
    await field('score').fill('705');
    await expect(select).toHaveCount(0);
    await calculate.click();
    await select.click();
    await expect(edit).toContainText('확인란');
    expect((await changes()).map(c => c.action)).toEqual(['preview','preview']);
    await edit.getByRole('checkbox', { name: /모집군과 지원 자격/ }).check();
    await select.click();
    await expect(slot).toContainText('해양시험학과');
    await expect(slot).toContainText('직접 입력');
    const payload = (await changes()).at(-1);
    expect(payload).toMatchObject({ action:'select', plan:'B', group:'na', confirmed:true, previewDigest:'test-preview' });
    expect(payload.manual).toEqual({ group:'na', school:'가상해양대학교', major:'해양시험학과', campus:'', track:'',
        score:705, pass:700, registered70:710, maximumScore:null, capacity:null });
    await open();
    await manual.click();
    await expect(field('score')).toHaveValue('705');
    await expect(field('registered70')).toHaveValue('710');
    await page.keyboard.press('Escape');
    await expect(edit).toBeHidden();
});

test('등록된 학과를 직접 입력하면 기존 후보 검색으로 이어지고 수기 값은 저장하지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, portfolio: true });
    const slot = page.locator('[data-portfolio-slot="B.na"]');
    await slot.getByRole('button', { name: 'B안 나군 후보 바꾸기', exact: true }).click();
    const edit = page.getByRole('dialog', { name: 'B안 나군 후보 비교' });
    await edit.getByRole('button', { name: '직접 입력', exact: true }).click();
    for (const [key,value] of Object.entries({school:'새로운대학교',major:'경영학과',score:'705',pass:'700',registered70:'710'})) {
        await edit.locator('#consultingReportManualForm [name="' + key + '"]').fill(value);
    }
    await edit.getByRole('button', { name: '합격 가능성 계산' }).click();
    await edit.getByRole('button', { name: '기존 후보 찾기' }).click();
    await expect(edit.getByRole('searchbox')).toHaveValue('새로운대학교 경영학과');
    const units = edit.getByRole('list', { name: '대학·학과 검색 결과' });
    await expect(units.getByRole('button', { name: /새로운대학교 경영학과.*점수 비교/ })).toBeVisible();
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_edit_report_portfolio').map(c => c.data.action))).toEqual(['preview']);
});

async function openManualGa(page, options) {
    await prepare(page, { facts:true, withFactsResult:true, withContent:true, portfolio:true, ...options });
    const slot = page.locator('[data-portfolio-slot="A.ga"]');
    await slot.getByRole('button', { name: 'A안 가군 후보 바꾸기', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: /A안 가군 후보 비교/ });
    await dialog.getByRole('button', {name:'직접 입력',exact:true}).click();
    const form = dialog.locator('#consultingReportManualForm');
    for (const [field,value] of Object.entries({school:'목포해양대학교',major:'조선해양공학과',score:'580',pass:'515',registered70:'670'})) {
        await form.locator('[name="'+field+'"]').fill(value);
    }
    return {dialog,form};
}

test('직접 입력 지원 전 운영 접수를 개발 화면에서 열면 점수만 시험 계산하고 채택하지 않는다', async ({page}) => {
    await page.setViewportSize({width:390,height:810});
    const {dialog,form} = await openManualGa(page,{productionFromDev:'trial'});
    await expect(dialog).toContainText('운영 접수');
    await expect(form).toContainText('후보는 저장되지 않습니다');
    await form.getByRole('button',{name:'점수만 시험 계산'}).click();
    const status = dialog.locator('#consultingReportPortfolioStatus');
    await expect(status).toContainText('64% · 소신');
    const comparison = dialog.locator('#consultingReportPortfolioComparison');
    await expect(comparison).toBeVisible();
    await expect(comparison).toContainText('+65점');
    await expect(comparison).toContainText('-90점');
    await expect(comparison).toContainText('점수 차이가 큽니다');
    await expect(status).toContainText('저장 안 됨');
    await expect(dialog.getByRole('button',{name:'이 후보 저장'})).toHaveCount(0);
    expect(await page.evaluate(()=>window.__reportSource.calls.filter(x=>x.type==='admin_edit_report_portfolio').map(x=>x.data)))
        .toEqual([{action:'trial',scores:{score:580,pass:515,registered70:670,maximumScore:null,capacity:null}}]);
    expect(await dialog.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
    await comparison.getByRole('button',{name:'입력값 수정'}).click();
    await expect(form.locator('[name="score"]')).toHaveValue('580');
    await form.locator('[name="score"]').fill('610');
    await expect(comparison).toBeHidden();
    await expect(status).toHaveText('');
});

test('직접 입력 요청이 구버전에서 거절되면 운영 접수 안내와 입력값을 유지한다', async ({page}) => {
    const {dialog,form} = await openManualGa(page,{productionFromDev:'portfolio',manualRejected:true});
    await expect(form).toContainText('실제 운영 보고서');
    await form.getByRole('button',{name:'합격 가능성 계산'}).click();
    await expect(dialog).toContainText('운영 접수에서 직접 입력 요청을 처리하지 못했습니다');
    await expect(dialog).not.toContainText('상담 정리의 입력 형식');
    await expect(form.locator('[name="score"]')).toHaveValue('580');
    await expect(dialog.getByRole('button',{name:'이 후보 저장'})).toHaveCount(0);
});

test('직접 입력 후보로 위험 배분이 깨지면 채택 전에 PDF 생성 조건을 안내한다', async ({page}) => {
    const {dialog,form} = await openManualGa(page,{riskConflict:true});
    await expect(dialog).toContainText('개발 접수');
    await form.getByRole('button',{name:'합격 가능성 계산'}).click();
    await expect(dialog).toContainText('위험 배분 미충족 · 교체 후 다른 군을 조정할 수 있습니다. 보고서 초안에서 생성 조건을 확인하세요.');
    await expect(dialog.getByRole('button',{name:'이 후보 저장'})).toBeEnabled();
});

async function addStrategyChoice(page, group, options = {}) {
    await prepare(page, options);
    await openReportDetails(page, 'consultingStrategyPlan');
    const plan = page.locator('#consultingStrategyPlan');
    await plan.getByRole('button', { name: group + ' 후보 추가', exact: true }).click();
    const row = plan.locator('#consultingStrategyChoices');
    const results = row.getByRole('region', { name: group + ' 후보 검색 결과', exact: true });
    return {
        row, results, search: row.getByRole('searchbox', { name: group + ' 대학·학과 검색', exact: true }),
        school: row.getByLabel(group + ' 대학', { exact: true }), major: row.getByLabel('학과·모집단위', { exact: true }),
        campus: row.getByLabel('캠퍼스', { exact: true }), track: row.getByLabel('전형', { exact: true }),
        status: row.getByLabel('학생과 확인한 상태', { exact: true }),
        history: results.getByRole('button', { name: '연세대학교 사학과 신촌캠퍼스 일반전형 선택', exact: true })
    };
}

async function saveStrategyChoices(page, revision) {
    await openReportDetails(page);
    await page.locator('#consultingReportSaveSummary').click();
    await expect(page.locator('#consultingReportSummaryMeta')).toContainText('버전 ' + revision);
    return page.evaluate(() => window.__reportSource.ws.summary.content.strategy.choices);
}

test('상담 조합 검색은 후보 생성 전 군별로 더 보고 전형을 저장하며 재진입 후 직접 수정하면 연결을 해제한다', async ({ page }) => {
    const { results, search, school, major, campus, track, status, history } = await addStrategyChoice(page, '가군');
    await search.fill('연세대');
    await expect(history).toBeVisible();
    await results.getByRole('button', { name: '검색 결과 더 보기', exact: true }).click();
    await expect(results.getByRole('button', { name: '연세대학교 국어국문학과 신촌캠퍼스 일반전형 선택', exact: true })).toBeVisible();
    const requests = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_list_report_portfolio_candidates').map(c => c.data));
    expect(requests).toEqual([0, 20].map(offset => ({ caseId, expectedCaseRevision: 7, mode: 'strategy', group: 'ga', query: '연세대', offset })));
    await page.setViewportSize({ width: 320, height: 900 });
    for (const panel of [results, page.locator('#consultingWorkspaceReport')]) {
        expect(await panel.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    }
    await history.click();
    await expect(school).toHaveValue('연세대학교');
    await expect(major).toHaveValue('사학과');
    await expect(campus).toHaveValue('신촌캠퍼스');
    await expect(track).toHaveValue('일반전형');
    await expect(status).toHaveValue('review');
    await expect(page.locator('#consultingPlanLine')).toContainText('가군 연세대학교 사학과 (검토)');
    expect(await page.evaluate(() => window.__reportSource.calls.some(c => ['admin_save_report_consultation_summary', 'admin_freeze_report_source',
        'admin_calculate_report_facts', 'admin_edit_report_portfolio'].includes(c.type)))).toBe(false);
    const selected = { group: 'ga', school: '연세대학교', major: '사학과', campus: '신촌캠퍼스', track: '일반전형', unitId: 'UNIT_REF_U_GA_0', status: 'review' };
    expect(await saveStrategyChoices(page, 2)).toMatchObject([selected]);
    await openReportDetails(page, 'consultingStrategyPlan');
    await expect(major).toHaveValue('사학과');
    await expect(campus).toHaveValue('신촌캠퍼스');
    await status.selectOption('agreed');
    await major.fill('직접입력학과');
    await expect(status).toHaveValue('review');
    expect(await saveStrategyChoices(page, 3)).toMatchObject([{ ...selected, major: '직접입력학과', unitId: '' }]);
});

test('상담 조합 검색만으로 확정이 풀리지 않고 대학만 선택하면 기존 모집단위와 합의 상태를 비운다', async ({ page }) => {
    const { results, search, school, major, campus, track, status, history } = await addStrategyChoice(page, '나군');
    await search.fill('연세대 사학');
    await search.press('Enter');
    await history.click();
    await status.selectOption('agreed');
    const board = page.locator('#consultingReportStrategyBoard');
    await board.getByRole('button', { name: '전략 확정하고 후보 비교', exact: true }).click();
    await page.locator('#consultingStrategyFinal').getByRole('button',{name:'확인 후 저장'}).click();
    await expect(page.locator('#consultingReportSummaryMeta')).toContainText('버전 2');
    expect(await page.evaluate(() => window.__reportSource.ws.summary.content.strategy)).toMatchObject({
        confirmed: true, choices: [{ group: 'na', unitId: 'UNIT_REF_U_NA_0', school: '연세대학교', major: '사학과', status: 'agreed' }]
    });
    await openReportDetails(page, 'consultingStrategyPlan');
    await expect(school).toHaveValue('연세대학교');
    await search.fill('연세대 사학');
    await expect(history).toBeVisible();
    await results.getByRole('button', { name: '검색 결과 닫기', exact: true }).click();
    await expect(history).toBeHidden();
    await expect(page.locator('#consultingReportDirty')).toHaveText('');
    await expect(board.locator('#consultingStrategyReviewLine')).toContainText('전략 확정');
    await expect(status).toHaveValue('agreed');
    await search.fill('연세대학교');
    await results.getByRole('button', { name: '연세대학교 대학만 선택', exact: true }).click();
    await expect(school).toHaveValue('연세대학교');
    for (const field of [major, campus, track]) await expect(field).toHaveValue('');
    await expect(status).toHaveValue('review');
    await expect(board.locator('#consultingStrategyReviewLine')).toContainText('전략 확인 전');
    expect(await saveStrategyChoices(page, 3)).toMatchObject([{ group: 'na', school: '연세대학교', major: '', campus: '', track: '', unitId: '', status: 'review' }]);
    await openReportDetails(page, 'consultingStrategyPlan');
    await status.selectOption('agreed');
    await school.fill('다른대학교');
    await expect(status).toHaveValue('review');
});

test('상담 조합 검색에서 타 군 안내·늦은 응답·조회 실패가 직접 입력한 후보를 덮지 않는다', async ({ page }) => {
    const { row, results, search, school, major, history } = await addStrategyChoice(page, '다군');
    await school.fill('직접입력대학교');
    await major.fill('직접입력학과');
    await search.fill('다른군');
    await expect(row).toContainText('다군에 일치하는 후보가 없습니다. 나군에서 검색해 보세요.');
    await expect(results.getByRole('button', { name: /선택$/ })).toHaveCount(0);
    await search.fill('이전검색');
    await page.waitForFunction(() => Boolean(window.__reportSource.releaseStrategySearch));
    await search.fill('연세대 사학');
    await expect(history).toBeVisible();
    await page.evaluate(async () => {
        window.__reportSource.releaseStrategySearch();
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await expect(history).toBeVisible();
    await expect(results).not.toContainText('이전학과');
    await search.fill('조회실패');
    await expect(row).toContainText('잠시 후 다시 검색');
    await expect(history).toBeHidden();
    await expect(school).toHaveValue('직접입력대학교');
    await expect(major).toHaveValue('직접입력학과');
    expect(await saveStrategyChoices(page, 2)).toMatchObject([{ group: 'da', school: '직접입력대학교', major: '직접입력학과', unitId: '' }]);
});

const calculatedStrategy = { productionFromDev: 'portfolio', facts: true, withFactsResult: true, portfolio: true };
const ericaChoice = { group: 'ga', unitId: 'UNIT_REF_U_TEST_ICT', university: '한양대학교(ERICA)', major: 'ICT융합학부',
    campus: 'ERICA캠퍼스(안산)', displayCampus: 'ERICA캠퍼스(안산)', track: '수능(일반)', requirements: [], hold: null };
const strategyRequest = { caseId, expectedCaseRevision: 7, mode: 'strategy', group: 'ga', query: '한양대', offset: 0 };

async function routeStrategySearch(page, status, code, rejectSave = false) {
    const response = await page.request.get('/js/shared/api.js');
    expect(response.ok()).toBe(true);
    await page.evaluate(() => { window.__reportSource.fixtureFetch = window.apiFetch; });
    await page.addScriptTag({ content: await response.text() });
    await page.evaluate(rejectSave => {
        const realFetch = window.apiFetch;
        window.apiFetch = (url, request) => {
            const input = JSON.parse(request.body);
            if (input.type !== 'admin_list_report_portfolio_candidates' && !(rejectSave && input.type === 'admin_save_report_consultation_summary')) {
                return window.__reportSource.fixtureFetch(url, request);
            }
            window.__reportSource.calls.push(input);
            return realFetch(url, request);
        };
    }, rejectSave);
    await page.route('**/synthetic/consulting', async route => {
        const { type, data } = route.request().postDataJSON();
        if ((data.mode === 'strategy' || type === 'admin_save_report_consultation_summary') && status !== 200) {
            return route.fulfill({ status, json: { success: false, code, error: '상담 정리의 입력 형식을 확인해주세요.' } });
        }
        const items = data.mode === 'strategy' ? [ericaChoice] : [
            { ...ericaChoice, unitId: 'UNIT_REF_U_TEST_SEOUL', university: '한양대학교', major: '간호학과',
                campus: '서울', displayCampus: '서울', track: '수능(가군 일반)', universityLimitReached: false },
            { ...ericaChoice, universityLimitReached: false }
        ];
        return route.fulfill({ json: { success: true, data: { items, total: items.length, nextOffset: null, otherGroups: [] } } });
    });
}

async function expectOnlyCandidateRequests(page, requests) {
    const calls = await page.evaluate(() => window.__reportSource.calls.filter(call => [
        'admin_list_report_portfolio_candidates', 'admin_save_report_consultation_summary', 'admin_freeze_report_source',
        'admin_calculate_report_facts', 'admin_edit_report_portfolio'
    ].includes(call.type)));
    expect(calls).toEqual(requests.map(data => ({ type: 'admin_list_report_portfolio_candidates', data })));
}

test('상담 조합 검색에서 구버전 한양대 두 캠퍼스의 전형·대학만 선택은 입력란을 채우고 저장 실패 시 입력을 유지한다', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: testInfo.project.name.includes('webkit') ? 375 : 1512, height: 980 });
    const { row, results, search, school, major, campus, track, status } = await addStrategyChoice(page, '가군', calculatedStrategy);
    const evidence = row.getByLabel('근거가 된 발언·시각 (담당자용)', { exact: true });
    await school.fill('기존대학교');
    await major.fill('기존학과');
    await evidence.fill('상담 후반에 지원 희망 학교를 확인함');
    await status.selectOption('agreed');
    await routeStrategySearch(page, 400, 'INVALID_REPORT_SOURCE_INPUT', true);
    const denied = page.waitForResponse(response => response.url().endsWith('/synthetic/consulting') && response.status() === 400);
    await search.fill('한양대');
    await denied;
    await expect(row).toContainText('입력란');
    await expect(results).toBeVisible();
    for (const name of ['한양대학교', '서울', '간호학과', 'ERICA', 'ICT융합학부']) await expect(results).toContainText(name);
    await expect(school).toHaveValue('기존대학교');
    await expect(major).toHaveValue('기존학과');
    await expect(status).toHaveValue('agreed');
    await results.screenshot({ path: testInfo.outputPath('report-choice-search.png'), scale: 'css' });
    await results.getByRole('button', { name: '한양대학교(ERICA) ICT융합학부 ERICA캠퍼스(안산) 수능(일반) 선택', exact: true }).click();
    await expect(row).toContainText('아직 저장되지 않았습니다');
    await expect(school).toHaveValue(ericaChoice.university);
    await expect(major).toHaveValue(ericaChoice.major);
    await expect(campus).toHaveValue(ericaChoice.displayCampus);
    await expect(track).toHaveValue(ericaChoice.track);
    await expect(evidence).toHaveValue('상담 후반에 지원 희망 학교를 확인함');
    await expect(status).toHaveValue('review');
    await expect(results).toBeHidden();
    await row.screenshot({ path: testInfo.outputPath('report-choice-filled.png'), scale: 'css' });
    await expect(page.locator('#consultingReportDirty')).toContainText('저장하지 않은 변경사항');
    await expectOnlyCandidateRequests(page, [strategyRequest, {
        caseId, expectedCaseRevision: 7, expectedSourceRevision: 1, expectedSourceDigest: 'sha256:' + 'b'.repeat(64),
        expectedFactsRevision: 1, plan: 'A', group: 'ga', query: '한양대', offset: 0
    }]);
    await openReportDetails(page);
    const rejectedSave = page.waitForResponse(response => response.url().endsWith('/synthetic/consulting') &&
        response.request().postDataJSON().type === 'admin_save_report_consultation_summary' && response.status() === 400);
    await page.locator('#consultingReportSaveSummary').click();
    const request = (await rejectedSave).request().postDataJSON();
    expect(request.data.summary.strategy.choices).toMatchObject([{
        group: 'ga', school: ericaChoice.university, major: ericaChoice.major, campus: ericaChoice.displayCampus,
        track: ericaChoice.track, unitId: '', evidence: '상담 후반에 지원 희망 학교를 확인함', status: 'review'
    }]);
    await expect(page.locator('#consultingReportSourceStatus')).toContainText('저장하지 못했습니다');
    await expect(page.locator('#consultingReportSourceStatus')).toContainText('보고서 기능 업데이트');
    await expect(page.locator('#consultingReportDirty')).toContainText('저장하지 않은 변경사항');
    await expect(major).toHaveValue(ericaChoice.major);
    await expect(evidence).toHaveValue('상담 후반에 지원 희망 학교를 확인함');
    await status.selectOption('agreed');
    await search.fill('한양대');
    await results.getByRole('button', { name: '한양대학교 대학만 선택', exact: true }).click();
    await expect(row).toContainText('아직 저장되지 않았습니다');
    await expect(school).toHaveValue('한양대학교');
    for (const field of [major, campus, track]) await expect(field).toHaveValue('');
    await expect(status).toHaveValue('review');
    await expect(evidence).toHaveValue('상담 후반에 지원 희망 학교를 확인함');
    await page.locator('#consultingStrategyPlan').getByRole('button', { name: '나군 후보 추가', exact: true }).click();
    const otherSchool = row.getByLabel('나군 대학', { exact: true });
    await otherSchool.fill('직접입력대학교');
    await search.fill('한양대');
    await results.getByRole('button', { name: '한양대학교(ERICA) ICT융합학부 ERICA캠퍼스(안산) 수능(일반) 선택', exact: true }).press('Enter');
    await expect(school).toHaveValue(ericaChoice.university);
    await expect(otherSchool).toHaveValue('직접입력대학교');
    expect(await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_save_report_consultation_summary'))).toHaveLength(1);
    expect(await page.evaluate(() => window.__reportSource.ws.currentSummaryRevision)).toBe(1);
});

for (const [scenario, options, statusCode, code, message] of [
    ['미계산', { productionFromDev: 'portfolio' }, 400, 'INVALID_REPORT_SOURCE_INPUT', '보고서 기능 업데이트'],
    ['기존 계산 만료', { ...calculatedStrategy, staleFacts: true }, 400, 'INVALID_REPORT_SOURCE_INPUT', '보고서 기능 업데이트'],
    ['포트폴리오 편집 권한 없음', { ...calculatedStrategy, portfolio: false }, 400, 'INVALID_REPORT_SOURCE_INPUT', '보고서 기능 업데이트'],
    ['자료 변경', calculatedStrategy, 409, 'REPORT_SOURCE_CONFLICT', '새로고침'],
    ['권한 거절', { ...calculatedStrategy, denyStrategySearch: true }, 403, 'FORBIDDEN', '권한'],
    ['일시 오류', calculatedStrategy, 503, 'REPORT_FACTS_UNAVAILABLE', '잠시 후 다시 검색']
]) {
    test('상담 조합 검색에서 한양대 ' + scenario + ' 시 추가 조회 없이 기존 입력을 보존한다', async ({ page }) => {
        const { row, results, search, school, major } = await addStrategyChoice(page, '가군', options);
        await school.fill('직접입력대학교');
        await major.fill('직접입력학과');
        if (!options.denyStrategySearch) await routeStrategySearch(page, statusCode, code);
        const denied = options.denyStrategySearch ? null : page.waitForResponse(response =>
            response.url().endsWith('/synthetic/consulting') && response.status() === statusCode);
        await search.fill('한양대');
        if (denied) await denied;
        await expect(row).toContainText(message);
        await expect(results.getByRole('button', { name: /선택/ })).toHaveCount(0);
        await expect(school).toHaveValue('직접입력대학교');
        await expect(major).toHaveValue('직접입력학과');
        await expectOnlyCandidateRequests(page, [strategyRequest]);
    });
}

test('상담 조합 검색에서 한양대 에리카로 ICT융합학부를 선택하고 저장한 뒤 같은 캠퍼스와 전형을 다시 확인한다', async ({ page }) => {
    const { results, search, school, major, campus, track, status } = await addStrategyChoice(page, '가군');
    await routeStrategySearch(page, 200);
    await search.fill('한양대 에리카');
    await results.getByRole('button', { name: '한양대학교(ERICA) ICT융합학부 ERICA캠퍼스(안산) 수능(일반) 선택', exact: true }).click();
    await expectOnlyCandidateRequests(page, [{ ...strategyRequest, query: '한양대 에리카' }]);
    await expect(status).toHaveValue('review');
    await status.selectOption('agreed');
    expect(await saveStrategyChoices(page, 2)).toMatchObject([{
        group: 'ga', school: ericaChoice.university, major: ericaChoice.major, campus: ericaChoice.displayCampus,
        track: ericaChoice.track, unitId: ericaChoice.unitId, status: 'agreed'
    }]);
    await openReportDetails(page, 'consultingStrategyPlan');
    await expect(school).toHaveValue(ericaChoice.university);
    await expect(major).toHaveValue(ericaChoice.major);
    await expect(campus).toHaveValue(ericaChoice.displayCampus);
    await expect(track).toHaveValue(ericaChoice.track);
    await expect(status).toHaveValue('agreed');
});

test('후속 기록만 저장한 뒤 전문대·병행 전략에서 검토한 후보와 합의 조건을 다시 확인한다', async ({page}) => {
    await prepare(page);
    await openReportStage(page,'strategy');
    const board = page.locator('#consultingReportStrategyBoard');
    const vocational = board.locator('#consultingVocationalChoices');
    const type = board.getByRole('combobox', { name:'보고서 유형',exact:true });
    await expect(vocational).toBeHidden();
    await type.selectOption('vocational');
    await expect(board.locator('#consultingStrategyPlan')).toBeHidden();
    await vocational.getByRole('button',{name:'전문대 후보 추가'}).click();
    const card = vocational.locator('[data-vocational]');
    const fields = {school:'예시전문대학교',major:'사회복지과',track:'일반전형',reason:'현장 실습 중심 교육',eligibility:'지원 자격과 복수지원 제한 확인',method:'교과 반영',
        schedule:'모집요강 접수와 등록 일정 검토 완료',source:'2027학년도 정시 모집요강 6쪽',checkedAt:'2026-12-01',notes:'통학권에 맞는 단독 후보로 등록 전 교통편 재확인'};
    for (const [key,value] of Object.entries(fields)) await card.locator('[data-key="' + key + '"]').fill(value);
    await card.getByRole('checkbox').check();
    await card.locator('[data-key="checkedAt"]').fill('2026-12-02');
    await expect(card.getByRole('checkbox')).not.toBeChecked();
    await card.getByRole('checkbox').check();
    await board.getByRole('button',{name:'외부 상담 추가'}).click();
    await board.getByRole('button',{name:'후속 상담 추가'}).click();
    const entry = board.locator('#consultingFollowUps');
    await entry.getByRole('combobox',{name:'상담 상대'}).selectOption('guardian');
    await entry.getByLabel('내부 메모 (담당자용)').fill('관리자 검토 전용');
    await expect(entry.getByRole('checkbox')).toBeDisabled();
    await board.getByRole('button',{name:'기록만 저장'}).click();
    await expect(board.locator('#consultingFollowUpStatus')).toContainText('후속 기록을 저장했습니다');
    expect(await page.evaluate(() => window.__reportSource.ws.summary.content.strategy)).toBeUndefined();
    await expect(card.locator('[data-key="school"]')).toHaveValue(fields.school);
    await expect(board.locator('#consultingStrategyReviewLine')).not.toContainText('관리자 검토 전용');
    await board.getByRole('button',{name:'전략 확정하고 후보 비교'}).click();
    await page.locator('#consultingStrategyFinal').getByRole('button',{name:'확인 후 저장'}).click();
    await expect(page.locator('#consultingReportSummaryMeta')).toContainText('버전 3');
    await openReportStage(page,'strategy');
    await expect(type).toHaveValue('vocational');
    await expect(card.locator('[data-key="checkedAt"]')).toHaveValue('2026-12-02');
    await expect(card.getByRole('checkbox')).toBeChecked();
    await type.selectOption('regular');
    await expect(vocational).toBeHidden();
    await expect(board.locator('#consultingStrategyTransfer')).toContainText(fields.school);
    await type.selectOption('mixed');
    await expect(card.locator('[data-key="school"]')).toHaveValue(fields.school);
    await openNativeDisclosure(board.locator('#consultingStrategyPlan'));
    await board.getByRole('button',{name:'가군 후보 추가'}).click();
    await board.getByLabel('가군 대학',{exact:true}).fill('예시대학교');
    await board.getByLabel('학생과 확인한 상태').selectOption('agreed');
    await board.getByRole('button',{name:'전략 확정하고 후보 비교'}).click();
    await page.locator('#consultingStrategyFinal').getByRole('button',{name:'확인 후 저장'}).click();
    await expect(page.locator('#consultingReportSummaryMeta')).toContainText('버전 4');
    const saved = await page.evaluate(() => window.__reportSource.ws.summary.content);
    expect(saved.strategy).toMatchObject({reportType:'mixed',confirmed:true,choices:[{group:'ga',school:'예시대학교',status:'agreed',major:''}],
        vocational:[{school:fields.school,checkedAt:'2026-12-02',confirmed:true}]});
    expect(saved.followUps[0]).toMatchObject({party:'guardian',applied:false});
    expect(saved.meeting.channel).toBe('site');
});

function chatPlanFixture() {
    const ga = {group:'ga',school:'숙명여자대학교',major:'행정학과',campus:'',refs:['M1','M2']};
    const na = {group:'na',school:'서울시립대학교',major:'경영학부',campus:'',refs:['M1','M2']};
    const first = {id:'M1',role:'counselor',text:'가군 숙대 행정학과, 나군 시립대 경영학부 어떠세요?',groups:['ga','na'],flags:['check'],choices:[ga,na]};
    const reply = {id:'M2',role:'student',text:'네 좋아요',groups:[],flags:[],choices:[]};
    const last = {id:'M3',role:'student',text:'나군은 일단 빼주세요',groups:['na'],flags:['change'],choices:[]};
    return {needsReview:true,reviewed:false,count:3,total:3,next:null,all:false,groups:['ga','na'],rows:[first,reply,last],
        latest:[{group:'ga',count:1,last:first,reply},{group:'na',count:2,last}]};
}

test('기존 상담 정리에서도 군별 대화를 대조하고 학생의 철회와 저장한 후보 변경을 확인한다', async ({page}) => {
    await page.setViewportSize({width:390,height:844});
    await prepare(page,{ conversationPlan:chatPlanFixture(),priorChoice:{group:'ga',school:'기존대학교',major:'사학과',status:'agreed'} });
    await openReportStage(page,'strategy');
    const panel = page.locator('#consultingStrategyConversation');
    await expect(panel.locator('summary').first()).toBeVisible();
    await expect(panel).toContainText('변경·철회 확인');
    await expect(panel).toContainText('기존대학교');
    await expect(panel.getByRole('button',{name:/경영학부 이 후보 선택/,includeHidden:true})).toHaveCount(0);
    await panel.getByRole('region',{name:'가군 결정'}).getByText('변경 검토').click();
    await panel.getByRole('button',{name:/가군 · 숙명여자대학교 · 행정학과 이 후보 선택/}).click();
    await expect(panel.getByRole('button',{name:'가군 확인 완료'})).toBeDisabled();
    await page.locator('#consultingStrategyConfirm').click();
    await expect(page.locator('#consultingStrategyNotice')).toContainText('나군 대화');
    await panel.getByRole('button',{name:'나군 합의 없음 확인'}).click();
    const history = page.locator('#consultingConversationHistory');
    await history.locator('summary').click();
    await history.getByRole('button',{name:'전체 대화 보기'}).click();
    await expect(history).toContainText('전체 대화 3건');
    expect(await panel.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
    await page.locator('#consultingStrategyConfirm').click();
    await page.locator('#consultingStrategyFinal').getByRole('button',{name:'확인 후 저장'}).click();
    await expect(page.locator('#consultingReportSummaryMeta')).toContainText('버전 2');
    const saves = await page.evaluate(()=>window.__reportSource.calls.filter(c=>c.type==='admin_save_report_consultation_summary'));
    expect(saves).toHaveLength(1);
    expect(saves[0].data.reviewedTranscriptHash).toBe('a'.repeat(64));
    expect(saves[0].data.summary.strategy).toMatchObject({confirmed:true,choices:[
        {group:'ga',status:'review',school:'기존대학교'},
        {group:'ga',status:'agreed',school:'숙명여자대학교',major:'행정학과',evidence:'상담 원문 M1, M2'}]});
    await openReportDetails(page,'consultingStrategyConversation');
    await expect(panel.getByRole('button',{name:'가군 확인 완료'})).toBeDisabled();
    await expect(panel.locator('[data-plan-group=ga]')).toContainText('숙명여자대학교 행정학과');
});

test('초안에서 빠진 학과를 발언 근거로 보완하고 나중에 철회된 군은 자동 입력하지 않는다', async ({page}) => {
    await prepare(page,{draft:true,conversationPlan:chatPlanFixture()});
    await expect(page.locator('#consultingReportDraftPreview')).toContainText('숙명여자대학교');
    await openReportDetails(page,'consultingStrategyPlan');
    const choices = page.locator('#consultingStrategyChoices');
    await expect(choices.getByLabel('가군 대학',{exact:true})).toHaveValue('숙명여자대학교');
    await expect(choices.getByLabel('학과·모집단위',{exact:true})).toHaveValue('행정학과');
    await expect(choices.getByLabel('학생과 확인한 상태')).toHaveValue('review');
    await expect(choices.getByLabel('나군 대학',{exact:true})).toHaveCount(0);
    expect(await page.evaluate(()=>window.__reportSource.calls.some(c=>c.type==='admin_save_report_consultation_summary'))).toBe(false);
});

function strategyComparisonFixture() {
    const names = {ga:'가군',na:'나군',da:'다군'};
    const rows = ['숙명여자대학교','경희대학교','홍익대학교'].map((school,index)=>({
        school,group:Object.keys(names)[index],status:'agreed',major:['행정학과','골프산업학과','국어교육과'][index],
        campus:['본교','국제캠퍼스(용인)','서울캠퍼스'][index],track:'수능(일반전형)',unitId:'UNIT_REF_U_KEEP_'+index,evidence:'직접 확인한 메모'
    }));
    const other = '경북대학교';
    const turn = {id:'M22',role:'counselor',text:'전체 대화에만 나올 인사말',flags:[],groups:Object.keys(names),choices:[]};
    const option = (group,school) => ({school,group,campus:'',major:'',refs:[turn.id]});
    const proposal = (key,purpose,schools) => ({id:turn.id,key,role:turn.role,purpose,decisions:schools.flatMap((school,i)=>{
        const group = rows[i].group;
        return school ? [{group,choices:[option(group,school)],comparison:key==='A' ? [option(group,other)] : [],
            proof:{id:turn.id,role:turn.role,text:names[group]+' '+school+' 검토'}}] : [];
    })});
    const plans = [proposal('A','',[null,rows[1].school]),proposal('B','안정 지원 한 곳',[rows[0].school,other,rows[2].school]),
        proposal('C','안전한 지원 전략',[other,rows[1].school,rows[2].school])];
    return {priorChoice:rows,conversationPlan:{plans,decisions:[],needsReview:true,reviewed:false,groups:Object.keys(names),
        count:1,total:1,rows:[turn],next:null,all:false,latest:[]}};
}

test('상담안 세 가지를 비교하고 학과를 유지하거나 나군만 교체한 뒤 확인하고 저장한다',async ({page},testInfo)=>{
    const fixture = strategyComparisonFixture();
    await prepare(page,fixture);
    await openReportDetails(page,'consultingStrategyConversation');
    const panel = page.locator('#consultingStrategyConversation');
    const group = key=>panel.getByRole('region',{name:key+'군 결정'});
    const preview = key=>panel.getByRole('button',{name:'상담안 '+key+' 미리보기'});
    const current = key=>panel.locator('[data-plan-group='+key+']');
    const state = ()=>page.locator('#consultingStrategyChoices').evaluate(el=>[...el.children].map(row=>row.readStrategyRow()));
    await expect(panel.locator('[aria-pressed=true]')).toHaveCount(0);
    await expect(page.locator('#consultingConversationHistory')).not.toHaveAttribute('open','');
    await preview('A').click();
    await expect(group('가')).toContainText('언급 없음');
    await expect(group('나')).toContainText('기존 학과 유지');
    await expect(group('나')).toContainText('비교 대상 경북대학교');
    await preview('C').click();
    await expect(group('가')).toContainText('→ 경북대학교');
    await expect(group('다')).toContainText('기존 학과 유지');
    await preview('B').click();
    await expect(group('나')).toContainText('→ 경북대학교');
    expect(await state()).toEqual(fixture.priorChoice);
    await group('나').getByText('관련 발언 보기').click();
    await expect(group('나')).toContainText('나군 경북대학교 검토');
    expect(await panel.innerText()).not.toMatch(/M\d+|인사말|홍익대학교 검토/);
    await group('나').getByText('변경 검토').click();
    for (const [width,zoom] of [[320,1],[390,1],[768,1],[1024,1],[1440,1],[1440,2]]) {
        await page.setViewportSize({width,height:920});
        await page.evaluate(z=>document.documentElement.style.zoom=String(z),zoom);
        const layout = await panel.evaluate(el=>{
            const buttons = [...el.querySelectorAll('button,summary')].map(n=>n.getBoundingClientRect()).filter(r=>r.height);
            const overlap = buttons.some((r,i)=>buttons.slice(i+1).some(s=>Math.min(r.right,s.right)>Math.max(r.left,s.left)+1 && Math.min(r.bottom,s.bottom)>Math.max(r.top,s.top)+1));
            return {panel:el.clientWidth,width:el.scrollWidth-el.clientWidth,short:buttons.filter(r=>r.height<43.9).length,overlap};
        });
        expect(layout).toMatchObject({overlap:false,short:0});
        expect(layout.width).toBeLessThanOrEqual(1);
        expect(layout.panel).toBeGreaterThanOrEqual(210);
        if ((width===390 || width===1440) && zoom===1) await panel.screenshot({scale:'css',path:testInfo.outputPath('decisions-'+width+'.png')});
    }
    await page.evaluate(()=>document.documentElement.style.zoom='1');
    await page.setViewportSize({width:390,height:844});
    await openReportDetails(page,'consultingStrategyPlan');
    const comparison=page.locator('#consultingStrategyPlan').getByRole('combobox',{name:'플랜 B에서 먼저 비교할 대안'});
    await comparison.selectOption('C');
    await expect(comparison).toHaveValue('C');
    const change = group('나').getByRole('button',{name:/경북대학교 대학만 지정/});
    await change.click();
    await expect(current('na')).toContainText('경북대학교');
    await expect(current('na')).not.toContainText('골프산업학과');
    await group('나').getByRole('button',{name:'나군 되돌리기'}).click();
    await expect(current('na')).toContainText('골프산업학과');
    await group('나').getByText('변경 검토').click();
    await change.click();
    for (const key of ['가','다']) await group(key).getByRole('button',{name:key+'군 유지'}).click();
    const confirm = page.locator('#consultingStrategyConfirm');
    const final = page.locator('#consultingStrategyFinal');
    await confirm.click();
    await expect(final).toContainText('경북대학교');
    await expect(final).toContainText('B 비교 우선순위 · 상담안 C');
    await final.getByRole('button',{name:'계속 수정'}).click();
    expect(await page.evaluate(()=>window.__reportSource.calls.some(c=>c.type==='admin_save_report_consultation_summary'))).toBe(false);
    await confirm.click();
    await final.getByRole('button',{name:'확인 후 저장'}).click();
    await expect(page.locator('#consultingReportSummaryMeta')).toContainText('버전 2');
    await openReportDetails(page,'consultingStrategyPlan');
    await expect(comparison).toHaveValue('C');
    await openReportDetails(page,'consultingStrategyConversation');
    const after = await state();
    expect(after.filter(x=>x.status==='agreed')).toHaveLength(3);
    expect(after).toEqual(expect.arrayContaining([fixture.priorChoice[0],fixture.priorChoice[2],{...fixture.priorChoice[1],status:'review'},
        expect.objectContaining({group:'na',school:'경북대학교',major:'',track:'',campus:'',unitId:'',status:'agreed'})]));
    await expect(group('나').getByRole('button',{name:'나군 확인 완료'})).toBeDisabled();
    await expect(page.locator('#consultingConversationHistory')).not.toHaveAttribute('open','');
});

test('상담안에서 학과 찾기로 교체해도 기존 전형을 되돌리고 다른 군의 결정을 유지한다',async ({page})=>{
    const fixture = strategyComparisonFixture();
    const review = fixture.conversationPlan;
    review.plans[1].decisions[1].choices[0].school = '연세대학교';
    review.preference = {key:'B',proof:{role:'student',id:'M23',text:'B안으로 할게요'}};
    await prepare(page,fixture);
    await openReportDetails(page,'consultingStrategyConversation');
    const panel = page.locator('#consultingStrategyConversation');
    await expect(panel.getByRole('button',{name:'상담안 B 미리보기'})).toHaveAttribute('aria-pressed','true');
    const na = panel.getByRole('region',{name:'나군 결정'});
    await panel.getByRole('button',{name:'가군 유지'}).click();
    await na.getByText('변경 검토',{exact:true}).click();
    await na.getByRole('button',{name:'나군 연세대학교 학과 찾기'}).click();
    const row = page.locator('#consultingStrategyChoices [data-group=na]').last();
    await expect(row.getByRole('searchbox')).toHaveValue('연세대학교');
    await row.getByRole('region',{name:'나군 후보 검색 결과'}).getByRole('button',{name:/연세대학교 사학과/}).click();
    await expect(row.getByLabel('학과·모집단위',{exact:true})).toHaveValue('사학과');
    await row.getByRole('button',{name:/이 후보로 변경/}).click();
    await expect(na.locator('[data-plan-group]')).toContainText('연세대학교 신촌캠퍼스 사학과 일반전형');
    await na.getByRole('button',{name:'나군 되돌리기'}).click();
    await expect(na.locator('[data-plan-group]')).toContainText('골프산업학과');
    await expect(panel.getByRole('button',{name:'가군 확인 완료'})).toBeDisabled();
    await na.getByRole('button',{name:'나군 학과 지정 해제'}).click();
    await expect(na.locator('[data-plan-group]')).not.toContainText('골프산업학과');
    await na.getByRole('button',{name:'나군 되돌리기'}).click();
    await expect(na.locator('[data-plan-group]')).toContainText('골프산업학과');
    expect(await page.evaluate(()=>window.__reportSource.calls.some(c=>c.type==='admin_save_report_consultation_summary'))).toBe(false);
});

test('지원 범위에서 나군 사례만 비교하고 취소·교체·복원하며 모바일에서도 버튼이 겹치지 않는다', async ({page},testInfo)=>{
    await prepare(page,{facts:true,withFactsResult:true,withContent:true,portfolio:true,baseline:'included',consulted:true});
    const evidence=page.locator('.consulting-report-comparison');
    await expect(evidence).toContainText('상담안 C · 가군 부분 반영');
    await expect(evidence).toContainText('관련 학과를 직접 확인하세요');
    await expect(evidence).toContainText('모두 위험 구간');
    const section=page.getByRole('region',{name:'지원 범위 사례'});
    await expect(section).toContainText('같은 생활권');
    await expect(section).toContainText('실제 통학 시간은 경로 확인 필요');
    for (const width of [320,390,768,1440]) {
        await page.setViewportSize({width,height:900});
        expect(await evidence.evaluate(n=>n.clientWidth>0 && n.scrollWidth<=n.clientWidth+1)).toBe(true);
        if(width===320) await evidence.screenshot({path:testInfo.outputPath('consultation-b.png')});
    }
    await expect(section).toContainText('학생 PDF 3쪽 반영');
    const na=section.getByRole('article',{name:'나군 사례 1'});
    const edit=na.getByRole('button',{name:'나군 사례 1 바꾸기'});
    const dialog=page.getByRole('dialog',{name:'나군 사례 1 바꾸기'});
    const inspect=async root=>{
        const ok=await root.evaluate(node=>{
            const list=[...node.querySelectorAll('button,input')].map(b=>b.getBoundingClientRect()).filter(b=>b.width);
            return node.scrollWidth<=node.clientWidth+1 && list.every((r,i)=>r.height>=43 && !list.slice(i+1).some(b=>
                r.right>b.left+1 && r.left<b.right-1 && r.bottom>b.top+1 && r.top<b.bottom-1));
        });
        expect(ok).toBe(true);
    };
    const getPlans=()=>page.evaluate(()=>{const r=window.__reportSource.ws.reportFacts.record.result;return [r.planA,r.planB,r.planC];});
    const plans=await getPlans();
    for (const width of [1440,1024,768,390,320]) {
        await page.setViewportSize({width,height:860});
        await inspect(section);
        await edit.click();
        await expect(dialog).toBeVisible();
        await dialog.getByRole('searchbox').fill('새로운대');
        await dialog.getByRole('searchbox').press('Enter');
        const list=dialog.getByRole('group',{name:'같은 군 사례 검색 결과'});
        await expect(list).toContainText('실기 확인 필요');
        await inspect(dialog);
        await list.getByRole('button',{name:/새로운대학교/}).click();
        await expect(dialog).toContainText('1개 감소');
        await inspect(dialog);
        if (width===390 || width===1440) await page.screenshot({path:testInfo.outputPath('comparison-'+width+'.png'),scale:'css'});
        if (width===320) {
            const score=dialog.locator('details').first();
            await score.locator('summary').first().click();
            await expect(score.locator('.consulting-report-fact-card')).toBeVisible();
            await inspect(dialog);
            await score.locator('summary').first().click();
        }
        if (width===1440) {
            await page.evaluate(()=>document.documentElement.style.zoom='2');
            await inspect(dialog);
            await page.evaluate(()=>document.documentElement.style.zoom='');
        }
        if (width!==320) await dialog.getByRole('button',{name:'취소'}).click();
    }
    const save=dialog.getByRole('button',{name:'사례 교체 저장'});
    await save.click();
    await expect(dialog.getByRole('status')).toContainText('이유');
    const reason=dialog.getByRole('textbox',{name:/변경 사유/});
    await reason.fill('학과 선호를 함께 비교');
    await page.evaluate(()=>{window.__reportSource.failBaseline=true;});
    await save.click();
    await expect(dialog.getByRole('status')).toContainText('바뀌었습니다');
    await expect(reason).toHaveValue('학과 선호를 함께 비교');
    await page.evaluate(()=>{window.__reportSource.failBaseline=false;});
    await save.click();
    await expect(na).toContainText('직접 선택');
    await expect(na).toContainText('새로운대학교');
    expect(await getPlans()).toEqual(plans);
    await na.getByRole('button',{name:/자동 선정으로 복원/}).click();
    const restore=page.getByRole('dialog',{name:'나군 사례 1 복원'});
    await restore.getByRole('button',{name:'원본으로 복원'}).click();
    await expect(na).toContainText('합성대학교 1');
    await expect(na).not.toContainText('직접 선택');
    expect(await getPlans()).toEqual(plans);
    const calls=await page.evaluate(()=>window.__reportSource.calls.filter(c=>/baseline(Apply|Restore)/.test(c.data?.action)).map(c=>c.data));
    expect(calls.map(x=>x.action)).toEqual(['baselineApply','baselineApply','baselineRestore']);
    expect(calls[1]).toMatchObject({unitId:'UNIT_NEW_NA',currentId:'UNIT_TEST_001',position:0,reason:'학과 선호를 함께 비교'});
});

test('지원 범위가 PDF에 없는 서식은 참고용으로만 표시한다',async({page})=>{
    await prepare(page,{facts:true,withFactsResult:true,withContent:true,portfolio:true,baseline:'excluded'});
    const section=page.getByRole('region',{name:'지원 범위 사례'});
    await expect(section).toContainText('현재 PDF 서식에서 제외');
    await expect(section.getByRole('button')).toHaveCount(0);
});

test('합의 대조 보기에서 탭에 관계없이 다른 자리로 이동하고 해당 군의 후보 비교를 연다', async ({page},testInfo)=>{
    await prepare(page,{facts:true,withFactsResult:true,portfolio:true,agreementPending:true});
    const action=page.getByRole('button',{name:'합의 대조 보기',exact:true});
    const panel=page.locator('#consultingReportAgreementReview');
    for (const width of [1440,390,320]) {
        await page.setViewportSize({width,height:850});
        if (width===390) await openReportStage(page,'strategy');
        await action.click();
        await expect(panel.locator('summary')).toBeFocused();
        await expect(panel.locator('summary')).toBeInViewport();
        await expect(panel).toContainText('학생과 합의한 후보 · 경희대학교 · 골프산업학과');
        await expect(panel).toContainText('현재 후보 · 합성대학교 1');
        expect(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
        if (width===390) await page.screenshot({path:testInfo.outputPath('agreement-390.png')});
        await panel.getByRole('button',{name:'B안 나군 후보 비교'}).click();
        const editor=page.getByRole('dialog',{name:'B안 나군 후보 비교'});
        await expect(editor).toBeVisible();
        await editor.getByRole('button',{name:'후보 비교 닫기'}).click();
        await panel.locator('summary').click();
    }
});

test('직접 선택한 전형은 한 번에 저장하고 다시 불러온다',async ({page})=>{
    await page.setViewportSize({width:390,height:850});
    await prepare(page,{facts:true,withFactsResult:true,portfolio:true,checkReview:true});
    const slot=page.locator('[data-portfolio-slot="B.na"]');
    await slot.getByRole('button',{name:'B안 나군 후보 바꾸기',exact:true}).click();
    const edit=page.getByRole('dialog',{name:'B안 나군 후보 비교'});
    await edit.getByRole('list',{name:'모집군 대학 목록'}).getByRole('button',{name:'새로운대학교'}).click();
    const units=edit.getByRole('list',{name:'대학·학과 검색 결과'});
    await expect(units).not.toContainText('점수 기준 확인 필요');
    await units.getByRole('button',{name:/경영학과.*점수 비교/}).click();
    const comparison = edit.locator('#consultingReportPortfolioComparison');
    await expect(comparison).toContainText('811.23점');
    await expect(comparison).not.toContainText(/70%|추정|참고선|점수 기준|모집 자료|산출하지/);
    await expect(comparison.locator('a')).toHaveCount(0);
    await expect(edit.getByRole('checkbox',{name:/전형 조건을 확인/})).toHaveCount(0);
    await edit.getByRole('button',{name:'이 후보 저장'}).click();
    await expect(edit).toBeHidden();
    await expect(slot).toContainText('새로운대학교');
    await expect(slot).not.toContainText(/70%|추정|참고선|점수 기준|모집 자료|산출하지/);
    await expect(slot.locator('a')).toHaveCount(0);
    const sent=await page.evaluate(()=>window.__reportSource.calls.filter(x=>x.data?.action==='keepConditional'));
    expect(sent).toHaveLength(1);
    expect(sent[0].data).toMatchObject({plan:'B',group:'na',confirmed:true,previewDigest:'review-v1'});
});

test('이전 서버의 저장 불가 응답은 다운로드 없이 새로고침하고 갱신 전 확인을 받는다', async ({ page }) => {
    await page.setViewportSize({width: 360, height: 800});
    await prepare(page, { facts:true, withFactsResult:true, portfolio:true, checkReview:'old' });
    const slot = page.locator('[data-portfolio-slot="B.na"]');
    await slot.getByRole('button', {name:'B안 나군 후보 바꾸기', exact:true}).click();
    const edit = page.getByRole('dialog', {name:'B안 나군 후보 비교'});
    await edit.getByRole('list', {name:'모집군 대학 목록'}).getByRole('button', {name:'새로운대학교'}).click();
    const units = edit.getByRole('list', {name:'대학·학과 검색 결과'});
    await units.getByRole('button', {name:/경영학과.*점수 비교/}).click();
    const comparison = edit.locator('#consultingReportPortfolioComparison');
    await expect(comparison).toContainText('보고서 서버 업데이트가 필요합니다');
    await expect(comparison.locator('a')).toHaveCount(0);
    await expect(comparison).not.toContainText(/70%|참고선|추정|모집 자료|점수 기준/);
    await expect(comparison.getByRole('button', {name:/후보.*저장/})).toHaveCount(0);
    await page.evaluate(() => {
        const ws = window.__reportSource.ws;
        ws.sourceStatus = {status:'stale', reasons:['입시자료·계산 기준']};
        ws.readiness.canFreeze = true;
        Object.assign(ws.reportFacts, {status:'stale', canEditPortfolio:false, canCalculate:false});
    });
    await comparison.getByRole('button', {name:'작성 기준 새로고침'}).click();
    await expect(edit).toBeHidden();
    const recalculate = page.getByRole('button', {name:'작성 기준 갱신 후 다시 계산'});
    await expect(recalculate).toBeVisible();
    await expect(page.locator('#consultingReportNextMessage')).toContainText('초기화될 수 있습니다');
    page.once('dialog', dialog => dialog.dismiss());
    await recalculate.click();
    expect(await page.evaluate(() => window.__reportSource.calls.some(c => /freeze|calculate/.test(c.type)))).toBe(false);
    page.once('dialog', dialog => dialog.accept());
    await recalculate.click();
    await expect.poll(() => page.evaluate(() => window.__reportSource.calls.filter(c => /freeze|calculate/.test(c.type)).map(c=>c.type)))
        .toEqual(['admin_freeze_report_source','admin_calculate_report_facts']);
});

test('후보 저장 직전 작성 자료가 바뀌면 저장 성공 표시 없이 새로고침을 제공한다', async ({ page }) => {
    await prepare(page, {facts:true, withFactsResult:true, portfolio:true, selectionConflict:true});
    const slot = page.locator('[data-portfolio-slot="B.na"]');
    await slot.getByRole('button', {name:'B안 나군 후보 바꾸기', exact:true}).click();
    const edit = page.getByRole('dialog', {name:'B안 나군 후보 비교'});
    await edit.getByRole('list', {name:'모집군 대학 목록'}).getByRole('button', {name:'새로운대학교'}).click();
    await edit.getByRole('list', {name:'대학·학과 검색 결과'}).getByRole('button', {name:/경영학과.*점수 비교/}).click();
    const save = edit.getByRole('button', {name:'이 후보 저장', exact:true});
    await save.click();
    await expect(edit.locator('#consultingReportPortfolioStatus')).toContainText('작성 자료가 바뀌었습니다');
    await expect(save).toHaveCount(0);
    await edit.getByRole('button', {name:'작성 기준 새로고침'}).click();
    await expect(edit).toBeHidden();
    await expect(slot).not.toContainText('새로운대학교');
    await expect(slot).not.toContainText('저장했습니다');
});

test('목록에서 보류된 A안 나군도 정식 계산 결과가 오면 한 번에 저장하고 다시 불러온다', async ({ page }) => {
    await page.setViewportSize({width:320, height:720});
    await prepare(page, {facts:true, withFactsResult:true, portfolio:true, withContent:true, legacyPortfolio:true, planCAlternatives:true, pendingList:true});
    const id = await page.evaluate(() => {
        const state = window.__reportSource;
        const base = state.factResult.facts.find(f => f.referenceComparison);
        const recordId = 'U_' + 'd'.repeat(16);
        state.portfolioCandidate = {
            ...base, admissionGroup:'na', universityName:'예시대학교', admissionUnitName:'골프산업학과', campusName:'국제캠퍼스',
            admissionUnitId:'UNIT_REF_' + recordId.toUpperCase(), universityId:'UNIV_NEW', convertedScore:430.524,
            scoreDelta:2.808, scoreScope:'csat_component', referenceComparison:{
                ...base.referenceComparison, recordId, major:'골프산업학과', convertedScore:430.524,
                passReference:427.716, registered70Reference:428.94, assumptions:['comparison_registered70'], referenceIndex:77,
                offerEstimate:{...base.referenceComparison.offerEstimate, scope:'csat_component', low:74, percent:77, high:80}
            }
        };
        return state.portfolioCandidate.admissionUnitId;
    });
    const slot = page.locator('[data-portfolio-slot="A.na"]');
    await slot.getByRole('button', {name:'A안 나군 후보 선택', exact:true}).click();
    const edit = page.getByRole('dialog', {name:'A안 나군 후보 비교'});
    await edit.getByLabel('대학·캠퍼스·학과', {exact:true}).fill('예시대 골프');
    await edit.getByRole('button', {name:'검색', exact:true}).click();
    const units = edit.getByRole('list', {name:'대학·학과 검색 결과'});
    await units.getByRole('button', {name:/예시대학교.*골프산업학과.*점수 비교/}).click();
    const pane = edit.locator('#consultingReportPortfolioComparison');
    await expect(pane).toContainText('약 77%');
    await expect(pane).not.toContainText(/70%|추정|참고선|428.94|점수 기준/);
    await expect(pane.locator('a,input')).toHaveCount(0);
    await expect(pane.getByRole('article')).toHaveCount(1);
    const save = pane.getByRole('button', {name:'이 후보 저장', exact:true});
    await expect(save).toBeInViewport();
    await save.click();
    await expect(edit).toBeHidden();
    await expect(slot).toContainText('골프산업학과');
    await page.getByRole('button', {name:'작성 자료 새로고침'}).click();
    await expect(slot).toContainText('약 77%');
    await expect(slot).not.toContainText(/70%|추정|참고선|428.94|점수 기준/);
    const edits = await page.evaluate(() => window.__reportSource.calls.filter(c => c.type === 'admin_edit_report_portfolio'));
    expect(edits.map(({data}) => [data.action, data.plan, data.group, data.unitId])).toEqual([['preview','A','na',id],['select','A','na',id]]);
});

test('전문대 검색과 상담 선택이 같은 카드에 자동 입력되고 병행 전환 후에도 유지된다', async ({page})=>{
    await page.setViewportSize({width:320,height:780});
    await prepare(page,{collegeDirectory:{
        schools:[{school:'인하공업전문대학',aliases:['인하공전','인하공업전문대학'],region:'인천',majors:['컴퓨터정보과','기계공학과']},
            {school:'동양미래대학교',aliases:['동양미래대학교','동양미래대'],region:'서울',majors:['실내건축디자인과']}],
        suggestions:[{school:'동양미래대학교',major:'실내건축디자인과',sources:['1지망','서면상담']}]
    }});
    await openReportStage(page,'strategy');
    const board = page.locator('#consultingReportStrategyBoard');
    const area = board.locator('#consultingVocationalChoices');
    const type = board.getByRole('combobox',{name:'보고서 유형',exact:true});
    await type.selectOption('vocational');
    await area.getByRole('button',{name:/1지망 · 서면상담 · 동양미래대학교/}).click();
    const rows = area.locator('[data-vocational]');
    await expect(rows.first().getByLabel('학과',{exact:true})).toHaveValue('실내건축디자인과');
    await area.getByRole('searchbox',{name:'전문대·학과 검색',exact:true}).fill('인하공전 컴퓨터');
    const options = area.getByRole('group',{name:'전문대 학과 검색 결과'});
    await options.getByRole('button',{name:/인하공업전문대학 · 컴퓨터정보과/}).click();
    await expect(rows).toHaveCount(2);
    const second=rows.nth(1);
    await expect(second.getByLabel('대학',{exact:true})).toHaveValue('인하공업전문대학');
    await expect(second.getByLabel('학과',{exact:true})).toHaveValue('컴퓨터정보과');
    await second.getByRole('checkbox').check();
    await type.selectOption('mixed');
    await second.getByText('대학·학과 다시 검색').click();
    await second.getByRole('searchbox').fill('기계');
    page.once('dialog',d=>d.accept());
    await second.getByRole('group',{name:'전문대 학과 검색 결과'}).getByRole('button',{name:/기계공학과/}).click();
    await expect(second.getByLabel('학과',{exact:true})).toHaveValue('기계공학과');
    await expect(second.getByRole('checkbox')).not.toBeChecked();
    await expect(rows.first().getByLabel('학과',{exact:true})).toHaveValue('실내건축디자인과');
    expect(await area.evaluate(a=>a.scrollWidth-a.clientWidth)).toBeLessThanOrEqual(1);
});

test('예상 합격선 수정은 두 지원안과 비교 사례에 함께 반영되고 복원된다',async({page})=>{
    await prepare(page,{facts:true,withFactsResult:true,portfolio:true,baseline:'included',planCAlternatives:true,cutoff:true});
    await page.setViewportSize({width:360,height:800});
    const plan=page.locator('[data-portfolio-slot="A.ga"]'), other=page.locator('[data-portfolio-slot="B.ga"]');
    const example=page.locator('[data-example="ga0"]');
    await plan.getByRole('button',{name:'A안 가군 예상 합격선 수정'}).click();
    const dialog=page.getByRole('dialog',{name:'예상 합격선 수정'});
    const input=dialog.getByLabel('새 예상 합격선 (점)');
    const save=dialog.getByRole('button',{name:'합격선 저장'});
    await input.fill('1001');
    await expect(save).toBeDisabled();
    await input.fill('890.123');
    await expect(dialog).toContainText('62% · 적정');
    await expect(dialog).toContainText('A안 · B안 · 지원 범위 사례');
    expect(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1)).toBe(true);
    await save.click();
    for (const row of [plan,other,example]) {
        await expect(row).toContainText('890.123');
        await expect(row).toContainText('약 62%');
        await expect(row).toContainText('+5.48점');
    }
    await example.getByRole('button',{name:'가군 사례 1 예상 합격선 수정'}).click();
    await dialog.getByRole('button',{name:'원래 값으로 복원'}).click();
    await expect(dialog).toContainText('2% · 위험');
    await save.click();
    await expect(plan).toContainText('968.88');
    await expect(other).toContainText('약 2%');
    await expect(example).toContainText('968.88');
});

test('본문 초안만 허용한 접수에서 보고서 생성은 요청을 한 번 보내고 대기 상태로 전환한다', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 427, height: 840 });
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, portfolio: true, draftOnly: true });
    await openReportStage(page, 'preview');
    const next = page.locator('#consultingReportNextAction');
    await expect(next).toHaveAccessibleName('본문 초안 생성');
    await expect(page.locator('#consultingReportGenerationHint')).toContainText('A·B안의 위험 배분');
    await expect(page.locator('#consultingReportGenerationHint')).toContainText('B안 다군');
    await expect(page.locator('#consultingReportGenerateContent')).toBeHidden();
    await next.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('draft-only-427.png'), scale: 'css' });
    await page.evaluate(() => { window.__reportSource.deferContent = true; });
    await next.click();
    await expect.poll(async () => (await memoCalls(page, 'admin_queue_report_content')).length, { timeout: 2000 }).toBe(1);
    await expect(next).toBeDisabled();
    await expect(page.locator('#consultingReportContentStatus')).toContainText('본문 생성을 요청하고 있습니다.');
    await page.evaluate(() => window.__reportSource.resolveContent());
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    expect(await memoCalls(page, 'admin_queue_report_content')).toEqual([{
        caseId, expectedCaseRevision: 7, sourceDigest: 'sha256:' + 'b'.repeat(64), factsDigest: 'sha256:' + 'b'.repeat(64), retry: false
    }]);
    expect(await memoCalls(page, 'admin_change_report_review_lock')).toHaveLength(0);
    expect(await memoCalls(page, 'admin_queue_report_pdf')).toHaveLength(0);
});

test('본문 초안 요청 후 상태 조회가 실패하면 재접수 없이 상태만 다시 확인한다', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, portfolio: true, draftOnly: true });
    await page.evaluate(() => { window.__reportSource.failContentGet = true; });
    await page.getByRole('button', { name: '이 포트폴리오로 본문 초안 생성', exact: true }).click();
    const status = page.locator('#consultingReportContentStatus');
    await expect(status).toContainText('생성 상태를 확인할 수 없습니다.');
    const next = page.locator('#consultingReportNextAction');
    await expect(next).toHaveAccessibleName('생성 상태 다시 확인');
    await expect(page.locator('#consultingReportGenerateFromPortfolio')).toBeDisabled();
    await expect(page.locator('#consultingReportGenerateContent')).toBeDisabled();
    expect(await next.evaluate(el => el.parentElement.scrollWidth - el.parentElement.clientWidth)).toBeLessThanOrEqual(1);
    await next.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath('draft-refresh-320.png'), scale: 'css' });
    await page.evaluate(() => { window.__reportSource.failContentGet = false; });
    await next.click();
    await expect(status).toContainText('생성 대기 중');
    expect(await memoCalls(page, 'admin_queue_report_content')).toHaveLength(1);
});

test('본문 초안 생성 실패는 재시도할 수 있고 검수용 PDF 조건을 충족하지 않은 초안은 플랜 확인으로 안내한다', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, contentStatus: 'failed', draftOnly: true });
    const next = page.locator('#consultingReportNextAction');
    await expect(next).toHaveAccessibleName('본문 초안 생성 재시도');
    await next.click();
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    expect(await memoCalls(page, 'admin_queue_report_content')).toEqual([expect.objectContaining({ retry: true })]);
    expect(await memoCalls(page, 'admin_get_report_revision_workspace')).toHaveLength(0);
    await page.evaluate(() => {
        Object.assign(window.__reportSource.ws.reportContent, { status: 'completed', canRequestRevision: true,
            record: { revision: 1, contentDigest: 'sha256:' + 'c'.repeat(64), content: { numericalReady: false, warnings: [], pages: [], evidence: [], disclaimer: '내부 확인용' } } });
    });
    await page.locator('#consultingReportRefreshContent').click();
    await expect(next).toHaveAccessibleName('지원 포트폴리오 확인');
    await expect(page.locator('#consultingReportRevisionCount')).toHaveText('미처리 0건 · 현재 본문 1');
    await next.click();
    await expect(page.locator('#consultingReportFactsTitle')).toBeFocused();
    expect(await memoCalls(page, 'admin_queue_report_content')).toHaveLength(1);
});

test('본문 초안 권한이 없거나 검수판이 잠긴 접수는 일반 초안으로 전환하지 않는다', async ({ page }) => {
    await prepare(page, { facts: true, withFactsResult: true, withContent: true, draftOnly: true });
    for (const fields of [{ canGenerate: false }, { canGenerate: true, reviewLock: { owner: '담당자', expiresAt: '2099-01-01T00:00:00Z' } },
        { reviewLock: null, shared: true, reviewGeneration: { mode: 'blocked' } }]) {
        await page.evaluate(changes => Object.assign(window.__reportSource.ws.reportContent, changes), fields);
        await page.locator('#consultingReportRefreshContent').click();
        await expect(page.locator('#consultingReportNextAction')).not.toHaveAccessibleName('본문 초안 생성');
        await expect(page.locator('#consultingReportGenerateContent')).toBeDisabled();
        await expect(page.locator('#consultingReportGenerateFromPortfolio')).toBeHidden();
    }
    expect(await memoCalls(page, 'admin_queue_report_content')).toHaveLength(0);
});

test('기존 일반 초안은 상담 플랜 유지와 위험 확인을 거쳐 중복 없이 복구한다', async ({page},testInfo)=>{
    await page.setViewportSize({width:390,height:844});
    await prepare(page,{...sharedLayout,generationMode:'initial',exhaustedDraft:true});
    await page.locator('#consultingReportGenerateFromPortfolio').click();
    const panel=page.locator('[data-report-stage="preview"]');
    const create=panel.getByRole('button',{name:'기존 플랜으로 복구 생성',exact:true});
    await expect(page.locator('#consultingStudentStage')).toHaveText('본문 생성 실패');
    await expect(panel.locator('#consultingReportContentStatus')).toContainText('플랜 A 1번째 문단');
    await expect(panel.locator('#consultingReportGenerationHint')).toContainText('A안은 위험 배분');
    const choice=panel.getByRole('checkbox',{name:/합성 대학교/});
    await expect(choice).toBeChecked();
    await expect(choice).toBeDisabled();
    for (const width of [320,390,427,1280]) {
        await page.setViewportSize({width,height:844});
        await expect(create).toBeEnabled();
        await expect.poll(()=>panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        const bounds=await create.boundingBox();
        expect(bounds.height).toBeGreaterThanOrEqual(44);
        const refresh=await panel.getByRole('button',{name:'생성 상태 확인',exact:true}).boundingBox();
        expect(refresh.y>=bounds.y+bounds.height || refresh.x>=bounds.x+bounds.width).toBe(true);
        await panel.evaluate(el=>el.scrollIntoView({block:'center'}));
        await page.screenshot({path:testInfo.outputPath('recovery-'+width+'.png'),scale:'css'});
    }
    await page.setViewportSize({width:390,height:844});
    let message;
    page.once('dialog',async dialog=>{message=dialog.message();await dialog.dismiss();});
    await create.click();
    expect(message).toContain('위험을 확인');
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
    await page.evaluate(()=>{window.__reportSource.deferContent=true;});
    page.once('dialog',dialog=>dialog.accept());
    await create.click();
    await expect.poll(async()=> (await memoCalls(page,'admin_queue_report_content')).length).toBe(1);
    await expect(create).toBeDisabled();
    await page.evaluate(()=>window.__reportSource.resolveContent());
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    await expect(page.locator('#consultingStudentStage')).toHaveText('본문 생성 중');
    await expect(page.locator('#consultingReportGenerateContent')).toBeHidden();
    expect(await memoCalls(page,'admin_queue_report_content')).toEqual([expect.objectContaining({
        riskConfirmed:true,recoverJobId:'REPORT_CONTENT_FAILED',planC:['TEST_PLAN_C'],retry:true,reviewSession:expect.any(String)
    })]);
});

test('본문 길이 한도와 저장한 항목을 구분하고 실패한 플랜부터 이어 쓴다', async ({page},testInfo)=>{
    await page.setViewportSize({width:390,height:844});
    await prepare(page,{facts:true,withFactsResult:true,withContent:true,contentStatus:'completed',withPdf:true,pdfStatus:'failed',sharedReview:true});
    await page.evaluate(()=>{
        const state=window.__reportSource;
        Object.assign(state.ws.reportContent,{status:'failed',record:null,canGenerateReview:true,
            reviewGeneration:{mode:'retry',canChangePlanC:false,changes:[]},
            job:{jobId:'REPORT_CONTENT_SYNTHETIC',status:'failed',attempts:1,retriesRemaining:2,lastErrorCode:'AI_PROVIDER_OUTPUT_LIMIT'}});
        Object.assign(window.__reportSource.pdf,{current:null,job:null});
    });
    const refresh=page.getByRole('button',{name:'PDF 상태 확인',exact:true});
    await refresh.click();
    const status=page.locator('#consultingReportContentStatus');
    const preview=page.locator('[data-report-stage="preview"]');
    await expect(status).toContainText('길이 한도');
    await expect(status).not.toContainText('AI 연결');
    await expect(preview.getByRole('button',{name:'본문 생성 재시도',exact:true})).toBeEnabled();
    await expect(page.locator('#consultingReportPdfStatus')).not.toContainText('AI_PROVIDER_OUTPUT_LIMIT');
    await page.evaluate(()=>{
        window.__reportSource.ws.reportContent.job.sectionProgress={
            completed:['cover','scoreAnalysis','baseline','planA'],current:'planB',remaining:['conclusion'],total:6};
    });
    await refresh.click();
    const list=status.getByRole('list',{name:'항목별 작성 상태'});
    await expect(list.getByRole('listitem')).toHaveCount(6);
    await expect(list.getByText('저장됨',{exact:true})).toHaveCount(4);
    await expect(status).not.toContainText('남은 재시도');
    await expect(page.locator('#consultingReportPdfApproval')).toBeHidden();
    const retry=preview.getByRole('button',{name:'플랜 B 재시도',exact:true});
    for(const width of [320,390,427,1280]){
        await page.setViewportSize({width,height:844});
        await expect(retry).toBeEnabled();
        await expect.poll(()=>status.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await expect.poll(()=>preview.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        const button=await retry.boundingBox(), other=await preview.getByRole('button',{name:'생성 상태 확인'}).boundingBox();
        expect(button.height).toBeGreaterThanOrEqual(44);
        expect(other.y>=button.y+button.height || other.x>=button.x+button.width).toBe(true);
        await retry.evaluate(el=>el.scrollIntoView({block:'center'}));
        await page.screenshot({path:testInfo.outputPath('sections-'+width+'.png'),scale:'css'});
    }
    await retry.click();
    await expect(status).toContainText('생성 대기 중');
    const requests=await memoCalls(page,'admin_queue_report_content');
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({retry:true,reviewSession:expect.any(String)});
    await page.evaluate(()=>{
        Object.assign(window.__reportSource.ws.reportContent,{status:'processing',job:{status:'processing',
            sectionProgress:{completed:['cover','scoreAnalysis','baseline','planA','planB'],current:'conclusion',remaining:[],total:6}}});
    });
    await refresh.click();
    await expect(status).toContainText('5/6개 저장');
    await expect(status).toContainText('최종 권고 작성 중');
    await expect(retry).toBeHidden();
    await page.evaluate(()=>{
        const ws=window.__reportSource.ws.reportContent;
        Object.assign(ws,{status:'failed',canGenerate:false,canGenerateReview:false,reviewGeneration:{mode:'blocked',changes:[]}});
        Object.assign(ws.job,{status:'failed',retriesRemaining:0,lastErrorCode:'AI_PROVIDER_OUTPUT_LIMIT'});
    });
    await refresh.click();
    await expect(status).toContainText('현재 작성 기준으로 요청할 수 없습니다');
    await expect(page.locator('#consultingReportNextAction')).toHaveAccessibleName('작성 상태 확인');
    await expect(preview.getByRole('button',{name:'최종 권고 재시도'})).toBeHidden();
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(1);
});

const lockFixture = {facts:true,withFactsResult:true,withContent:true,contentStatus:'completed',withPdf:true,pdfStatus:'failed',sharedReview:true,roleLock:true};
test('본인 검수는 새로고침 후 자동으로 이어지고 생성 요청은 재시도 클릭 때 한 번만 전송한다',async({page})=>{
    await page.setViewportSize({width:390,height:844});
    await prepare(page,lockFixture);
    const holder=page.locator('#consultingReportReviewHolder');
    await page.getByRole('button',{name:'검수 시작',exact:true}).click();
    await expect(holder).toContainText('CTO · 나 · 이 탭에서 검수 중');
    const first=(await memoCalls(page,'admin_change_report_review_lock'))[0];
    const initialLock=await page.evaluate(()=>window.__reportSource.ws.reportContent.reviewLock);
    await prepare(page,{...lockFixture,initialLock,reloadReview:true});
    await expect(holder).toContainText('CTO · 나 · 이 탭에서 검수 중');
    const moved=await memoCalls(page,'admin_change_report_review_lock');
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({action:'resume',expectedLock:initialLock.lockRef});
    expect(moved[0].reviewSession).not.toBe(first.reviewSession);
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
    await page.getByRole('button',{name:'본문 생성 재시도',exact:true}).click();
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    expect(await memoCalls(page,'admin_queue_report_content')).toEqual([expect.objectContaining({retry:true,reviewSession:moved[0].reviewSession})]);
});

test('검수자 역할과 이전 탭 복구를 구분하고 본인이 확인한 뒤에만 재시도한다',async({page},testInfo)=>{
    const expiresAt=new Date(Date.now()+600000).toISOString();
    await prepare(page,{...lockFixture,initialLock:{owner:'관리자-1',role:'CTO',mine:true,lockRef:'a'.repeat(64),expiresAt}});
    const holder=page.locator('#consultingReportReviewHolder');
    const resume=page.getByRole('button',{name:'이 탭에서 이어받기',exact:true});
    const retry=page.getByRole('button',{name:'검수 이어받고 본문 재시도',exact:true});
    await expect(holder).toContainText('CTO · 나');
    await expect(holder).not.toContainText('관리자-1');
    for (const width of [320,390,427,1280]) {
        await page.setViewportSize({width,height:844});
        await expect(resume).toBeVisible();
        await expect(retry).toBeEnabled();
        const area=page.locator('#consultingReportReviewControls');
        await expect.poll(()=>area.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        const button=await resume.boundingBox(), text=await holder.boundingBox();
        expect(button.height).toBeGreaterThanOrEqual(44);
        expect(text.y>=button.y+button.height || text.x>=button.x+button.width).toBe(true);
        await resume.evaluate(el=>el.scrollIntoView({block:'center'}));
        await page.screenshot({path:testInfo.outputPath('resume-'+width+'.png'),scale:'css'});
    }
    page.once('dialog',d=>d.dismiss());
    await retry.click();
    expect(await memoCalls(page,'admin_change_report_review_lock')).toHaveLength(0);
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
    page.once('dialog',d=>d.accept());
    await retry.click();
    await expect(page.locator('#consultingReportContentStatus')).toContainText('생성 대기 중');
    const [moved]=await memoCalls(page,'admin_change_report_review_lock');
    expect(moved.action).toBe('resume');
    expect(await memoCalls(page,'admin_queue_report_content')).toEqual([expect.objectContaining({retry:true,reviewSession:moved.reviewSession})]);
    await page.evaluate(expiresAt=>{
        Object.assign(window.__reportSource.pdf,{status:'not_queued',current:null,job:null});
        Object.assign(window.__reportSource.ws.reportContent, {
            reviewLock:{mine:false,role:'CMO',owner:'관리자-1',expiresAt},
            job:{status:'failed',lastErrorCode:'AI_PROVIDER_OUTPUT_LIMIT',retriesRemaining:1},
            status:'failed',canGenerateReview:true,reviewGeneration:{mode:'retry',changes:[],canChangePlanC:false}
        });
    },expiresAt);
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    await expect(holder).toHaveText('CMO님이 검수 중 · 읽기 전용');
    await expect(page.locator('#consultingReportGenerationHint')).toContainText('CMO님이 검수 중입니다.');
    await expect(page.getByRole('button',{name:'본문 생성 재시도',exact:true})).toBeDisabled();
    await expect(page.locator('#consultingReportReviewStart')).toBeDisabled();
});

test('플랜 A 길이 초과로 멈춘 검수판은 앞 세 항목을 유지하고 횟수 제한 없이 이어 쓴다',async({page},testInfo)=>{
    await prepare(page,lockFixture);
    const panel=page.locator('[data-report-stage="preview"]');
    const status=page.locator('#consultingReportContentStatus');
    const refresh=page.getByRole('button',{name:'PDF 상태 확인',exact:true});
    const queue=()=>memoCalls(page,'admin_queue_report_content');
    const fail=async current=>{
        await page.evaluate(current=>{
            const state=window.__reportSource, a=current==='planA';
            Object.assign(state.pdf,{status:'not_queued',current:null,job:null});
            Object.assign(state.ws.reportContent,{
                status:'failed',record:null,canGenerateReview:true,
                reviewGeneration:{mode:'retry',canChangePlanC:false,changes:[]},
                job:{jobId:'REPORT_CONTENT_SYNTHETIC',status:'failed',attempts:2,retriesRemaining:0,
                    canRestorePlanA:a,planAFromFacts:!a,lastErrorCode:'AI_PROVIDER_OUTPUT_LIMIT',
                    sectionProgress:{total:6,current,completed:['cover','scoreAnalysis','baseline',...(a?[]:['planA'])],
                        remaining:a?['planB','conclusion']:['conclusion']}}
            });
        },current);
        await refresh.click();
        await expect(status).not.toContainText(/남은 재시도|마지막 복구 기회|재시도 한도/);
    };
    await fail('planA');
    const recover=panel.getByRole('button',{name:'기존 자료로 플랜 A 복구',exact:true});
    await expect(status.getByText('저장됨',{exact:true})).toHaveCount(3);
    await expect(panel.locator('#consultingReportGenerationHint')).toContainText('조사서 우선순위');
    for (const width of [320,390,427,1280]) {
        await page.setViewportSize({width,height:844});
        await expect(recover).toBeEnabled();
        await expect.poll(()=>panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        expect((await recover.boundingBox()).height).toBeGreaterThanOrEqual(44);
        await recover.evaluate(el=>el.scrollIntoView({block:'center'}));
        await page.screenshot({path:testInfo.outputPath('plan-a-'+width+'.png'),scale:'css'});
    }
    await recover.click();
    await expect(status).toContainText('생성 대기 중');
    for (let i=1;i<=4;i++) {
        await fail('planB');
        await expect(status).toContainText('플랜 A는 확정된 지원 자료');
        await expect(status.getByText('저장됨',{exact:true})).toHaveCount(4);
        expect(await queue()).toHaveLength(i);
        await panel.getByRole('button',{name:'플랜 B 재시도',exact:true}).click();
        await expect(status).toContainText('생성 대기 중');
    }
    const jobs=await queue();
    expect(jobs).toHaveLength(5);
    for(const job of jobs) {
        expect(job).toMatchObject({retry:true,reviewSession:jobs[0].reviewSession,planC:jobs[0].planC});
        expect(job).not.toHaveProperty('recoverJobId');
    }
});

test('최종 권고 검사 후 PDF 준비 중단은 승인자 설정과 저장 상태를 나누고 자동으로 갱신한다', async ({page},testInfo)=>{
    await page.clock.install();
    await prepare(page,{...lockFixture,productionFromDev:'portfolio'});
    await expect(page.locator('#consultingReportEnvironment')).toContainText('운영 접수 · PROD');
    await page.evaluate(()=>{
        const {ws,pdf}=window.__reportSource;
        Object.assign(pdf,{current:null,job:null,status:'not_queued'});
        Object.assign(ws.reportContent,{stage:'PROD',status:'processing',record:null,canGenerateReview:false,
            reviewGeneration:{mode:'running',changes:[]},job:{status:'processing',attempts:1,sectionProgress:{
                total:6,completed:['cover','scoreAnalysis','baseline','planA','planB'],current:'conclusion',remaining:[]}}});
    });
    const status=page.locator('#consultingReportContentStatus');
    await page.clock.fastForward(21000);
    await expect(status).toContainText('최종 권고 작성 중');
    await expect(status.getByRole('progressbar')).toHaveAttribute('value','5');
    await page.evaluate(()=>{
        const content=window.__reportSource.ws.reportContent;
        Object.assign(content,{status:'failed',canGenerateReview:true,reviewGeneration:{mode:'retry',changes:[]},
            approval:{...content.approval,renderBlocker:{code:'REPORT_APPROVAL_ASSIGNMENT_MISSING',message:'승인자 배정 버전이 등록되지 않았습니다.'}}});
        Object.assign(content.job,{status:'failed',lastErrorCode:'AI_CONTENT_RENDER_PRECONDITION'});
    });
    await page.clock.fastForward(5000);
    await expect(status).toContainText('승인자 배정 버전');
    await expect(status).toContainText('검사 통과 · 미저장');
    await expect(status).toContainText('운영 환경');
    await expect(page.locator('#consultingReportGenerateContent')).toBeHidden();
    for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:844});
        expect(await status.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await status.screenshot({path:testInfo.outputPath('progress-'+width+'.png'),scale:'css'});
    }
    await page.evaluate(()=>{delete window.__reportSource.ws.reportContent.approval.renderBlocker;});
    await page.clock.fastForward(13000);
    await expect(status).toContainText('최종 권고만 다시 작성');
    await expect(page.locator('#consultingReportGenerateContent')).toHaveText('최종 권고 재시도');
    await page.evaluate(()=>{window.__reportSource.ws.reportContent.job.finalSaved=true;});
    await page.clock.fastForward(21000);
    await expect(status).toContainText('6/6개 저장');
    const generate = page.locator('#consultingReportGenerateContent');
    await expect(generate).toHaveText('저장한 본문으로 PDF 제작');
    let warning = '';
    page.once('dialog', async dialog => { warning = dialog.message(); await dialog.dismiss(); });
    await generate.click();
    expect(warning).toContain('운영 접수(PROD)');
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
});

test('공동 PDF 승인 시 다른 담당자의 본문 수정과 무관하게 최신 파일을 직접 확인한다', async ({page},testInfo)=>{
    await prepare(page,{...sharedLayout,generationMode:'existing',pdfOwnRole:'CMO',pdfApprovedRoles:['CEO']});
    const panel=page.locator('#consultingReportPdfApproval');
    const hint=panel.locator('#consultingReportPdfViewHint');
    const confirmed=panel.getByRole('checkbox');
    const approve=panel.getByRole('button',{name:'내 역할로 PDF 승인',exact:true});
    const refresh=page.getByRole('button',{name:'PDF 상태 확인',exact:true});
    await page.evaluate(()=>{
        const state=window.__reportSource;
        state.ws.reportContent.reviewLock={owner:'CTO',role:'CTO',mine:false,expiresAt:new Date(Date.now()+600000).toISOString()};
    });
    await refresh.click();
    await expect(page.locator('#consultingReportReviewHolder')).toContainText('CTO님이 본문 수정 중');
    await expect(page.locator('#consultingReportReviewStart')).toBeDisabled();
    await expect(confirmed).toBeDisabled();
    await expect(hint).toContainText('확인하지 않은 페이지');
    for (const width of [320,390,427,1280]) {
        await page.setViewportSize({width,height:900});
        expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
        await panel.screenshot({path:testInfo.outputPath('shared-approval-'+width+'.png')});
    }
    await page.setViewportSize({width:390,height:900});
    await page.locator('#consultingReportPdfCurrent').getByRole('button',{name:'PDF 다운로드',exact:true}).click();
    await expect(confirmed).toBeDisabled();
    await panel.getByRole('button',{name:'최신 PDF 열기'}).click();
    await confirmed.check();
    await expect(approve).toBeEnabled();
    await page.evaluate(()=>{
        const s=window.__reportSource;
        s.pdfFile.artifactId='ARTIFACT_123e4567-e89b-12d3-a456-426614174002';
        s.pdfFile.pdfSha256='sha256:'+'e'.repeat(64);
        s.pdfApprovalTarget='sha256:'+'b'.repeat(64);
        s.pdfApprovedRoles=[];
        s.syncPdfApproval();
    });
    await refresh.click();
    await expect(panel).toContainText('0/3 승인');
    await expect(confirmed).not.toBeChecked();
    await expect(confirmed).toBeDisabled();
    await expect(approve).toBeDisabled();
    await expect(hint).toContainText('확인하지 않은 페이지');
    const pages=page.getByRole('region',{name:'보고서 페이지 검수'});
    for (let n=2;n<=6;n++) {
        await pages.getByRole('combobox',{name:'페이지'}).selectOption(String(n));
        await expect(page.locator('#consultingReportPageFrame')).toHaveAttribute('title',new RegExp('^'+n+'페이지'));
        if(n<6) await expect(confirmed).toBeDisabled();
    }
    await confirmed.check();
    await approve.click();
    await expect(panel).toContainText('1/3 승인');
    await expect(page.locator('#consultingReportApprovalCount')).toHaveText('승인 1/3');
    await expect(hint).toContainText('내 승인이 완료');
    expect(await memoCalls(page,'admin_approve_report_pdf')).toEqual([{caseId:expect.any(String),targetId:'sha256:'+'b'.repeat(64),confirmed:true}]);
    expect(await memoCalls(page,'admin_change_report_review_lock')).toHaveLength(0);
    expect(await memoCalls(page,'admin_publish_report_pdf')).toHaveLength(0);
});

test('공동 PDF 승인 시 편집을 시작하지 않은 담당자에게도 차단 사유와 복구 방법을 알린다',async({page})=>{
    await prepare(page,{...sharedLayout,generationMode:'existing',pdfOwnRole:'CEO'});
    const panel=page.locator('#consultingReportPdfApproval');
    const hint=panel.locator('#consultingReportPdfViewHint');
    await panel.getByRole('button',{name:'최신 PDF 열기'}).click();
    await panel.getByRole('checkbox').check();
    await page.evaluate(()=>{window.__reportSource.failPdfMutation=true;});
    await panel.getByRole('button',{name:'내 역할로 PDF 승인'}).click();
    await expect(hint).toContainText('PDF 상태 확인');
    await expect(panel.getByRole('checkbox')).toBeDisabled();
    await expect(panel.getByRole('checkbox')).not.toBeChecked();
    await page.evaluate(()=>{const s=window.__reportSource;s.pdfBlocked=true;s.syncPdfApproval();});
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    await expect(hint).toContainText('현재 PDF를 다시 확인해주세요');
    await page.evaluate(()=>{const s=window.__reportSource;s.pdfBlocked=false;s.pdfOwnRole=null;s.syncPdfApproval();});
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    await expect(hint).toContainText('조회 전용');
    await expect(panel.getByRole('button',{name:'내 역할로 PDF 승인'})).toHaveCount(0);
});

test('두 번째 PDF 승인 즉시 자동 전송하고 채널별 접수 상태를 구분한다',async({page},testInfo)=>{
    await prepare(page,{...sharedLayout,generationMode:'existing',pdfOwnRole:'CTO',pdfApprovedRoles:['CEO'],autoPublish:true});
    const panel=page.locator('#consultingReportPdfApproval');
    const send=panel.getByRole('button',{name:'승인하고 학생에게 전송',exact:true});
    await expect(panel).toContainText('1/2 승인');
    await expect(panel).toContainText('한 명이 더 승인하면');
    await expect(panel.locator('#consultingReportPdfPublish')).toBeHidden();
    await expect(panel.locator('#consultingReportPdfPair')).toBeHidden();
    await expect(send).toBeDisabled();
    await panel.getByRole('button',{name:'최신 PDF 열기'}).click();
    await panel.getByRole('checkbox',{name:/즉시 전송하는 데 동의/}).check();
    for(const width of [1280,320,390]){
        await page.setViewportSize({width,height:900});
        expect(await panel.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
        await panel.evaluate(node=>node.scrollIntoView({block:'center'}));
        await panel.screenshot({path:testInfo.outputPath('auto-vote-'+width+'.png'),scale:'css'});
    }
    await send.click();
    await expect(panel).toContainText('학생 페이지에 공개했습니다');
    await expect(panel).toContainText('알림 발송 접수 0/3건');
    await expect(panel.getByText('발송 대기',{exact:true})).toHaveCount(3);
    await expect(panel.locator('#consultingReportPdfPublish')).toBeHidden();
    expect(await memoCalls(page,'admin_approve_report_pdf')).toEqual([{caseId:expect.any(String),targetId:expect.any(String),confirmed:true,publishOnSecondApproval:true}]);
    for(const type of ['admin_set_report_pdf_pair_consent','admin_publish_report_pdf','admin_change_report_review_lock']) expect(await memoCalls(page,type)).toHaveLength(0);
    const refresh=page.getByRole('button',{name:'PDF 상태 확인',exact:true});
    await page.evaluate(()=>{
        const [app,kakao,email]=window.__reportSource.pdf.approval.notifications;
        app.status='sent';
        kakao.status='not_queued';
        Object.assign(email,{status:'pending',code:'NOTIFICATION_CONFIGURATION_ERROR'});
    });
    await refresh.click();
    await expect(panel).toContainText('알림 발송 접수 1/3건');
    await expect(panel).toContainText('발송 요청 기록 없음');
    await expect(panel).toContainText('발송 설정 확인 필요');
    await page.evaluate(()=>{
        const a=window.__reportSource.pdf.approval;
        a.notifications.forEach(n=>Object.assign(n,{status:'sent',acceptedAt:'2027-01-03T03:00:00.000Z'}));
    });
    await refresh.click();
    await expect(panel).toContainText('알림 발송 접수 3/3건');
    await expect(panel).not.toContainText('발송 설정 확인 필요');
    await expect(panel).toContainText('수신이나 열람 여부');
    await expect(panel.getByText(/발송 접수 완료 · .*2027/)).toHaveCount(3);
    expect(await panel.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
    await panel.evaluate(node=>node.scrollIntoView({block:'center'}));
    await panel.screenshot({path:testInfo.outputPath('auto-sent-390.png'),scale:'css'});
});

test('PDF 2인 발송은 각자 별도 동의하고 전송 전 동의만 취소할 수 있다',async({page},testInfo)=>{
    await prepare(page,{...sharedLayout,generationMode:'existing',pdfOwnRole:'CTO',pdfApprovedRoles:['CEO','CTO']});
    const panel=page.locator('#consultingReportPdfApproval');
    const consent=panel.getByRole('button',{name:'2인 발송에 동의',exact:true});
    const cancel=panel.getByRole('button',{name:'내 2인 발송 동의 취소',exact:true});
    const send=panel.locator('#consultingReportPdfPublish');
    await expect(panel).toContainText('2인 발송 동의 0/2');
    await expect(send).toBeDisabled();
    page.once('dialog',dialog=>dialog.dismiss());
    await consent.click();
    expect(await memoCalls(page,'admin_set_report_pdf_pair_consent')).toHaveLength(0);
    page.once('dialog',dialog=>dialog.accept());
    await consent.click();
    await expect(cancel).toBeVisible();
    await expect(panel).toContainText('CEO 동의 대기');
    await expect(send).toBeDisabled();
    expect(await memoCalls(page,'admin_set_report_pdf_pair_consent')).toEqual([{caseId:expect.any(String),targetId:expect.any(String),agreed:true,confirmed:true,revision:0}]);
    expect(await memoCalls(page,'admin_change_report_review_lock')).toHaveLength(0);
    for (const width of [320,390,1280]) {
        await page.setViewportSize({width,height:920});
        expect(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
        const box=panel.locator('#consultingReportPdfPair');
        await box.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
        await box.screenshot({path:testInfo.outputPath('pair-'+width+'.png')});
    }
    await page.evaluate(()=>{const s=window.__reportSource;s.pairRoles.push('CEO');s.syncPdfApproval();});
    await page.locator('#consultingReportPdfRefresh').click();
    await expect(panel).toContainText('2인 발송 동의 2/2');
    await expect(send).toBeDisabled();
    await page.locator('#consultingReportReviewStart').click();
    await expect(send).toBeEnabled();
    page.once('dialog',dialog=>dialog.accept());
    await cancel.click();
    await expect(send).toBeDisabled();
    await expect(panel).toContainText('2/3 승인');
    await expect(panel).toContainText('CTO 동의 대기');
    page.once('dialog',dialog=>dialog.accept());
    await consent.click();
    await expect(send).toBeEnabled();
    expect(await memoCalls(page,'admin_publish_report_pdf')).toHaveLength(0);
    let message;
    page.once('dialog',dialog=>{message=dialog.message();return dialog.accept();});
    await send.click();
    await expect(panel).toContainText('학생 페이지에 공개했습니다');
    expect(message).toContain('두 명이 승인하고 2인 발송에 동의');
    expect((await memoCalls(page,'admin_publish_report_pdf'))[0].twoPerson).toBe(true);
    await expect(cancel).toBeHidden();
});
test('PDF 2인 발송 동의는 실제 승인자에게만 보이고 PDF 교체 시 사라진다',async({page})=>{
    await prepare(page,{...sharedLayout,generationMode:'existing',pdfOwnRole:'CMO',pdfApprovedRoles:['CEO','CTO'],pairRoles:['CEO']});
    await expect(page.locator('#consultingReportPdfPairCount')).toHaveText('2인 발송 동의 1/2');
    await expect(page.locator('#consultingReportPdfPairToggle')).toBeHidden();
    await page.evaluate(()=>{const s=window.__reportSource;s.pdfApprovalTarget='sha256:'+'b'.repeat(64);s.pdfApprovedRoles=[];s.pairRoles=[];s.syncPdfApproval();});
    await page.locator('#consultingReportPdfRefresh').click();
    await expect(page.locator('#consultingReportPdfPair')).toBeHidden();
    await expect(page.locator('#consultingReportPdfPublish')).toBeDisabled();
});

function twoPageReport() {
    let data='%PDF-1.4\n';
    const offsets=[];
    for(const value of ['/Type /Catalog /Pages 2 0 R','/Type /Pages /Count 2 /Kids [3 0 R 4 0 R]',
        '/Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources <<>>','/Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Resources <<>>']){
        offsets.push(data.length);
        data+=offsets.length+' 0 obj\n<< '+value+' >>\nendobj\n';
    }
    const xref=data.length;
    data+='xref\n0 5\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('');
    return Buffer.from(data+'trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
}

for (const directPdf of [false,true]) test(directPdf?'외부 PDF 상담과 전략에서 포트폴리오 없이 바로 첨부하고 검수':'외부 PDF 기본 첨부와 다운로드 확인 후 담당자 승인',async({page},testInfo)=>{
    await page.setViewportSize({width:390,height:844});
    await prepare(page,{...sharedLayout,generationMode:'initial',externalUpload:true,autoPublish:true,directPdf});
    const bytes=twoPageReport();
    let stored;
    await page.route('https://synthetic.s3.ap-northeast-2.amazonaws.com/**',async route=>{
        const req=route.request();
        if(req.method()==='PUT')stored=req.postDataBuffer();
        await route.fulfill({headers:{'access-control-allow-origin':'*','access-control-allow-methods':'PUT, GET, OPTIONS','access-control-allow-headers':'*'},contentType:'application/pdf',body:req.method()==='GET'?stored:Buffer.alloc(0)});
    });
    if (directPdf) {
        await page.locator('[data-report-stage="strategy"]').getByRole('button',{name:'외부 PDF 바로 첨부'}).click();
        await expect(page.locator('#consultingReportAiOption')).toBeHidden();
    } else await page.locator('#consultingReportGenerateFromPortfolio').click();
    const panel=page.locator('#consultingReportMethod');
    await expect(panel.getByRole('button',{name:'외부 PDF 첨부'})).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#consultingReportGenerateContent')).toBeHidden();
    await panel.getByLabel('보고서 PDF').setInputFiles({name:'external-review.pdf',mimeType:'application/pdf',buffer:bytes});
    for(const width of [320,390,1280]){
        await page.setViewportSize({width,height:844});
        expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
        await panel.evaluate(el=>el.scrollIntoView({block:'start'}));
        await panel.screenshot({path:testInfo.outputPath('external-'+width+'.png'),scale:'css'});
    }
    await page.setViewportSize({width:390,height:844});
    await panel.getByRole('button',{name:'PDF 첨부 후 검수하기'}).click();
    const current=page.locator('#consultingReportPdfCurrent');
    await expect(current).toContainText('2페이지');
    expect(stored.equals(bytes)).toBe(true);
    if (directPdf) {
        expect((await memoCalls(page,'admin_start_external_report_pdf'))[0]).toMatchObject({sourceDigest:'sha256:'+'c'.repeat(64),factsDigest:'sha256:'+'d'.repeat(64)});
        for (const type of ['admin_freeze_report_source','admin_calculate_report_facts','admin_queue_report_content']) expect(await memoCalls(page,type)).toHaveLength(0);
        await expect(page.locator('#consultingReportNextTitle')).toBeHidden();
        await expect(page.locator('#consultingReportSteps [data-stage="portfolio"]')).toContainText('생략');
    }
    await expect(page.locator('#consultingReportPageReview')).toBeHidden();
    const check=page.locator('#consultingReportPdfConfirmed');
    await expect(check).toBeDisabled();
    const download=page.waitForEvent('download');
    await current.getByRole('button',{name:'PDF 다운로드'}).click();
    const stream=await (await download).createReadStream(),chunks=[];
    for await(const chunk of stream)chunks.push(chunk);
    expect(Buffer.concat(chunks).equals(bytes)).toBe(true);
    await expect(check).toBeEnabled();
    await check.check();
    await page.locator('#consultingReportPdfApprove').click();
    await expect.poll(async()=> (await memoCalls(page,'admin_approve_report_pdf')).length).toBe(1);
    expect((await memoCalls(page,'admin_approve_report_pdf'))[0].publishOnSecondApproval).toBe(true);
    await expect(page.locator('#consultingReportPdfApprovalMeta')).toContainText('1/2 승인');
    await expect(page.locator('#consultingReportPdfPublish')).toBeHidden();
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
    expect(await memoCalls(page,'admin_preview_report_pdf_page')).toHaveLength(0);
});

test('외부 PDF 대신 AI 생성을 직접 골라야 생성 요청을 보낸다',async({page})=>{
    await prepare(page,{...sharedLayout,generationMode:'initial',externalUpload:true});
    await page.locator('#consultingReportGenerateFromPortfolio').click();
    await page.locator('#consultingReportAiOption').click();
    await expect(page.locator('#consultingExternalPdfFields')).toBeHidden();
    expect(await memoCalls(page,'admin_queue_report_content')).toHaveLength(0);
    await page.locator('#consultingReportGenerateContent').click();
    await expect.poll(async()=> (await memoCalls(page,'admin_queue_report_content')).length).toBe(1);
    expect(await memoCalls(page,'admin_start_external_report_pdf')).toHaveLength(0);
});

test('공개 PDF 안내 재발송은 미발송만 묶고 접수된 채널은 중복 확인 후 따로 보낸다', async ({page}, testInfo) => {
    await prepare(page, {...sharedLayout, pdfCorrection:true, pdfOwnRole:'CTO', pdfApprovedRoles:['CEO','CTO'], pairRoles:['CEO','CTO']});
    await page.evaluate(() => {
        const state = window.__reportSource;
        Object.assign(state.pdf.approval, {
            published:{artifactId:state.pdfFile.artifactId, version:1}, pairConsent:null,
            notifications:[
                {channel:'inapp', status:'sent', resendToken:'one', acceptedAt:'2027-01-02T03:00:00Z'},
                {channel:'kakao', status:'skipped', resendToken:'two'},
                {channel:'email', status:'dead_letter', code:'NOTIFICATION_DELIVERY_UNCERTAIN'}
            ]
        });
    });
    await page.getByRole('button',{name:'PDF 상태 확인',exact:true}).click();
    const panel=page.locator('#consultingReportPdfDelivery');
    await expect(panel.getByRole('button',{name:'이메일 안내 재발송'})).toHaveCount(0);
    const all=panel.getByRole('button',{name:'미발송 채널 전체 재발송 (1)'});
    await expect(all).toBeEnabled();
    await page.setViewportSize({width:320,height:860});
    expect(await panel.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
    await panel.screenshot({path:testInfo.outputPath('notice-resend-320.png')});
    page.once('dialog',dialog=>dialog.dismiss());
    await all.click();
    const action='admin_resend_report_pdf_notifications';
    expect(await memoCalls(page,action)).toHaveLength(0);
    page.once('dialog',dialog=>dialog.accept());
    await all.click();
    await expect(panel).toContainText('발송 대기');
    await expect(all).toHaveCount(0);
    await panel.getByText(/재발송 1회/).click();
    await expect(panel.locator('details')).toContainText('미발송 · 안내 생략');
    let message='';
    page.once('dialog',async dialog=>{message=dialog.message();await dialog.accept();});
    await panel.getByRole('button',{name:'학생 페이지 알림 재발송'}).click();
    expect(message).toContain('두 번 받을 수 있습니다');
    await expect(panel.getByText('발송 대기',{exact:true})).toHaveCount(2);
    expect(await memoCalls(page,action)).toEqual([
        expect.objectContaining({channel:'unsent',tokens:['two'],allowRepeat:false,confirmed:true}),
        expect.objectContaining({channel:'inapp',tokens:['one'],allowRepeat:true,confirmed:true})
    ]);
    for(const type of ['admin_approve_report_pdf','admin_publish_report_pdf','admin_queue_report_pdf']) expect(await memoCalls(page,type)).toHaveLength(0);
});
