import { expect, test } from '@playwright/test';
const caseId = 'CASE_123e4567-e89b-12d3-a456-426614174000';
function installApi() {
  window.hasClientSession = () => true;
  const publishedVersion = version => ({ format: 'approved_pdf_v1', ...(version === 2 && window.__amend.reportType ? { reportType: window.__amend.reportType, strategyVersion: 1 } : {}), reportId: version === 1 ? window.__amend.reportId : 'REPORT_123e4567-e89b-12d3-a456-426614174003', version, artifactId: version === 1 ? 'ARTIFACT_123e4567-e89b-12d3-a456-426614174002' : 'ARTIFACT_123e4567-e89b-12d3-a456-426614174004', pdfSha256: 'sha256:' + (version === 1 ? 'a' : 'b').repeat(64), bytes: 120000, ...(window.__amend.externalPdf ? { externalPdf:true, pageCount:8 } : { pageCount:6 }), contentRevision: version + 1, publishedAt: '2026-12-08T03:05:00.000Z', correction: version === 1 ? null : { baseVersion: 1, reason: '<img src=x onerror=alert(1)> 상담 우선순위를 바로잡았습니다.', category: 'text', changes: [{ key: 'cover', label: '전략 요약' }] } });
  window.apiFetch = async (_url, options) => {
    const body = JSON.parse(options.body), { type, data } = body, s = window.__amend; s.calls.push(body);
    const reply = (data, status = 200) => new Response(JSON.stringify(status === 200 ? { success: true, data } : { success: false, error: '합성 검사 응답', code: 'AMENDMENT_CONFLICT' }), { status, headers: { 'Content-Type': 'application/json' } });
    if (s.ended) return reply(null, 403);
    if (type === 'student_get_v2_consulting_home') return reply({
      available:true,workflowState:s.homeState,nextAction:s.homeState==='FINAL_CALL_BOOKED'?'ATTEND_FINAL_CALL':'SUBMIT_FINAL_CALL_AVAILABILITY',
      nextDueAt:null,session:null,report:null,alerts:[],serviceHold:s.held,
      progress:['onboarding','survey','materials','written_consultation','report','final_call'].map(step=>({step,status:step==='final_call'?'current':'completed'}))
    });
    if (body.reportId) return new Response(JSON.stringify({ success: false, error: '합성 PDF 요청 확인' }), { status: 500 });
    if (type === 'admin_get_final_call_workspace') return reply({ caseId: s.caseId, caseRevision: s.caseRevision, workflowState: 'SERVICE_COMPLETED', candidates: [], counselorId: 'tutor', session: s.session });
    if (type === 'counselor_list_final_calls') return reply({ sessions: [s.session] });
    if (type === 'counselor_get_final_call_agenda') return reply({ caseId: s.caseId, caseRevision: s.caseRevision, workflowState: 'SERVICE_COMPLETED', session: s.session, agenda: { entries: [], digest: 'digest' }, checklist: {}, agendaReview: null, editable: false, serverTime: s.session.endAt });
    if (type === 'counselor_get_report_amendment_workspace') {
      if (s.deferGet) await new Promise(resolve => { window.__amendResolve = resolve; }); if (s.forbidden) return reply(null, 403);
      return reply({ caseId: s.caseId, caseRevision: s.caseRevision, publishedAmendmentVersion: s.row?.status === 'published' ? 1 : 0, report: { content: s.content }, history: s.row ? [s.row] : [], latest: s.row,
        canCreate: s.role === 'tutor' && !s.row, canEdit: s.role === 'tutor' && s.row?.status === 'draft', canReview: s.role === 'admin' && s.row?.status === 'review' });
    }
    if (type === 'counselor_save_report_amendment') {
      if (!s.keys.includes(data.idempotencyKey)) { s.keys.push(data.idempotencyKey); s.row = { ...data, version: 1, revision: 1, status: 'draft', changes: data.patches.map(patch => ({ ...patch, label: '성적 판단', before: s.content[patch.field], after: patch.value })) }; s.caseRevision++; }
      if (s.failSave) { s.failSave = false; return reply(null, 500); } return reply({ version: 1, status: 'draft' });
    }
    if (type === 'counselor_submit_report_amendment') { s.row.status = 'review'; s.row.revision++; s.caseRevision++; return reply({}); }
    if (type === 'admin_publish_report_amendment') { if (s.deferPublish) await new Promise(resolve => { window.__amendPublishResolve = resolve; }); if (s.publishConflict) return reply(null, 409); s.row.status = 'published'; s.row.publishedAt = '2026-10-29T01:00:00.000Z'; s.row.revision++; s.caseRevision++; return reply({}); }
    if (type === 'admin_reject_report_amendment') { s.row.status = 'rejected'; s.row.rejectionReason = data.reason; s.caseRevision++; return reply({}); }
    if (type === 'student_get_v2_report') return reply(s.publishedPdf ? { workflowState: 'FINAL_CALL_SCHEDULING', available: true, report: publishedVersion(s.corrected ? 2 : 1), versions: s.corrected ? s.historyCursor ? [publishedVersion(2)] : [publishedVersion(2),publishedVersion(1)] : [publishedVersion(1)], nextCursor: s.historyCursor || null, amendments: [] } : { workflowState: 'SERVICE_COMPLETED', report: { reportId: s.reportId, content: { ...s.content, scoreAssessment: '정정된 성적 판단' }, publishedAt: '2026-10-28T01:00:00.000Z', amendmentVersion: 1 }, originalReport: { reportId: s.reportId, content: s.content, publishedAt: '2026-10-28T01:00:00.000Z' }, amendments: [s.row] });
    if (type === 'student_list_v2_report_pdf_versions') return reply({ versions: [publishedVersion(1)], nextCursor: null });
    if (type === 'student_preview_report_pdf') {
      if (s.deferPdf) await new Promise(resolve => { window.__resolvePublishedPdf = resolve; });
      if (s.failPdf) return reply(null, 500);
      const selected = publishedVersion(data.reportVersion); return reply({ reportId: selected.reportId, version: selected.version, artifactId: selected.artifactId, pdfSha256: s.badPdfHash ? 'sha256:' + 'c'.repeat(64) : selected.pdfSha256, expiresIn: 60, url: s.badPdfUrl || `https://synthetic.s3.ap-northeast-2.amazonaws.com/generated_reports/synthetic-student/DEV-${selected.artifactId}.pdf?synthetic=1` });
    }
    return reply(null, 400);
  };
}
async function prepare(page, role = 'tutor', extra = {}) {
  await page.context().setOffline(false);
  await page.addInitScript(({ role, caseId, extra }) => {
    localStorage.setItem('userRole', role);
    if (extra.publishedPdf) { window.__openedPdf = []; window.open = () => ({ opener: null, location: { replace: url => window.__openedPdf.push(url) }, close: () => { window.__pdfClosed = true; } }); }
    const content = { title: '합성 정시 보고서', executiveSummary: '핵심 요약', scoreAssessment: '최초 성적 판단', candidates: [{ candidateId: 'C1', universityName: '합성 대학', admissionUnitName: '학과', probabilityStatus: 'manual_review', rationale: '확인한 판단' }], applicationStrategy: '지원 전략', risksAndCautions: '주의 사항', finalCallChecklist: '확인할 항목' };
    const row = { version: 1, revision: 2, status: role === 'student' ? 'published' : 'review', category: 'FACTUAL_TEXT_ERROR', reason: '객관적인 모집요강 문구 오류를 바로잡습니다.', evidenceSummary: '공식 모집요강 원문을 대조하여 표기 오류와 적용 범위를 확인했습니다.', references: ['https://example.edu/admissions/2027'], changes: [{ field: 'scoreAssessment', label: '성적 판단', before: content.scoreAssessment, after: '<img src=x onerror=alert(1)> 정정된 성적 판단' }], invalidatedCandidates: [], publishedAt: role === 'student' ? '2026-10-29T01:00:00.000Z' : null };
    window.__amend = { caseId, content, reportId: 'REPORT_123e4567-e89b-12d3-a456-426614174001', role, row: role === 'tutor' ? null : row, caseRevision: 10, calls: [], keys: [], session: { caseId, sessionId: 'FCS_fixture', status: 'completed', revision: 1, startAt: '2026-10-28T01:00:00.000Z', endAt: '2026-10-28T01:30:00.000Z' }, ...extra };
  }, { role, caseId, extra });
  await page.route('**/js/shared/api.js*', route => route.fulfill({ contentType: 'application/javascript', body: `(${installApi.toString()})();` }));
  await page.goto(`/2027-jungsi-consulting/${extra.homeState ? 'home' : role === 'student' ? 'report' : 'final-call'}?caseId=${caseId}`, { waitUntil: 'domcontentloaded' });
}
async function fillDraft(page) {
  await page.getByLabel('정정 사유 (10자 이상)').fill('공식 모집요강의 객관적인 문구 오류를 정정합니다.');
  await page.getByLabel('확인한 오류 근거 (20자 이상)').fill('공식 모집요강 원문을 대조하여 잘못 표기한 문구와 학생에게 안내할 내용을 확인했습니다.');
  await page.getByLabel('근거 자료 주소 (HTTPS, 한 줄에 하나, 최대 3개)').fill('https://example.edu/admissions/2027');
  await page.getByRole('button', { name: '정정 항목 추가', exact: true }).click(); await page.getByLabel('성적 판단 정정 후').fill('객관적 사실과 대조하여 수정한 성적 판단');
}
test('상담사는 객관적 근거·변경 항목을 저장한 다음 검수를 요청한다', async ({ page }, testInfo) => {
  await prepare(page); await expect(page.getByRole('heading', { name: '보고서 오류 정정', exact: true })).toBeVisible(); await fillDraft(page);
  for (const width of [320, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); await page.getByRole('button', { name: '정정 초안 저장', exact: true }).scrollIntoViewIfNeeded(); await expect(page.getByRole('button', { name: '정정 초안 저장', exact: true })).toBeInViewport(); await page.screenshot({ path: testInfo.outputPath(`jungsi-amendment-editor-${testInfo.project.name}-${width}.png`) }); }
  await page.getByRole('button', { name: '정정 초안 저장', exact: true }).click(); await expect(page.getByRole('button', { name: '정정본 검수 요청', exact: true })).toBeEnabled();
  await page.getByLabel('성적 판단 정정 후').fill('저장 전 추가 수정'); await expect(page.getByRole('button', { name: '정정본 검수 요청', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '정정 초안 저장', exact: true }).click(); await page.getByRole('button', { name: '정정본 검수 요청', exact: true }).click(); await expect(page.getByText('정정본을 검수 요청했습니다. 관리자 승인 후 학생에게 공개됩니다.')).toBeVisible();
  expect(await page.evaluate(() => window.__amend.calls.some(x => x.type === 'admin_publish_report_amendment'))).toBe(false);
});
test('응답 유실 재시도는 같은 키를 유지하고 성적 오류는 전체 후보를 판단 보류로 지정한다', async ({ page }) => {
  await prepare(page, 'tutor', { failSave: true }); await fillDraft(page); await page.getByLabel('오류 분류', { exact: true }).selectOption('SCORE_INPUT_ERROR'); await expect(page.getByRole('checkbox', { name: /후보 1/ })).toBeChecked(); await expect(page.getByRole('checkbox', { name: /후보 1/ })).toBeDisabled();
  await page.getByRole('button', { name: '정정 초안 저장', exact: true }).click(); await expect(page.locator('.consulting-amendment-panel [role=status]')).toContainText('서버 응답을 확인하지 못했어요.'); await page.getByRole('button', { name: '정정 초안 저장', exact: true }).click(); await expect(page.getByRole('button', { name: '정정본 검수 요청', exact: true })).toBeVisible();
  const calls = await page.evaluate(() => window.__amend.calls.filter(x => x.type === 'counselor_save_report_amendment')); expect(calls[0].data.idempotencyKey).toBe(calls[1].data.idempotencyKey); expect(calls[0].data.invalidatedCandidates).toEqual([0]);
});
test('관리자는 변경 전후·근거·수치 확인과 승인 사유를 모두 확인한 뒤 공개한다', async ({ page }) => {
  await prepare(page, 'admin'); const publish = page.getByRole('button', { name: '승인하고 정정본 공개', exact: true }); await expect(publish).toBeDisabled(); await page.getByText('정정 1차 · 객관적 문구 오류 · 검수 대기', { exact: true }).click(); await expect(page.locator('section.consulting-amendment-history article')).toContainText('<img src=x onerror=alert(1)> 정정된 성적 판단'); expect(await page.locator('.consulting-amendment-history img').count()).toBe(0);
  for (const label of ['단순 선호 변경이 아닌 객관적 오류이며 근거를 확인했습니다.', '정정 전후 내용과 기존 공개 보고서를 비교했습니다.', '오류 영향 후보의 수치 판단 보류 처리를 확인했습니다.']) await page.getByLabel(label, { exact: true }).check();
  await page.getByLabel('승인·반려 사유 (10자 이상)').fill('공식 원문과 정정 내용을 검토하고 공개합니다.'); await page.evaluate(() => { window.__amend.deferPublish = true; }); page.once('dialog', dialog => dialog.accept()); await publish.click(); await expect(publish).toBeDisabled(); await page.evaluate(() => window.__amendPublishResolve()); await expect(page.getByText('정정 1차 · 객관적 문구 오류 · 공개', { exact: true })).toBeVisible(); expect(await page.evaluate(() => window.__amend.calls.filter(x => x.type === 'admin_publish_report_amendment').length)).toBe(1);
});
test('반려는 사유를 기록하고 공개로 표시하지 않는다', async ({ page }) => {
  await prepare(page, 'admin'); await page.getByLabel('승인·반려 사유 (10자 이상)').fill('추가적인 공식 문서 근거를 확인하여 다시 요청해주세요.'); await page.getByRole('button', { name: '정정본 반려', exact: true }).click(); await expect(page.getByText('정정 1차 · 객관적 문구 오류 · 반려', { exact: true })).toBeVisible(); expect(await page.evaluate(() => window.__amend.calls.some(x => x.type === 'admin_publish_report_amendment'))).toBe(false);
});
test('학생은 최신 정정본·원본·변경 이력을 구분하고 해당 PDF version만 요청한다', async ({ page }, testInfo) => {
  await prepare(page, 'student'); await expect(page.getByRole('heading', { name: '정정 1차 반영본' })).toBeVisible(); await page.getByRole('button', { name: 'PDF 받기', exact: true }).click(); await expect(page.getByRole('status')).toContainText('합성 PDF 요청 확인'); await page.getByRole('button', { name: '최초 원본 보기', exact: true }).click(); await expect(page.getByRole('heading', { name: '최초 원본', exact: true })).toBeVisible(); await page.getByRole('button', { name: 'PDF 받기', exact: true }).click(); const calls = await page.evaluate(() => window.__amend.calls.filter(x => x.reportId)); expect(calls.map(x => x.amendmentVersion)).toEqual([1, 0]); expect(calls.every(x => !x.html)).toBe(true);
  await page.getByRole('button', { name: '최신 정정본 보기', exact: true }).click(); await page.getByText('정정 1차 · 객관적 문구 오류', { exact: true }).click();
  for (const width of [320, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); await page.screenshot({ path: testInfo.outputPath(`jungsi-amendment-${testInfo.project.name}-${width}.png`) }); }
});
test('권한 오류·늦은 조회·로그아웃은 편집과 승인으로 이어지지 않는다', async ({ page }) => {
  await prepare(page, 'tutor', { forbidden: true }); await expect(page.locator('.consulting-amendment-panel [role=alert]')).toContainText('권한과 공개 상태'); await page.evaluate(() => { window.__amend.forbidden = false; window.__amend.deferGet = true; }); await page.getByRole('button', { name: '정정 상태 새로고침', exact: true }).click(); await page.evaluate(() => { window.dispatchEvent(new Event('studycrack:session-ended')); window.__amendResolve(); }); await expect(page.getByRole('button', { name: '정정 초안 저장', exact: true })).toHaveCount(0);
});

test('공개된 6페이지 PDF의 버전만 요청하고 별도 생성 없이 열며 파이널 콜로 이동한다', async ({ page }, testInfo) => {
  await prepare(page, 'student', { publishedPdf: true });
  const heading = page.locator('.consulting-survey-card .consulting-survey-intro h1');
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(node => parseFloat(getComputedStyle(node).fontSize))).toBeLessThanOrEqual(32);
  await expect(page.getByLabel('확인할 보고서')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '나의 정시 지원 보고서' })).toBeVisible(); await expect(page.getByText('6페이지 · 보고서 버전 1 · 본문 2')).toBeVisible();
  await page.getByRole('button', { name: 'PDF 보고서 열기', exact: true }).click(); await expect.poll(() => page.evaluate(() => window.__openedPdf.length)).toBe(1);
  const requests = await page.evaluate(() => window.__amend.calls.filter(x => x.type === 'student_preview_report_pdf'));
  expect(requests).toHaveLength(1); expect(requests[0].data).toEqual({ reportVersion: 1, inline: true }); expect(await page.evaluate(() => window.__amend.calls.some(x => x.reportId))).toBe(false);
  for (const width of [320, 1280]) { await page.setViewportSize({ width, height: 1000 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); await page.screenshot({ path: testInfo.outputPath(`student-published-pdf-${width}.png`) }); }
  await page.getByRole('button', { name: '파이널 콜 일정·완료 확인', exact: true }).click(); await expect(page).toHaveURL(/\/2027-jungsi-consulting\/final-call/);
});
test('PDF 오류와 다른 파일 확인값·외부 주소는 열기를 차단하고 자동 반복하지 않는다', async ({ page }) => {
  await prepare(page, 'student', { publishedPdf: true, failPdf: true });
  await page.getByRole('button', { name: 'PDF 보고서 열기', exact: true }).click(); await expect(page.getByRole('status')).toContainText('서버 응답을 확인하지 못했어요'); expect(await page.evaluate(() => window.__openedPdf.length)).toBe(0);
  await page.evaluate(() => { window.__amend.failPdf = false; window.__amend.badPdfHash = true; }); await page.getByRole('button', { name: 'PDF 보고서 열기', exact: true }).click(); await expect(page.getByRole('status')).toContainText('파일을 확인하지 못했습니다');
  await page.evaluate(() => { window.__amend.badPdfHash = false; window.__amend.badPdfUrl = 'https://example.invalid/other.pdf'; }); await page.getByRole('button', { name: 'PDF 보고서 열기', exact: true }).click();
  expect(await page.evaluate(() => window.__openedPdf.length)).toBe(0); expect(await page.evaluate(() => window.__amend.calls.filter(x => x.type === 'student_preview_report_pdf').length)).toBe(3);
});
test('PDF 주소 조회 중 세션 종료 뒤 도착한 응답은 파일을 열거나 보고서를 복원하지 않는다', async ({ page }) => {
  await prepare(page, 'student', { publishedPdf: true, deferPdf: true }); await page.getByRole('button', { name: 'PDF 보고서 열기', exact: true }).click();
  await expect(page.getByRole('button', { name: '파일 확인 중…', exact: true })).toBeDisabled();
  await page.evaluate(() => { window.__amend.ended = true; window.hasClientSession = () => false; window.dispatchEvent(new Event('studycrack:session-ended')); window.__resolvePublishedPdf(); });
  await expect(page.getByRole('heading', { name: '나의 정시 지원 보고서' })).toHaveCount(0); expect(await page.evaluate(() => window.__openedPdf.length)).toBe(0); expect(await page.evaluate(() => window.__pdfClosed)).toBe(true);
});

test('학생은 정정 사유·변경 항목과 원본을 구분하고 선택한 공개 버전의 PDF만 연다', async ({ page }, testInfo) => {
  await prepare(page, 'student', { publishedPdf: true, corrected: true });
  await expect(page.getByRole('heading', { name: '정정 사유와 변경 항목' })).toBeVisible(); await expect(page.getByText('이전 1판 PDF는 보존됩니다.')).toBeVisible(); await expect(page.locator('.consulting-report-published-correction img')).toHaveCount(0);
  await page.getByRole('button', { name: 'PDF 보고서 열기', exact: true }).click(); await page.getByLabel('확인할 보고서').selectOption('1'); await expect(page.getByText('이전 보고서를 보고 있습니다.', { exact: false })).toBeVisible(); await page.getByRole('button', { name: 'PDF 보고서 열기', exact: true }).click();
  const calls = await page.evaluate(() => window.__amend.calls.filter(c => c.type === 'student_preview_report_pdf')); expect(calls.map(c => c.data.reportVersion)).toEqual([2,1]); expect(await page.evaluate(() => window.__openedPdf[0] !== window.__openedPdf[1])).toBe(true);
  await page.getByRole('button', { name: '최신 보고서 보기', exact: true }).click(); await expect(page.getByLabel('확인할 보고서')).toHaveValue('2');
  for (const width of [320,1280]) { await page.setViewportSize({ width, height: 1000 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); await page.screenshot({ path: testInfo.outputPath(`report-correction-student-${width}.png`) }); }
});
test('이전 공개본 이력은 명시적으로 더 읽으며 학생이 선택한 버전을 유지한다', async ({ page }) => {
  await prepare(page, 'student', { publishedPdf: true, corrected: true, historyCursor: 2 });
  await expect(page.getByLabel('확인할 보고서').locator('option')).toHaveCount(1); await page.getByRole('button', { name: '이전 보고서 더 보기', exact: true }).click(); await expect(page.getByLabel('확인할 보고서').locator('option')).toHaveCount(2); await expect(page.getByLabel('확인할 보고서')).toHaveValue('2');
  expect(await page.evaluate(() => window.__amend.calls.find(c => c.type === 'student_list_v2_report_pdf_versions').data)).toEqual({ cursor: 2 });
});

for (const [reportType, heading] of [['vocational', '전문대 지원 전략'], ['mixed', '4년제와 전문대 병행 지원 전략']]) {
  test(heading + '의 공개 안내와 이전 일반 보고서를 버전별로 보여준다', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await prepare(page, 'student', { publishedPdf: true, corrected: true, reportType });
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    if (reportType === 'vocational') await expect(page.getByText(/가·나·다군|예상 컷|합격률/)).toHaveCount(0);
    else await expect(page.getByText(/4년제 예상 컷과 합격률/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByLabel('확인할 보고서').selectOption('1');
    await expect(page.getByRole('heading', { name: '성적과 상담을 반영한 지원 전략' })).toBeVisible();
    await page.getByRole('button', { name: '최신 보고서 보기', exact: true }).click();
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  });
}

test('외부 PDF 학생 공개본은 실제 쪽수를 표시하고 원본을 연다', async ({page},testInfo)=>{
  await prepare(page,'student',{publishedPdf:true,externalPdf:true});
  await expect(page.getByText('8페이지 · 보고서 버전 1 · 본문 2')).toBeVisible();
  await page.getByRole('button',{name:'PDF 보고서 열기',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.__openedPdf.length)).toBe(1);
  await expect(page.getByRole('button',{name:'PDF 다운로드'})).toBeEnabled();
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:900});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath('student-external-'+width+'.png')});
  }
});

for (const homeState of ['FINAL_CALL_SCHEDULING','FINAL_CALL_BOOKED']) test('파이널 콜 단계 학생 홈에서 공개 PDF 열기 '+homeState,async({page},testInfo)=>{
  await prepare(page,'student',{homeState,publishedPdf:true,externalPdf:homeState==='FINAL_CALL_BOOKED'});
  const report=page.getByRole('button',{name:'공개 보고서 보기',exact:true});
  for (const width of [1280,320,390]) {
    await page.setViewportSize({width,height:844});
    await expect(report).toBeInViewport();
    await expect(page.getByRole('button',{name:homeState==='FINAL_CALL_BOOKED'?'통화 일정 확인하기':'파이널 콜 시간 선택하기'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await page.screenshot({path:testInfo.outputPath('student-home-'+width+'.png'),scale:'css'});
  }
  await report.click();
  await expect(page).toHaveURL(/2027-jungsi-consulting\/report$/);
  await page.getByRole('button',{name:'PDF 보고서 열기',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.__openedPdf.length)).toBe(1);
  expect(await page.evaluate(()=>window.__amend.calls.some(c=>c.type==='student_submit_v2_final_call_availability'))).toBe(false);
});
test('파이널 콜 보류 중에는 학생 홈에서 공개 PDF나 일정을 요청하지 않는다',async({page})=>{
  await prepare(page,'student',{homeState:'FINAL_CALL_SCHEDULING',held:true});
  await expect(page.locator('#nextTitle')).toContainText('일시 보류');
  await expect(page.locator('.consulting-v2-next button')).toHaveCount(0);
  expect(await page.evaluate(()=>window.__amend.calls.some(c=>c.type==='student_get_v2_report'))).toBe(false);
});
