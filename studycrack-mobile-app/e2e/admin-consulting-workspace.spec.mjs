import { agendaFixture, appointment } from './support/consulting-agenda.mjs';
import { expect, test } from '@playwright/test';
import { openNativeDisclosure } from './support/disclosure.mjs';

test('연결 확인이 필요한 신청도 접수번호와 사유를 보여주고 승인·내보내기를 제공하지 않는다', async ({ page }, testInfo) => {
    const state = await prepare(page);
    state.students = [];
    state.exportLimit = 20;
    state.directoryIssues = [{ applicationId: applicationId(3), sourceResponseId: record(3),
        issueCode: 'DIRECTORY_CASE_MISSING', studentNameMask: '확*생', phoneMask: '010-****-0003', productType: 'calculator' }];
    state.unavailableCount = 2;
    await enterConsulting(page, 'error');
    const row = page.locator('#consultingDirectoryBody [data-directory-issue]');
    await expect(row).toContainText('확*생');
    await expect(row).toContainText('신청에 연결된 이용 정보를 확인해주세요.');
    await expect(page.locator('#consultingDirectoryStatus')).toContainText('확인 필요 2건');
    await expect(page.locator('#consultingDirectoryStatus')).toContainText('개별 정보 확인 전 1건');
    await expect(row.getByRole('button')).toHaveCount(0);
    await expect(row.getByRole('checkbox')).toHaveCount(0);
    await row.getByText('점검 정보', { exact: true }).click();
    await expect(row).toContainText(applicationId(3));
    await expect(row).toContainText('합격 계산기');
    expect(state.calls.some(call => call.type === 'admin_get_consulting_student' || call.type === 'admin_verify_manual_payment')).toBe(false);
    await page.setViewportSize({ width: 320, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await page.screenshot({ path: testInfo.outputPath('application-issue-320.png'), fullPage: true });
});

test('신청 점검 응답의 이름은 HTML로 실행하지 않고 잘못된 식별자는 목록 오류로 처리한다', async ({ page }) => {
    const state = await prepare(page);
    state.students = [];
    state.directoryIssues = [{ applicationId: applicationId(3), sourceResponseId: record(3),
        issueCode: 'INVALID_V2_SCHEMA', studentNameMask: '<img src=x onerror=alert(1)>*', phoneMask: null, productType: null }];
    await enterConsulting(page, 'error');
    const row = page.locator('#consultingDirectoryBody [data-directory-issue]');
    await expect(row.locator('strong')).toHaveText('<img src=x onerror=alert(1)>*');
    await expect(row.locator('img')).toHaveCount(0);
    state.directoryIssues[0].applicationId = 'private@example.invalid';
    await page.getByRole('button', { name: '목록 새로고침', exact: true }).click();
    await expect(page.locator('#consultingDirectoryStatus')).toContainText('학생 목록을 불러오지 못했습니다.');
    await expect(page.locator('#consultingDirectoryBody')).not.toContainText('private@example.invalid');
    await expect(page.locator('#consultingDirectoryBody [data-directory-issue]')).toHaveCount(0);
});

test('운영팀은 ID 입력 없이 본인의 불가 시간만 저장하고 역할별 전체 일정을 확인한다', async ({ page }, testInfo) => {
    const state = await prepare(page);
    const first = { slotId: 'WST_20261207_1000', localDate: '2026-12-07', localTime: '10:00', startAt: '2026-12-07T01:00:00.000Z' };
    const second = { ...first, slotId: 'WST_20261207_1030', localTime: '10:30', startAt: '2026-12-07T01:30:00.000Z' };
    state.board = { settings: { startDate: '2026-12-07', endDate: '2026-12-20', lunchStart: '12:00', lunchEnd: '13:00', lunchMode: 'avoid', compactDays: true, revision: 0 },
        placements: [], confirmed: [{ ...first, counselorId: 'synthetic-admin', teamRole: 'CMO', caseId: 'CASE_22222222-2222-4222-8222-222222222222', studentName: '합*생', revision: 1 }], unassigned: [], hasOpenTimes: true, canManage: true,
        team: { configured: true, revision: 4, members: [{ counselorId: 'synthetic-admin', role: 'CMO', enabled: true }],
            self: { role: 'CMO', editable: true, blockedSlots: [], lockedSlots: [second.slotId] }, slots: [first, second] } };
    await enterConsulting(page);
    await page.getByText('서면상담 전체 시간표', { exact: true }).click();
    await page.getByText('배정 옵션·나의 불가 시간', { exact: true }).click();
    await expect(page.locator('#consultingTeamIdentity')).toContainText('CMO');
    await expect(page.locator('#consultingScheduleBoardBody').getByRole('button', { name: '상담 열기' })).toBeVisible();
    await expect(page.getByLabel('상담사 ID', { exact: true })).toHaveCount(0);
    await expect(page.locator('#consultingTeamBlockedSlots').getByRole('checkbox', { name: '10:30' })).toBeDisabled();
    await page.locator('#consultingTeamBlockedSlots').getByRole('checkbox', { name: '10:00' }).check();
    await page.getByRole('button', { name: '나의 불가 시간 저장' }).click();
    await expect.poll(() => state.calls.filter(item => item.type === 'admin_save_own_written_unavailability').length).toBe(1);
    expect(state.calls.find(item => item.type === 'admin_save_own_written_unavailability').data).toEqual({ expectedRevision: 4, blockedSlots: [first.slotId] });
    expect(await page.evaluate(() => window.__adminAncillaryCalls)).not.toEqual(expect.arrayContaining(['populateTutorFilter']));
    expect(await page.evaluate(() => window.__adminAncillaryCalls)).not.toEqual(expect.arrayContaining(['fetchQnaBadgeCount']));
    await page.setViewportSize({ width: 320, height: 900 });
    await page.screenshot({ path: testInfo.outputPath('admin-team-availability-320.png'), fullPage: true });
});

test('시간표 권한 403은 자동 재조회를 멈추고 수동 재시도로 복구한다', async ({ page }) => {
    const state = await prepare(page);
    await page.clock.install();
    state.boardError = 403;
    await enterConsulting(page);
    await page.getByText('서면상담 전체 시간표', { exact: true }).click();
    await expect(page.locator('#consultingScheduleBoardStatus')).toContainText('자동 재조회를 중지');
    await page.clock.runFor(65000);
    expect(state.calls.filter(item => item.type === 'admin_get_written_schedule_board')).toHaveLength(1);
    state.boardError = 0;
    state.board = { settings: { startDate: '2026-12-07', endDate: '2026-12-20', lunchStart: '12:00', lunchEnd: '13:00', lunchMode: 'avoid', compactDays: true, revision: 0 }, placements: [], confirmed: [], unassigned: [], hasOpenTimes: false };
    await page.getByRole('button', { name: '지금 갱신', exact: true }).click();
    await expect(page.locator('#consultingScheduleBoardStatus')).toContainText('추천 0건');
});

test('초대 취소 확인은 정확한 문구를 받고 취소된 신청을 별도 분류한다', async ({ page }) => {
    const state = await prepare(page);
    Object.assign(state.students[0], { stageVerified: true, activeInviteId: 'INVITE_synthetic', deletion: { available: true } });
    Object.assign(state.students[0].application, { applicationState: 'INVITED' });
    await enterConsulting(page); await openStudent(page);
    for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.locator('#consultingDeleteApplicationSection')).toBeVisible();
        await expectConsultingLayout(page);
        const spacing = await page.locator('#consultingStudentPanel').evaluate(panel => {
            const box = id => panel.querySelector('#' + id).getBoundingClientRect();
            const identifiers = panel.querySelector('#consultingStudentIdentifiers').closest('details').getBoundingClientRect();
            const cancel = box('consultingRevokeBtn'), reissue = box('consultingReissueBtn');
            return {
                inviteToIdentifiers: identifiers.top - box('consultingInviteActions').bottom,
                identifiersToDelete: box('consultingDeleteApplicationSection').top - identifiers.bottom,
                inviteButtons: Math.max(reissue.left - cancel.right, reissue.top - cancel.bottom)
            };
        });
        expect(spacing.inviteToIdentifiers).toBeGreaterThanOrEqual(16);
        expect(spacing.identifiersToDelete).toBeGreaterThanOrEqual(16);
        expect(spacing.inviteButtons).toBeGreaterThanOrEqual(10);
    }
    page.on('dialog', dialog => dialog.type() === 'prompt' ? dialog.accept('초대 취소') : dialog.accept());
    await page.getByRole('button', { name: '미사용 초대 취소' }).click();
    await expect.poll(() => state.calls.filter(item => item.type === 'admin_revoke_consulting_invite').length).toBe(1);
    expect(state.calls.find(item => item.type === 'admin_revoke_consulting_invite').data.reason).toBe('초대 취소');
    await page.getByRole('button', { name: '← 학생 목록', exact: true }).click();
    await page.getByRole('combobox', { name: '컨설팅 진행 단계' }).selectOption('attention');
    await expect(page.locator('#consultingDirectoryBody')).toContainText('초대 취소');
    await expect(page.locator('#consultingDirectoryBody')).not.toContainText('둘*생');
});

const applicationId = n => `APP_${String(n).padStart(8, '0')}-1111-4111-8111-111111111111`;
const caseId = 'CASE_22222222-2222-4222-8222-222222222222';
const record = n => `RESPONSE_SYNTHETIC_${n}`;
const scripts = ['js/admin/navigation.js', 'js/admin_ui.js', 'js/admin/notices.js', 'js/admin/consulting.js', 'js/admin/consulting-supplements.js', 'js/admin/consulting-intake.js', 'js/admin/consulting-materials.js', 'js/admin/consulting-preparation.js', 'js/admin/consulting-scheduling.js', 'js/admin/consulting-operations.js', 'js/admin/directory-grid.js', 'js/admin/consulting-agenda.js', 'js/admin/consulting-workspace.js'];
async function prepare(page, hash = '', configure = () => {}) {
    const response = await page.request.get('/admin_index.html'); expect(response.ok()).toBe(true);
    const html = (await response.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    const bootstrap = `<script>
        localStorage.setItem('userId', 'synthetic-admin'); localStorage.setItem('userRole', 'admin');
        window.CONFIG = { api: { consulting: '/synthetic-api', noti: '/synthetic-api', qna: '/synthetic-api', file: '/synthetic-api' } };
        window.ADMIN_API_URL = '/synthetic-api'; window.Store = { get: () => null };
        window.apiFetch = async (_url, options) => {
            const response = await fetch('/synthetic-api', options);
            if (!response.ok) {
                const error = await response.json();
                throw Object.assign(new Error(error.error || error.message || 'Synthetic API error'), { status: response.status, code: error.code });
            }
            return response;
        };
        window.__adminAncillaryCalls = [];
        for (const name of ['loadAdminStats', 'populateTutorFilter', 'searchStudents', 'fetchUnreadNotiCount', 'fetchQnaBadgeCount', 'loadMatchingData', 'clearStudentJoinDateRange', 'loadTutorStats', 'loadAllQna']) window[name] = () => window.__adminAncillaryCalls.push(name);
    </script>`;
    const document = html.replace('</body>', `${bootstrap}${scripts.map(src => `<script src="/${src}"></script>`).join('')}</body>`);
    const state = { calls: [], emptyFirst: false, deferType: null, resolve: null, failMutation: false, materialError: false, legacyMaterial: false, revisedMaterial: false, confirmed: false };
    const contact = { studentName: '합성 학생', phone: '01000000000', email: 'synthetic@example.invalid', payerName: '합성 입금자' };
    const detail = n => ({ application: { applicationId: applicationId(n), applicationState: n === 2 ? 'CLAIMED' : 'PAYMENT_REVIEW', paymentReviewStatus: 'pending', revision: 0, expectedAmount: 300000, studentNameMask: '합*생', phoneMask: '010-****-0000' }, contact: { ...contact, studentName: n === 2 ? '둘째 합성 학생' : contact.studentName }, payerRelationship: 'self', contactMethod: 'email', studentStatus: 'senior', sourceResponseId: record(n), originalSubmission: { ...contact }, case: n === 2 ? { caseId, workflowState: 'REPORT_REVIEW', revision: 3 } : null, permissions: { materials: true, schedule: true, report: true, finalCall: true } });
    state.students = [detail(1), detail(2)];
    const summary = (data, n) => {
        if (data.application.inviteRevoked) return { applicationId: applicationId(n), sourceResponseId: record(n), phase: 'attention', stateLabel: '초대 취소', nextAction: '초대 재발급', updatedAt: '2026-11-11T00:00:00.000Z' };
        const report = data.case?.workflowState === 'REPORT_REVIEW';
        return { applicationId: applicationId(n), sourceResponseId: record(n), applicationState: data.application.applicationState,
            progress: data.progress, createdAt: data.application.createdAt, held: data.application.paymentReviewStatus === 'hold',
            caseId: data.case?.caseId || null, studentName: data.listStudentName, studentNameMask: n === 2 ? '둘*생' : '합*생', phoneMask: '010-****-0000', phase: report ? 'report' : data.case || data.application.applicationState === 'INVITED' ? 'onboarding' : 'intake', stateLabel: report ? '보고서 검수' : data.case ? '자료 검수' : data.application.applicationState === 'INVITED' ? '초대 발급·가입 대기' : data.application.inputReviewRequired ? '신청 정보 보완' : '입금 확인 대기', nextAction: report ? '보고서 검수·승인' : '신청 정보·입금 확인', updatedAt: data.application.updatedAt || '2026-11-04T00:00:00.000Z' };
    };
    const snapshot = {
        formVersion: 4,
        studentStatus: { graduationYear: 2027, applicantType: 'high_school_senior', schoolType: 'general', schoolName: '가상고', residenceRegion: '서울 송파구' },
        conditions: { commuteLimit: 'over_120', commuteMaxMinutes: null, dormitoryAllowed: false, repeatStudyAllowed: true },
        preferences: { rankedChoices: [{ region: '서울', university: '가상대학교', track: '공학' }], additionalPreference: '가상대학교 전자공학과 검토' },
        strategy: { riskTolerance: 'safe', priorityOrder: ['major', 'region', 'brand', 'commute', 'employment'] },
        qualitative: { strengths: '이전 답변', concerns: '합성 상담 내용\n둘째 줄', guardianOpinion: '보호자 의견 예시', specialCircumstances: '<img src=x onerror=alert(1)>', consultationQuestions: ['가군 질문', '나군 질문'] },
        consent: { accurateInformation: true, analysisUse: true },
        scores: { examYear: 2026, examType: 'csat', records: [
            { area: 'korean', subject: '국어', selection: '화법과작문', commonRawScore: 76, electiveRawScore: 0, rawScore: 76 },
            { area: 'english', subject: '영어', grade: 2 }, { area: 'inquiry', subject: '탐구 1' },
            { area: 'foreign_language', subject: '독일어Ⅰ', grade: 4 }
        ] }
    };
    await page.route(/\/admin(?:_index\.html)?(?:\?.*)?$/, route => route.fulfill({ contentType: 'text/html', body: document }));
    await page.route('https://www.googletagmanager.com/**', route => route.abort());
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.route('**/synthetic-api', async route => {
        const request = route.request().postDataJSON(); state.calls.push(request); let data;
        if (request.type === 'admin_list_consulting_students') {
            const items = state.students.map((item, i) => summary(item, i + 1)).filter(item => !state.deletedApplications?.includes(item.applicationId) && (request.data.phase === 'all' || request.data.phase === item.phase));
            const offset = request.data.cursor ? Number(request.data.cursor.slice('synthetic_'.length)) : 0;
            const end = state.emptyFirst && !request.data.cursor ? 0 : offset + (state.directoryPageSize || 20);
            data = {
                ...(state.directoryPageSize === 80 ? {pageSize:80} : {}),
                ...(request.data.includeGrades && !state.legacyGrades ? {gradesIncluded:true} : {}),
                items: items.slice(offset, end).map(item => request.data.includeGrades && !state.legacyGrades
                    ? {...item,gradeSummary:state.grades?.[item.applicationId]} : item),
                nextCursor: end < items.length ? `synthetic_${end}` : null,
                ...(state.directoryIssues ? { issueRows: state.directoryIssues, unavailableCount: state.unavailableCount ?? state.directoryIssues.length } : {}),
                exportLimit: state.exportLimit || null
            };
        } else if (request.type === 'counselor_list_written_agenda') {
            if (state.agendaError) return route.fulfill({ status: state.agendaError, json: { success: false, code: state.agendaError === 403 ? 'FORBIDDEN' : 'AGENDA_UNAVAILABLE' } });
            data = state.agenda || agendaFixture();
        } else if (request.type === 'admin_manage_written_handoff') {
            if (state.handoffError) return route.fulfill({ status: 409, json: { success: false, code: state.handoffError } });
            data = state.onHandoff(request.data);
        } else if (request.type === 'admin_list_written_team_agenda') {
            if (state.teamError) return route.fulfill({ status: state.teamError, json: { success: false, code: state.teamError === 403 ? 'FORBIDDEN' : 'AGENDA_UNAVAILABLE' } });
            data = state.teamAgenda;
        } else if (request.type === 'admin_list_written_unread') {
            data = { items: state.writtenAlerts || [], hasMore: false };
        } else if (request.type === 'admin_get_consulting_export_columns') {
            data = { columns: [
                { id: 'application_id', label: '신청 ID', group: '접수·진행' },
                { id: 'workflow_state', label: '진행 단계', group: '접수·진행' },
                { id: 'student_name', label: '학생 이름', group: '신청자·연락처' },
                { id: 'phone', label: '전화번호', group: '신청자·연락처' },
                { id: 'email', label: '이메일', group: '신청자·연락처' }
            ] };
        } else if (request.type === 'admin_export_consulting_students') {
            if (state.exportStatus) return route.fulfill({ status: state.exportStatus, json: { success: false } });
            data = { csv: '\uFEFF"진행 단계","전화번호"\r\n"입금 확인 대기","01000000001"\r\n"보고서 검수","01000000002"\r\n',
                rowCount: request.data.students.length, fileName: 'jungsi-consulting-20261110T112233Z.csv' };
        } else if (request.type === 'admin_list_v2_material_review') {
            if (state.alertError) return route.fulfill({ status: state.alertError, json: { success: false, code: 'FORBIDDEN' } });
            data = { items: state.supplementAlerts || [], nextCursor: null };
        } else if (request.type === 'admin_get_consulting_student') {
            const index = state.students.findIndex(item => request.data.caseId ? item.case?.caseId === request.data.caseId : item.application.applicationId === request.data.applicationId);
            if (request.data.view === 'history') {
                if (state.delayHistory) await new Promise(resolve => { state.releaseHistory = resolve; });
                data = { applicationId: applicationId(index + 1), events: state.history };
            } else data = { ...structuredClone(state.students[index]), student: summary(state.students[index], index + 1) };
        } else if (request.type === 'admin_preview_consulting_account_return' || request.type === 'admin_send_consulting_account_return') {
            const send = request.type === 'admin_send_consulting_account_return';
            if (state.deferReturn && !send) await new Promise(resolve => { state.releaseReturn = resolve; });
            if (send) state.delivery = 'pending';
            const base = { caseId, applicationId: applicationId(2), stage: 'DEV' };
            data = state.returnReason ? { ...base, canSend: false, reason: state.returnReason }
                : { ...base, emailMask: 'k***@example.invalid', delivery: state.delivery || 'none', canSend: !state.delivery,
                    ...(state.delivery ? { requestedAt: '2026-12-29T05:05:01.000Z', retryAt: '2026-12-29T05:15:01.000Z' }
                        : { confirmation: 'a'.repeat(64), validUntil: 2000000000000 }) };
        } else if (request.type === 'admin_preview_consulting_application_delete') {
            if (state.deletePreviewStatus) return route.fulfill({ status: state.deletePreviewStatus, json: { success: false, code: 'FORBIDDEN' } });
            const current = state.students.find(item => item.application.applicationId === request.data.applicationId);
            data = { applicationId: request.data.applicationId, confirmation: '신청 영구 삭제', previewToken: 'synthetic-preview-token', recordCount: state.deletionStarted ? null : 25,
                storageIncluded: !state.oldDeletionServer, backgroundSupported: !state.oldBackgroundServer, deletedCount: state.deletionStarted ? 10 : 0, includesCase: Boolean(current.case), resume: Boolean(state.deletionStarted) };
        } else if (request.type === 'admin_delete_consulting_application') {
            if (state.deleteFailOnce) { state.deleteFailOnce = false; return route.fulfill({ status: 503, json: { success: false, code: 'SYNTHETIC_UNAVAILABLE' } }); }
            state.deletionStarted = true; state.deletedApplications = [...(state.deletedApplications || []), request.data.applicationId];
            if (state.deleteReplyLost) return route.fulfill({ status: 503, json: { success: false, code: 'SYNTHETIC_REPLY_LOST' } });
            data = { applicationId: request.data.applicationId, accepted: true, backgroundCleanup: true, complete: false, storageComplete: false, deletedCount: 0 };
        } else if (request.type === 'admin_revoke_consulting_invite') {
            const current = state.students.find(item => item.application.applicationId === request.data.applicationId);
            current.inviteRevoked = true; current.application.inviteRevoked = true; current.application.revision++;
            data = { result: 'revoked', revision: current.application.revision };
        } else if (request.type === 'admin_review_application_input') {
            const current = state.students[0]; Object.assign(current.contact, request.data.input); Object.assign(current.application, { inputReviewRequired: false, intakeIssues: [], paymentReviewStatus: 'pending', revision: current.application.revision + 1 });
            data = { applicationId: applicationId(1), revision: current.application.revision, inputReviewRequired: false };
        } else if (request.type === 'admin_verify_manual_payment') {
            Object.assign(state.students[0].application, { applicationState: 'INVITED', paymentReviewStatus: 'verified', revision: 1 }); state.students[0].activeInviteId = 'SYNTHETIC_INVITE';
            data = { applicationId: applicationId(1), applicationState: 'INVITED', revision: 1 };
        } else if (request.type === 'admin_get_v2_material_detail') {
            if (state.materialError) return route.fulfill({ status: 503, json: { success: false } });
            const current = state.students[1].case;
            const pending = !state.scoreReviewed && (current.workflowState === 'MATERIAL_REVIEW' || state.surveyApproved);
            const submission = { submittedAt: '2026-11-04T00:00:00.000Z', snapshot: state.qualificationStatus
                ? { ...snapshot, studentStatus: { ...snapshot.studentStatus, ...state.qualificationStatus } } : snapshot };
            data = {
                case: current,
                scoreReviewDigest: 'sha256:' + 'c'.repeat(64),
                canReviewScores: !['SURVEY_DRAFT', 'REPORT_SCHEDULED', 'SERVICE_COMPLETED'].includes(current.workflowState),
                surveyReview: { approved: Boolean(state.surveyApproved), canApprove: current.workflowState === 'MATERIAL_REVIEW', scoreChanged: false, needsReview: false },
                submission: state.legacyMaterial || current.workflowState === 'SURVEY_DRAFT' ? null : submission,
                originalSubmission: state.legacyMaterial ? { ...submission, snapshot: { ...snapshot, formVersion: undefined, preferences: { desiredMajors: ['국문학'], desiredTracks: ['인문'], requiredCandidates: ['가상대'] }, conditions: { commuteMaxMinutes: 90, tuitionBudgetAnnual: 3000000 } } } : null,
                verification: pending ? { status: 'pending', studentInput: snapshot.scores } : { status: 'matched', verifiedInput: state.verifiedScores || { ...snapshot.scores, records: [{ area: 'english', subject: '영어', grade: 3 }] } },
                files: [{ fileId: 'FILE_synthetic', status: 'linked', displayName: '제출 성적표.pdf' }, { fileId: 'FILE_waiting', status: 'quarantined', displayName: '검사 중.pdf' }]
            };
            if (state.revisedMaterial) {
                const next = { ...submission, revision: 6, snapshot: { ...snapshot,
                    studentStatus: { ...snapshot.studentStatus, residenceRegion: '부산' },
                    conditions: { ...snapshot.conditions, repeatStudyAllowed: false },
                    qualitative: { ...snapshot.qualitative, consultationTopics: ['group_plan', 'retake_decision'], decisionOptions: '통학과 전공을 비교' }
                } };
                data.submission = next;
                data.originalSubmission = submission;
                data.reviewedSubmission = state.confirmed ? next : submission;
                data.surveyReview = { needsReview: !state.confirmed, scoreChanged: false, changes: state.confirmed ? [] : [
                    { field: ['studentStatus', 'residenceRegion'], before: '서울 송파구', after: '부산' },
                    { field: ['qualitative', 'guardianOpinion'], before: '구형 검수 답변', after: '구형 수정 답변' }
                ] };
            }
            if (state.correctionScoreDigest) {
                data.correctionScoreDigest = state.correctionScoreDigest;
                data.submission.revision = 6;
                data.surveyReview = { needsReview: true, scoreChanged: true, changes: [] };
                data.reviewedSubmission = submission;
                data.verification.verifiedInput = { ...snapshot.scores, records: [
                    { area: 'korean', subject: '국어', selection: '화법과작문', standardScore: 126, percentile: 90, grade: 2 },
                    { area: 'english', subject: '영어', grade: 2 }
                ] };
            }
            if (state.supplementFields) {
                data.submission.revision = 0;
                data.supplementFields = state.supplementFields;
                data.supplement = state.supplement;
            }
            if (state.supplementReview) { data.supplementReview = state.supplementReview; data.submission.revision = 1; data.submission.supplementAttempt = 1; }
        } else if (request.type === 'admin_request_v2_supplement') {
            const current = state.students[1].case;
            current.workflowState = 'SUPPLEMENT_REQUIRED';
            state.supplement = { fields: request.data.fieldNotes.map(({ field, note }) => ({
                field, label: field === 'scores' ? '성적표 전체' : field === 'studentStatus.residenceRegion' ? '거주 지역' : '1지망 대학', note
            })) };
            data = { caseId, notificationQueued: true };
        } else if (request.type === 'admin_approve_v2_survey') {
            if (state.revisedMaterial) state.confirmed = true;
            state.surveyApproved = true;
            if (state.students[1].case.workflowState === 'MATERIAL_REVIEW') state.students[1].case.workflowState = 'AVAILABILITY_REQUIRED';
            state.supplementAlerts = [];
            data = { caseId, workflowState: state.students[1].case.workflowState, notificationQueued: !state.revisedMaterial };
        } else if (request.type === 'admin_review_v2_scores') {
            state.scoreReviewed = true;
            state.verifiedScores = request.data.verifiedInput;
            data = { caseId, workflowState: state.students[1].case.workflowState };
        } else if (request.type === 'admin_verify_v2_materials') {
            state.students[1].case.workflowState = 'AVAILABILITY_REQUIRED';
            state.supplementAlerts = [];
            data = { caseId, notificationQueued: true };
        } else if (request.type === 'admin_get_written_schedule_board') {
            if (state.boardError) return route.fulfill({ status: state.boardError, contentType: 'application/json', body: JSON.stringify({ success: false, code: 'FORBIDDEN', error: 'Synthetic unavailable' }) });
            data = { selfId: 'synthetic-admin', ...state.board };
        } else if (request.type === 'admin_save_own_written_unavailability') {
            state.board.team.revision++;
            state.board.team.self.blockedSlots = request.data.blockedSlots;
            data = { revision: state.board.team.revision };
        } else if (state.preparation && request.type.endsWith('_preparation_board')) {
            if (state.conflict && request.type === 'counselor_edit_preparation_board') return route.fulfill({status:409,json:{code:'PREPARATION_CONFLICT'}});
            data = await state.preparation(request.type, request.data);
        } else if (request.type === 'admin_list_schedule_candidates') {
            if (state.delaySchedule) await new Promise(resolve => { state.releaseSchedule = resolve; });
            data = { selfId: 'synthetic-admin', canManage: true, ...state.scheduleCandidates };
            if (request.data.view === 'manual') {
                if (state.deferScheduleDate && state.deferScheduleDate === request.data.date) await new Promise(resolve => { state.releaseScheduleDate = resolve; });
                const choices = (request.data.includeManual ? data.manualCandidates : data.candidates) || [];
                const day = slot => slot.localDate || new Date(Date.parse(slot.startAt) + 9 * 3600000).toISOString().slice(0, 10);
                data.choiceDates = [...new Set(choices.map(day))].sort().map(date => ({ date }));
                data.selectedDate = request.data.date || data.choiceDates[0]?.date;
                const rows = choices.filter(slot => day(slot) === data.selectedDate);
                data.candidates = request.data.includeManual ? [] : rows;
                data.manualCandidates = request.data.includeManual ? rows : [];
            } else data.recommendations ||= (data.candidates || []).slice(0, 2);
        } else if (request.type === 'admin_reopen_written_session') {
            const student = state.students.find(item => item.case?.caseId === request.data.caseId);
            const archivedAt = '2026-12-08T00:00:00.000Z';
            Object.assign(student.case, { workflowState: 'AVAILABILITY_REQUIRED', hasWrittenHistory: true });
            const history = state.scheduleCandidates.pastSessions || [];
            const previous = { ...state.scheduleCandidates.session, archivedAt, note: `이전 상담 메모 ${history.length + 1}` };
            Object.assign(state.scheduleCandidates, { canReopen: false, session: previous, pastSessions: [previous, ...history],
                workflowState: 'AVAILABILITY_REQUIRED', recommendationStatus: 'no_submission' });
            data = { caseId, archivedSessionId: previous.sessionId, workflowState: 'AVAILABILITY_REQUIRED' };
        } else if (request.type === 'admin_confirm_written_assignment') {
            state.board = { ...state.board, placements: [], confirmed: [{ ...state.board.placements[0], ...state.scheduleCandidates.candidates.find(slot => slot.slotId === request.data.slotId), revision: 1 }] };
            data = { session: state.board.confirmed[0] };
        } else if (request.type === 'admin_reschedule_written_session') {
            state.scheduleCandidates.session = { ...state.scheduleCandidates.session,
                ...state.scheduleCandidates.manualCandidates.find(slot => slot.slotId === request.data.slotId), revision: 2 };
            data = { session: state.scheduleCandidates.session };
        } else if (request.type === 'admin_request_written_reschedule') {
            state.scheduleCandidates.change = { kind: 'admin', requestId: 'WCR_synthetic', revision: 1,
                offers: state.scheduleCandidates.candidates.filter(slot => request.data.offers.some(offer => offer.slotId === slot.slotId)) };
            state.scheduleCandidates.changeRevision = 1;
            state.scheduleCandidates.candidates = [];
            data = { session: state.scheduleCandidates.session, change: state.scheduleCandidates.change };
        } else if (request.type === 'admin_save_written_schedule_settings') {
            const { expectedRevision, ...settings } = request.data;
            state.board.settings = { ...settings, revision: expectedRevision + 1 };
            data = state.board.settings;
        } else if (request.type === 'admin_list_v2_survey_changes') {
            const before = request.data.before;
            data = { caseId, nextBefore: before ? null : 2, entries: [{
                revision: before ? 1 : 6, changedAt: '2026-11-06T00:00:00.000Z', changedBy: '학생',
                changes: before ? [
                    { field: ['qualitative', 'concerns'], before: '', after: '구형 변경 이력' },
                    { field: ['qualitative', 'specialCircumstances'], before: '', after: '<img src=x>' }
                ] : [
                    { field: ['studentStatus', 'residenceRegion'], before: '서울 송파구', after: '부산' },
                    { field: ['conditions', 'repeatStudyAllowed'], before: true, after: false },
                    { field: ['qualitative', 'consultationTopics'], before: null, after: ['group_plan', 'retake_decision'] }
                ]
            }] };
        } else if (request.type === 'admin_confirm_v2_survey_revision') {
            state.confirmed = true;
            data = { caseId, surveyRevision: 6 };
        }
        else data = { items: [], nextCursor: null };
        if (state.deferType === request.type) await new Promise(resolve => { state.resolve = resolve; });
        if (state.failMutation && request.type === 'admin_review_application_input') return route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
        await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ success: true, data, notifications: [], sentNotices: [], tutors: [], students: [] }) });
    });
    configure(state);
    await page.goto(`/admin${hash}`);
    return state;
}
async function enterConsulting(page, expectedState = 'success') {
    await page.locator('a[onclick="showSection(\'consulting\')"]').click();
    await expect(page.locator('#consultingDirectoryStatus')).toHaveAttribute('data-state', expectedState);
}
function fillTwoDirectoryPages(state) {
    state.students[0].application.createdAt = '2026-11-03T00:00:00Z';
    state.students[1].application.createdAt = '2026-11-01T00:00:00Z';
    for (let n = 3; n <= 21; n++) {
        const student = structuredClone(state.students[0]);
        Object.assign(student.application, { applicationId: applicationId(n), createdAt: '2026-11-02T00:00:00Z' });
        student.sourceResponseId = record(n);
        student.listStudentName = `합성 학생 ${n}`;
        state.students.push(student);
    }
}
async function openStudent(page, index = 0) {
    await page.locator('#consultingDirectoryBody').getByRole('button', { name: '학생 상세' }).nth(index).click();
    await expect(page.locator('#consultingStudentStatus')).toHaveAttribute('data-state', 'success');
}

test('기존 계정 로그인 안내 메일은 가입 주소 확인 후 한 번만 요청하고 상태를 구분한다', async ({ page }) => {
    const state = await prepare(page);
    await enterConsulting(page);
    await openStudent(page, 1);
    const panel = page.locator('#consultingAccountReturn');
    const submit = panel.getByRole('button', { name: '로그인 안내 메일 보내기' });
    const refresh = panel.getByRole('button', { name: '발송 상태 새로고침' });
    const requests = () => state.calls.filter(r => r.type === 'admin_send_consulting_account_return');
    await panel.locator('summary').click();
    await expect(panel).toContainText('k***@example.invalid');
    await expect(panel).not.toContainText('synthetic@example.invalid');
    await expect(panel.locator('input')).toHaveCount(0);
    for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 820 });
        await expect(submit).toBeVisible();
        await expectConsultingLayout(page);
    }
    page.once('dialog', dialog => dialog.dismiss());
    await submit.click();
    expect(requests()).toHaveLength(0);
    page.once('dialog', dialog => dialog.accept());
    await submit.click();
    await expect(panel).toContainText('처리 대기 중');
    await expect(submit).toBeHidden();
    expect(requests().map(r => r.data)).toEqual([{ caseId, applicationId: applicationId(2), confirmation: 'a'.repeat(64), validUntil: 2000000000000 }]);
    state.delivery = 'accepted';
    await refresh.click();
    await expect(panel).toContainText('메일 서비스 접수 완료');
    state.returnReason = 'social';
    await refresh.click();
    await expect(panel).toContainText('소셜 로그인');
    await expect(submit).toBeHidden();
    expect(requests()).toHaveLength(1);
});

test('기존 계정 로그인 안내 메일을 조회하다 학생을 바꾸면 늦은 응답을 버린다', async ({ page }) => {
    const state = await prepare(page);
    await enterConsulting(page);
    await openStudent(page, 1);
    state.deferReturn = true;
    await page.locator('#consultingAccountReturn summary').click();
    await expect.poll(() => Boolean(state.releaseReturn)).toBe(true);
    await page.getByRole('button', { name: '← 학생 목록', exact: true }).click();
    await openStudent(page, 0);
    const completed = page.waitForResponse(r => r.url().endsWith('/synthetic-api') && r.request().postDataJSON().type === 'admin_preview_consulting_account_return');
    state.releaseReturn();
    await completed;
    await expect(page.locator('#consultingAccountReturn')).toBeHidden();
    await expect(page.locator('#consultingAccountReturnStatus')).toBeEmpty();
});

test('기존 계정 메일 발송 점검에서 학생 상세로 돌아가도 자동 발송하지 않는다', async ({ page }) => {
    const state = await prepare(page);
    state.delivery = 'unknown';
    await enterConsulting(page);
    await page.evaluate(id => openConsultingWorkspaceCase({ caseId: id, destination: 'accountReturn' }), caseId);
    await expect(page.locator('#consultingAccountReturnStatus')).toContainText('발송 결과를 확인할 수 없습니다');
    expect(state.calls.filter(call => call.type === 'admin_send_consulting_account_return')).toHaveLength(0);
});

async function expectConsultingLayout(page) {
    expect(await page.locator('#section-consulting').evaluate(section => {
        const edge = section.getBoundingClientRect();
        const nodes = section.querySelectorAll('button, input:not([type=checkbox]):not([type=hidden]), select, textarea, .consulting-admin-card, #consultingDetailSummary > section, #consultingDirectoryBody > tr');
        return [...nodes].flatMap(node => {
            const box = node.getBoundingClientRect();
            if (!box.width || !box.height || node.closest('dialog:not([open])')) return [];
            return box.left < Math.max(edge.left, 0) - 1 || box.right > Math.min(edge.right, innerWidth) + 1
                || node.tagName === 'BUTTON' && box.height < 44 ? [node.id || node.className] : [];
        });
    })).toEqual([]);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

test('컨설팅 목록·상세·하단 삭제 영역은 계산기와 스타일이 일치하고 320~1280px에서 잘리지 않는다', async ({ page }, testInfo) => {
    await prepare(page, '', state => {
        state.students[0].listStudentName = '합성 학생';
        state.exportLimit = 20; state.students[0].deletion = { available: true };
        state.students[0].contact.email = 'long-address-'.repeat(14) + '@example.invalid';
    });
    await enterConsulting(page);
    for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(page.locator('#consultingDirectoryBody > tr')).toHaveCount(2);
        await expect(page.locator('#consultingDirectoryBody > tr').first().locator('strong')).toHaveText('합성 학생');
        await expectConsultingLayout(page);
        expect(await page.locator('#consultingDirectoryBody').evaluate(node => Boolean(node.compareDocumentPosition(document.getElementById('consultingScheduleBoard')) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
        if (width === 1280) await page.screenshot({ path: testInfo.outputPath('consulting-admin-list-desktop.png'), fullPage: true });
        await openStudent(page);
        await expect(page.locator('#consultingStudentStage')).toHaveText('입금 확인 대기');
        await expect(page.locator('#consultingDeleteApplicationSection')).toBeVisible();
        expect(await page.locator('#consultingStudentPanel').evaluate(node => node.lastElementChild.id)).toBe('consultingDeleteApplicationSection');
        expect(await page.locator('#consultingDetailSummary > section').first().evaluate(node => {
            // Measure the calculator panel at this viewport. WebKit may cache vw lengths in hidden sections.
            const sample = document.querySelector('.calculator-admin-card').cloneNode(false);
            sample.removeAttribute('id');
            node.after(sample);
            try {
                const consulting = getComputedStyle(node), calculator = getComputedStyle(sample);
                return ['borderRadius', 'borderColor', 'backgroundColor', 'padding'].every(key => consulting[key] === calculator[key]);
            } finally { sample.remove(); }
        })).toBe(true);
        await page.locator('#consultingInputEdit > summary').click();
        await page.locator('#consultingPaymentAlternatives > summary').click();
        await expectConsultingLayout(page);
        if (width === 320 || width === 1280) await page.screenshot({ path: testInfo.outputPath(`consulting-admin-detail-${width}.png`), fullPage: true });
        await page.getByRole('button', { name: '← 학생 목록', exact: true }).click();
        await expect(page.locator('#consultingDirectoryStatus')).toHaveAttribute('data-state', 'success');
        await expect(page.locator('#consultingDeleteApplicationSection')).toBeHidden();
    }
});

test('신청 영구 삭제는 범위를 읽고 정확한 문구를 입력해야 하며 취소하면 쓰지 않는다', async ({ page }, testInfo) => {
    const state = await prepare(page); state.students[0].deletion = { available: true };
    await enterConsulting(page); await openStudent(page);
    await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('약 25개 연결 기록'); await expect(dialog).toContainText('학생 회원 계정'); await expect(dialog).toContainText('첨부파일·보고서 PDF 원본');
    const confirm = dialog.getByRole('button', { name: '신청 영구 삭제', exact: true });
    await expect(confirm).toBeDisabled(); await dialog.getByLabel('확인 문구: 신청 영구 삭제', { exact: true }).fill('삭제'); await expect(confirm).toBeDisabled();
    await dialog.getByLabel('확인 문구: 신청 영구 삭제', { exact: true }).fill('신청 영구 삭제'); await expect(confirm).toBeEnabled();
    await page.setViewportSize({ width: 320, height: 900 }); await page.screenshot({ path: testInfo.outputPath('application-delete-320.png') });
    expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await expectConsultingLayout(page);
    await dialog.getByRole('button', { name: '취소', exact: true }).click(); await expect(dialog).not.toBeVisible();
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(0);
});

for (const student of [0, 1]) test(`신청 삭제 접수 즉시 목록과 CSV 선택을 정리하고 남은 기록은 자동 처리한다 (${student})`, async ({ page }) => {
    const state = await prepare(page); state.students[student].deletion = { available: true }; state.exportLimit = 15;
    await enterConsulting(page);
    await page.locator('[data-export-student]').nth(student).check();
    await openStudent(page, student); await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('약 25개 연결 기록');
    if (student) await expect(dialog).toContainText('조사서와 상담·보고서도 포함');
    await dialog.getByLabel('확인 문구: 신청 영구 삭제', { exact: true }).fill('신청 영구 삭제');
    await dialog.getByRole('button', { name: '신청 영구 삭제', exact: true }).click();
    await expect(page.locator('#consultingDirectoryStatus')).toContainText('목록에서 제거했습니다');
    await expect(page.locator('#consultingDirectoryBody').getByRole('button', { name: '학생 상세' })).toHaveCount(1);
    await expect(dialog).not.toBeVisible();
    expect(await page.evaluate(() => consultingExportStudents.size)).toBe(0);
    const calls = state.calls.filter(call => call.type === 'admin_delete_consulting_application'); expect(calls).toHaveLength(1);
    expect(calls[0].data).toEqual({ applicationId: applicationId(student + 1), sourceResponseId: record(student + 1), confirmation: '신청 영구 삭제', previewToken: 'synthetic-preview-token', backgroundCleanup: true });
});

test('접수 실패는 완료로 표시하지 않고 삭제 상태를 재확인한 후 요청한다', async ({ page }) => {
    const state = await prepare(page); state.students[1].deletion = { available: true }; state.deleteFailOnce = true;
    await enterConsulting(page); await openStudent(page, 1); await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('약 25개 연결 기록'); await dialog.getByLabel('확인 문구: 신청 영구 삭제', { exact: true }).fill('신청 영구 삭제');
    await dialog.getByRole('button', { name: '신청 영구 삭제', exact: true }).click();
    await expect(dialog).toContainText('접수 여부를 확인하지 못했습니다');
    await expect(dialog.getByRole('button', { name: '신청 영구 삭제', exact: true })).toBeDisabled();
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(1);
    await dialog.getByRole('button', { name: '삭제 상태 다시 확인' }).click();
    await expect(dialog).toContainText('약 25개 연결 기록'); await dialog.getByLabel('확인 문구: 신청 영구 삭제', { exact: true }).fill('신청 영구 삭제');
    await dialog.getByRole('button', { name: '신청 영구 삭제', exact: true }).click();
    await expect(page.locator('#consultingDirectoryStatus')).toContainText('목록에서 제거했습니다');
});

test('삭제 대상 조회 거절과 세션 종료 후 늦은 응답은 삭제를 활성화하지 않는다', async ({ page }) => {
    const state = await prepare(page); state.students[0].deletion = { available: true }; state.deletePreviewStatus = 403;
    await enterConsulting(page); await openStudent(page); await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('삭제 대상 확인에 실패'); await expect(dialog.getByRole('button', { name: '신청 영구 삭제', exact: true })).toBeDisabled();
    state.deletePreviewStatus = 0; state.deferType = 'admin_preview_consulting_application_delete';
    await dialog.getByRole('button', { name: '삭제 상태 다시 확인' }).click();
    await expect.poll(() => Boolean(state.resolve)).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('studycrack:session-ended'))); state.resolve();
    await expect(dialog).not.toBeVisible(); await expect(page.locator('#consultingDeleteApplicationTarget')).toBeEmpty();
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(0);
});

test('서버가 삭제 기능을 제공하기 전에는 신청 삭제 버튼을 노출하지 않는다', async ({ page }) => {
    await prepare(page); await enterConsulting(page); await openStudent(page);
    await expect(page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true })).not.toBeVisible();
    await expect(page.locator('#consultingDeleteApplicationSection')).toBeHidden();
});

test('DB 전용 구버전 응답으로는 원본 삭제를 시작하지 않는다', async ({ page }) => {
    const state = await prepare(page); state.students[1].deletion = { available: true }; state.oldDeletionServer = true;
    await enterConsulting(page); await openStudent(page, 1); await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('삭제 대상 확인에 실패'); await expect(dialog.getByRole('button', { name: '신청 영구 삭제', exact: true })).toBeDisabled();
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(0);
});

test('화면을 닫거나 새로고침해도 삭제한 신청이 돌아오지 않고 대기·반복 호출을 하지 않는다', async ({ page }) => {
    const state = await prepare(page); state.students[1].deletion = { available: true };
    await enterConsulting(page); await openStudent(page, 1); await page.clock.install();
    await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('화면을 닫아도 서버에서 자동');
    await dialog.getByLabel('확인 문구: 신청 영구 삭제', { exact: true }).fill('신청 영구 삭제');
    await dialog.getByRole('button', { name: '신청 영구 삭제', exact: true }).click();
    await expect(dialog).toBeHidden(); await expect(page.locator('#consultingDirectoryStatus')).toContainText('서버에서 자동 정리');
    await page.clock.fastForward(20 * 60000);
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(1);
    expect(state.calls.filter(call => call.type === 'admin_preview_consulting_application_delete')).toHaveLength(1);
    await page.reload();
    await expect(page.locator('#consultingDirectoryBody').getByRole('button', { name: '학생 상세' })).toHaveCount(1);
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(1);
});

test('기존에 대기 중이던 삭제도 한 번 확인하면 자동 정리로 넘기고 바로 목록으로 돌아간다', async ({ page }) => {
    const state = await prepare(page); state.students[1].deletion = { available: true }; state.deletionStarted = true;
    await enterConsulting(page); await openStudent(page, 1);
    await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('삭제가 진행 중');
    await dialog.getByLabel('확인 문구: 신청 영구 삭제', { exact: true }).fill('신청 영구 삭제'); await dialog.getByRole('button', { name: '신청 영구 삭제', exact: true }).click();
    await expect(dialog).toBeHidden(); await expect(page.locator('#consultingDirectoryStatus')).toContainText('목록에서 제거');
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(1);
});

test('응답 유실은 완료로 꾸미지 않으며 접수된 삭제는 목록을 다시 열면 반영된다', async ({ page }) => {
    const state = await prepare(page); state.students[1].deletion = { available: true }; state.deleteReplyLost = true;
    await enterConsulting(page); await openStudent(page, 1);
    await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('약 25개'); await dialog.getByLabel('확인 문구: 신청 영구 삭제', { exact: true }).fill('신청 영구 삭제');
    await dialog.getByRole('button', { name: '신청 영구 삭제', exact: true }).click();
    await expect(dialog).toContainText('접수 여부를 확인하지 못했습니다');
    await expect(dialog.getByRole('button', { name: '신청 영구 삭제', exact: true })).toBeDisabled();
    await dialog.getByRole('button', { name: '취소', exact: true }).click();
    await page.getByRole('button', { name: '← 학생 목록', exact: true }).click();
    await expect(page.locator('#consultingDirectoryBody').getByRole('button', { name: '학생 상세' })).toHaveCount(1);
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(1);
});

test('자동 정리를 지원하지 않는 구버전 서버에는 삭제를 보내지 않는다', async ({ page }) => {
    const state = await prepare(page); state.students[1].deletion = { available: true }; state.oldBackgroundServer = true;
    await enterConsulting(page); await openStudent(page, 1); await page.getByRole('button', { name: '컨설팅 신청 삭제', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '컨설팅 신청을 삭제할까요?' });
    await expect(dialog).toContainText('삭제 대상 확인에 실패');
    await expect(dialog.getByRole('button', { name: '신청 영구 삭제', exact: true })).toBeDisabled();
    expect(state.calls.filter(call => call.type === 'admin_delete_consulting_application')).toHaveLength(0);
});

test('CSV는 여러 페이지의 선택 학생과 검색해 체크한 항목만 다운로드한다', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const state = await prepare(page);
    state.exportLimit = 25;
    fillTwoDirectoryPages(state);
    await enterConsulting(page);
    const toolbar = page.locator('#consultingDirectoryExportTools');
    await expect(toolbar.getByRole('button', { name: 'CSV 내보내기' })).toBeDisabled();
    await page.locator('#consultingDirectoryBody').getByRole('checkbox', { name: /합\*생/ }).check();
    await page.locator('#consultingDirectoryNext').click();
    await expect(page.locator('#consultingDirectoryPage')).toHaveText('2페이지 · 1명');
    await toolbar.getByRole('button', { name: '현재 페이지 선택', exact: true }).click();
    await expect(toolbar).toContainText('2명 선택 · 최대 25명');
    await page.locator('#consultingDirectoryPrevious').click();
    await expect(page.locator('#consultingDirectoryBody').getByRole('checkbox', { name: /합\*생/ })).toBeChecked();
    await toolbar.getByRole('button', { name: 'CSV 내보내기' }).click();
    const dialog = page.getByRole('dialog', { name: 'CSV 내보내기' });
    await expect(dialog).toBeVisible();
    await dialog.getByText('선택 학생 2명', { exact: true }).click();
    await expect(dialog.getByRole('listitem')).toHaveCount(2);
    const submit = dialog.getByRole('button', { name: 'CSV 다운로드' });
    await expect(submit).toBeDisabled();
    await dialog.getByRole('checkbox', { name: '진행 단계', exact: true }).check();
    await dialog.getByRole('searchbox').fill('전화번호');
    await dialog.getByRole('checkbox', { name: '신청자·연락처 검색 결과 전체 선택' }).check();
    await expect(dialog).toContainText('2개 항목 선택');
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    const received = page.waitForEvent('download');
    await submit.click();
    const download = await received;
    expect(download.suggestedFilename()).toBe('jungsi-consulting-20261110T112233Z.csv');
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    expect(Buffer.concat(chunks).toString('utf8')).toBe('\uFEFF"진행 단계","전화번호"\r\n"입금 확인 대기","01000000001"\r\n"보고서 검수","01000000002"\r\n');
    expect(state.calls.filter(call => call.type === 'admin_export_consulting_students')).toEqual([{
        type: 'admin_export_consulting_students', data: { columnIds: ['workflow_state', 'phone'],
            students: [1, 2].map(n => ({ applicationId: applicationId(n), sourceResponseId: record(n) })) }
    }]);
    await expect(dialog).toBeHidden();
    await expect(page.locator('#consultingExportListStatus')).toHaveText('2명 CSV 다운로드를 시작했습니다.');
});

test('권한과 인원 한도, 실패와 세션 종료는 CSV 발급과 선택 노출을 막는다', async ({ page }) => {
    const state = await prepare(page);
    await enterConsulting(page);
    const toolbar = page.locator('#consultingDirectoryExportTools');
    await expect(toolbar).toBeHidden();
    await expect(page.locator('#consultingDirectoryBody').getByRole('checkbox')).toHaveCount(0);
    state.exportLimit = 1;
    await page.getByRole('combobox', { name: '컨설팅 진행 단계' }).selectOption('intake');
    await expect(toolbar).toBeHidden();
    await page.getByRole('button', { name: '목록 새로고침', exact: true }).click();
    await expect(toolbar).toBeVisible();
    await expect(page.locator('#consultingDirectoryBody').getByRole('checkbox')).toHaveCount(1);
    await toolbar.getByRole('button', { name: '현재 페이지 선택', exact: true }).click();
    await page.getByRole('combobox', { name: '컨설팅 진행 단계' }).selectOption('report');
    await toolbar.getByRole('button', { name: '현재 페이지 선택', exact: true }).click();
    await expect(page.locator('#consultingExportListStatus')).toContainText('1명까지');
    await expect(toolbar).toContainText('1명 선택 · 최대 1명');
    await toolbar.getByRole('button', { name: 'CSV 내보내기' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('checkbox', { name: '진행 단계', exact: true }).check();
    const downloads = [];
    page.on('download', download => downloads.push(download));
    state.exportStatus = 403;
    await dialog.getByRole('button', { name: 'CSV 다운로드' }).click();
    await expect(dialog.getByRole('status')).toHaveText('선택한 자료를 내보낼 권한을 확인해주세요.');
    expect(downloads).toHaveLength(0);
    state.exportStatus = null;
    state.deferType = 'admin_export_consulting_students';
    await dialog.getByRole('button', { name: 'CSV 다운로드' }).click();
    await expect.poll(() => Boolean(state.resolve)).toBe(true);
    await expect(dialog.getByRole('searchbox')).toBeDisabled();
    await expect(dialog.getByRole('checkbox', { name: '진행 단계', exact: true })).toBeDisabled();
    await page.evaluate(() => window.dispatchEvent(new Event('studycrack:session-ended')));
    state.resolve();
    await expect(dialog).toBeHidden();
    await expect(toolbar).toBeHidden();
    await expect(page.locator('#consultingExportStudentList')).toBeEmpty();
    await expect(page.locator('#consultingDirectoryBody')).toBeEmpty();
    expect(downloads).toHaveLength(0);
});

test('성적표 전체 보완을 한 항목으로 미리 보고 과목별 요청과 겹치지 않게 보낸다', async ({ page }) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'MATERIAL_REVIEW';
    state.supplementFields = ['scores', 'scores.korean', 'files'];
    await enterConsulting(page);
    await openStudent(page, 1);
    await page.getByRole('tab', { name: '성적', exact: true }).click();
    const panel = page.locator('#consultingSurveyPanel-scores');
    const whole = panel.locator('[data-supplement-field="scores"]');
    const subject = panel.locator('[data-supplement-field="scores.korean"]');
    await subject.locator('summary').click();
    await subject.getByRole('textbox').fill('국어만 확인');
    await expect(whole).toBeHidden();
    await subject.getByRole('textbox').clear();
    await whole.getByLabel('성적표 전체 보완 메모 추가', { exact: true }).click();
    await whole.getByRole('button', { name: '성적표 안내 문구 넣기' }).click();
    await expect(subject).toBeHidden();
    const note = await whole.getByRole('textbox', { name: '성적표 전체 보완 메모' }).inputValue();
    expect(note).toContain('표준점수');
    await expect(page.locator('#consultingSurveyBadge-scores')).toHaveText('작성 1');
    await page.getByRole('button', { name: '보완 요청 미리보기' }).click();
    const preview = page.getByRole('dialog', { name: '보완 요청 확인' });
    await expect(preview).toContainText('이전 원점수와 추정 성적이 삭제');
    await expect(preview).toContainText(note);
    await preview.getByRole('button', { name: '보완 요청 보내기' }).click();
    await expect(page.locator('#consultingMaterialSupplementNotice')).toContainText('성적표 전체');
    const sent = state.calls.filter(({ type }) => type === 'admin_request_v2_supplement');
    expect(sent).toHaveLength(1);
    expect(sent[0].data.fieldNotes).toEqual([{ field: 'scores', note }]);
});

test('관리자는 항목별 보완 내용을 미리 확인해 한 번에 보내고 검수 완료로 시간 선택을 연다', async ({ page }) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'MATERIAL_REVIEW';
    state.supplementFields = ['studentStatus.residenceRegion', 'preferences.rankedChoices.0.university'];
    await enterConsulting(page);
    await page.getByRole('combobox', { name: '컨설팅 진행 단계' }).selectOption('onboarding');
    await openStudent(page);
    await expect(page.locator('#consultingReferenceExperiment')).toHaveCount(0);
    await page.getByLabel('거주 지역 보완 메모 추가', { exact: true }).click();
    await page.getByRole('textbox', { name: '거주 지역 보완 메모' }).fill('구 단위로 적어주세요.');
    await page.getByRole('tab', { name: '희망 지원', exact: true }).click();
    await page.getByLabel('1지망 대학 보완 메모 추가', { exact: true }).click();
    await page.getByRole('textbox', { name: '1지망 대학 보완 메모' }).fill('<img src=x> 캠퍼스를 알려주세요.');
    await page.getByRole('button', { name: '보완 요청 미리보기' }).click();
    const preview = page.getByRole('dialog', { name: '보완 요청 확인' });
    await expect(preview).toContainText('구 단위로 적어주세요.');
    await expect(preview).toContainText('<img src=x> 캠퍼스를 알려주세요.');
    await expect(preview.locator('img')).toHaveCount(0);
    expect(state.calls.some(({ type }) => type === 'admin_request_v2_supplement')).toBe(false);
    await preview.getByRole('button', { name: '보완 요청 보내기' }).click();
    await expect(page.locator('#consultingMaterialSupplementNotice')).toContainText('구 단위로 적어주세요.');
    const sent = state.calls.filter(({ type }) => type === 'admin_request_v2_supplement');
    expect(sent).toHaveLength(1);
    expect(sent[0].data).toMatchObject({ caseId, expectedSurveyRevision: 0, reasonCode: 'OTHER', reasonText: '', fieldNotes: [
        { field: 'studentStatus.residenceRegion', note: '구 단위로 적어주세요.' },
        { field: 'preferences.rankedChoices.0.university', note: '<img src=x> 캠퍼스를 알려주세요.' }
    ] });

    state.students[1].case.workflowState = 'MATERIAL_REVIEW';
    state.supplement = null;
    await page.reload();
    await page.getByRole('tab', { name: '지원 조건', exact: true }).click();
    await expect(page.locator('#consultingMaterialReason')).toBeHidden();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: '조사서 승인 · 일정 선택 열기' }).click();
    await expect(page.locator('#consultingMaterialStatus')).toContainText('학생의 상담 가능 시간 선택을 열었습니다.');
    const approvals = state.calls.filter(({ type }) => type === 'admin_approve_v2_survey');
    expect(approvals).toHaveLength(1);
    expect(approvals[0].data).toEqual({ caseId, expectedSurveyRevision: 0 });
    expect(state.calls.some(({ type }) => /admin_(get|run)_reference_experiment/.test(type))).toBe(false);
    expect(state.calls.some(({ type }) => type === 'admin_verify_v2_materials' || type === 'admin_review_v2_scores')).toBe(false);
    await expect(page.locator('#consultingSurveyApprovalStatus')).toContainText('공식 성적 미확인');
});

test('관리자 메뉴·Q&A 상태·공지 하위 메뉴는 실제 새로고침 뒤에도 유지한다', async ({ page }) => {
    await prepare(page);
    for (const [call, section, title] of [["showSection('students')", 'students', null], ["showSection('advanced-stats')", 'advanced-stats', null], ["showQnaSection('done')", 'qna', '응답 완료'], ["showNotiMenu('sent')", 'notifications', '보낸 공지함']]) {
        const link = page.locator(`a[onclick="${call}"]`); await link.evaluate(node => node.closest('.submenu')?.classList.add('open')); await link.click(); await page.reload();
        await expect(page.locator(`#section-${section}`)).toBeVisible(); await expect(page.locator('#section-dashboard')).toBeHidden();
        if (title) await expect(page.locator(section === 'qna' ? '#qnaStatusTitle' : '#notiPageTitle')).toContainText(title);
    }
});
test('단계별 최소 목록에서 학생 상세로 이동하고 선택한 보고서 화면을 복원한다', async ({ page }) => {
    const state = await prepare(page); state.students[1].case.workflowState = 'MATERIAL_REVIEW'; await enterConsulting(page);
    await expect(page.locator('#consultingDirectoryBody')).toContainText('합*생'); await expect(page.locator('#consultingDirectoryBody')).not.toContainText('synthetic@example.invalid');
    await expect(page.locator('#consultingServicePanel')).toBeHidden(); await expect(page.locator('#consultingOperationsPanel')).toBeHidden();
    expect(state.calls.some(call => call.type === 'admin_list_consulting_operations')).toBe(false);
    await page.getByRole('combobox', { name: '컨설팅 진행 단계' }).selectOption('onboarding'); await expect(page.locator('#consultingDirectoryBody')).not.toContainText('합*생'); await openStudent(page);
    await expect(page.locator('#consultingStudentTitle')).toContainText('둘째 합성 학생'); await expect(page.locator('#consultingStudentProgress [aria-current="step"] button')).toHaveAccessibleName('조사서·성적표');
    await expect(page.getByRole('button', { name: '조사서·성적표', exact: true })).toHaveAttribute('aria-current', 'page');
    const survey = page.locator('#consultingMaterialSurvey');
    for (const value of ['고3 재학생', '가상고', '서울 송파구', '서울 · 가상대학교 · 공학', '가상대학교 전자공학과 검토', '2시간 이상도 가능', '어려움', '고려 가능', '안정 중심', '1. 전공', '나군 질문', '분석 이용 동의']) await expect(survey).toContainText(value);
    for (const value of ['이전 답변', '합성 상담 내용', '보호자 의견 예시']) await expect(survey).not.toContainText(value);
    await expect(survey).toContainText('<img src=x onerror=alert(1)>');
    await expect(survey.locator('img')).toHaveCount(0);
    await page.getByRole('tab', { name: '성적', exact: true }).click();
    await expect(survey.getByRole('row', { name: /^국어 / })).toContainText('공통 76 · 선택 0 · 원점수 76');
    await page.getByRole('tab', { name: '최종 확인', exact: true }).click();
    await expect(page.getByRole('button', { name: '제출 성적표.pdf 열기' })).toBeEnabled();
    await expect(page.getByRole('button', { name: '검사 중.pdf 열기' })).toBeDisabled();
    await page.getByRole('tab', { name: '성적', exact: true }).click();
    await expect(page.locator('#consultingMaterialReason')).toBeHidden();
    await page.getByText('공식 성적 확인·정정', { exact: true }).click();
    await expect(page.locator('#consultingVerifiedScores')).toContainText('국어 · 원점수 76점 · 공통 76점 · 선택 0점');
    await expect(page.getByRole('spinbutton', { name: '국어 표준점수' })).toHaveValue('');
    await expect(page.getByRole('spinbutton', { name: '영어 표준점수' })).toHaveCount(0);
    await expect(page.getByRole('spinbutton', { name: '영어 등급' })).toHaveValue('2');
    await expect(page.locator('#consultingVerifiedScores')).toContainText('제2외국어·한문 · 학생 입력 독일어Ⅰ 4등급');
    await expect(page.getByRole('combobox', { name: '제2외국어·한문 과목명' })).toHaveValue('독일어Ⅰ');
    await page.getByRole('combobox', { name: '제2외국어·한문 과목명' }).selectOption('독일어Ⅰ');
    await page.getByRole('spinbutton', { name: '제2외국어·한문 등급' }).fill('4');
    await expect(page.getByRole('textbox', { name: '탐구 1 과목명' })).toHaveValue('');
    await expect(page.getByLabel('검수 결과', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '신청·입금', exact: true }).click(); await page.reload();
    await expect(page.locator('#consultingApplicationDetail')).toBeVisible();
    state.students[1].case.workflowState = 'REPORT_REVIEW';
    const reportTab = page.getByRole('button', { name: '분석·보고서', exact: true });
    await reportTab.click();
    await expect(reportTab).toHaveAttribute('aria-current', 'page');
    await page.reload();
    const reportPane = page.locator('#consultingWorkspaceReport');
    await expect(reportPane).toBeVisible();
    await expect(reportTab).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#consultingStudentTitle')).toContainText('둘째 합성 학생');
    const legacy = reportPane.locator('#consultingReportLegacyTools');
    await expect(legacy).toHaveJSProperty('open', false);
    await openNativeDisclosure(legacy);
    const openLegacy = legacy.getByRole('button', { name: '기존 분석·보고서 작업 화면 열기', exact: true });
    await expect(openLegacy).toBeVisible();
    await page.route('**/2027-jungsi-consulting/report?*', route => route.fulfill({ body: '<html><body>합성 작업 화면</body></html>' }));
    await openLegacy.click();
    await expect(page).toHaveURL(new RegExp(`/report\\?caseId=${caseId}$`));
    await page.goBack();
    await expect(reportPane).toBeVisible();
    await expect(reportTab).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#consultingStudentTitle')).toContainText('둘째 합성 학생');
});
test('학생 상세의 뒤로·앞으로 이동과 직접 URL 진입은 단계·학생을 유지한다', async ({ page }) => {
    await prepare(page, '#consulting?phase=report'); await expect(page.locator('#consultingDirectoryBody')).toContainText('둘*생'); await openStudent(page);
    const url = page.url(); await page.goBack(); await expect(page.locator('#consultingDirectoryPanel')).toBeVisible();
    await expect(page.getByRole('combobox', { name: '컨설팅 진행 단계' })).toHaveValue('report');
    await expect(page.locator('.consulting-admin-badge[aria-current]')).toHaveCount(0);
    await page.goForward(); await expect(page.locator('#consultingStudentTitle')).toContainText('둘째 합성 학생');
    await page.goto(url); await expect(page.locator('#consultingStudentTitle')).toContainText('둘째 합성 학생');
    expect(url).not.toContain('synthetic@example'); expect(url).not.toContain('01000000000');
});
test('첫 응답이 비어도 뒤의 신청자를 모아 보여주며 필터 변경 시 첫 페이지로 돌아간다', async ({ page }) => {
    const state = await prepare(page);
    fillTwoDirectoryPages(state);
    state.emptyFirst = true;
    await enterConsulting(page);
    await expect(page.locator('#consultingDirectoryNext')).toBeEnabled();
    await expect(page.locator('#consultingDirectoryPage')).toHaveText('1페이지 · 20명');
    expect(state.calls.filter(call => call.type === 'admin_list_consulting_students').map(call => call.data.cursor)).toEqual([null, 'synthetic_0', 'synthetic_20']);
    await page.getByRole('button', { name: '다음', exact: true }).click(); await expect(page.locator('#consultingDirectoryBody')).toContainText('둘*생'); await expect(page.locator('#consultingDirectoryPrevious')).toBeEnabled();
    state.emptyFirst = false;
    await page.getByRole('combobox', { name: '컨설팅 진행 단계' }).selectOption('intake');
    await expect(page.locator('#consultingDirectoryPage')).toHaveText('1페이지 · 20명');
    await expect(page.locator('#consultingDirectoryPrevious')).toBeDisabled();
    await expect(page.locator('#consultingDirectoryBody')).not.toContainText('둘*생');
    const requests = () => state.calls.filter(call => call.type === 'admin_list_consulting_students');
    expect(requests()).toHaveLength(3);
    await page.getByRole('button', { name: '목록 새로고침', exact: true }).click();
    await expect(page.locator('#consultingDirectoryStatus')).toHaveAttribute('data-state', 'success');
    expect(requests()).toHaveLength(4);
    expect(requests().at(-1).data).toMatchObject({ cursor: null, phase: 'intake' });
});
test('다른 메뉴로 이동하면 늦은 상세 응답이 이름·연락처를 다시 채우지 않는다', async ({ page }) => {
    const state = await prepare(page); await enterConsulting(page); state.deferType = 'admin_get_consulting_student';
    await page.locator('#consultingDirectoryBody').getByRole('button', { name: '학생 상세' }).first().click(); await expect(page.locator('#consultingStudentPanel')).toHaveAttribute('aria-busy', 'true');
    await page.locator('a[onclick="showSection(\'students\')"]').click(); await expect.poll(() => Boolean(state.resolve)).toBe(true);
    const completed = page.waitForResponse(response => response.url().endsWith('/synthetic-api') && response.request().postDataJSON().type === 'admin_get_consulting_student'); state.resolve(); await completed;
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(page.locator('#consultingDetailSummary')).toBeEmpty(); await expect(page.locator('#consultingStudentTitle')).toHaveText('학생 상세'); await expect(page.locator('#consultingStudentPanel')).toBeHidden();
});
test('학생 목록에서 선택한 같은 신청을 보완하고 별도 승인 후에도 목록에서 찾는다', async ({ page }) => {
    const state = await prepare(page); Object.assign(state.students[0].application, { inputReviewRequired: true, paymentReviewStatus: 'input_review' }); await enterConsulting(page); await openStudent(page);
    await expect(page.locator('#consultingApproveBtn')).toBeDisabled(); await page.locator('#consultingContactEmail').fill('corrected@example.invalid'); await page.locator('#consultingInputConfirmed').check(); await page.locator('#consultingSaveInputBtn').click();
    await expect(page.locator('#consultingActionStatus')).toContainText('신청 정보 확인·저장 완료'); await expect(page.locator('#consultingApproveBtn')).toBeEnabled();
    expect(state.calls.some(call => call.type === 'admin_verify_manual_payment')).toBe(false);
    await page.locator('#consultingPaidAmount').fill('300000'); await page.locator('#consultingPaidAt').fill('2026-11-04T10:00'); await page.locator('#consultingPayerConfirmed').check(); page.once('dialog', dialog => dialog.accept()); await page.locator('#consultingApproveBtn').click();
    await expect(page.locator('#consultingStudentState')).toContainText('초대 발급·가입 대기'); await expect(page.locator('#consultingPaymentActions')).toBeHidden();
    await page.getByRole('button', { name: '← 학생 목록' }).click(); await page.getByRole('combobox', { name: '컨설팅 진행 단계' }).selectOption('onboarding'); await expect(page.locator('#consultingDirectoryBody')).toContainText('합*생');
    expect(state.calls.filter(call => call.type === 'admin_verify_manual_payment')).toHaveLength(1);
});
test('새 학생 또는 세션 종료 시 자료·수정 원본·개인정보를 지우고 늦은 자료 응답을 버린다', async ({ page }) => {
    const state = await prepare(page); state.students[1].case.workflowState = 'MATERIAL_REVIEW'; await enterConsulting(page); state.deferType = 'admin_get_v2_material_detail';
    await page.locator('#consultingDirectoryBody').getByRole('button', { name: '학생 상세' }).nth(1).click(); await expect.poll(() => Boolean(state.resolve)).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event('studycrack:session-ended')));
    const completed = page.waitForResponse(response => response.url().endsWith('/synthetic-api') && response.request().postDataJSON().type === 'admin_get_v2_material_detail'); state.resolve(); await completed;
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (const id of ['consultingMaterialSummary', 'consultingMaterialSurvey', 'consultingSurveyHistoryEntries', 'consultingDetailSummary', 'consultingOriginalSubmission', 'consultingStudentIdentifiers']) await expect(page.locator(`#${id}`)).toBeEmpty();
    await expect(page.locator('#consultingContactEmail')).toHaveValue(''); await expect(page.locator('#consultingStudentTitle')).toHaveText('학생 상세');
});
test('현재·최초·검수본을 전환하고 수정 이력을 확인한 뒤 최신 답변을 확인한다', async ({ page }) => {
    const state = await prepare(page); state.revisedMaterial = true;
    state.students[1].progress = { current:'조사서 최신본 확인 필요', steps:{ survey:{ code:'review', label:'최신본 승인 확인 필요' } } };
    await page.setViewportSize({ width: 320, height: 900 });
    await enterConsulting(page); await openStudent(page, 1);
    const answers = page.locator('#consultingMaterialSurvey');
    const versions = page.getByLabel('답변 버전');
    const confirm = page.getByRole('button', { name: '최신 답변 확인', exact: true });
    await expect(answers).toContainText('부산');
    await expect(answers).toContainText('가·나·다군 조합 · 올해 진학과 재수 결정');
    await expect(answers).toContainText('통학과 전공을 비교');
    const retake = answers.locator('.consulting-facts > div').filter({ has: page.getByText('재수 가능성', { exact: true }) });
    await expect(retake.locator('dd')).toHaveText('고려하지 않음');
    await versions.selectOption('original');
    await expect(answers).toContainText('서울 송파구');
    await expect(answers.getByText('이전 답변', { exact: true })).toHaveCount(0);
    await expect(confirm).toBeHidden();
    await versions.selectOption('reviewed');
    await expect(answers).toContainText('서울 송파구');
    await expect(answers).not.toContainText('보호자 의견 예시');
    await versions.selectOption('current');
    await page.getByText('검수 이후 변경된 항목', { exact: true }).click();
    await expect(page.locator('#consultingSurveyReviewChanges')).toContainText('이전 서울 송파구');
    await expect(page.locator('#consultingSurveyReviewChanges')).not.toContainText('구형 검수 답변');
    expect(state.calls.some(call => call.type === 'admin_list_v2_survey_changes')).toBe(false);
    await page.getByText('수정 이력', { exact: true }).click();
    const history = page.locator('#consultingSurveyHistoryEntries');
    await expect(history).toContainText('학생 저장 6회차');
    await expect(history).toContainText('지원 조건 · 재수 가능성');
    await expect(history).toContainText('가·나·다군 조합 · 올해 진학과 재수 결정');
    await page.getByRole('button', { name: '이전 수정 더 보기' }).click();
    await expect(history).toContainText('<img src=x>');
    await expect(history).not.toContainText('구형 변경 이력');
    await expect(history.locator('img')).toHaveCount(0);
    expect(state.calls.filter(call => call.type === 'admin_list_v2_survey_changes').map(call => call.data.before)).toEqual([undefined, 2]);
    expect(await page.locator('#consultingMaterialDetail').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    page.once('dialog', dialog => dialog.accept());
    await confirm.click();
    await expect(page.locator('#consultingMaterialStatus')).toContainText('최신 답변을 확인했습니다.');
    expect(state.calls.find(call => call.type === 'admin_approve_v2_survey').data).toEqual({ caseId, expectedSurveyRevision: 6 });
    await versions.selectOption('reviewed');
    await expect(answers).toContainText('부산');
});
test('제출 전·조회 실패·권한 부족을 구분하고 기존 제출본과 검수 성적을 읽는다', async ({ page }) => {
    const state = await prepare(page); state.students[1].case.workflowState = 'SURVEY_DRAFT'; await enterConsulting(page); await openStudent(page, 1);
    await expect(page.locator('#consultingApplicationDetail')).toBeHidden();
    await expect(page.locator('[data-student-tab=materials]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#consultingMaterialStatus')).toHaveAttribute('data-state', 'empty');
    state.students[1].case.workflowState = 'REPORT_REVIEW'; state.materialError = true;
    await page.getByRole('button', { name: '학생 정보 새로고침' }).click();
    await expect(page.locator('#consultingMaterialStatus')).toHaveAttribute('data-state', 'error');
    state.materialError = false; state.legacyMaterial = true;
    await page.getByRole('button', { name: '제출 자료 다시 불러오기' }).click();
    await expect(page.locator('#consultingMaterialSurvey')).toContainText('국문학');
    await expect(page.locator('#consultingMaterialSurvey')).toContainText('3,000,000원');
    await expect(page.locator('#consultingMaterialVerification')).toContainText('등급 3');
    await expect(page.locator('#consultingMaterialReviewActions')).toBeHidden();
    state.students[1].permissions.materials = false;
    const requests = state.calls.filter(call => call.type === 'admin_get_v2_material_detail').length;
    await page.getByRole('button', { name: '학생 정보 새로고침' }).click();
    await expect(page.locator('#consultingMaterialAccess')).toBeVisible();
    await expect(page.getByRole('button', { name: '조사서·성적표', exact: true })).toBeDisabled();
    expect(state.calls.filter(call => call.type === 'admin_get_v2_material_detail')).toHaveLength(requests);
});
test('320px·390px·데스크톱에서 단계·목록·상세가 잘리지 않고 주요 버튼은44px 이상이다', async ({ page }, testInfo) => {
    const state = await prepare(page); state.students[1].case.workflowState = 'MATERIAL_REVIEW'; await enterConsulting(page);
    for (const width of [320, 390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.locator('#section-consulting').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))));
        await page.screenshot({ path: testInfo.outputPath(`consulting-list-${width}.png`), fullPage: true });
        await openStudent(page); expect(await page.locator('#consultingStudentPanel').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        expect(await page.locator('#consultingApproveBtn').evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
        await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))));
        await page.screenshot({ path: testInfo.outputPath(`consulting-student-${width}.png`), fullPage: true }); await page.getByRole('button', { name: '← 학생 목록' }).click();
        await openStudent(page, 1);
        await expect(page.locator('#consultingMaterialDetail')).toBeVisible();
        expect(await page.locator('#consultingMaterialDetail').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`consulting-survey-${width}.png`), fullPage: true }); await page.getByRole('button', { name: '← 학생 목록' }).click();
    }
    state.students[0].contact.studentName = 'A'.repeat(120);
    await page.setViewportSize({ width: 320, height: 900 }); await openStudent(page);
    expect(await page.locator('#consultingStudentPanel').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
});

test('전체 서면상담 추천을 자동 갱신하고 학생이 고른 다른 시간으로 개별 확정한다', async ({ page }) => {
    await page.clock.install();
    const state = await prepare(page);
    const settings = { startDate: '2026-12-07', endDate: '2026-12-20', lunchStart: '12:00', lunchEnd: '13:00', lunchMode: 'avoid', compactDays: true, revision: 0 };
    const slot = (time, utc) => ({ slotId: 'WST_20261207_' + time.replace(':', ''), startAt: '2026-12-07T' + utc + ':00.000Z', counselorId: 'synthetic-admin', lunch: false });
    const first = slot('10:00', '01:00'), updated = slot('10:30', '01:30'), alternate = slot('11:00', '02:00');
    const student = { caseId, studentName: '합*생', availabilityRevision: 1, sessionRevision: null, changeKind: null };
    state.board = { settings, placements: [{ ...student, ...first }], unassigned: [], confirmed: [], hasOpenTimes: true };
    state.scheduleCandidates = { caseId, candidates: [updated, alternate], session: null, availabilityRevision: 2 };
    await enterConsulting(page);
    await page.getByText('서면상담 전체 시간표', { exact: true }).click();
    const board = page.locator('#consultingScheduleBoardBody');
    await expect(board).toContainText('10:00');
    state.board.placements = [{ ...student, ...updated, availabilityRevision: 2 }];
    await page.clock.runFor(20500);
    await expect(board).toContainText('10:30');
    await expect(board).not.toContainText('10:00');
    expect(state.calls.filter(call => call.type === 'admin_confirm_written_assignment')).toHaveLength(0);
    await board.getByRole('button', { name: '다른 시간 보기' }).click();
    const choice = page.getByRole('dialog', { name: '학생별 일정 선택' });
    await choice.getByLabel('가능한 시간').selectOption(alternate.slotId);
    page.once('dialog', dialog => dialog.accept());
    await choice.getByRole('button', { name: '이 시간 확정', exact: true }).click();
    await expect(choice).not.toBeVisible();
    await expect(board).toContainText('11:00');
    expect(state.calls.find(call => call.type === 'admin_confirm_written_assignment').data).toEqual({
        caseId, counselorId: 'synthetic-admin', slotId: alternate.slotId, expectedAvailabilityRevision: 2
    });
    await page.getByText('배정 옵션·나의 불가 시간', { exact: true }).click();
    await page.getByLabel('점심 배정').selectOption('block');
    await page.getByRole('button', { name: '옵션 저장' }).click();
    await expect(page.locator('#consultingScheduleSettingsStatus')).toContainText('배정 옵션을 저장했습니다.');
    expect(state.calls.find(call => call.type === 'admin_save_written_schedule_settings').data).toMatchObject({
        expectedRevision: 0, lunchMode: 'block', startDate: '2026-12-07', endDate: '2026-12-20'
    });
});

test('서면상담 운영 기간은 고정하고 DEV 초대 테스트 기간은 환경 설정 시간으로 보여준다', async ({ page }) => {
    const state = await prepare(page);
    const settings = { startDate: '2026-12-14', endDate: '2026-12-31', lunchStart: '12:00', lunchEnd: '13:00',
        lunchMode: 'allow', compactDays: true, revision: 7, periodLocked: true, startHour: 12, endHour: 20 };
    state.board = { settings, placements: [], unassigned: [], confirmed: [], canManage: true };
    await enterConsulting(page);
    await page.getByText('서면상담 전체 시간표', { exact: true }).click();
    await page.getByText('배정 옵션·나의 불가 시간', { exact: true }).click();
    const form = page.locator('#consultingScheduleSettings');
    const period = page.locator('#consultingSchedulePeriod');
    const save = form.getByRole('button', { name: '옵션 저장', exact: true });
    await expect(period).toContainText('매일 12:00~20:00');
    await expect(form.getByLabel('시작일')).toHaveValue('2026-12-14');
    await expect(form.getByLabel('종료일')).toHaveValue('2026-12-31');
    await expect(form.getByLabel('시작일')).toBeDisabled();
    await expect(form.getByLabel('점심 배정')).toBeDisabled();
    await form.getByLabel('가능한 한 같은 날짜에 모으기').uncheck();
    await save.click();
    await expect(page.locator('#consultingScheduleSettingsStatus')).toContainText('배정 옵션을 저장했습니다.');
    expect(state.calls.find(call => call.type === 'admin_save_written_schedule_settings').data).toEqual({
        expectedRevision: 7, compactDays: false
    });
    state.board.settings = { ...settings, startDate: '2026-12-16', prodTestThrough: '2026-12-17' };
    await form.getByRole('button', { name: '저장된 옵션 다시 보기' }).click();
    await expect(period).toContainText('12월 17일까지 24시간 운영 (마지막 시작 23:30)');
    await expect(period).toContainText('이후 매일 12:00~20:00');
    await expect(save).toBeEnabled();
    state.board.settings = { ...settings, startDate: '2026-12-16' };
    await form.getByRole('button', { name: '저장된 옵션 다시 보기' }).click();
    await expect(period).toHaveText('매일 12:00~20:00 · 한국시간');
    state.board.settings = { ...settings, startDate: '2026-12-05', endDate: '2026-12-08',
        startHour: 0, endHour: 24, devTestWindow: '20261205-20261208' };
    await form.getByRole('button', { name: '저장된 옵션 다시 보기' }).click();
    await expect(period).toContainText('DEV 초대로 연결된 학생');
    await expect(period).toContainText('매일 00:00~24:00');
    await expect(form.getByLabel('시작일')).toHaveValue('2026-12-05');
    await expect(save).toBeDisabled();
});

test('서면상담 재진행 버튼은 새 회차가 종료되면 다시 표시되고 각 회차 기록을 보관한다', async ({ page }) => {
    const state = await prepare(page);
    const sessionId = 'SESSION_1c0a8acc-f845-4bd1-ad54-556f3c3f2dab';
    Object.assign(state.students[1].case, { workflowState: 'WRITTEN_SESSION_BOOKED', hasWrittenSession: true });
    state.scheduleCandidates = { caseId, canManage: true, canChange: false, canReopen: true, caseRevision: 8,
        workflowState: 'WRITTEN_SESSION_BOOKED', recommendationStatus: 'session_ended', candidates: [],
        session: { sessionId, status: 'review', startAt: '2026-12-07T04:00:00.000Z', revision: 3 } };
    await enterConsulting(page);
    await openStudent(page, 1);
    await expect(page.locator('[data-student-tab="written"]')).toHaveAttribute('aria-current', 'page');
    const reopen = page.getByRole('button', { name: '서면상담 다시 진행', exact: true });
    await expect(reopen).toBeVisible();
    await expect(page.getByText('직접 다른 시간 선택', { exact: true })).toBeHidden();
    await expect(page.getByRole('link', { name: /서면상담 대화 내역 보기/ })).toBeVisible();
    page.once('dialog', dialog => dialog.dismiss());
    await reopen.click();
    expect(state.calls.some(call => call.type === 'admin_reopen_written_session')).toBe(false);
    page.once('dialog', dialog => dialog.accept());
    await reopen.click();
    await expect(page.locator('#consultingScheduleStatus')).toContainText('학생이 상담 가능 시간을 다시 제출할 수 있습니다.');
    expect(state.calls.filter(call => call.type === 'admin_reopen_written_session').map(call => call.data)).toEqual([
        { caseId, expectedCaseRevision: 8, expectedSessionId: sessionId, expectedSessionRevision: 3 }
    ]);
    await expect(reopen).toBeHidden();
    await page.getByText('이전 상담 이력', { exact: true }).click();
    await expect(page.locator('#consultingWrittenHistoryBody')).toContainText('이전 상담 메모 1');
    await expect(page.locator('#consultingWrittenChatLink')).toBeVisible();

    await page.clock.install();
    const secondSessionId = 'SESSION_1c0a8acc-f845-4bd1-ad54-556f3c3f2dac';
    const endAt = '2026-12-08T00:31:00.000Z';
    Object.assign(state.students[1].case, { workflowState: 'WRITTEN_SESSION_BOOKED' });
    Object.assign(state.scheduleCandidates, { workflowState: 'WRITTEN_SESSION_BOOKED', recommendationStatus: 'session_in_progress', caseRevision: 11,
        serverTime: '2026-12-08T00:30:00.000Z',
        session: { sessionId: secondSessionId, status: 'open', startAt: '2026-12-08T00:01:00.000Z', endAt, revision: 2 } });
    await page.locator('[data-student-tab="overview"]').click();
    await page.locator('[data-student-tab="written"]').click();
    await expect(page.locator('#consultingCurrentSessionCopy')).toContainText('진행 중인 일정');
    await expect(reopen).toBeHidden();

    state.scheduleCandidates.session = { ...state.scheduleCandidates.session, status: 'review', revision: 3 };
    Object.assign(state.scheduleCandidates, { canReopen: true, recommendationStatus: 'session_ended', serverTime: endAt });
    await page.clock.fastForward(60000);
    await expect(reopen).toBeVisible();
    page.once('dialog', dialog => dialog.accept());
    await reopen.click();
    await expect(page.locator('#consultingScheduleStatus')).toContainText('학생이 상담 가능 시간을 다시 제출할 수 있습니다.');
    expect(state.calls.filter(call => call.type === 'admin_reopen_written_session').map(call => call.data)).toEqual([
        { caseId, expectedCaseRevision: 8, expectedSessionId: sessionId, expectedSessionRevision: 3 },
        { caseId, expectedCaseRevision: 11, expectedSessionId: secondSessionId, expectedSessionRevision: 3 }
    ]);
    const history = page.locator('#consultingWrittenHistory');
    await expect(history).toBeVisible();
    await history.locator('summary').click();
    await expect(history).toContainText('이전 상담 메모 1');
    await expect(history).toContainText('이전 상담 메모 2');
});

test('학생과 직접 합의한 예외 변경은 확인과 사유를 입력한 뒤에만 전송한다', async ({ page }) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'WRITTEN_SESSION_BOOKED';
    const session = { startAt: '2026-12-07T01:00:00.000Z', counselorId: 'synthetic-admin', revision: 1 };
    const manual = { slotId: 'WST_20261208_1030', startAt: '2026-12-08T01:30:00.000Z', counselorId: 'synthetic-admin' };
    state.scheduleCandidates = { caseId, candidates: [], session, canChange: true, changeRevision: 0, manualCandidates: [manual] };
    await enterConsulting(page);
    await openStudent(page, 1);
    await expect(page.locator('[data-student-tab="written"]')).toHaveAttribute('aria-current', 'page');
    await page.setViewportSize({ width: 320, height: 900 });
    await expect(page.locator('#consultingCurrentSession')).toBeVisible();
    await expectConsultingLayout(page);
    await page.getByRole('button', { name: '직접 합의 후 수동 변경' }).click();
    const dialog = page.getByRole('dialog', { name: '학생과 합의한 시간으로 변경' });
    await dialog.getByLabel('가능한 시간').selectOption(manual.slotId);
    const submit = dialog.getByRole('button', { name: '합의한 일정으로 변경 확정' });
    await submit.click();
    expect(state.calls.filter(call => call.type === 'admin_reschedule_written_session')).toHaveLength(0);
    await dialog.getByRole('checkbox').check();
    await dialog.getByLabel('변경 사유').fill('학생에게 연락해 해당 시간으로 합의했습니다.');
    page.once('dialog', dialog => dialog.accept());
    await submit.click();
    await expect(dialog).not.toBeVisible();
    expect(state.calls.find(call => call.type === 'admin_reschedule_written_session').data).toMatchObject({
        caseId, slotId: manual.slotId, expectedSessionRevision: 1, expectedChangeRevision: 0, mode: 'manual', contactConfirmed: true
    });
});

test('관리자는 최초 선택 중 복수 후보를 골라 한 번에 변경 제안을 보낸다', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const state = await prepare(page);
    state.students[1].case.workflowState = 'WRITTEN_SESSION_BOOKED';
    const candidates = Array.from({ length: 6 }, (_, index) => ({
        slotId: 'WST_20261208_' + String(10 + index).padStart(2, '0') + '00', startAt: '2026-12-08T' + String(1 + index).padStart(2, '0') + ':00:00.000Z',
        counselorId: 'synthetic-admin'
    }));
    state.scheduleCandidates = { caseId, candidates, session: { startAt: '2026-12-07T01:00:00.000Z', counselorId: 'synthetic-admin', revision: 2 },
        canChange: true, changeRevision: 0 };
    await enterConsulting(page);
    await openStudent(page, 1);
    await expect(page.locator('[data-student-tab="written"]')).toHaveAttribute('aria-current', 'page');
    await page.getByRole('button', { name: '변경 시간 제안', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '학생별 일정 선택' });
    await expect(dialog.getByLabel('날짜', { exact: true })).toHaveCount(1);
    for (let index = 0; index < 5; index++) {
        await dialog.getByLabel('가능한 시간').selectOption(candidates[index].slotId);
        await dialog.getByRole('button', { name: '선택한 시간을 후보에 추가' }).click();
    }
    await dialog.getByLabel('가능한 시간').selectOption(candidates[5].slotId);
    await dialog.getByRole('button', { name: '선택한 시간을 후보에 추가' }).click();
    await expect(page.locator('#consultingScheduleChoiceStatus')).toContainText('최대 5개');
    await expect(page.locator('#consultingScheduleProposalOptions').getByRole('button', { name: '삭제', exact: true })).toHaveCount(5);
    for (let index = 4; index >= 2; index--) await page.locator('#consultingScheduleProposalOptions').getByRole('button', { name: '삭제', exact: true }).nth(index).click();
    page.once('dialog', dialog => dialog.accept());
    await dialog.getByRole('button', { name: '선택한 시간들 제안 보내기' }).click();
    await expect(dialog).not.toBeVisible();
    expect(state.calls.find(call => call.type === 'admin_request_written_reschedule').data).toEqual({
        caseId, expectedSessionRevision: 2, expectedChangeRevision: 0,
        offers: candidates.slice(0, 2).map(({ slotId, counselorId }) => ({ slotId, counselorId }))
    });
    expect(errors).toEqual([]);
});


test('공개 후 성적 재검수는 기존 검수값과 동시 편집 방지값을 보내고 학생 진행 단계를 유지한다', async ({ page }) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'FINAL_CALL_BOOKED';
    state.correctionScoreDigest = 'a'.repeat(64);
    await enterConsulting(page);
    await openStudent(page, 1);
    await page.getByRole('button', { name: '조사서·성적표', exact: true }).click();
    await expect(page.locator('#consultingSurveyReviewNotice')).toContainText('기존 공개 보고서는 그대로 유지');
    await page.getByRole('tab', { name: '성적', exact: true }).click();
    await page.getByText('보고서 정정을 위한 성적 재검수', { exact: true }).click();
    await expect(page.getByLabel('국어 표준점수', { exact: true })).toHaveValue('126');
    await expect(page.getByLabel('영어 등급', { exact: true })).toHaveValue('2');
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await page.locator('#consultingMaterialReason').evaluate(node => {
        const field = node.getBoundingClientRect(), label = node.parentElement.getBoundingClientRect();
        return field.top > label.top && field.left >= label.left && field.right <= label.right + 1;
    })).toBe(true);
    await page.getByLabel('국어 표준점수', { exact: true }).fill('127');
    await page.locator('#consultingMaterialReason').fill('성적표를 다시 확인하여 정정합니다.');
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: '정정 성적 저장', exact: true }).click();
    await expect.poll(() => state.calls.filter(call => call.type === 'admin_confirm_v2_survey_revision').length).toBe(1);
    const sent = state.calls.find(call => call.type === 'admin_confirm_v2_survey_revision');
    expect(sent.data.expectedCorrectionScoreDigest).toBe('a'.repeat(64));
    expect(sent.data.verifiedInput.records.find(row => row.area === 'korean').standardScore).toBe(127);
    expect(state.calls.some(call => call.type === 'admin_verify_v2_materials')).toBe(false);
    expect(state.students[1].case.workflowState).toBe('FINAL_CALL_BOOKED');
});


test('검정고시 관리자 상세는 합격연도를 별도로 보여주고 보존된 학교정보를 혼동하지 않는다', async ({ page }) => {
    const state = await prepare(page); state.students[1].case.workflowState = 'MATERIAL_REVIEW';
    state.qualificationStatus = { applicantType: 'qualification_exam', qualificationExamYear: 2015 };
    await enterConsulting(page); await openStudent(page, 1);
    const panel = page.locator('#consultingSurveyPanel-studentStatus');
    await expect(panel).toContainText('검정고시 합격 연도 (선택)');
    await expect(panel).toContainText('2015');
    await expect(panel).not.toContainText('2027');
    await expect(panel).not.toContainText('가상고');
    await expect(panel).not.toContainText('졸업 연도');
});

test('조사서는 학생 화면과 같은7개 항목 중 하나만 보이며 키보드·이전 다음으로 이동한다', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const state = await prepare(page); state.students[1].case.workflowState = 'MATERIAL_REVIEW'; await enterConsulting(page); await openStudent(page, 1);
    const nav = page.getByRole('tablist', { name: '기초조사서 항목' });
    await expect(nav.getByRole('tab')).toHaveCount(7);
    await expect(nav.getByRole('tab', { name: '학생 상태', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#consultingMaterialSurvey [role="tabpanel"]:visible')).toHaveCount(1);
    await expect(page.locator('#consultingSurveySectionTitle')).toHaveText('학생 상태');
    await expect(page.locator('#consultingMaterialAttachments')).toBeHidden();
    await nav.getByRole('tab', { name: '학생 상태', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(nav.getByRole('tab', { name: '성적', exact: true })).toBeFocused();
    await expect(page.locator('#consultingSurveySectionTitle')).toHaveText('성적');
    await page.keyboard.press('End');
    await expect(nav.getByRole('tab', { name: '최종 확인', exact: true })).toBeFocused();
    await expect(page.locator('#consultingMaterialAttachments')).toBeVisible();
    await expect(page.locator('#consultingSurveyNext')).toBeDisabled();
    await page.locator('#consultingSurveyPrevious').click();
    await expect(page.locator('#consultingSurveySectionTitle')).toHaveText('상담 질문');
    await expect(page.locator('#consultingSurveySectionTitle')).toBeFocused();
    await nav.getByRole('tab', { name: '희망 지원', exact: true }).click();
    await page.locator('#consultingMaterialDetail').screenshot({ path: testInfo.outputPath('admin-survey-sections-1440.png') });
    for (const width of [768, 320]) {
        await page.setViewportSize({ width, height: 1000 });
        if (width === 320) {
            const positions = await nav.getByRole('tab').evaluateAll(nodes => nodes.slice(0, 2).map(node => ({ top: node.getBoundingClientRect().top, left: node.getBoundingClientRect().left })));
            expect(Math.abs(positions[0].top - positions[1].top)).toBeLessThan(1);
            expect(positions[0].left).toBeLessThan(positions[1].left);
        }
        for (const label of ['학생 상태', '성적', '지원 조건', '희망 지원', '지원 전략', '상담 질문', '최종 확인']) {
            await nav.getByRole('tab', { name: label, exact: true }).click();
            await expect(page.locator('#consultingMaterialSurvey [role="tabpanel"]:visible')).toHaveCount(1);
            expect(await page.locator('#consultingMaterialDetail').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
        }
    }
    await nav.getByRole('tab', { name: '희망 지원', exact: true }).click();
    await page.locator('#consultingMaterialDetail').screenshot({ path: testInfo.outputPath('admin-survey-sections-320.png') });
});

test('보완 코멘트는 항목·버전 전환 후 유지되고 모아보기에서 원래 답변으로 돌아간다', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const state = await prepare(page);
    state.students[1].case.workflowState = 'MATERIAL_REVIEW';
    state.revisedMaterial = true;
    state.supplementFields = ['studentStatus.residenceRegion', 'preferences.rankedChoices.0.university'];
    await enterConsulting(page); await openStudent(page, 1);
    await page.getByLabel('거주 지역 보완 메모 추가', { exact: true }).click();
    await page.getByRole('textbox', { name: '거주 지역 보완 메모', exact: true }).fill('구 단위로 적어주세요.');
    await expect(page.locator('#consultingSurveyBadge-studentStatus')).toHaveText('작성 1');
    await page.getByRole('tab', { name: '희망 지원', exact: true }).click();
    await page.getByLabel('1지망 대학 보완 메모 추가', { exact: true }).click();
    await page.getByRole('textbox', { name: '1지망 대학 보완 메모', exact: true }).fill('<img src=x onerror=alert(1)> 캠퍼스 확인');
    await expect(page.locator('#consultingSurveyCommentCount')).toHaveText('2');
    await page.locator('#consultingSurveyVersion').selectOption('original');
    await expect(page.locator('#consultingSurveyCommentDrafts')).toBeHidden();
    await expect(page.locator('#consultingMaterialSurvey textarea')).toHaveCount(0);
    await page.locator('#consultingSurveyVersion').selectOption('current');
    await expect(page.getByRole('textbox', { name: '1지망 대학 보완 메모', exact: true })).toHaveValue('<img src=x onerror=alert(1)> 캠퍼스 확인');
    await page.locator('#consultingSurveyCommentDrafts > summary').click();
    await expect(page.locator('#consultingSurveyCommentList')).toContainText('<img src=x onerror=alert(1)>');
    await expect(page.locator('#consultingSurveyCommentList img')).toHaveCount(0);
    await page.locator('#consultingSurveyCommentList').getByRole('button', { name: '거주 지역 · 구 단위로 적어주세요.', exact: true }).click();
    await expect(page.locator('#consultingSurveySectionTitle')).toHaveText('학생 상태');
    await expect(page.getByRole('textbox', { name: '거주 지역 보완 메모', exact: true })).toBeFocused();
    await expect(page.getByRole('textbox', { name: '거주 지역 보완 메모', exact: true })).toHaveValue('구 단위로 적어주세요.');
    await page.locator('#consultingMaterialDetail').screenshot({ path: testInfo.outputPath('admin-survey-comments-1440.png') });
    await page.setViewportSize({ width: 320, height: 1000 });
    expect(await page.locator('#consultingMaterialDetail').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    await page.locator('#consultingMaterialDetail').screenshot({ path: testInfo.outputPath('admin-survey-comments-320.png') });
    await page.getByRole('button', { name: '보완 요청 미리보기', exact: true }).click();
    await expect(page.getByRole('dialog', { name: '보완 요청 확인' })).toContainText('구 단위로 적어주세요.');
    expect(state.calls.some(call => call.type === 'admin_request_v2_supplement')).toBe(false);
});

test('이미 보낸 보완 요청은 해당 답변 옆에 표시하고 읽기 상태에서는 새 코멘트를 만들지 않는다', async ({ page }) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'SUPPLEMENT_REQUIRED';
    state.supplementFields = ['studentStatus.residenceRegion'];
    state.supplement = { fields: [{ field: 'studentStatus.residenceRegion', label: '거주 지역', note: '<img src=x> 구 단위로 적어주세요.' }] };
    await enterConsulting(page); await openStudent(page, 1);
    await expect(page.locator('#consultingSurveyBadge-studentStatus')).toHaveText('보완 요청 1');
    const note = page.locator('#consultingMaterialSurvey .consulting-survey-requested-note');
    await expect(note).toContainText('학생에게 요청한 보완');
    await expect(note).toContainText('<img src=x> 구 단위로 적어주세요.');
    await expect(note.locator('img')).toHaveCount(0);
    await expect(page.locator('#consultingMaterialSurvey textarea')).toHaveCount(0);
    await expect(page.getByRole('button', { name: '보완 요청 미리보기', exact: true })).toBeHidden();
});

test('관리자 첫 진입부터 보완 재제출을 알리고 알림에서 수정 전후를 바로 연다', async ({ page }, testInfo) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'MATERIAL_REVIEW';
    state.supplementAlerts = [{ caseId, studentNameMask: '둘*생', attempt: 1, submittedAt: '2026-11-14T01:00:00.000Z', changedCount: 1 }];
    state.supplementReview = { attempt: 1, submittedAt: '2026-11-14T01:00:00.000Z', comparisonBasis: 'request', fields: [
        { field: 'studentStatus.residenceRegion', label: '거주 지역', note: '<img src=x> 구 단위로 적어주세요.', before: '서울', after: '서울 송파구', changed: true },
        { field: 'qualitative.consultationQuestions', label: '상담에서 답을 받고 싶은 질문', note: '비교할 대학을 적어주세요.', before: ['가군 질문', '나군 질문'], after: ['가군 질문', '나군 질문'], changed: false }
    ] };
    await page.goto('/admin');
    await expect(page.locator('#consultingSupplementAlerts')).toBeVisible();
    await expect(page.locator('#consultingSupplementAlertBadge')).toHaveText('1');
    await expect(page.locator('#consultingSupplementAlerts')).toContainText('둘*생 · 1차 보완 답변');
    await page.getByRole('button', { name: '둘*생 보완 수정 내역 확인' }).click();
    await expect(page).toHaveURL(/case=CASE_22222222.*tab=materials/);
    await expect(page.locator('#consultingSupplementResponse')).toContainText('요청 2개 · 수정 1개 · 변경 없음 1개');
    const comparison = page.locator('#consultingSurveyPanel-studentStatus .consulting-supplement-comparison');
    await expect(comparison).toContainText('요청 전 답변');
    await expect(comparison).toContainText('서울 송파구');
    await expect(comparison).toContainText('<img src=x> 구 단위로 적어주세요.');
    await expect(comparison.locator('img')).toHaveCount(0);
    await page.locator('#consultingSupplementResponse').getByRole('button', { name: '상담에서 답을 받고 싶은 질문 · 변경 없음' }).click();
    await expect(page.locator('#consultingSurveyPanel-qualitative')).toBeVisible();
    await page.reload();
    await expect(page.locator('#consultingStudentTitle')).toHaveText('둘째 합성 학생 · 학생 상세');
    await page.setViewportSize({ width: 320, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('admin-supplement-response-320.png'), fullPage: true });
});

test('보완 알림은 화면 복귀 때 갱신하고 조회 실패는 자동 반복하지 않는다', async ({ page }) => {
    await page.clock.install();
    const state = await prepare(page, '', state => { state.alertError = 403; });
    await expect(page.locator('#consultingSupplementAlerts')).toContainText('알림을 확인하지 못했습니다');
    expect(state.calls.filter(item => item.type === 'admin_list_v2_material_review')).toHaveLength(1);
    await page.clock.runFor(95000);
    expect(state.calls.filter(item => item.type === 'admin_list_v2_material_review')).toHaveLength(1);
    state.alertError = 0;
    state.supplementAlerts = [{ caseId, studentNameMask: '둘*생', attempt: 2, submittedAt: '2026-11-14T01:00:00.000Z', changedCount: 2 }];
    await page.getByRole('button', { name: '알림 목록 새로고침' }).click();
    await expect(page.locator('#consultingSupplementAlertBadge')).toHaveText('1');
    state.supplementAlerts = [];
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('#consultingSupplementAlerts')).toBeHidden();
    await page.evaluate(() => window.dispatchEvent(new Event('studycrack:session-ended')));
    await page.clock.runFor(95000);
    await expect(page.locator('#consultingSupplementAlertList')).toBeEmpty();
    await expect(page.locator('#consultingSupplementAlertBadge')).toBeHidden();
});


test('조사서 승인과 성적 확인은 분리되며 보완 메모가 남으면 승인을 막는다', async ({ page }) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'MATERIAL_REVIEW';
    state.supplementFields = ['studentStatus.residenceRegion'];
    await enterConsulting(page);
    await page.getByRole('combobox', { name: '컨설팅 진행 단계' }).selectOption('onboarding');
    await openStudent(page);
    const approve = page.getByRole('button', { name: '조사서 승인 · 일정 선택 열기' });
    await expect(approve).toBeVisible();
    await expect(page.getByRole('heading', { name: '조사서 보완 요청', exact: true })).toHaveCount(0);
    await page.getByLabel('거주 지역 보완 메모 추가', { exact: true }).click();
    const note = page.getByRole('textbox', { name: '거주 지역 보완 메모' });
    await note.fill('거주 지역을 추가 확인합니다.');
    await expect(approve).toBeDisabled();
    await expect(page.locator('#consultingSupplementStatus')).toContainText('보완');
    await note.fill('');
    await expect(approve).toBeEnabled();
    await page.getByRole('tab', { name: '성적', exact: true }).click();
    await expect(page.locator('#consultingMaterialReviewActions')).not.toContainText('일정 선택');
    await page.getByText('공식 성적 확인·정정', { exact: true }).click();
    await page.getByRole('button', { name: '공식 성적 확인·저장', exact: true }).click();
    await expect(page.locator('#consultingScoreReviewStatus')).toContainText('국어');
    expect(state.calls.some(call => call.type === 'admin_review_v2_scores')).toBe(false);
    await page.setViewportSize({ width: 320, height: 720 });
    expect(await page.locator('#consultingMaterialDetail').evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
});


test('새 상담 메시지는 목록에서 바로 열고 학생 상세에서도 대화 기록으로 연결한다', async ({ page }) => {
    const state = await prepare(page); state.writtenAlerts = [{ caseId }]; state.students[1].case.hasWrittenSession = true;
    await enterConsulting(page);
    await expect(page.getByRole('region', { name: '새 상담 메시지' })).toContainText('확인할 상담 메시지');
    await expect(page.getByRole('region', { name: '새 상담 메시지' }).getByRole('link')).toHaveAttribute('href', '/2027-jungsi-consulting/written-session?caseId=' + caseId);
    await page.locator('#consultingDirectoryBody tr').nth(1).getByRole('button', { name: '학생 상세' }).click();
    await page.getByRole('button', { name: '서면상담', exact: true }).click();
    await expect(page.getByRole('link', { name: '서면상담 대화 열기 →' })).toHaveAttribute('href', '/2027-jungsi-consulting/written-session?caseId=' + caseId);
});


test('학생 상세 시간표에 내 예약·불가, 팀 예약과 학생 희망 시간을 함께 표시하고 본인만 배정한다', async ({ page }, testInfo) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'SCHEDULING';
    state.students[1].progress = { current: '서면상담 배정 대기', owner: '운영팀', action: '상담 일정 확정',
        steps: { survey: { code: 'approved', label: '승인 완료' } } };
    const slots = Array.from({ length: 156 }, (_, index) => {
        const date = '2026-12-' + (19 + Math.floor(index / 12));
        const time = (14 + Math.floor(index % 12 / 2)) + (index % 2 ? ':30' : ':00');
        return { slotId: 'WST_' + date.replaceAll('-', '') + '_' + time.replace(':', ''), localDate: date, localTime: time,
            startAt: date + 'T' + time + ':00+09:00', selected: [0, 1, 3, 4, 155].includes(index), selectable: [3, 4, 155].includes(index),
            mine: index === 0 ? 'booked' : index === 1 ? 'blocked' : null, busyRoles: index === 3 ? ['CEO', 'CTO'] : index % 7 === 0 ? ['CEO'] : [] };
    });
    const candidates = slots.filter(row => row.selectable).map(row => ({ ...row, counselorId: 'synthetic-admin', teamRole: 'CMO' }));
    state.board = { placements: [] };
    state.scheduleCandidates = { caseId, candidates, recommendations: [candidates[0]], scheduleGrid: { selfRole: 'CMO', slots },
        recommendationStatus: 'ready', availabilityRevision: 2, canManage: true, session: null };
    await enterConsulting(page);
    await openStudent(page, 1);
    await expect(page.locator('[data-student-tab="written"]')).toHaveAttribute('aria-current', 'page');
    const table = page.getByRole('table', { name: /서면상담 시간표/ });
    await expect(page.locator('#consultingStudentDock')).toContainText('서면상담 배정 대기');
    await expect(table.locator('td')).toHaveCount(156);
    await expect(table.getByRole('button')).toHaveCount(3);
    const recommended = table.getByRole('button', { name: /15:30.*추천/ });
    await expect(recommended).toContainText('CEO · CTO');
    await expect(table.locator('td').first()).toContainText('학생 가능');
    await expect(table.locator('td').first()).toContainText('내 예약');
    await expect(table.locator('td').first().getByRole('button')).toHaveCount(0);
    await expect(table.getByText('내 불가', { exact: true })).toHaveCount(1);
    await expect(page.locator('#consultingScheduleManual')).not.toHaveAttribute('open', '');
    await expect(page.getByRole('button', { name: '날짜와 시간 선택', exact: true })).toBeHidden();
    for (const width of [1440, 375, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.getByRole('button', { name: /추천 위치 보기/ }).click();
        await expect(recommended).toBeFocused();
        await expect(recommended).toBeInViewport();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        const dock = page.locator('#consultingStudentDock');
        const box = await dock.boundingBox();
        expect((await recommended.boundingBox()).y).toBeGreaterThanOrEqual(box.y + box.height);
        expect(await dock.evaluate(node => getComputedStyle(node).position)).toBe('sticky');
        if (width === 1440) {
            expect(await table.evaluate(el => el.scrollWidth <= el.parentElement.clientWidth + 1)).toBe(true);
        }
        await page.screenshot({ path: testInfo.outputPath('written-grid-' + width + '.png'), scale: 'css' });
    }
    await page.getByText('직접 다른 시간 선택', { exact: true }).click();
    await page.getByRole('button', { name: '날짜와 시간 선택', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '학생별 일정 선택' });
    await expect(dialog.getByLabel('날짜', { exact: true }).locator('option')).toHaveCount(2);
    await expect(dialog.getByLabel('가능한 시간').locator('option')).toHaveCount(3);
    await dialog.getByLabel('가능한 시간').selectOption(candidates[0].slotId);
    await expect(dialog.getByLabel('담당자', { exact: true })).toHaveCount(0);
    await dialog.getByLabel('날짜', { exact: true }).selectOption('2026-12-31');
    await expect(dialog.getByLabel('가능한 시간').locator('option').nth(1)).toHaveAttribute('value', candidates[2].slotId);
    expect(state.calls.filter(call => /confirm|reschedule/.test(call.type))).toHaveLength(0);
    await dialog.getByRole('button', { name: '닫기', exact: true }).click();
    slots[3].selectable = false;
    slots[3].mine = 'booked';
    state.scheduleCandidates.recommendations = [candidates[1]];
    await page.getByRole('button', { name: '시간표 새로고침', exact: true }).click();
    await expect(table.getByRole('button')).toHaveCount(2);
    await expect(table.getByRole('button', { name: /16:00.*추천/ })).toHaveCount(1);
    page.once('dialog', dialog => dialog.accept());
    await table.getByRole('button', { name: /31일 19:30.*학생 가능/ }).click();
    await expect.poll(() => state.calls.filter(call => call.type === 'admin_confirm_written_assignment').map(call => call.data)).toEqual([
        { caseId, counselorId: 'synthetic-admin', slotId: 'WST_20261231_1930', expectedAvailabilityRevision: 2 }
    ]);
});

test('서버의 다음 상담 시작 시각에 맞춰 지난 칸을 제외하고 표를 다시 읽는다', async ({ page }) => {
    await page.clock.install();
    const state = await prepare(page);
    state.students[1].case.workflowState = 'SCHEDULING';
    const slot = { slotId: 'WST_20261231_1930', localDate: '2026-12-31', localTime: '19:30',
        startAt: '2026-12-31T19:30:00+09:00', selected: false, selectable: false, busyRoles: [] };
    state.scheduleCandidates = { caseId, serverTime: '2026-12-31T19:29:00+09:00', recommendationStatus: 'no_submission',
        scheduleGrid: { selfRole: 'CMO', slots: [slot] }, candidates: [] };
    await enterConsulting(page);
    await openStudent(page, 1);
    const table = page.getByRole('table', { name: /서면상담 시간표/ });
    await expect(table).toContainText('19:30');
    state.scheduleCandidates.serverTime = slot.startAt;
    state.scheduleCandidates.scheduleGrid.slots = [];
    await page.clock.runFor(61000);
    await expect(page.locator('#consultingScheduleStatus')).toContainText('남은 상담 운영 시간이 없습니다');
    await expect(table).toHaveCount(0);
    expect(state.calls.filter(item => item.type === 'admin_list_schedule_candidates')).toHaveLength(2);
});

test('서면상담 시간표가 지연돼도 재시도가 열리고 늦은 응답이 새 시간표를 덮지 않는다', async ({ page }) => {
    await page.clock.install();
    const state = await prepare(page);
    state.students[1].case.workflowState = 'SCHEDULING';
    state.delaySchedule = true;
    await enterConsulting(page);
    await openStudent(page, 1);
    await expect.poll(() => Boolean(state.releaseSchedule)).toBe(true);
    const reload = page.getByRole('button', { name: '시간표 새로고침' });
    await expect(reload).toBeDisabled();
    await page.clock.runFor(15100);
    await expect(reload).toBeEnabled();
    await expect(page.locator('#consultingScheduleStatus')).toContainText('지연');
    state.delaySchedule = false;
    state.scheduleCandidates = { caseId, recommendationStatus: 'no_submission', scheduleGrid: { slots: [] } };
    await reload.click();
    await expect(page.locator('#consultingScheduleStatus')).toContainText('남은 상담 운영 시간이 없습니다');
    state.scheduleCandidates = { caseId, recommendationStatus: 'session_ended' };
    state.releaseSchedule();
    await expect(reload).toBeEnabled();
    await expect(page.locator('#consultingScheduleStatus')).toContainText('남은 상담 운영 시간이 없습니다');
});

test('다른 담당자의 예약과 학생의 선택은 보이지만 변경·취소·제안은 열리지 않는다', async ({ page }) => {
    const state = await prepare(page);
    state.students[1].case.workflowState = 'WRITTEN_SESSION_BOOKED';
    state.scheduleCandidates = { caseId, canManage: false, canChange: false, recommendationStatus: 'other_owner', recommendations: [],
        session: { counselorId: 'other', teamRole: 'CEO', startAt: '2026-12-22T14:00:00+09:00', revision: 1 },
        scheduleGrid: { selfRole: 'CMO', slots: [{ slotId: 'WST_20261222_1400', localDate: '2026-12-22', localTime: '14:00',
            startAt: '2026-12-22T14:00:00+09:00', selected: true, selectable: false, busyRoles: ['CEO'] }] } };
    await enterConsulting(page);
    await openStudent(page, 1);
    const table = page.getByRole('table', { name: /서면상담 시간표/ });
    await expect(table).toContainText('학생 가능');
    await expect(table).toContainText('CEO');
    await expect(table.getByRole('button')).toHaveCount(0);
    await expect(page.locator('#consultingScheduleStatus')).toContainText('다른 담당자');
    await expect(page.locator('#consultingScheduleManual')).toBeHidden();
    await expect(page.locator('#consultingCurrentSession button:visible')).toHaveCount(0);
});

test('전체 시간표는 두 전체 배치안을 전환해도 학생 행을 늘리거나 추가 조회하지 않는다', async ({ page }) => {
    const state = await prepare(page);
    const base = { caseId, studentName: '합*생', availabilityRevision: 2, sessionRevision: null, changeKind: null, counselorId: 'synthetic-admin', teamRole: 'CMO', slotId: 'WST_20261208_1000', startAt: '2026-12-08T01:00:00Z' };
    state.board = { settings: { startDate: '2026-12-07', endDate: '2026-12-20', lunchStart: '12:00', lunchEnd: '13:00', lunchMode: 'avoid', compactDays: true, revision: 0 },
        placements: [base], unassigned: [], confirmed: [], plans: [{ policy: 'operator_first', placements: [base], unassigned: [] }, { policy: 'earliest_first', placements: [{ ...base, startAt: '2026-12-07T01:00:00Z' }], unassigned: [] }], hasOpenTimes: true };
    await enterConsulting(page); await page.getByText('서면상담 전체 시간표', { exact: true }).click();
    const body = page.locator('#consultingScheduleBoardBody'); await expect(body).toContainText('CMO');
    const calls = state.calls.filter(call => call.type === 'admin_get_written_schedule_board').length;
    await page.getByRole('button', { name: '빠른 일정 우선', exact: true }).click();
    await expect(body).toContainText('CMO'); await expect(body).not.toContainText('CEO'); await expect(body).toContainText('7일');
    await expect(body.getByRole('button', { name: '다른 시간 보기' })).toHaveCount(1);
    expect(state.calls.filter(call => call.type === 'admin_get_written_schedule_board')).toHaveLength(calls);
});

test('날짜 조회 중 확정이 잠기고 닫은 뒤 늦은 응답은 다른 학생 화면을 복원하지 않는다', async ({ page }) => {
    const state = await prepare(page); state.students[1].case.workflowState = 'SCHEDULING';
    const candidates = ['07', '08'].map(day => ({ slotId: `WST_202612${day}_1000`, startAt: `2026-12-${day}T01:00:00Z`, counselorId: 'synthetic-admin', teamRole: 'CMO' }));
    state.scheduleCandidates = { caseId, candidates, recommendations: [candidates[0]], availabilityRevision: 2, session: null };
    await enterConsulting(page); await openStudent(page, 1); await expect(page.locator('[data-student-tab="written"]')).toHaveAttribute('aria-current', 'page');
    await page.getByText('직접 다른 시간 선택', { exact: true }).click(); await page.getByRole('button', { name: '날짜와 시간 선택', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '학생별 일정 선택' });
    await dialog.getByLabel('가능한 시간').selectOption(candidates[0].slotId);
    state.deferScheduleDate = '2026-12-08'; await dialog.getByLabel('날짜', { exact: true }).selectOption(state.deferScheduleDate);
    await expect.poll(() => Boolean(state.releaseScheduleDate)).toBe(true);
    await expect(dialog.getByRole('button', { name: '이 시간 확정', exact: true })).toBeDisabled();
    await dialog.getByRole('button', { name: '닫기', exact: true }).click(); state.releaseScheduleDate();
    await page.getByRole('button', { name: '← 학생 목록', exact: true }).click(); await openStudent(page, 0);
    await expect(dialog).not.toBeVisible();
    expect(state.calls.filter(call => call.type === 'admin_confirm_written_assignment')).toHaveLength(0);
});

test('평균등급순은 전체 학생을 1등급부터 정렬하고 상세 복귀와 검색에서 유지한다', async ({page}) => {
    const state = await prepare(page);
    fillTwoDirectoryPages(state);
    state.directoryPageSize = 5;
    state.grades = {
        [applicationId(1)]:{average:2.4,source:'student',exam:'csat'},
        [applicationId(2)]:{average:2.4,source:'verified',exam:'csat'},
        [applicationId(3)]:{average:0,source:'verified',exam:'csat'},
        [applicationId(21)]:{average:1.6,source:'verified',exam:'csat'}
    };
    await enterConsulting(page);
    const sort = page.locator('#consultingDirectorySort');
    const students = page.locator('#consultingDirectoryBody tr');
    const calls = () => state.calls.filter(c=>c.type === 'admin_list_consulting_students');
    expect(calls().some(c=>c.data.includeGrades)).toBe(false);
    await sort.selectOption({label:'평균등급순 (1등급부터)'});
    await expect(students.first()).toContainText('합성 학생 21');
    await expect(students.first().getByText('평균 1.6등급 · 수능 검수')).toBeVisible();
    await expect(students.nth(1)).toContainText('평균 2.4등급 · 수능 학생 입력');
    await expect(students.nth(2)).toContainText('평균 2.4등급 · 수능 검수');
    await expect(students.nth(3)).toContainText('평균 미산출');
    expect(calls().filter(c=>c.data.includeGrades)).toHaveLength(5);
    expect(state.calls.some(c=>c.type === 'admin_get_consulting_student')).toBe(false);
    await page.locator('#consultingDirectoryNext').click();
    await expect(students).toHaveCount(1);
    await expect(students.first()).toContainText('평균 미산출');
    await page.locator('#consultingDirectoryPrevious').click();
    await openStudent(page,1);
    await page.getByRole('button', { name:'← 학생 목록',exact:true }).click();
    await expect(sort).toHaveValue('grade-asc');
    await expect(page.locator('#consultingDirectoryPanel')).toHaveAttribute('aria-busy','false');
    await page.locator('#consultingGridSearch').fill('합성 학생 2');
    await expect(students.first()).toContainText('합성 학생 21');
    await sort.selectOption('created-desc');
    await expect(page.locator('#consultingDirectoryBody')).not.toContainText('평균');
    await expect(page.locator('#consultingDirectoryStatus')).not.toContainText('탐구');
});

test('평균등급순을 지원하지 않는 서버는 정렬 실패를 알리고 다른 기준을 사용할 수 있다', async ({page}) => {
    const state = await prepare(page);
    state.legacyGrades = true;
    await enterConsulting(page);
    const sort = page.locator('#consultingDirectorySort');
    await sort.selectOption('grade-asc');
    await expect(page.locator('#consultingDirectoryStatus')).toContainText('서버 업데이트');
    await sort.selectOption('created-desc');
    await expect(page.locator('#consultingDirectoryStatus')).toHaveAttribute('data-state','success');
    await expect(page.locator('#consultingDirectoryBody tr')).toHaveCount(2);
});

test('정시 신청자 전체 정렬과 입금 미확인 필터는 상세 복귀 후에도 유지된다', async ({ page }) => {
    const state = await prepare(page);
    state.directoryPageSize = 1;
    state.students[0].listStudentName = '한가상';
    state.students[1].listStudentName = '김가상';
    Object.assign(state.students[0].application, { createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-05T00:00:00Z', paymentReviewStatus: 'hold' });
    Object.assign(state.students[1].application, { createdAt: '2026-11-02T00:00:00Z', paymentReviewStatus: 'verified' });
    await enterConsulting(page);
    const panel = page.locator('#consultingDirectoryPanel');
    const sort = panel.getByRole('combobox', { name: '정렬 기준', exact: true });
    const phase = panel.getByRole('combobox', { name: '컨설팅 진행 단계', exact: true });
    const names = panel.locator('#consultingDirectoryBody tr td:first-child strong');
    await expect(sort).toHaveValue('created-desc');
    await expect(sort.locator('option:checked')).toHaveText('신청일 최신순');
    await expect(sort.locator('option[value="receipt"]')).toHaveCount(0);
    await expect(names).toHaveText(['김가상', '한가상']);
    await expect(panel.locator('#consultingDirectoryDate')).toHaveText('신청일');
    await expect(panel.locator('#consultingDirectoryNext')).toBeDisabled();
    await sort.selectOption('created-asc');
    await expect(names).toHaveText(['한가상', '김가상']);
    await sort.selectOption('created-desc');
    await expect(names).toHaveText(['김가상', '한가상']);
    expect(new URL(page.url()).hash).not.toContain('sort=');
    await expect(sort.locator('option[value^="updated-"]')).toHaveCount(0);
    await expect(panel.locator('#consultingGridHead')).not.toContainText('최근 변경');
    await sort.selectOption('payment-asc');
    await expect(sort).toHaveValue('payment-asc');
    await expect(panel.locator('#consultingDirectoryDate')).toHaveText('신청일');
    await sort.selectOption('name-asc');
    await expect(names).toHaveText(['김가상', '한가상']);
    await sort.selectOption('name-desc');
    await expect(names).toHaveText(['한가상', '김가상']);
    await phase.selectOption('payment');
    await expect(names).toHaveText(['한가상']);
    await expect(panel.locator('#consultingDirectoryBody')).toContainText('입금 확인 대기 · 보류');
    const listCalls = () => state.calls.filter(call => call.type === 'admin_list_consulting_students');
    expect(listCalls()).toHaveLength(2);
    expect(listCalls()[0].data).toMatchObject({ pageSize: 80, phase: 'all', productType: 'consulting' });
    await openStudent(page);
    state.deferType = 'admin_list_consulting_students';
    await page.getByRole('button', { name: '← 학생 목록' }).click();
    await expect.poll(() => Boolean(state.resolve)).toBe(true);
    await expect(names).toHaveText(['한가상']);
    await expect(panel).toHaveAttribute('aria-busy', 'true');
    expect(listCalls().at(-1).data).toMatchObject({ phase: 'intake', cursor: null });
    state.deferType = null;
    state.resolve();
    await expect(panel).toHaveAttribute('aria-busy', 'false');
    await expect(phase).toHaveValue('payment');
    await expect(sort).toHaveValue('name-desc');
    await expect(names).toHaveText(['한가상']);
    Object.assign(state.students[0].application, { applicationState: 'INVITED', paymentReviewStatus: 'verified' });
    await panel.getByRole('button', { name: '목록 새로고침', exact: true }).click();
    await expect(panel.locator('#consultingDirectoryBody')).toContainText('입금 미확인 신청이 없습니다.');
});

test('학생 제출과 운영팀 확정을 구분하고 상세를 펼칠 때만 한국시간 진행 이력을 읽는다', async ({ page }) => {
    const state = await prepare(page);
    await page.setViewportSize({ width: 320, height: 844 });
    const at = '2026-12-17T15:01:00.000Z';
    state.students[0].historyAvailable = true;
    state.students[0].progress = { submittedAt: at, current: '학생 제출 완료 · 배정 대기', owner: '운영팀', action: '상담 일정 확정',
        steps: { application: { label: '접수' }, survey: { label: '승인 완료' }, schedule: { label: '학생 제출 완료 · 배정 대기' } } };
    state.history = [{ at, actor: '학생', label: '상담 가능 시간 제출' }];
    const requests = () => state.calls.filter(call => call.data?.view === 'history');
    await enterConsulting(page);
    const row = page.locator('#consultingDirectoryBody tr').first();
    await expect(row).toContainText('학생 제출 완료 · 배정 대기');
    await expect(row).toContainText('운영팀 · 상담 일정 확정');
    await openStudent(page);
    expect(requests()).toHaveLength(0);
    const details = page.locator('#consultingStudentHistory details');
    await openNativeDisclosure(details);
    await expect(details.locator('li')).toContainText('상담 가능 시간 제출');
    await expect(details.locator('li time')).toContainText('2026. 12. 18. 00:01');
    await expect(details).toContainText('승인 완료');
    await expectConsultingLayout(page);
    await details.locator('summary').click();
    await openNativeDisclosure(details);
    expect(requests()).toHaveLength(1);
    expect(requests()[0].data).toMatchObject({ applicationId: applicationId(1), sourceResponseId: record(1), productType: 'consulting' });
    await page.getByRole('button', { name: '← 학생 목록' }).click();
    await openStudent(page, 1);
    await expect(page.locator('#consultingStudentHistory')).toBeHidden();
    await expect(page.locator('#consultingStudentHistory')).toHaveText('');
});

test('다른 학생으로 이동하면 늦게 도착한 이전 학생의 진행 이력을 버린다', async ({ page }) => {
    const state = await prepare(page);
    Object.assign(state.students[0], { historyAvailable: true, progress: { steps: {} } });
    state.delayHistory = true;
    state.history = [{ at: '2026-12-17T15:01:00.000Z', actor: '운영팀', label: '이전 신청 이벤트' }];
    await enterConsulting(page); await openStudent(page);
    await openNativeDisclosure(page.locator('#consultingStudentHistory details'));
    await expect.poll(() => Boolean(state.releaseHistory)).toBe(true);
    await page.getByRole('button', { name: '← 학생 목록' }).click();
    await openStudent(page, 1);
    state.releaseHistory();
    await expect(page.locator('#consultingStudentTitle')).toContainText('둘째 합성 학생');
    await expect(page.locator('#consultingStudentHistory')).toHaveText('');
});

test('명단 그리드에서 전체 조회 후 복수 조건과 숨긴 열을 유지하고 모바일로 전환한다', async ({page},testInfo) => {
    await page.setViewportSize({width:1440,height:900});
    const state = await prepare(page);
    fillTwoDirectoryPages(state);
    state.directoryPageSize = 5;
    state.students.forEach((s,i) => {
        const submitted = i === 0 || i >= 18;
        s.listStudentName = '합성 학생 ' + (i+1);
        s.progress = {
            submittedAt:s.application.createdAt, current:submitted ? '시간 제출 · 배정 대기' : '시간 제출 대기',
            owner:submitted ? '운영팀' : '학생', action:submitted ? '상담 일정 확정' : '가능 시간 제출',
            channel:i%2 ? '홈페이지' : '구글폼',
            steps:{
                survey:i===18 ? {code:'review',label:'검수 중'} : i===20 ? {code:'resubmitted',label:'재제출'} : {code:'approved',label:'승인 완료'},
                schedule:submitted ? {code:'submitted',label:'학생 제출·배정 대기'} : {code:'awaiting_student',label:'학생 제출 대기'},
                payment:{code:'verified',label:'입금 확인'},activation:{code:'claimed',label:'인증 완료'}
            }
        };
    });
    await enterConsulting(page);
    const head = page.locator('#consultingGridHead');
    const names = page.locator('#consultingDirectoryBody .directory-person strong');
    await expect(names).toHaveCount(20);
    await head.getByRole('button',{name:'조사서 오름차순 정렬'}).click();
    await expect(names.first()).toHaveText('합성 학생 21');
    await expect(head.locator('[data-column="survey"]')).toHaveAttribute('aria-sort','ascending');
    await page.screenshot({path:testInfo.outputPath('grid-desktop.png'),scale:'css',animations:'disabled'});
    await head.getByRole('button',{name:'조사서 필터'}).click();
    const dlg = page.locator('#consultingGridDialog');
    const apply = dlg.getByRole('button',{name:'적용',exact:true});
    for (const name of ['승인 완료','재제출']) await dlg.getByRole('checkbox',{name,exact:true}).check();
    await dlg.locator('summary').filter({hasText:'서면 일정'}).click();
    await dlg.getByRole('checkbox',{name:'학생 제출·배정 대기',exact:true}).check();
    await apply.click();
    await expect(names).toHaveText(['합성 학생 21','합성 학생 1','합성 학생 20']);
    await page.locator('#consultingGridColumns').click();
    await dlg.getByRole('checkbox',{name:'조사서',exact:true}).uncheck();
    await dlg.getByRole('checkbox',{name:'신청 경로',exact:true}).check();
    await apply.click();
    await expect(head.locator('[data-column="survey"]')).toHaveCount(0);
    await expect(page.locator('#consultingGridChips')).toContainText('조사서');
    await expect(page.locator('#consultingDirectoryBody [data-column="channel"]')).toHaveText(['구글폼','구글폼','홈페이지']);
    expect(state.calls.filter(call => call.type === 'admin_list_consulting_students')).toHaveLength(5);
    await openStudent(page,1);
    await page.getByRole('button',{name:'← 학생 목록'}).click();
    await expect(page.locator('#consultingDirectoryPanel')).toHaveAttribute('aria-busy','false');
    await expect(names).toHaveText(['합성 학생 21','합성 학생 1','합성 학생 20']);
    await page.setViewportSize({width:320,height:740});
    const first = page.locator('#consultingDirectoryBody tr').first();
    await first.getByRole('button',{name:'단계별 정보'}).click();
    await expect(first.locator('[data-column="channel"]')).toBeVisible();
    await expectConsultingLayout(page);
    await page.locator('#consultingGridChips').getByRole('button',{name:'필터 초기화'}).click();
    await expect(names).toHaveCount(20);
});

test('명단 그리드는 80건 이후의 동명이인과 날짜 미상 신청을 구분하고 권한 변경 시 검색을 지운다', async ({page},testInfo) => {
    const state = await prepare(page);
    await page.setViewportSize({width:390,height:844});
    state.directoryPageSize = 80;
    const sample = state.students[0];
    state.students = Array.from({length:82},(_,i) => ({
        ...structuredClone(sample), listStudentName:i >= 80 ? '동명 학생' : '가상 학생 '+(i+1),
        application:{...sample.application,applicationId:applicationId(i+1),createdAt:i===81 ? null : i===80 ? '2026-11-10T10:00:00Z' : '2026-11-09T10:00:00Z'},
        sourceResponseId:record(i+1),progress:{current:'입금 확인 대기',owner:'운영팀',action:'입금 대조',steps:{payment:{code:'pending',label:'확인 대기'}}}
    }));
    await enterConsulting(page);
    const names = page.locator('#consultingDirectoryBody .directory-person strong');
    await expect(names.first()).toHaveText('동명 학생');
    expect(state.calls.filter(call => call.type === 'admin_list_consulting_students')).toHaveLength(2);
    for (const id of ['consultingDirectoryFilter','consultingDirectorySort']) {
        expect(await page.locator('#'+id).evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
    await expect(page.locator('#consultingDirectoryBody tr').nth(2)).toBeInViewport({ratio:0.95});
    await page.screenshot({path:testInfo.outputPath('consulting-mobile.png'),scale:'css',animations:'disabled'});
    const search = page.locator('#consultingGridSearch');
    await search.fill('동명학생');
    await expect(names).toHaveText(['동명 학생','동명 학생']);
    await page.locator('#consultingDirectorySort').selectOption('created-asc');
    await expect(page.locator('#consultingDirectoryBody [data-column="created"]').last()).toHaveText('—');
    await page.evaluate(() => {
        localStorage.setItem('userId','another-admin');
        window.dispatchEvent(new StorageEvent('storage',{key:'userId'}));
    });
    await expect(search).toHaveValue('');
    await expect(names).toHaveCount(0);
});

test('상단 성적·지망은 실제 제출 순위를 유지하고 모바일에서도 고정되며 학생 변경 시 사라진다', async ({ page }, testInfo) => {
    const state = await prepare(page);
    const detail = state.students[1];
    detail.case.workflowState = 'FINAL_CALL_BOOKED';
    state.students[0].application.createdAt = '2026-12-12T09:15:00Z';
    detail.application.createdAt = '2026-12-11T09:15:00Z';
    detail.milestones = { payment: '2026-12-12T15:03:00Z', report: '2026-12-17T01:10:00Z' };
    detail.progress = { current: '파이널 콜 확정', owner: '운영팀', action: '파이널 콜 진행', steps: { survey: { code:'approved', label:'승인 완료' } } };
    detail.historyAvailable = true;
    detail.profile = { status: 'ready', review: 'approved', scoreSource: 'verified',
        scores: { examYear: 2026, examType: 'csat', records: [
            { area: 'korean', selection: '언어와매체', standardScore: 129, percentile: 94, grade: 2 },
            { area: 'math', selection: '확률과통계', standardScore: 133, percentile: 97, grade: 1 },
            { area: 'english', grade: 2 }, { area: 'inquiry', subject: '사회문화', standardScore: 64, percentile: 92, grade: 2 },
            { area: 'inquiry', subject: '생활과윤리', standardScore: 67, percentile: 98, grade: 1 }, { area: 'korean_history', grade: 1 }
        ] }, rankedChoices: [{ university: '가상대학교', track: '인문계열' }, {}, { university: '예시대학교', track: '사회과학' }] };
    await page.setViewportSize({ width: 1440, height: 940 });
    await enterConsulting(page);
    const target = page.locator('#consultingDirectoryBody tr').filter({hasText:'둘*생'});
    await target.getByRole('button', { name:'학생 상세', exact:true }).click();
    await expect(page.locator('#consultingStudentStatus')).toHaveAttribute('data-state','success');
    const dock = page.locator('#consultingStudentDock'), profile = page.locator('#consultingStudentProfile');
    await expect(page.locator('#consultingWorkspaceFinal')).toBeVisible();
    await expect(page.locator('[data-journey="final"]')).toHaveAttribute('aria-current', 'step');
    await expect(page.locator('[data-journey="overview"] small')).toContainText('12. 13.');
    await expect(dock).toContainText('운영팀 · 파이널 콜 진행');
    await expect(profile).toBeVisible();
    await expect(profile).toContainText('2027학년도 수능 · 승인본 · 성적표 검수');
    await expect(profile.locator('.consulting-score-strip > div')).toHaveCount(6);
    await expect(profile).toContainText('129 / 94 / 2');
    await expect(profile.locator('li').nth(1)).toContainText('미기재');
    await expect(profile.locator('li').nth(2)).toContainText('예시대학교');
    await expectConsultingLayout(page);
    await page.screenshot({ path: testInfo.outputPath('detail-wide.png'), scale:'css' });
    await page.locator('#consultingStepPrev').click();
    await expect(page.locator('#consultingWorkspaceReport')).toBeVisible();
    await page.locator('#consultingStepCurrent').click();
    await expect(page.locator('#consultingWorkspaceFinal')).toBeVisible();
    await page.locator('[data-student-tab="overview"]').click();
    const scrolling = page.locator('.main-content');
    await scrolling.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect.poll(() => dock.evaluate(el => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(2);
    await scrolling.evaluate(el => { el.scrollTop = 0; });
    await page.setViewportSize({ width: 390, height: 844 });
    detail.profile.rankedChoices[2].university = '예시대학교';
    await page.getByRole('button', { name:'학생 정보 새로고침' }).click();
    await expect(page.locator('#consultingApplicationDetail')).toBeVisible();
    await expect(profile).toBeHidden();
    await page.locator('#consultingProfileToggle').click();
    await expect(profile).toBeVisible();
    await expectConsultingLayout(page);
    await page.screenshot({ path: testInfo.outputPath('detail-phone-expanded.png'), scale:'css' });
    await page.locator('#consultingProfileToggle').click();
    await page.locator('#consultingWorkspaceOverview').getByText('관리 식별정보', { exact:true }).scrollIntoViewIfNeeded();
    await expect.poll(() => dock.evaluate(el => Math.abs(el.getBoundingClientRect().top))).toBeLessThan(3);
    await expect(dock).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('detail-phone.png'), scale:'css' });
    await page.setViewportSize({ width: 740, height: 340 });
    await expectConsultingLayout(page);
    await page.setViewportSize({ width: 320, height: 660 });
    detail.profile.rankedChoices[2].university = '가상'.repeat(32);
    await page.getByRole('button', { name:'학생 정보 새로고침' }).click();
    await expect(profile).toContainText('가상'.repeat(32));
    await page.locator('#consultingProfileToggle').click();
    await expectConsultingLayout(page);
    await page.locator('#consultingProfileToggle').click();
    await page.getByRole('button', { name: '← 학생 목록' }).click();
    await page.locator('#consultingDirectoryBody tr').filter({hasText:'합*생'}).getByRole('button', { name:'학생 상세', exact:true }).click();
    await expect(page.locator('#consultingStudentStatus')).toHaveAttribute('data-state','success');
    await expect(profile).toBeEmpty();
    await expect(page.locator('#consultingProfileToggle')).toBeHidden();
});

test('보류와 권한 제한에서는 개요가 먼저 열리고 추정 성적과 미기재 지망은 구분된다', async ({ page }) => {
    const state = await prepare(page);
    const detail = state.students[1];
    detail.case.serviceHold = true;
    detail.profile = { status:'ready', review:'resubmitted', scoreSource:'student', scores:{ examType:'csat', examYear:2026, records:[
        { area:'korean', rawScore:0 }, { area:'math', rawScore:90, converted:true, conversionYear:2026, standardScore:130, grade:2 }
    ] }, rankedChoices:[] };
    await page.setViewportSize({ width: 1280, height: 900 });
    await enterConsulting(page); await openStudent(page,1);
    const profile = page.locator('#consultingStudentProfile');
    await expect(page.locator('#consultingApplicationDetail')).toBeVisible();
    for (const label of ['최신 재제출본 · 학생 입력', '원점수 0', '2026 환산 추정']) await expect(profile).toContainText(label);
    await expect(profile.locator('li').filter({ hasText:'미기재' })).toHaveCount(3);
    await page.getByRole('button', { name:'← 학생 목록' }).click();
    detail.case.serviceHold = false; detail.permissions = {};
    await openStudent(page,1);
    await expect(page.locator('#consultingApplicationDetail')).toBeVisible();
    await expect(page.locator('#consultingProfileToggle')).toBeHidden();
    await expect(profile).toBeEmpty();
    await expect(page.locator('[data-student-tab="report"]')).toBeDisabled();
});

test('인증 대기와 서비스 완료는 해당 단계가 자동으로 열린다', async ({page}) => {
    const state = await prepare(page);
    state.students[0].application.applicationState = 'INVITED';
    state.students[1].case.workflowState = 'SERVICE_COMPLETED';
    state.students[1].milestones = { completed:'2026-12-18T15:30:00Z' };
    await enterConsulting(page); await openStudent(page);
    await expect(page.locator('[data-student-tab="activation"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#consultingDetailTitle')).toContainText('인증·동의');
    await page.getByRole('button', {name:'← 학생 목록'}).click();
    await openStudent(page,1);
    await expect(page.locator('#consultingWorkspaceCompleted')).toBeVisible();
    await expect(page.locator('#consultingCompletionSummary')).toContainText('2026. 12. 19.');
});

function withAgenda(state) {
    state.students[1].listStudentName = '한가영';
    state.students[1].case.workflowState = 'WRITTEN_SESSION_BOOKED';
    state.agenda = agendaFixture([
        appointment(1, '2026-12-19T18:00', 'overdue', '김*준'),
        appointment(2, '2026-12-20T13:00', 'in_progress', '한*영', { caseId, hasUnread: true, attentionReason: 'no_counselor_reply' }),
        appointment(3, '2026-12-20T13:30', 'upcoming', '이*우', { changeKind: 'student' }),
        appointment(4, '2026-12-20T16:00', 'scheduled', '유*원', { changeKind: 'admin' }),
        appointment(5, '2026-12-21T12:00', 'scheduled', '강*미'),
        appointment(6, '2026-12-22T14:00', 'on_hold', '윤*호')
    ]);
}

test('서면상담 인계는 내 예약 한 건만 요청하고 승인 대기 중에는 취소할 수 있다', async ({ page }, testInfo) => {
    const slot = appointment(9, '2026-12-20T14:00', 'scheduled', '배*자', { environment: 'PROD' });
    const requestId = 'HANDOFF_11111111-2222-4333-8444-111111111111';
    const info = { roles: ['CEO', 'CMO'], sessionRevision: 2 };
    slot.handoff = info;
    const state = await prepare(page, '', state => {
        state.agenda = agendaFixture([slot, appointment(10, '2026-12-20T15:00', 'scheduled', '정*생', { environment: 'DEV' })]);
        state.onHandoff = ({ action, targetRole }) => {
            slot.handoff = action === 'request' ? { roles: [], sessionRevision: 2, requestId, toRole: targetRole } : info;
            return { status: action === 'request' ? 'pending' : 'cancelled', requestId };
        };
    });
    await enterConsulting(page);
    const list = page.getByRole('list', { name: '내 상담 일정 목록' });
    await expect(list.getByText('인계 요청', { exact: true })).toHaveCount(1);
    await list.getByText('인계 요청', { exact: true }).click();
    const send = list.getByRole('button', { name: 'CEO에게 요청' });
    await expect(send).toBeVisible();
    await expect(list.getByRole('button', { name: 'CTO에게 요청' })).toHaveCount(0);
    await page.setViewportSize({ width: 320, height: 680 });
    await expect.poll(() => list.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await list.screenshot({ path: testInfo.outputPath('handoff-request.png') });
    const mutations = () => state.calls.filter(call => call.type === 'admin_manage_written_handoff').map(call => call.data);
    page.once('dialog', d => d.dismiss());
    await send.click();
    expect(mutations()).toEqual([]);
    page.once('dialog', d => d.accept());
    await send.click();
    await expect(list.getByText('CEO 승인 대기 중')).toBeVisible();
    await expect(list.getByText('배*자')).toBeVisible();
    const ref = { caseId: slot.caseId, sessionId: slot.sessionId, sessionRevision: 2 };
    expect(mutations()).toEqual([{ ...ref, action: 'request', targetRole: 'CEO' }]);
    page.once('dialog', d => d.accept());
    await list.getByRole('button', { name: '인계 요청 취소' }).click();
    await expect(list.getByText('인계 요청', { exact: true })).toBeVisible();
    expect(mutations()[1]).toEqual({ ...ref, action: 'cancel', requestId });
    expect(mutations()).toHaveLength(2);
});

test('서면상담 인계는 빈 일정에도 표시하며 거절·충돌·승인 후 최신 배정을 구분한다', async ({ page }, testInfo) => {
    const slot = appointment(8, '2026-12-21T14:00', 'scheduled', '박*생', { environment: 'DEV' });
    const ref = { caseId: slot.caseId, sessionId: slot.sessionId, sessionRevision: 2, requestId: 'HANDOFF_11111111-2222-4333-8444-111111111111' };
    const offer = { ...ref, startAt: slot.startAt, endAt: slot.endAt, fromRole: 'CEO', environment: 'DEV', blocked: false };
    const state = await prepare(page, '', state => {
        state.agenda = agendaFixture();
        state.onHandoff = ({ action }) => {
            state.agenda = agendaFixture(action === 'approve' ? [slot] : []);
            return { status: action === 'approve' ? 'approved' : 'rejected', requestId: ref.requestId };
        };
    });
    await enterConsulting(page);
    const agenda = page.getByRole('region', { name: '내 서면상담 일정' });
    const inbox = agenda.getByRole('region', { name: '받은 인계 요청' });
    const refresh = agenda.getByRole('button', { name: '일정 새로고침' });
    await expect(refresh).toBeEnabled();
    state.agenda.incomingHandoffs = [{ ...offer, blocked: true }];
    await refresh.click();
    await expect(inbox).toContainText('CEO 요청');
    await expect(inbox.getByRole('button', { name: '승인' })).toBeDisabled();
    await expect(agenda).not.toContainText('박*생');
    page.once('dialog', d => d.accept());
    await inbox.getByRole('button', { name: '거절' }).click();
    await expect(inbox).toBeHidden();
    ref.requestId = 'HANDOFF_11111111-2222-4333-8444-111111111112';
    state.agenda.incomingHandoffs = [{ ...offer, ...ref }];
    await refresh.click();
    await expect(inbox).toBeVisible();
    for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 820 });
        await expect.poll(() => inbox.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await inbox.screenshot({ path: testInfo.outputPath('handoff-inbox-' + width + '.png') });
    }
    state.handoffError = 'SLOT_CONFLICT';
    page.once('dialog', d => d.accept());
    await inbox.getByRole('button', { name: '승인' }).click();
    await expect(agenda).toContainText('다른 상담과 겹치거나');
    await expect(inbox).toBeVisible();
    await expect(refresh).toBeEnabled();
    state.handoffError = null;
    page.once('dialog', d => d.accept());
    await inbox.getByRole('button', { name: '승인' }).click();
    await expect(inbox).toBeHidden();
    await expect(agenda.getByRole('list', { name: '내 상담 일정 목록' })).toContainText('박*생');
    expect(state.calls.filter(call => call.type === 'admin_manage_written_handoff').map(call => call.data)).toEqual([
        { ...ref, requestId: offer.requestId, action: 'reject' }, { ...ref, action: 'approve' }, { ...ref, action: 'approve' }
    ]);
});

test('내 서면상담 일정은 KST와 로그인한 계정 기준으로 표시하고 명단 필터와 별도로 동작한다', async ({ page }, testInfo) => {
    const state = await prepare(page, '', withAgenda);
    state.agenda.items[1].environment = 'DEV';
    state.agenda.items[2].environment = 'PROD';
    await enterConsulting(page);
    const agenda = page.getByRole('region', { name: '내 서면상담 일정' });
    const list = agenda.getByRole('list');
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await expect(agenda).toContainText('13:07 기준 · 한국시간');
    await expect(list).toContainText('한가영');
    await expect(list).toContainText('첫 답변 확인 필요');
    await expect(list).toContainText('새 메시지');
    await expect(list).toContainText('다음 · 시작 임박');
    await expect(list).toContainText('13:20부터 입장');
    await expect(list.getByRole('listitem').filter({hasText:'한가영'})).toContainText('개발');
    await expect(list.getByRole('listitem').filter({hasText:'이*우'})).toContainText('운영');
    await expect(list.getByRole('link')).toHaveCount(1);
    for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 920 });
        await expectConsultingLayout(page);
        await expect(agenda).toBeVisible();
        const overflow = await agenda.evaluate(panel => [...panel.querySelectorAll('button,a,li')].some(node => {
            const r = node.getBoundingClientRect(), p = panel.getBoundingClientRect();
            return r.width && (r.height < 44 || r.left < p.left || r.right > p.right || node.scrollWidth > node.clientWidth + 1);
        }));
        expect(overflow, String(width)).toBe(false);
        await expect(agenda.locator('#agendaPages')).toBeHidden();
        await agenda.screenshot({ path: testInfo.outputPath('agenda-' + width + '.png'), scale: 'css' });
    }
    await page.locator('#consultingGridSearch').fill('명단에없는이름');
    await expect(page.locator('#consultingDirectoryBody')).toContainText('조건의 학생이 없습니다');
    await expect(list.getByRole('listitem')).toHaveCount(3);
    await agenda.getByRole('button', { name: '내일 1' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText('강*미');
    await agenda.getByRole('button', { name: /현재 상담/ }).click();
    await expect(agenda.getByRole('button', { name: '전체 6' })).toHaveAttribute('aria-pressed', 'true');
    await expect(list.getByRole('button', { name: /한가영/ })).toBeFocused();
    await agenda.getByRole('button', { name: '다음 일정 페이지' }).click();
    await expect(list).toContainText('입장 보류');
    await expect(list.getByRole('link')).toHaveCount(0);
    await agenda.getByRole('button', { name: '이전 일정 페이지' }).click();
    await expect(list).toContainText('김*준');
    await agenda.getByRole('button', { name: '변경 요청 1' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(1);
    await expect(list).toContainText('학생 변경 요청');
    await agenda.getByRole('button', { name: '미처리 2' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(list).toContainText('완료 처리 필요');
    await expect(list.getByRole('link', { name: /대화 보기/ })).toHaveAttribute('href', '/2027-jungsi-consulting/written-session?caseId=' + state.agenda.items[0].caseId);
    await agenda.getByRole('button', { name: '접기', exact: true }).click();
    await expect(list).toBeHidden();
    await expect(agenda).toContainText('미처리 2건');
    await agenda.getByRole('button', { name: '펼치기' }).click();
    await expect(list.getByRole('listitem')).toHaveCount(2);
    expect(state.calls.filter(c => c.type === 'counselor_list_written_agenda')).toEqual([{ type: 'counselor_list_written_agenda', data: {} }]);
});

test('내 서면상담 일정에서 연결된 상담방을 새 탭으로 열고 학생 관리에서 복귀해도 필터를 유지한다', async ({ page, context }) => {
    const state = await prepare(page, '#consulting?phase=all', withAgenda);
    const panel = page.locator('#consultingAgenda');
    await expect(panel).toContainText('한가영');
    await panel.getByRole('button', { name: '미처리 2' }).click();
    await context.route('**/2027-jungsi-consulting/written-session?*', route => route.fulfill({ contentType: 'text/html', body: '<h1>테스트 상담</h1>' }));
    const open = page.waitForEvent('popup');
    await panel.getByRole('link', { name: /상담방 입장/ }).click();
    const room = await open;
    await expect(room).toHaveURL(new RegExp('/written-session[?]caseId=' + caseId + '$'));
    await room.close();
    await panel.getByRole('button', { name: /한가영 서면상담 관리/ }).click();
    await expect(panel).toBeHidden();
    await expect(page.locator('[data-student-tab="written"]')).toHaveAttribute('aria-current', 'page');
    expect(state.calls.find(c => c.type === 'admin_get_consulting_student').data).toEqual({ caseId, productType: 'consulting' });
    await page.getByRole('button', { name: '← 학생 목록' }).click();
    await expect(panel.getByRole('button', { name: '미처리 2' })).toHaveAttribute('aria-pressed', 'true');
    await expect(panel.getByRole('button', { name: /한가영 서면상담 관리/ })).toBeFocused();
    expect(state.calls.filter(c => c.type === 'counselor_list_written_agenda')).toHaveLength(2);
});

test('내 서면상담 일정 조회 실패·누락·비어 있음과 권한 거부를 구분하고 재조회 전 예약 링크는 제거한다', async ({ page }) => {
    const state = await prepare(page, '', withAgenda);
    await enterConsulting(page);
    const panel = page.locator('#consultingAgenda'), reload = panel.getByRole('button', { name: '일정 새로고침' });
    await expect(panel.getByRole('link')).toHaveCount(1);
    state.agendaError = 503;
    await reload.click();
    await expect(panel).toContainText('일정을 불러오지 못했습니다');
    await expect(panel.locator('#agendaFilters')).toBeHidden();
    await expect(panel.getByRole('link')).toHaveCount(0);
    await expect(page.locator('#consultingDirectoryBody')).toContainText('한가영');
    state.agendaError = 403;
    await reload.click();
    await expect(panel).toContainText('조회 권한이 없습니다');
    state.agendaError = null;
    state.agenda.items[1].caseId = '../invalid';
    await reload.click();
    await expect(panel).toContainText('일정을 불러오지 못했습니다');
    await expect(panel.getByRole('link')).toHaveCount(0);
    state.agenda = { ...agendaFixture(), unavailableCount: 1 };
    await reload.click();
    await expect(panel).toContainText('시간 확인이 필요한 예약 1건');
    await expect(panel).not.toContainText('오늘 배정된 상담이 없습니다');
    state.agenda = agendaFixture();
    await reload.click();
    await expect(panel).toContainText('오늘 배정된 상담이 없습니다');
    await expect(panel.locator('#agendaFilters')).toBeHidden();
    withAgenda(state);
    state.agenda.items[1].phase = 'entry_ready';
    state.agenda.items[1].writable = false;
    state.agenda.items[1].attentionReason = null;
    state.agenda.items[1].needsAttention = false;
    await reload.click();
    await expect(panel).toContainText('입장 가능');
    await expect(panel.getByRole('link', { name: /상담방 입장/ })).toBeVisible();
});

test('내 서면상담 일정은 숨긴 탭에서 입장 시각을 지나면 복귀할 때 재조회한다', async ({ page }) => {
    await page.clock.install();
    const upcoming = phase => agendaFixture([appointment(2, '2026-12-20T13:30', phase, '한*영', { caseId })]);
    const state = await prepare(page, '', s => {
        s.agenda = { ...upcoming('upcoming'), serverTime: '2026-12-20T04:19:55.000Z' };
    });
    await enterConsulting(page);
    const panel = page.locator('#consultingAgenda');
    await expect(panel).toContainText('13:20부터 입장');
    await expect(panel.getByRole('link')).toHaveCount(0);
    await page.evaluate(() => Object.defineProperty(document, 'hidden', { configurable: true, value: true }));
    state.agenda = { ...upcoming('entry_ready'), serverTime: '2026-12-20T04:20:01.000Z' };
    await page.clock.fastForward(6000);
    expect(state.calls.filter(c => c.type === 'counselor_list_written_agenda')).toHaveLength(1);
    await page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
    await expect(panel.getByRole('link', { name: /상담방 입장/ })).toBeVisible();
    await expect(panel).toContainText('입장 가능');
    expect(state.calls.filter(c => c.type === 'counselor_list_written_agenda')).toHaveLength(2);
});

test('내 서면상담 일정의 늦은 응답은 학생 명단과 로그아웃에 영향을 주지 않는다', async ({ page }) => {
    const state = await prepare(page, '', state => { withAgenda(state); state.deferType = 'counselor_list_written_agenda'; });
    await enterConsulting(page);
    await expect.poll(() => !!state.resolve).toBe(true);
    await expect(page.locator('#consultingDirectoryBody')).toContainText('한가영');
    await page.evaluate(() => window.dispatchEvent(new Event('studycrack:session-ended')));
    state.resolve();
    await expect(page.locator('#consultingAgenda')).toBeHidden();
    await expect(page.locator('#agendaList')).toBeEmpty();
    await expect(page.locator('#consultingAgenda')).not.toContainText('한가영');
});

function withTeamAgenda(state) {
    withAgenda(state);
    const rows = [
        ['CTO','2026-12-20T13:00','in_progress'], ['CMO','2026-12-20T13:30','upcoming'],
        ['CTO','2026-12-21T12:30','scheduled'], ['CMO','2026-12-21T14:00','scheduled'],
        ['CMO','2026-12-22T18:30','scheduled'], ['CMO','2026-12-23T15:30','scheduled'],
        ['CTO','2026-12-24T16:00','on_hold']
    ];
    state.teamAgenda = {
        serverTime: state.agenda.serverTime, timeZone: 'Asia/Seoul', today: state.agenda.today, tomorrow: state.agenda.tomorrow,
        readOnly: true, roles: ['CTO', 'CMO'], unavailableCount: 0,
        items: rows.map(([teamRole, local, phase], i) => {
            const {startAt, endAt, dateKey} = appointment(i, local, phase);
            return {teamRole, dateKey, startAt, endAt, phase};
        })
    };
}

test('팀 일정은 펼쳐야 읽으며 상담자·기간별로 조회만 가능하고 모바일에서도 분리된다', async ({ page }, testInfo) => {
    const state = await prepare(page, '', withTeamAgenda);
    state.teamAgenda.items[0].environment = 'PROD';
    state.teamAgenda.items[1].environment = 'DEV';
    await enterConsulting(page);
    const panel = page.locator('#consultingAgenda'), team = panel.locator('#agendaTeam');
    const requests = () => state.calls.filter(x => x.type === 'admin_list_written_team_agenda');
    expect(requests()).toHaveLength(0);
    await openNativeDisclosure(team);
    const items = team.getByRole('listitem');
    await expect(items.first()).toContainText('운영');
    await expect(items.nth(1)).toContainText('개발');
    await expect(items).toHaveCount(2);
    await expect(items.first()).toContainText('CTO');
    await expect(items.last()).toContainText('CMO');
    await expect(team).toContainText('조회 전용');
    await expect(team.getByRole('list').locator('button, a, input, [onclick], [tabindex]')).toHaveCount(0);
    await expect(team).not.toContainText('한가영');
    await expect(team).not.toContainText('입장 가능');
    for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({width, height:1000});
        await expectConsultingLayout(page);
        expect(await panel.evaluate(node => [...node.querySelectorAll('button,a,summary,select,li')].flatMap(child => {
            const r = child.getBoundingClientRect(), p = node.getBoundingClientRect();
            return r.width && (r.height < 44 || r.left < p.left || r.right > p.right || child.scrollWidth > child.clientWidth + 1)
                ? [[child.id || child.className, r.height, r.left - p.left, p.right - r.right, child.scrollWidth, child.clientWidth]] : [];
        })), String(width)).toEqual([]);
        await panel.screenshot({ path: testInfo.outputPath('team-' + width + '.png'), scale:'css' });
    }
    await team.getByRole('button', {name:'CMO'}).click();
    await expect(items).toHaveCount(1);
    await team.getByRole('combobox').selectOption('tomorrow');
    await expect(items.first()).toContainText('14:00');
    await team.getByRole('combobox').selectOption('all');
    await expect(items).toHaveCount(4);
    await team.getByRole('button', {name:'모두'}).click();
    await expect(items).toHaveCount(6);
    await team.getByRole('button', {name:'일정 더 보기'}).click();
    await expect(items).toHaveCount(7);
    await expect(panel.locator('#agendaList').getByRole('listitem')).toHaveCount(3);
    expect(requests()).toEqual([{type:'admin_list_written_team_agenda',data:{}}]);
    await team.locator('summary').click();
    await expect(items).toHaveCount(0);
});

test('팀 일정 권한 거부·응답 오류는 내 일정과 분리되며 접힌 동안 갱신하지 않는다', async ({ page }) => {
    await page.clock.install();
    const state = await prepare(page, '', withTeamAgenda);
    await enterConsulting(page);
    const ownTime = page.locator('#agendaTime');
    await expect(ownTime).toContainText('13:07 기준');
    const team = page.locator('#agendaTeam'), reload = team.getByRole('button', {name:'팀 일정 갱신'});
    await openNativeDisclosure(team);
    await expect(team.getByRole('listitem')).toHaveCount(2);
    state.teamAgenda.items = [];
    state.agenda.serverTime = '2026-12-20T04:08:00.000Z';
    await page.clock.fastForward(61000);
    await expect(ownTime).toContainText('13:08 기준');
    await expect(team).toContainText('해당 기간에 예약이 없습니다');
    state.teamAgenda.readOnly = false;
    await reload.click();
    await expect(team).toContainText('팀 일정을 불러오지 못했습니다');
    state.teamError = 403;
    await reload.click();
    await expect(team).toContainText('등록된 관리자만');
    await expect(team.getByRole('listitem')).toHaveCount(0);
    await expect(page.locator('#agendaList').getByRole('link')).toHaveCount(1);
    await team.locator('summary').click();
    await expect(team).toHaveJSProperty('open', false);
    state.agenda.serverTime = '2026-12-20T04:09:00.000Z';
    await page.clock.fastForward(62000);
    await expect(ownTime).toContainText('13:09 기준');
    expect(state.calls.filter(c => c.type === 'admin_list_written_team_agenda')).toHaveLength(4);
    expect(state.calls.filter(c => c.type === 'counselor_list_written_agenda')).toHaveLength(3);
});

async function mockAgendaNotifications(context, answer = 'granted') {
    await context.addInitScript(answer => {
        window.asked = 0;
        window.shown = [];
        class Notice {
            static permission = 'default';
            static async requestPermission() { window.asked++; return Notice.permission = answer; }
            constructor(title, options) { window.shown.push({title, ...options}); }
            close() { this.onclose?.(); }
        }
        Object.defineProperty(window, 'Notification', { configurable:true, value:Notice });
    }, answer);
}
async function enableAgendaNotices(page) {
    const panel = page.locator('#consultingAgenda');
    await panel.getByRole('button', {name:'내 상담 알림 설정'}).click();
    await panel.getByRole('button', {name:'브라우저 알림 켜기'}).click();
}

test('상담 경고는 접힌 상태에서도 시작 10분 전·첫 답변·완료 지연을 구분하고 권한 거부 시에도 동작한다', async ({ page, context }, testInfo) => {
    await mockAgendaNotifications(context, 'denied');
    await page.setViewportSize({width:320, height:850});
    const state = await prepare(page, '', withAgenda);
    state.agenda.items[2] = appointment(3,'2026-12-20T13:30','entry_ready','이*우');
    state.agenda.serverTime = '2026-12-20T04:20:00.000Z';
    await enterConsulting(page);
    const panel = page.locator('#consultingAgenda'), warnings = panel.locator('#agendaAlerts');
    await expect(warnings).toContainText('13:30 상담 · 지금 입장 가능');
    await expect(warnings).toContainText('첫 답변 확인 1건 · 완료 지연 1건');
    expect(await page.evaluate(() => window.asked)).toBe(0);
    await enableAgendaNotices(page);
    await expect(panel).toContainText('브라우저 알림을 허용하지 않아');
    await expectConsultingLayout(page);
    await panel.screenshot({ path:testInfo.outputPath('warnings-320.png'), scale:'css' });
    await panel.getByRole('button', {name:'접기', exact:true}).click();
    await warnings.getByRole('button', {name:/첫 답변/}).click();
    await expect(panel.getByRole('button', {name:'미처리 2'})).toHaveAttribute('aria-pressed','true');
    await warnings.getByRole('button', {name:/지금 입장 가능/}).click();
    await expect(panel.getByRole('link', {name:/상담방 입장.*13:30/})).toBeFocused();
    state.agenda = agendaFixture();
    await panel.getByRole('button', {name:'일정 새로고침'}).click();
    await expect(warnings).toBeEmpty();
    expect(await page.evaluate(() => window.shown)).toEqual([]);
});

test('상담 경고는 본인 일정만 브라우저로 알리고 중복·민감 정보·로그아웃 이후 발송을 차단한다', async ({ page, context }) => {
    await mockAgendaNotifications(context);
    await page.clock.install();
    const state = await prepare(page, '', withTeamAgenda);
    const appointmentAt = (phase, extra = {}) => agendaFixture([appointment(7,'2026-12-20T13:30',phase,'숨*름',extra)]);
    state.agenda = { ...appointmentAt('upcoming'), serverTime:'2026-12-20T04:19:55.000Z' };
    state.teamAgenda.items[1].phase = 'entry_ready';
    await enterConsulting(page);
    const panel = page.locator('#consultingAgenda'), reload = panel.getByRole('button', {name:'일정 새로고침'});
    await enableAgendaNotices(page);
    await expect(panel.getByRole('button', {name:'브라우저 알림 끄기'})).toBeVisible();
    await openNativeDisclosure(panel.locator('#agendaTeam'));
    await expect(panel.locator('#agendaTeamList li')).toHaveCount(2);
    const notices = () => page.evaluate(() => window.shown.map(n => n.body));
    expect(await notices()).toEqual([]);
    state.agenda = { ...appointmentAt('entry_ready'), serverTime:'2026-12-20T04:20:01.000Z' };
    await page.clock.fastForward(6000);
    await expect.poll(notices).toEqual(['10분 이내에 상담이 시작됩니다.']);
    await reload.click();
    await expect(reload).toBeEnabled();
    await page.clock.fastForward(61000);
    await expect(reload).toBeEnabled();
    state.agenda = { ...appointmentAt('in_progress',{attentionReason:'no_counselor_reply'}), serverTime:'2026-12-20T04:35:00.000Z' };
    await reload.click();
    await expect.poll(notices).toHaveLength(2);
    state.agenda = { ...appointmentAt('overdue'), serverTime:'2026-12-20T05:11:00.000Z' };
    await reload.click();
    await expect.poll(notices).toEqual(['10분 이내에 상담이 시작됩니다.', '첫 답변을 확인해주세요.', '완료 처리가 필요한 상담이 있습니다.']);
    const audit = await page.evaluate(() => JSON.stringify([window.shown,localStorage.getItem('sc.agenda.notified.v1')]));
    expect(audit).not.toMatch(/숨|CASE_|SESSION_|APP_|synthetic-admin/);
    const before = state.calls.filter(c => c.type === 'counselor_list_written_agenda').length;
    await page.evaluate(() => window.dispatchEvent(new Event('studycrack:session-ended')));
    await page.clock.fastForward(120000);
    await expect(panel).toBeHidden();
    expect(state.calls.filter(c => c.type === 'counselor_list_written_agenda')).toHaveLength(before);
    expect(await notices()).toHaveLength(3);
});

test('내 서면상담 일정은 운영과 개발 예약을 함께 알리고 다른 상담자 예약은 제외한다', async ({ page, context }) => {
    await mockAgendaNotifications(context);
    const state = await prepare(page, '', withTeamAgenda);
    const mine = (phase, patch = {}) => appointment(21, '2026-12-20T14:00', phase, '숨*름', {environment:'PROD', ...patch});
    const dev = appointment(22, '2026-12-20T12:00', 'overdue', '가*생', {environment:'DEV'});
    state.agenda = {...agendaFixture([dev, mine('entry_ready')]), serverTime:'2026-12-20T04:50:00.000Z'};
    state.teamAgenda.roles = ['CTO','CMO','CEO'];
    Object.assign(state.teamAgenda.items[1], {environment:'DEV', teamRole:'CEO', phase:'entry_ready'});
    await enterConsulting(page);
    const panel = page.locator('#consultingAgenda');
    const production = panel.locator('#agendaList li').filter({hasText:'14:00'});
    await expect(panel.getByRole('button', {name:'오늘 2'})).toBeVisible();
    await expect(panel.locator('#agendaAlerts')).toContainText('운영 · 14:00 상담 · 지금 입장 가능');
    await expect(production.getByRole('link')).toHaveAttribute('href', '/2027-jungsi-consulting/written-session?caseId=' + state.agenda.items[1].caseId);
    await openNativeDisclosure(panel.locator('#agendaTeam'));
    const teamRows = panel.locator('#agendaTeamList');
    await expect(teamRows).toContainText('CEO');
    await expect(teamRows.locator('button,a')).toHaveCount(0);
    await enableAgendaNotices(page);
    const notices = () => page.evaluate(() => window.shown.map(n => n.body));
    await expect.poll(notices).toEqual(['[운영] 10분 이내에 상담이 시작됩니다. [개발] 완료 처리가 필요한 상담이 있습니다.']);
    state.agenda = {...agendaFixture([dev, mine('in_progress',{attentionReason:'no_counselor_reply'})]), serverTime:'2026-12-20T05:05:00.000Z'};
    await panel.getByRole('button', {name:'일정 새로고침'}).click();
    await expect.poll(notices).toHaveLength(2);
    expect((await notices())[1]).toBe('[운영] 첫 답변을 확인해주세요.');
});

test('상담 경고는 같은 계정의 두 탭에서 한 번만 알리고 새 예약은 다시 알린다', async ({ page, context }) => {
    await mockAgendaNotifications(context);
    const other = await context.newPage();
    const setup = s => { s.agenda = agendaFixture([appointment(8,'2026-12-20T13:15','entry_ready','예*생')]); };
    const first = await prepare(page, '', setup);
    await prepare(other, '', setup);
    await Promise.all([enterConsulting(page),enterConsulting(other)]);
    await Promise.all([enableAgendaNotices(page),enableAgendaNotices(other)]);
    const total = async () => (await page.evaluate(() => window.shown.length)) + (await other.evaluate(() => window.shown.length));
    await expect.poll(total).toBe(1);
    await other.getByRole('button', {name:'일정 새로고침'}).click();
    await expect(other.getByRole('button', {name:'일정 새로고침'})).toBeEnabled();
    first.agenda = agendaFixture([appointment(9,'2026-12-20T13:15','entry_ready','다*생')]);
    await page.getByRole('button', {name:'일정 새로고침'}).click();
    await expect.poll(total).toBe(2);
    await other.close();
});

function mockPreparation() {
    const defaults = {order:'preference',tracks:['공학','사회과학','인문'],regions:[],exclude:[]};
    const row = (key,unit) => ({key,unit,group:'ga',university:'가상대학교',campus:'본교',admission:'일반전형',regions:['REGION_SEOUL'],
        tracks:['공학'],availability:'eligible',band:'stable',percent:84,score:721.5,pass:717,difference:4.5,capacity:10,pinned:false});
    const original = {...row('first','컴퓨터공학부'),capacityStage:'confirmed',capacityAsOf:'2026-12-30',capacity:48};
    const other = row('second','에너지공학과');
    const candidate = {...row('new','인공지능소프트웨어융합학부'),targets:[0]};
    const cells = defaults.tracks.flatMap((track,index)=>['ga','na','da'].flatMap(group=>['stable','appropriate','neutral','high'].map(risk=>({
        priority:index+1,track,group,risk,rows:[],reason:'no_match',remaining:0
    }))));
    Object.assign(cells[0],{rows:[original,other],remaining:1,reason:'limited',explanation:{strategy:'지원 부담을 낮출 수 있어요.'}});
    let board = {status:'ready',year:2027,resultId:'synthetic',revision:0,createdAt:'2026-12-20T01:20:00Z',verified:true,
        selected:2,locked:0,totals:{review:1},options:{tracks:defaults.tracks,regions:['REGION_SEOUL','REGION_GYEONGGI']},
        profile:{explicit:{riskTolerance:'balanced',regionIds:[]},inferredRegions:[],wishes:[{rank:1,university:'가상대학교',track:'공학',eligibleBands:{stable:2},review:1,ineligible:0,pending:0}]},
        criteria:defaults,defaults,cells,references:[],excluded:[]};
    let previous;
    return (type,{action,query,revision,resultId})=>{
        if (type==='counselor_get_preparation_board') return board;
        expect({revision,resultId}).toEqual({revision:board.revision,resultId:board.resultId});
        if (query) return {page:0,limit:12,total:1,rows:[query.rank ? {...candidate,availability:'review',targets:[],requirement:'interview_review'} : candidate]};
        if (action.type==='undo') board = {...previous,revision,canUndo:false};
        else {
            previous = structuredClone(board);
            board.canUndo = true;
            if (action.type==='criteria') board.criteria = action.criteria;
            else {
                const r = board.cells[action.cell].rows[action.position];
                expect(r.key).toBe(action.key);
                if (action.type==='pin') {r.pinned=action.pinned; board.locked+=action.pinned ? 1 : -1;}
                if (action.type==='replace') {
                    expect(action.candidate).toBe('new');
                    board.cells[action.cell].rows[action.position] = candidate;
                }
            }
        }
        board.revision++;
        return board;
    };
}
async function openPreparation(page) {
    const state = await prepare(page);
    Object.assign(state.students[1].case,{workflowState:'WRITTEN_SESSION_BOOKED',hasWrittenSession:true});
    state.scheduleCandidates={caseId,canPrepare:true,canChange:false,workflowState:'WRITTEN_SESSION_BOOKED',recommendationStatus:'session_in_progress',
        candidates:[],serverTime:'2026-12-21T01:30:00Z',session:{sessionId:'SESSION_1c0a8acc-f845-4bd1-ad54-556f3c3f2dab',status:'open',
            startAt:'2026-12-21T01:25:00Z',endAt:'2026-12-21T01:55:00Z',revision:1}};
    state.preparation=mockPreparation();
    await enterConsulting(page);
    await openStudent(page,1);
    await expect(page.locator('#consultingPreparation')).toContainText('2개 추천');
    return state;
}
for (const width of [320,390,1280]) test('상담 준비표 · 고정과 교체, 재진입, 조건 저장 및 충돌 '+width,async({page},testInfo)=>{
    await page.setViewportSize({width,height:900});
    const state = await openPreparation(page);
    const root=page.getByRole('region',{name:'서면상담 준비'});
    const dialog=page.getByRole('dialog');
    const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
    const show=()=>button(root,'가군 · 공학 · 안정 후보 2개').click();
    const fits=async el=>expect(await el.evaluate(v=>v.scrollWidth-v.clientWidth)).toBeLessThanOrEqual(1);
    await fits(root);
    await expect(page.locator('html')).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await root.screenshot({path:testInfo.outputPath('board-'+width+'.png')});
    if (width<500) {
        await button(root,'나군').click();
        await expect(button(root,'나군 · 공학 · 적정 후보 0개')).toBeVisible();
        await button(root,'가군').click();
    }
    await root.getByRole('button',{name:/1지망/}).click();
    await expect(dialog).toContainText('면접 확인 필요');
    await button(dialog,'닫기').click();
    await show();
    const first=dialog.locator('.prep-facts').filter({hasText:'컴퓨터공학부'});
    await expect(first).toContainText('48명 · 2026-12-30 공고 기준');
    await button(first,'고정').click();
    await expect(button(first,'직접 교체')).toBeDisabled();
    const second=dialog.locator('.prep-facts').filter({hasText:'에너지공학과'});
    await button(second,'재추천').click();
    await button(dialog,'교체 전후 비교').click();
    await fits(dialog);
    await expect(dialog).toContainText('에너지공학과');
    await dialog.screenshot({path:testInfo.outputPath('compare-'+width+'.png')});
    await button(dialog,'이 자리만 교체').click();
    await expect(dialog).toContainText('선택한 자리만 교체');
    await button(dialog,'닫기').click();
    await page.locator('[data-student-tab="overview"]').click();
    await page.locator('[data-student-tab="written"]').click();
    await expect(root).toContainText('1개 고정');
    await show();
    await expect(button(first,'고정 해제')).toBeVisible();
    await expect(dialog).toContainText('인공지능소프트웨어융합학부');
    await button(dialog,'닫기').click();
    await button(root,'되돌리기').click();
    await expect(root).toContainText('직전 변경을 되돌렸어요.');
    await show();
    await button(second,'직접 교체').click();
    await dialog.getByLabel('대학·학과·전형 검색').fill('인공지능');
    await button(dialog,'검색').click();
    await button(dialog,'교체 전후 비교').click();
    await button(dialog,'이 자리만 교체').click();
    await expect(dialog).toContainText('교체했어요');
    await button(dialog,'닫기').click();
    await button(root,'추천 조건 변경').click();
    await dialog.getByLabel('서울',{exact:true}).check();
    await dialog.getByLabel('추천 순서').selectOption('probability');
    await fits(dialog);
    await button(dialog,'저장하고 재추천').click();
    await expect(root).toContainText('합격 가능성 우선 · 서울');
    await button(root,'전체 목록').click();
    await root.getByLabel('고정 여부').selectOption('yes');
    await button(root,'검색').click();
    await expect(root.locator('tbody tr')).toHaveCount(1);
    await fits(root);
    await button(root,'추천표').click();
    await show();
    state.conflict=true;
    await button(first,'고정 해제').click();
    await expect(root).toContainText('최신 표');
    state.scheduleCandidates.canPrepare=false;
    const count=state.calls.filter(c=>c.type.endsWith('_preparation_board')).length;
    await button(root,'다시 불러오기').click();
    await expect(root).toBeHidden();
    expect(state.calls.filter(c=>c.type.endsWith('_preparation_board'))).toHaveLength(count);
});

test('서면상담 연장 인계 수신함은 마감 시각과 이어서 맡는 시간을 구분한다',async({page})=>{
    const slot=appointment(8,'2026-12-21T14:00','scheduled','박*생',{environment:'DEV',extension:'incoming'});
    const ref={caseId:slot.caseId,sessionId:slot.sessionId,sessionRevision:2,requestId:'HANDOFF_11111111-2222-4333-8444-111111111113'};
    const state=await prepare(page,'',state=>{
        state.agenda=agendaFixture();
        state.agenda.incomingHandoffs=[{...ref,extension:true,startAt:slot.startAt,endAt:slot.endAt,fromRole:'CEO',environment:'DEV',blocked:false}];
        state.onHandoff=()=>{
            state.agenda=agendaFixture([slot]);
            return { status:'approved',requestId:ref.requestId };
        };
    });
    await enterConsulting(page);
    const agenda=page.getByRole('region',{name:'내 서면상담 일정'});
    const inbox=agenda.getByRole('region',{name:'받은 인계 요청'});
    await expect(inbox).toContainText('14:00 전까지 수락');
    await expect(inbox).toContainText('14:00 – 14:30');
    page.once('dialog',d=>d.accept());
    await inbox.getByRole('button',{name:'연장 인계 수락'}).click();
    await expect(inbox).toBeHidden();
    await expect(agenda).toContainText('이어서 담당');
    expect(state.calls.filter(x=>x.type==='admin_manage_written_handoff').map(x=>x.data)).toEqual([{...ref,action:'approve'}]);
});

test('상담 준비표 · 관리자가 멈춘 준비표를 다시 계산하고 새 표를 확인한다',async({page})=>{
    const state=await openPreparation(page), ready=state.preparation;
    const root=page.getByRole('region',{name:'서면상담 준비'});
    let done=false;
    state.preparation=async(type,data)=>{
        if(type==='counselor_retry_preparation_board'){done=true;return {status:'prepared'};}
        return done?ready(type,data):{status:'delayed',canRetry:true,phase:'storage',attempts:4};
    };
    await root.getByRole('button',{name:'새로고침',exact:true}).click();
    await expect(root).toContainText('후보표 저장');
    await root.getByRole('button',{name:'후보 다시 계산'}).click();
    await expect(root).toContainText('2개 추천');
    expect(state.calls.filter(c=>c.type==='counselor_retry_preparation_board').map(c=>c.data.mode)).toEqual(['manual']);
});
