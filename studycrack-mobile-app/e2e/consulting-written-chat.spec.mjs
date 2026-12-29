import { expect, test } from '@playwright/test';
import { calculatorAccessFixture, calculatorRawPreviewFixture, calculatorScoreFixture } from './support/calculator-fixture.mjs';

const caseId = 'CASE_123e4567-e89b-42d3-a456-426614174000';
const fileId = 'FILE_123e4567-e89b-42d3-a456-426614174002';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD9sAAAAASUVORK5CYII=', 'base64');
const surveyScores = { examYear: 2026, examType: 'csat', records: [
  { area: 'korean', subject: '국어', selection: '언어와매체', commonRawScore: 60, electiveRawScore: 14 },
  { area: 'math', subject: '수학', selection: '미적분', commonRawScore: 60, electiveRawScore: 14 },
  { area: 'inquiry', subject: '사회·문화', rawScore: 44 }, { area: 'inquiry', subject: '생활과 윤리', rawScore: 44 },
  { area: 'english', subject: '영어', grade: 2 }, { area: 'korean_history', subject: '한국사', grade: 1 }
] };
function fixture() { return { messages: [], calls: [], files: {}, sequence: 0, phase: 'open', failSend: false, denied: false, sentRead: {}, photoState: 'ready' }; }
function session(s, role, selectedCase = caseId) {
  return { caseId: selectedCase, sessionId: 'SESSION_123e4567-e89b-42d3-a456-426614174001', counselorId: 'operator', status: s.phase === 'completed' ? 'completed' : 'open',
    serverTime: new Date().toISOString(), startAt: new Date(Date.now() - 3600000).toISOString(), endAt: new Date(Date.now() - 60000).toISOString(),
    entryAllowed: s.phase !== 'before', canCompose: ['preparing', 'open'].includes(s.phase) && role !== 'observer', writable: (s.phase === 'open' || s.phase === 'preparing' && role === 'student') && role !== 'observer', serviceHold: s.phase === 'held', readOnly: ['completed', 'held'].includes(s.phase) || role === 'observer', observer: role === 'observer', canManage: role === 'manager',
    otherReadThroughId: s.sentRead[role === 'student' ? 'manager' : 'student'] || null, ...s.sessionTimes };
}
async function install(page, role, s) {
  const cssResponse = await page.request.get('/studycrack-mobile-app/dist/studycrack-mobile.css');
  expect(cssResponse.ok()).toBe(true);
  const rules = (await cssResponse.text()).match(/@font-face\s*\{[^}]*\}/g) || [];
  expect(rules.length).toBeGreaterThan(0);
  const fonts = rules.join('\n').replace(/url\((["']?)(\/[^)]+?)\1\)/g, (_, quote, asset) => `url("${new URL(asset, cssResponse.url())}")`);
  await page.route('https://cdn.jsdelivr.net/gh/fonts-archive/Paperlogy/subsets/Paperlogy-dynamic-subset.css', route => route.fulfill({ contentType: 'text/css', body: fonts }));
  await page.route('**/js/shared/api.js*', route => route.fulfill({ contentType: 'application/javascript', body: `
    localStorage.setItem('userRole', '${role === 'student' ? 'student' : 'admin'}');localStorage.setItem('userId','${role === 'student' ? 'student' : 'operator'}');
    window.hasClientSession=()=>true;window.apiFetch=(_url,options)=>fetch('/__written-fixture',options);
  ` }));
  await page.route('**/__written-fixture', async route => {
    const request = route.request().postDataJSON(), { type, data = {} } = request; s.calls.push({ role, type, data });
    if (type.startsWith('get_calculator_') && s.calculator) return route.fulfill({ json: s.calculator(type, data) });
    let result = {}, status = 200;
    if (s.candidates && type.endsWith('_preparation_board')) {
      const response = await s.candidates(type,data);
      return route.fulfill({json:response.http?{success:false,code:'REQUEST_FAILED'}:{success:true,data:response},status:response.http || 200}).catch(()=>{});
    }
    if (s.denied && type.endsWith('list_written_messages')) return route.fulfill({ status: 403, json: { success: false, code: 'FORBIDDEN' } });
    if (type === 'student_get_report_reference_id') result = { caseId, loginId:s.referenceId || null, version:s.referenceVersion || null, reentryRequested:!!s.reentry };
    else if (type === 'student_change_report_reference_id') {
      if (data.caseId !== caseId || data.version !== (s.referenceVersion || null) || s.changedId) return route.fulfill({ status:409, json:{success:false,code:'REFERENCE_ID_CHANGED'} });
      s.referenceId = data.action === 'remove' ? null : data.loginId;
      s.referenceVersion = s.referenceId ? 'version-' + s.calls.length : null;
      result = { caseId, version:s.referenceVersion };
    }
    else if (type === 'admin_manage_written_handoff') result = s.onExtension(data);
    else if (type === 'counselor_list_written_sessions') result = { sessions: [session(s, role), ...(s.secondCase ? [session(s, role, s.secondCase)] : [])] };
    else if (type.endsWith('get_written_session')) result = { session: session(s, role, data.caseId || caseId), note: { body: '학생에게 보이지 않는 메모', revision: 0 },
      ...(role === 'student' && s.starterQuestions ? { starterQuestions: s.starterQuestions } : {}) };
    else if (type.endsWith('list_written_messages')) { if (s.holdCase && s.holdCase === data.caseId) await new Promise(resolve => { s.releaseReply = resolve; }); const messages = s.messages.filter(item => (!item.caseId || item.caseId === (data.caseId || caseId)) && (!data.afterMessageId || item.messageId > data.afterMessageId)); result = { messages, nextCursor: messages.at(-1)?.messageId || data.afterMessageId || null, hasMore: false, session: session(s, role, data.caseId || caseId) }; }
    else if (type.endsWith('send_written_message')) {
      let message = s.messages.find(item => item.clientMessageId === data.clientMessageId);
      if (!message) { message = { messageId: '01K' + String(++s.sequence).padStart(23, '0'), sessionId: session(s, role).sessionId, senderRole: role === 'student' ? 'student' : 'counselor', body: data.body, createdAt: new Date().toISOString(), clientMessageId: data.clientMessageId, ...(data.attachmentIds?.length ? { attachments: data.attachmentIds.map(id => s.files[id]) } : {}) }; s.messages.push(message); }
      if (s.deferSend) await new Promise(resolve => { s.releaseSend = resolve; });
      if (s.failSend) { s.failSend = false; status = 500; } result = { message };
    } else if (type.endsWith('mark_written_read')) { s.sentRead[role] = data.throughMessageId; result = { marked: true }; }
    else if (type === 'counselor_get_written_preparation') {
      if (s.deferPreparation) await new Promise(resolve => { s.releasePreparation = resolve; });
      if (s.failPreparation) { s.failPreparation = false; status = 503; }
      result = { preparation: s.preparation ?? { scores: { records: [{ subject: '영어', grade: 2 }] }, conditions: { repeatStudyAllowed: true }, qualitative: { consultationQuestions: ['가군 지원 조합을 비교해주세요.'] } } };
      if (data.includeComparison && s.compare) result.comparison=s.compare(data);
    }
    else if (type === 'counselor_save_session_note') result = { revision: 1 };
    else if (type === 'counselor_complete_written_session') { s.phase = 'completed'; result = { transcriptHash: 'sha256:synthetic' }; }
    else if (type === 'consulting_create_written_photo_upload') {
      s.files[fileId] = { fileId, displayName: data.fileName, contentType: 'image/jpeg', status: 'upload_pending', width: 1, height: 1, size: png.length };
      result = { ...s.files[fileId], uploadUrl: 'https://study-crack-uploads.s3.ap-northeast-2.amazonaws.com/', fields: { key: `consulting/${caseId}/written/${session(s, role).sessionId}/${fileId}.jpg` } };
    } else if (type === 'consulting_complete_written_photo_upload' || type === 'consulting_get_written_photo') { s.files[fileId].status = s.photoState; result = s.files[fileId]; }
    else if (type === 'consulting_get_written_photo_url') result = { fileId, url: `https://study-crack-uploads.s3.ap-northeast-2.amazonaws.com/consulting/${caseId}/written/${session(s, role).sessionId}/${fileId}.prepared.jpg?signature=synthetic` };
    else if (type === 'consulting_delete_written_photo') result = { fileId, status: 'deleting' };
    else throw new Error('Unexpected fixture request: ' + type);
    await route.fulfill({ status, json: status === 200 ? { success: true, data: result } : { success: false, code: 'INTERNAL_SERVER_ERROR' } }).catch(() => {});
  });
  await page.route('https://study-crack-uploads.s3.ap-northeast-2.amazonaws.com/**', route => route.request().method() === 'POST' ? route.fulfill({ status: 204 }) : route.fulfill({ contentType: 'image/png', body: png }));
}
async function enter(page, role, state) { await install(page, role, state); await page.goto(`/2027-jungsi-consulting/written-session${role === 'student' ? '' : '?caseId=' + caseId}`); await expect(page.getByRole('heading', { name: '서면상담', exact: true })).toBeVisible(); }
async function send(page, body) { await page.getByLabel('상담 메시지', { exact: true }).fill(body); await page.getByRole('button', { name: '전송', exact: true }).click(); }
async function fits(page) { expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true); }

for (const [role, archived, rightLabel] of [
  ['student', false, '학생'], ['manager', false, '상담사'], ['observer', false, '상담사'], ['student', true, '학생']
]) test(`서면상담 말풍선은 ${role}${archived ? ' 보관 기록' : ''} 화면에서 ${rightLabel} 쪽이 오른쪽이고 양쪽 색이 다르다`, async ({ page }, testInfo) => {
  const s = fixture();
  if (archived) {
    s.phase = 'completed';
    s.sessionTimes = { observer: true };
  }
  for (const [senderRole, body] of [['student', '지원 순서를 확인하고 싶어요.'], ['counselor', '네, 함께 살펴볼게요.']]) {
    s.messages.push({ messageId: '01K' + String(++s.sequence).padStart(23, '0'), sessionId: session(s, role).sessionId,
      senderRole, body, createdAt: new Date().toISOString() });
  }
  await enter(page, role, s);
  const log = page.getByRole('log', { name: '상담 대화' });
  const bubbles = log.getByRole('article');
  await expect(bubbles).toHaveCount(2);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(log).toBeVisible();
    // WebKit can report intermediate flex positions while switching from the mobile layout.
    await page.waitForFunction(expected => window.innerWidth === expected, width);
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const rows = await bubbles.evaluateAll(nodes => nodes.map(node => {
      const rect = node.getBoundingClientRect();
      return { label: node.querySelector('strong').textContent, left: rect.left, right: rect.right, color: getComputedStyle(node).backgroundColor };
    }));
    const [student, counselor] = rows;
    expect(rows.map(row => row.label)).toEqual(['학생', '상담사']);
    const [left, right] = rightLabel === '학생' ? [counselor, student] : [student, counselor];
    expect(right.left).toBeGreaterThan(left.left);
    expect(right.right).toBeGreaterThan(left.right);
    expect(right.color).not.toBe(left.color);
    if (role === 'observer' || archived) {
      await expect(page.getByLabel('상담 메시지', { exact: true })).toBeDisabled();
      expect(s.calls.some(call => call.type.endsWith('mark_written_read'))).toBe(false);
    }
    await fits(page);
    if (role === 'observer') await log.screenshot({ path: testInfo.outputPath(`written-review-${width}.png`) });
  }
});

test('첫 질문은 조사서와 네 가지 예시를 제공하고 편집한 문장만 한 번 전송한다', async ({ page }, testInfo) => {
  const s = fixture(), saved = '인천대 일본지역문화학과는 어떨까요?';
  s.starterQuestions = [saved];
  s.messages.push({ messageId: '01K' + String(++s.sequence).padStart(23, '0'), sessionId: session(s, 'student').sessionId,
    senderRole: 'counselor', body: '오늘 함께 볼 후보가 있나요?', createdAt: new Date().toISOString() });
  await page.setViewportSize({ width: 320, height: 740 });
  await enter(page, 'student', s);
  const start = page.getByRole('region', { name: '첫 질문 선택' }), input = page.getByLabel('상담 메시지', { exact: true });
  await expect(start.getByRole('button')).toHaveCount(4);
  await expect(start).toContainText('다시 쓰지 않으셔도');
  await expect(start.getByText('안녕하세요. 스터디크랙 정시 상담입니다.')).toBeInViewport({ ratio: 0.98 });
  await expect(page.getByRole('log').getByRole('article')).toHaveCount(1);
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('written-first-question-320.png'), fullPage: true });
  await start.getByText('조사서에 적은 질문부터').click();
  await start.getByRole('button', { name: saved }).click();
  await expect(input).toHaveValue(saved);
  await expect(start).toHaveCount(0);
  const examples = page.getByRole('button', { name: '질문 예시', exact: true });
  const dialog = page.getByRole('dialog', { name: '질문 예시' });
  await examples.click();
  await dialog.getByText('조사서에 적은 질문부터').click();
  await dialog.getByRole('button', { name: saved }).click();
  await expect(dialog).toContainText('이미 있는 질문');
  const why = dialog.getByRole('button', { name: '제 점수와 합격 가능성은 어떻게 나왔나요?' });
  await why.click();
  await dialog.getByRole('button', { name: '취소' }).click();
  await dialog.getByRole('button', { name: '질문 예시 닫기' }).click();
  await expect(input).toHaveValue(saved);
  await input.fill('가'.repeat(1998)); await examples.click(); await why.click();
  await expect(dialog).toContainText('2,000자'); await expect(input).toHaveValue('가'.repeat(1998));
  await dialog.getByRole('button', { name: '질문 예시 닫기' }).click();
  await input.fill(saved); await examples.click(); await why.click();
  await dialog.getByRole('button', { name: '작성한 글에 이어 넣기' }).click();
  await expect(dialog).not.toBeVisible();
  await expect(input).toHaveValue(saved + '\n이 전형에서 제 점수와 예상 컷이 어떻게 연결되는지, 왜 이 단계인지 설명해 주세요.');
  expect(s.calls.filter(call => /send_written_message|create_written_reply/.test(call.type))).toEqual([]);
  const edited = saved + ' 왜 소신인가요?';
  await input.fill(edited); await page.getByRole('button', { name: '전송', exact: true }).click();
  await expect(start).toHaveCount(0);
  await examples.click();
  await expect(page.getByRole('button', { name: '가·나·다군을 어떻게 짤까요?' })).toBeVisible();
  await expect(page.getByText('조사서에 적은 질문부터')).toHaveCount(0);
  await page.reload();
  await expect(examples).toBeVisible();
  await expect(start).toHaveCount(0);
  expect(s.messages.filter(row => row.senderRole === 'student').map(row => row.body)).toEqual([edited]);
});

for (const width of [320, 1200]) test(`학생 직접 입력과 전송 후 질문 예시는 입력창에서만 다시 연다 (${width}px)`, async ({ page }, testInfo) => {
  const s = fixture(), text = '희망한 대학에서 다른 전공도 알아볼 수 있을까요?';
  await page.setViewportSize({ width, height: 800 });
  await enter(page, 'student', s);
  const log = page.getByRole('log'), input = page.getByLabel('상담 메시지', { exact: true });
  const welcome = log.getByRole('region', { name: '첫 질문 선택' });
  const button = page.locator('.consulting-written-chat footer').getByRole('button', { name: '질문 예시', exact: true });
  const dialog = page.getByRole('dialog', { name: '질문 예시' });
  await expect(welcome).toBeVisible();
  await input.fill(text);
  await expect(welcome).toHaveCount(0);
  await expect(log).not.toContainText('질문 예시');
  await expect(button).toBeInViewport({ ratio: 1 });
  await button.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '가·나·다군을 어떻게 짤까요?' }).click();
  await expect(dialog.getByRole('button', { name: '작성한 글에 이어 넣기' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(input).toHaveValue(text);
  expect(s.messages).toHaveLength(0);
  await input.press('Enter');
  await expect(log).toContainText(text);
  await expect(button).toBeVisible();
  await expect(log).not.toContainText('질문 예시');
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('written-after-direct-send.png') });
  await page.reload();
  await expect(log).toContainText(text);
  await expect(welcome).toHaveCount(0);
  await expect(log).not.toContainText('질문 예시');
  await button.click();
  await expect(dialog.getByRole('button', { name: '작성한 글에 이어 넣기' })).toHaveCount(0);
  await dialog.getByRole('button', { name: '가·나·다군을 어떻게 짤까요?' }).click();
  await expect(input).toHaveValue(/한 군에 도전/);
  expect(s.messages.map(row => row.body)).toEqual([text]);
});

test('학생 상담 시간과 입장 대기 시각을 한국시간 24시간제로 통일한다', async ({ page }, testInfo) => {
  const s = fixture(); s.phase = 'before';
  s.sessionTimes = { startAt: '2026-11-17T08:00:00.000Z', endAt: '2026-11-17T08:30:00.000Z', entryAt: '2026-11-17T07:50:00.000Z' };
  await page.setViewportSize({ width: 320, height: 900 }); await enter(page, 'student', s);
  await expect(page.locator('.consulting-written-meta p')).toHaveText('11월 17일 17:00 ~ 17:30 · 한국시간');
  await expect(page.getByText('11월 17일 16:50부터 입장할 수 있어요.')).toBeVisible();
  await expect(page.locator('.consulting-written-meta')).not.toContainText(/오전|오후/);
  await fits(page); await page.screenshot({ path: testInfo.outputPath('written-waiting-24-hour-320.png'), fullPage: true });
});

test('학생과 담당자 대화·실제 읽음·비공개 메모·완료가 연결되고 모바일 탭이 분리된다', async ({ page, browser }, testInfo) => {
  const s = fixture(), managerContext = await browser.newContext({ viewport: page.viewportSize() }), manager = await managerContext.newPage();
  await enter(page, 'student', s); await enter(manager, 'manager', s);
  await expect(manager.getByRole('region', { name: '첫 질문 선택' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '답변 추천', exact: true })).toHaveCount(0);
  await expect(page.getByRole('region', { name: '답변 추천', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '대학 비교', exact: true })).toHaveCount(0);
  await expect(page.locator('.consulting-written-comparison')).toHaveCount(0);
  // 진학사 계정 자동 검증 임시 중지
  // await expect(page.getByRole('button',{name:'진학사 계정 등록·수정'})).toHaveCount(0);
  await page.bringToFront(); await send(page, '<script>실행되지 않는 질문</script>'); await manager.bringToFront();
  await expect(manager.getByRole('log')).toContainText('실행되지 않는 질문', { timeout: 12000 });
  await send(manager, '가·나·다군 조합을 같이 살펴볼게요.'); await page.bringToFront();
  await expect(page.getByRole('log')).toContainText('가·나·다군 조합', { timeout: 12000 });
  await expect(page.getByRole('log')).toContainText('읽음', { timeout: 12000 });
  await expect(page.getByText('학생에게 보이지 않는 메모')).toHaveCount(0);
  await manager.bringToFront(); await manager.getByRole('button', { name: '자료', exact: true }).click();
  await expect(manager.getByRole('heading', { name: '상담 자료' })).toBeVisible();
  await expect(manager.getByText('가군 지원 조합을 비교해주세요.')).toBeVisible();
  await manager.getByRole('button', { name: '메모', exact: true }).click();
  await expect(manager.getByLabel('내부 메모')).toHaveValue('학생에게 보이지 않는 메모');
  for (const label of ['추가 질문에 답변함', '성적·지원 조건을 확인함', '보고서 반영 사항을 정리함']) await manager.getByLabel(label).check();
  await manager.getByRole('button', { name: '상담 완료 및 기록 고정' }).click();
  await expect(manager.getByRole('link', { name: '보고서 반영 내용 정리하기 →' })).toBeVisible();
  await page.bringToFront(); await expect(page.getByText('상담을 마쳤어요', { exact: true })).toBeVisible({ timeout: 12000 });
  await expect(page.getByLabel('상담 메시지', { exact: true })).toBeDisabled();
  await fits(page); await fits(manager); await manager.screenshot({ path: testInfo.outputPath('written-manager-completed.png'), fullPage: true }); await managerContext.close();
});

test('입장 대기가 새로고침 없이 열리고 중복 전송 응답 손실도 같은 요청으로 복구된다', async ({ page }) => {
  const s = fixture(); s.phase = 'before'; await enter(page, 'student', s);
  await expect(page.getByText('상담을 준비하고 있어요')).toBeVisible(); s.phase = 'open';
  await expect(page.getByLabel('상담 메시지', { exact: true })).toBeEnabled({ timeout: 12000 });
  s.failSend = true; await send(page, '응답 유실 실험');
  await expect(page.getByRole('button', { name: '다시 보내기', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '다시 보내기', exact: true }).click();
  await expect(page.getByRole('button', { name: '다시 보내기', exact: true })).toHaveCount(0);
  expect(s.messages.filter(item => item.body === '응답 유실 실험')).toHaveLength(1);
  const attempts = s.calls.filter(item => item.type === 'student_send_written_message'); expect(attempts).toHaveLength(2); expect(attempts[0].data).toEqual(attempts[1].data);
});

test('사진은 자동 검사 후 파일명이 표시되고 사진만 전송·확대할 수 있다', async ({ page }, testInfo) => {
  const s = fixture(); await page.setViewportSize({ width: 320, height: 650 }); await enter(page, 'student', s);
  await page.getByLabel('상담 사진 선택').setInputFiles({ name: '확인할 성적 사진.jpeg', mimeType: 'image/jpeg', buffer: png });
  await expect(page.locator('.consulting-chat-uploads')).toContainText('확인할 성적 사진.jpeg');
  await expect(page.locator('.consulting-chat-uploads')).toContainText('전송 가능');
  await page.getByRole('button', { name: '전송', exact: true }).click();
  const photo = page.getByRole('button', { name: '확인할 성적 사진.jpeg 크게 보기' }); await expect(photo).toBeVisible(); await photo.click();
  await expect(page.getByRole('dialog')).toBeVisible(); await page.getByRole('button', { name: '사진 닫기' }).click();
  expect(s.messages[0].body).toBe(''); expect(s.messages[0].attachments[0].fileId).toBe(fileId);
  await fits(page); await page.screenshot({ path: testInfo.outputPath('written-student-photo-320.png'), fullPage: true });
});

test('검사 대기·거절 사진은 전송을 막고 취소 후 글만 보낼 수 있다', async ({ page }) => {
  const s = fixture(); s.photoState = 'quarantined'; await enter(page, 'student', s);
  await page.getByLabel('상담 사진 선택').setInputFiles({ name: '사진.jpg', mimeType: 'image/jpeg', buffer: png });
  await expect(page.locator('.consulting-chat-uploads')).toContainText('보안 확인 중');
  await page.getByLabel('상담 메시지', { exact: true }).fill('글은 작성 가능'); await expect(page.getByRole('button', { name: '전송', exact: true })).toBeDisabled();
  await page.getByLabel('상담 메시지', { exact: true }).press('Enter');
  expect(s.calls.filter(call => call.type === 'student_send_written_message')).toHaveLength(0);
  s.photoState = 'rejected'; await expect(page.locator('.consulting-chat-uploads')).toContainText('안전하게 열 수 없는 사진', { timeout: 8000 });
  await page.getByRole('button', { name: '첨부 취소' }).click(); await page.getByRole('button', { name: '전송', exact: true }).click();
  await expect(page.getByRole('log')).toContainText('글은 작성 가능'); expect(s.calls.some(call => call.type === 'consulting_delete_written_photo')).toBe(true);
});

test('다른 운영진은 읽기 전용이고 영구 권한 오류는 반복 호출하지 않는다', async ({ page }) => {
  const s = fixture(); await enter(page, 'observer', s);
  await expect(page.getByText('운영진 검수 · 읽기 전용')).toBeVisible(); await expect(page.getByLabel('상담 메시지', { exact: true })).toBeDisabled();
  await expect(page.locator('.consulting-written-calculator')).toHaveCount(0);
  s.denied = true; await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await expect(page.getByText('접근 권한 확인 필요', { exact: true })).toBeVisible({ timeout: 12000 });
  const count = s.calls.filter(call => call.type === 'counselor_list_written_messages').length;
  await page.waitForTimeout(5500); expect(s.calls.filter(call => call.type === 'counselor_list_written_messages')).toHaveLength(count);
  expect(s.calls.some(call => call.type === 'counselor_mark_written_read')).toBe(false);
});

test('상담 계산기는 저장 성적으로 즉시 추천하고 대학 검색과 환산 결과를 함께 제공한다', async ({ page }) => {
  const s = fixture(), catalogDigest = 'sha256:' + 'c'.repeat(64);
  s.preparation = { scores: surveyScores };
  const universityKey = 'UNIV_' + 'a'.repeat(32);
  const target = (id, name, major) => ({ university: name, major, admissionUnitId: 'UNIT_' + id.padStart(12, '0'),
    selection: { key: 'PICK_' + id.padStart(32, '0'), recordId: 'U_' + id.padStart(16, '0'), trackId: 'TRACK_TEST_' + id, admissionGroup: 'da',
      universityName: name, campusName: '서울', unitName: major, trackName: '수능(일반학생전형)', catalogDigest } });
  const economics = target('1', '서울여자대학교', '경제학과'), recommended = target('2', '예시대학교', '경영학과');
  const units = [economics, ...Array.from({ length: 18 }, (_, index) => target(String(index + 3), economics.university, `모집단위 ${index + 1}`))];
  s.calculator = (type, data) => {
    if (type === 'get_calculator_access') return calculatorAccessFixture({ source: 'manager' });
    if (type === 'get_calculator_score_conversion') return calculatorScoreFixture(data.records);
    if (type === 'get_calculator_catalog') {
      const { view, admissionGroup, query } = data, index = view === 'university_index';
      expect(['university_index', 'units']).toContain(view);
      const items = index ? [{ universityKey, name: economics.university, campuses: ['서울'], unitCount: units.length, aliases: ['서울여대'] }] : units;
      return { success: true, contractVersion: index ? 'calculator-university-index-v1' : 'calculator-catalog-v1',
        admissionYear: 2027, catalogDigest, admissionGroup, query, total: items.length, nextCursor: null, ...(index ? {} : { universityKey }), items };
    }
    if (type === 'get_calculator_recommendations') {
      expect(data.preferences.strategy).toBe('safe');
      return { success: true, contractVersion: 'calculator-recommendations-v1', admissionYear: 2027,
        admissionGroup: data.admissionGroup, strategy: data.preferences.strategy, scoreBasis: 'estimated', repeatedUniversities: 0,
        items: [{ target: recommended, universityKey: 'UNIV_' + 'b'.repeat(32), tier: 0, riskBand: 'stable', convertedScore: 723,
          cutoffs: { pass: 705, registered70: 715 } }] };
    }
    expect(type).toBe('get_calculator_conversion');
    expect(data.applicantGender).toBe('female');
    expect(data.scores.exam.kor).toEqual({ opt: '언어와매체', common: 60, elective: 14, raw: 74 });
    const result = calculatorRawPreviewFixture(data.scores, data.targets);
    result.release = { dataReleaseId: 'ADMISSION_RELEASE_2027_TEST', contentDigest: catalogDigest, formulaVersion: 'formula-1.0.0', eligibilityRuleVersion: 'eligibility-1.0.0' };
    result.results.forEach((row, index) => {
      const selected = data.targets[index];
      row.selectionKey = selected.selection.key;
      row.reasonCodes = ['RAW_SCOREBOARD_NOT_RELEASED'];
      Object.assign(row.referenceComparison, { recordId: selected.selection.recordId,
        candidateAdmissionIdentity: { admissionUnitId: selected.admissionUnitId }, riskBand: 'stable' });
      row.previewCutoff = { status: 'available', dataReleaseId: result.release.dataReleaseId, admissionUnitId: selected.admissionUnitId,
        convertedScore: 720.36, cutoffs: { pass: 700, registered70: 715 }, riskBand: 'stable', publicationId: 'CUT_RELEASE_TEST',
        publicationDigest: catalogDigest, referenceDigest: catalogDigest, sourceYear: 2026, targetYear: 2027 };
    });
    return result;
  };
  await enter(page, 'manager', s);
  expect(s.calls.some(call => call.type === 'get_calculator_access')).toBe(false);
  await page.getByRole('button', { name: '자료', exact: true }).click();
  const panel = page.locator('.consulting-written-calculator');
  await panel.getByText('합격 계산기', { exact: true }).click();
  await expect(panel.getByText('기초조사서 가채점', { exact: true })).toBeVisible();
  await expect(panel.getByLabel('성적 입력 기준')).toHaveCount(0);
  await panel.getByRole('button', { name: '성적 수정' }).click();
  await expect(panel.getByLabel(/원점수/)).toHaveCount(0);
  await expect(panel.getByLabel('국어 표준점수')).toHaveValue('');
  await panel.getByLabel('국어 표준점수').fill('130');
  await expect(panel.getByLabel('국어 백분위')).toHaveValue('96');
  await expect(panel.getByLabel('국어 등급')).toHaveValue('1');
  await panel.getByRole('button', { name: '성적 수정 취소' }).click();
  expect(s.calls.filter(call => call.type === 'counselor_get_written_preparation')).toHaveLength(1);
  await panel.getByRole('tab', { name: '다군' }).click();
  const group = panel.getByRole('tabpanel', { name: '다군' });
  await group.getByRole('button', { name: '학과 추천', exact: true }).click();
  await expect(group.getByRole('button', { name: '예시대학교 경영학과 이 후보 담기' })).toBeVisible();
  expect(s.calls.find(call => call.type === 'get_calculator_recommendations').data.applicantGender).toBeUndefined();
  const preferences = panel.locator('.consulting-calculator-preferences');
  await preferences.locator('summary').click();
  await expect(preferences.getByRole('combobox', { name: '지원 성향' })).toHaveValue('safe');
  await preferences.getByRole('combobox', { name: '학생 성별', exact: true }).selectOption('female');
  await preferences.locator('summary').click();
  const search = group.getByRole('searchbox', { name: '대학명 검색' });
  await search.fill('찾을 수 없는 대학');
  await expect(group.getByRole('list', { name: '대학 검색 결과' })).toHaveCount(0);
  await search.fill('서울여대');
  await group.getByRole('button', { name: /서울여자대학교/ }).click();
  expect(s.calls.filter(call => call.type === 'get_calculator_catalog' && call.data.admissionGroup === 'da' && call.data.view === 'university_index')).toHaveLength(1);
  expect(s.calls.some(call => call.type === 'get_calculator_catalog' && call.data.query)).toBe(false);

  const results = group.getByRole('list', { name: '학과 검색 결과' });
  await expect(results.getByRole('listitem')).toHaveCount(19);
  for (const width of [390, 1200]) {
    await page.setViewportSize({ width, height: 844 });
    const layout = await results.evaluate(list => {
      const name = list.firstElementChild.querySelector('div').getBoundingClientRect();
      const button = list.firstElementChild.querySelector('button').getBoundingClientRect();
      list.scrollTop = list.scrollHeight;
      return { aligned: button.left >= name.right && button.top < name.bottom && name.top < button.bottom,
        scrolls: list.scrollTop > 0 && list.scrollHeight > list.clientHeight };
    });
    expect(layout).toEqual({ aligned: true, scrolls: true });
    await fits(page);
  }
  await group.getByRole('button', { name: /서울여자대학교 경제학과.*후보에 추가/ }).click();
  const comparison = group.getByRole('region', { name: '자료 기준별 참고 비교' });
  for (const score of ['720.36점', '700.00점', '715.00점', '+20.36점', '+5.36점']) {
    await expect(comparison).toContainText(score);
  }
  await expect(group.locator('.jcalc-score-position, .jcalc-risk-scale')).toHaveCount(0);
  await group.getByRole('button', { name: '학과 추천', exact: true }).click();
  await group.getByRole('button', { name: '예시대학교 경영학과 이 후보 담기' }).click();
  await expect(panel.getByText('담은 후보 2개')).toBeVisible();
  expect(s.calls.some(call => call.type.startsWith('student_save_calculator'))).toBe(false);
  await fits(page);
});

test('상담 계산기는 강원 상경 조건을 보내고 조건을 벗어난 추천을 숨긴다', async ({ page }) => {
  const s = fixture(), catalogDigest = 'sha256:' + 'd'.repeat(64);
  s.preparation = { scores: surveyScores };
  const item = (id, name, campusName, major, tier, riskBand) => ({
    target: { university: name, major, admissionUnitId: 'UNIT_' + id.padStart(12, '0'),
      selection: { key: 'PICK_' + id.padStart(32, '0'), recordId: 'U_' + id.padStart(16, '0'), trackId: 'TRACK_TEST_' + id,
        admissionGroup: 'na', universityName: name, campusName, unitName: major, trackName: '수능(일반학생전형)', catalogDigest } },
    universityKey: 'UNIV_' + id.repeat(32), tier, riskBand, convertedScore: 723, cutoffs: { pass: 705, registered70: 735 }
  });
  const exact = item('1', '강원대학교', '춘천캠퍼스', '식품자원경제학과', 0, 'appropriate');
  const widened = item('2', '광운대학교', '서울', '영어영문학과', 5, 'neutral');
  const alternative = item('3', '예시대학교', '강원', '약학과', 3, 'stable');
  s.calculator = (type, data) => {
    if (type === 'get_calculator_access') return calculatorAccessFixture({ source: 'manager' });
    if (type === 'get_calculator_score_conversion') return calculatorScoreFixture(data.records);
    if (type === 'get_calculator_catalog') return { success: true, contractVersion: 'calculator-university-index-v1', admissionYear: 2027,
      catalogDigest, admissionGroup: data.admissionGroup, query: '', total: 0, nextCursor: null, items: [] };
    expect(type).toBe('get_calculator_recommendations');
    expect(data.admissionGroup).toBe('na');
    expect(data.preferences).toEqual({ streams: ['business'], regions: ['REGION_GANGWON'], strategy: 'ambitious' });
    const reroll = data.previousUniversities.length > 0;
    expect(data.previousUniversities).toEqual(reroll ? [exact.universityKey] : []);
    return { success: true, contractVersion: 'calculator-recommendations-v1', admissionYear: 2027,
      admissionGroup: 'na', strategy: 'ambitious', scoreBasis: 'estimated', repeatedUniversities: 0,
      ...(reroll ? { items: [], alternative } : { items: [widened, exact] }) };
  };
  await enter(page, 'manager', s);
  await page.getByRole('button', { name: '자료', exact: true }).click();
  const panel = page.locator('.consulting-written-calculator');
  await panel.getByText('합격 계산기', { exact: true }).click();
  const preferences = panel.locator('.consulting-calculator-preferences');
  await preferences.locator('summary').click();
  await preferences.getByRole('checkbox', { name: '상경', exact: true }).check();
  await preferences.getByRole('checkbox', { name: '강원', exact: true }).check();
  await preferences.getByRole('combobox', { name: '지원 성향', exact: true }).selectOption('ambitious');
  await panel.getByRole('tab', { name: '나군' }).click();
  const group = panel.getByRole('tabpanel', { name: '나군' });
  await group.getByRole('button', { name: '학과 추천', exact: true }).click();
  const recommendations = group.getByRole('region', { name: '군별 지원 추천' });
  await expect(recommendations.getByRole('button', { name: '강원대학교 식품자원경제학과 이 후보 담기' })).toBeVisible();
  await expect(recommendations).not.toContainText('광운대학교');
  await recommendations.getByRole('button', { name: '다시 추천받기' }).click();
  await expect(recommendations).toContainText('선택한 계열·지역 조건에 맞는 추천 후보가 없습니다.');
  await expect(recommendations.getByRole('button', { name: /이 후보 담기/ })).toHaveCount(0);
  await expect(recommendations).not.toContainText('약학과');
});

test('상담 계산기는 저장 성적 응답을 기다리고 재시도 후 검수한 성적표를 사용한다', async ({ page }) => {
  const s = fixture();
  const verifiedScores = { ...surveyScores, records: surveyScores.records.map((row, index) => index < 4
    ? { ...row, standardScore: index < 2 ? 128 : 66, percentile: 93, grade: 2 } : row) };
  s.preparation = { scores: surveyScores, verifiedScores };
  s.deferPreparation = true;
  s.failPreparation = true;
  s.calculator = (type, data) => {
    if (type === 'get_calculator_catalog' && data.view === 'university_index') return { success: true,
      contractVersion: 'calculator-university-index-v1', admissionYear: 2027, catalogDigest: 'sha256:' + 'a'.repeat(64),
      admissionGroup: data.admissionGroup, query: '', total: 0, nextCursor: null, items: [] };
    expect(type).toBe('get_calculator_access');
    return calculatorAccessFixture({ source: 'manager' });
  };
  await enter(page, 'manager', s);
  await page.getByRole('button', { name: '자료', exact: true }).click();
  const panel = page.locator('.consulting-written-calculator');
  await panel.getByText('합격 계산기', { exact: true }).click();
  await expect(panel.getByText('저장된 성적을 불러오는 중…')).toBeVisible();
  await expect(panel.getByLabel('성적 입력 기준')).toHaveCount(0);
  await expect.poll(() => Boolean(s.releasePreparation)).toBe(true);
  s.deferPreparation = false;
  s.releasePreparation();
  await panel.getByRole('button', { name: '저장된 성적 다시 불러오기' }).click();
  await expect(panel.getByText('검수한 성적표', { exact: true })).toBeVisible();
  await expect(panel.getByLabel('성적 입력 기준')).toHaveCount(0);
  await panel.getByRole('button', { name: '성적 수정', exact: true }).click();
  await expect(panel.getByLabel('국어 표준점수')).toHaveValue('128');
  expect(s.calls.filter(call => call.type === 'counselor_get_written_preparation')).toHaveLength(2);
});

test('이전 대화를 읽을 때 스크롤을 유지하고 새 메시지 버튼으로 이동한다', async ({ page }, testInfo) => {
  const s = fixture();
  for (let index = 0; index < 35; index++) s.messages.push({ messageId: '01K00000000000000000' + String(++s.sequence).padStart(7, '0'), senderRole: 'counselor', body: '상담 기록 ' + index + '\n대화 기록을 위로 올려서 읽고 있습니다.', createdAt: new Date().toISOString(), clientMessageId: 'old-' + index });
  await page.setViewportSize({ width: 1200, height: 820 }); await enter(page, 'student', s); await expect(page.getByRole('log')).toContainText('상담 기록 34');
  await page.getByRole('log').evaluate(node => { node.scrollTop = 0; node.dispatchEvent(new Event('scroll')); });
  s.messages.push({ messageId: '01K00000000000000000' + String(++s.sequence).padStart(7, '0'), senderRole: 'counselor', body: '새로 도착한 답변', createdAt: new Date().toISOString(), clientMessageId: 'latest' });
  await expect(page.getByRole('button', { name: '새 메시지 1개 ↓' })).toBeVisible({ timeout: 12000 });
  expect(await page.getByRole('log').evaluate(node => node.scrollTop)).toBeLessThan(20);
  await page.getByRole('button', { name: '새 메시지 1개 ↓' }).click();
  await expect.poll(() => page.getByRole('log').evaluate(node => node.scrollHeight - node.scrollTop - node.clientHeight)).toBeLessThan(75);
  await fits(page); await page.screenshot({ path: testInfo.outputPath('written-desktop-history.png'), fullPage: true });
});

test('키보드에 가까운 낮은 화면에서도 입력과 전송이 가려지지 않는다', async ({ page }, testInfo) => {
  const s = fixture(); await page.setViewportSize({ width: 375, height: 430 }); await enter(page, 'student', s);
  const input = page.getByLabel('상담 메시지', { exact: true }); await input.fill('낮은 화면에서 전송');
  const sendButton = page.getByRole('button', { name: '전송', exact: true });
  const box = await sendButton.boundingBox(); expect(box.y + box.height).toBeLessThanOrEqual(430); await sendButton.click();
  await expect(page.getByRole('log')).toContainText('낮은 화면에서 전송'); await fits(page); await page.screenshot({ path: testInfo.outputPath('written-low-viewport.png'), fullPage: true });
});

test('문서 높이가 그대로인 키보드 열림과 화면 pan에서도 입력·전송·대화를 보이는 영역 안에 유지한다', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const viewport = Object.assign(new EventTarget(), { height: 844, width: 390, offsetTop: 0, offsetLeft: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, value: viewport });
  });
  const s = fixture(); await enter(page, 'student', s);
  await page.getByLabel('상담 메시지', { exact: true }).fill('키보드를 올려도 입력과 대화를 같이 봅니다.');
  await page.evaluate(() => { Object.assign(visualViewport, { height: 310, offsetTop: 100 }); visualViewport.dispatchEvent(new Event('resize')); visualViewport.dispatchEvent(new Event('scroll')); });
  await expect(page.locator('.consulting-written')).toHaveAttribute('data-compact', 'true');
  await expect.poll(() => page.locator('.consulting-written').evaluate(node => node.getBoundingClientRect().top)).toBe(100);
  expect(await page.evaluate(() => innerHeight)).toBe(844);
  const input = await page.getByLabel('상담 메시지', { exact: true }).boundingBox();
  const button = await page.getByRole('button', { name: '전송', exact: true }).boundingBox();
  const log = await page.getByRole('log').boundingBox();
  expect(input.y).toBeGreaterThanOrEqual(100); expect(button.y + button.height).toBeLessThanOrEqual(410); expect(log.height).toBeGreaterThan(30);
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('written-visual-viewport-keyboard.png'), fullPage: true });
  await page.evaluate(() => { Object.assign(visualViewport, { height: 844, offsetTop: 0 }); visualViewport.dispatchEvent(new Event('resize')); });
  await expect(page.locator('.consulting-written')).toHaveAttribute('data-compact', 'false');
});

test('관리자 Enter는 한 번만 전송하고 Shift+Enter·한글 조합·내부 메모는 전송하지 않는다', async ({ page }) => {
  const s = fixture(); await page.setViewportSize({ width: 1200, height: 820 }); await enter(page, 'manager', s);
  const input = page.getByLabel('상담 메시지', { exact: true });
  await input.fill('관리자 답변');
  await input.dispatchEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true });
  await input.press('Shift+Enter');
  await expect(input).toHaveValue('관리자 답변\n');
  expect(s.calls.filter(call => call.type === 'counselor_send_written_message')).toHaveLength(0);
  await input.press('Enter'); await expect(input).toHaveValue(''); await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('관리자 답변');
  expect(s.calls.filter(call => call.type === 'counselor_send_written_message')).toHaveLength(1);
  await page.getByRole('button', { name: '메모', exact: true }).click();
  await page.getByLabel('내부 메모').fill('메모 줄바꿈'); await page.getByLabel('내부 메모').press('Enter');
  expect(s.calls.filter(call => call.type === 'counselor_send_written_message')).toHaveLength(1);
});

test('학생도 Enter로 한 번만 전송하고 Shift+Enter·한글 조합은 줄바꿈과 입력을 유지한다', async ({ page }) => {
  const s = fixture(); await enter(page, 'student', s);
  const input = page.getByLabel('상담 메시지', { exact: true });
  await expect(input).toHaveAttribute('enterkeyhint', 'send');
  await expect(input).toHaveAttribute('placeholder', 'Enter로 전송 · Shift+Enter로 줄바꿈');
  await input.fill('학생 질문');
  await input.dispatchEvent('keydown', { key: 'Enter', keyCode: 229, isComposing: true });
  await expect(input).toHaveValue('학생 질문');
  await input.press('Shift+Enter');
  await expect(input).toHaveValue('학생 질문\n');
  expect(s.calls.filter(call => call.type === 'student_send_written_message')).toHaveLength(0);
  await input.press('Enter'); await expect(input).toHaveValue(''); await input.press('Enter');
  await expect(page.getByRole('log')).toContainText('학생 질문');
  const calls = s.calls.filter(call => call.type === 'student_send_written_message');
  expect(calls).toHaveLength(1);
  expect(calls[0].data.body).toBe('학생 질문');
  expect(calls[0].data.expectedSessionId).toBe(session(s, 'student').sessionId);
  expect(s.messages).toHaveLength(1);
  expect(s.messages[0].messageId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
});

test('학생은 시작 전 사전 입장에서도 질문을 전송하고 사진을 준비할 수 있다', async ({ page }) => {
  const s = fixture(), at = Date.parse('2026-11-18T03:50:00.000Z'); s.phase = 'preparing';
  s.sessionTimes = { serverTime: new Date(at).toISOString(), startAt: new Date(at + 600000).toISOString(), endAt: new Date(at + 2400000).toISOString() };
  await enter(page, 'student', s);
  await expect(page.getByRole('button', { name: '← 나의 컨설팅', exact: true })).toBeVisible();
  const notice = page.locator('.consulting-written-meta');
  await expect(notice).toContainText('사전 입장 시간입니다. 질문은 미리 보내실 수 있으며,');
  await expect(notice.locator('strong')).toHaveText('상담사 답변은 13:00부터 시작됩니다.');
  await expect(page.getByRole('region', { name: '첫 질문 선택' })).toBeVisible();
  await expect(page.getByText(/기초조사서에 적어/)).toHaveCount(0);
  await expect(notice).not.toContainText('상담 진행 중');
  await expect(page.getByRole('button', { name: '＋ 사진', exact: true })).toBeEnabled();
  const input = page.getByLabel('상담 메시지', { exact: true });
  await input.fill('입장 후 미리 보내는 학생 질문'); await input.press('Enter');
  await expect(input).toHaveValue(''); await expect(page.getByRole('log')).toContainText('입장 후 미리 보내는 학생 질문');
  await expect(notice.locator('strong')).toHaveText('상담사 답변은 13:00부터 시작됩니다.');
  const calls = s.calls.filter(call => call.type === 'student_send_written_message');
  expect(calls).toHaveLength(1); expect(calls[0].data.body).toBe('입장 후 미리 보내는 학생 질문');
  expect(s.calls.filter(call => call.type === 'counselor_send_written_message')).toHaveLength(0);
});

test('진행 중인 채팅은 대화가 없어도 다음 1초 조회로 새 답변을 받는다', async ({ page }) => {
  await page.clock.install(); const s = fixture(); await enter(page, 'student', s);
  await expect(page.getByText('연결됨', { exact: true })).toBeVisible();
  const before = s.calls.filter(call => call.type === 'student_list_written_messages').length;
  s.messages.push({ messageId: '01K00000000000000000000001', senderRole: 'counselor', body: '다음 초에 확인할 새 답변', createdAt: new Date().toISOString(), clientMessageId: 'new-reply' });
  await page.clock.fastForward(1001);
  await expect(page.getByRole('log')).toContainText('다음 초에 확인할 새 답변');
  expect(s.calls.filter(call => call.type === 'student_list_written_messages')).toHaveLength(before + 1);
});

test('송신 말풍선은 응답 전에 보이고 서버 확인은 다음 수신 조회를 기다리지 않는다', async ({ page }) => {
  const s = fixture(); await enter(page, 'manager', s);
  s.holdCase = caseId; s.deferSend = true;
  await send(page, '응답을 기다리면서도 바로 보이는 답변');
  await expect(page.getByRole('log')).toContainText('응답을 기다리면서도 바로 보이는 답변');
  await expect(page.getByLabel('상담 메시지', { exact: true })).toHaveValue('');
  await expect(page.getByRole('log')).toContainText('전송 중…');
  const bubble = page.getByRole('log').getByRole('article').filter({ hasText: '응답을 기다리면서도 바로 보이는 답변' });
  await expect(bubble).toHaveCSS('align-self', 'flex-end');
  const pendingColor = await bubble.evaluate(node => getComputedStyle(node).backgroundColor);
  await expect.poll(() => typeof s.releaseSend).toBe('function');
  s.releaseSend();
  await expect(page.getByRole('log')).toContainText('전송됨');
  await expect(bubble).toHaveCSS('align-self', 'flex-end');
  await expect(bubble).toHaveCSS('background-color', pendingColor);
  expect(s.calls.filter(call => call.type === 'counselor_send_written_message')).toHaveLength(1);
  s.holdCase = null; s.releaseReply?.();
});

test('학생을 바꾸면 초안과 늦게 도착한 이전 대화가 새 상담에 섞이지 않는다', async ({ page }) => {
  const s = fixture(); s.secondCase = 'CASE_123e4567-e89b-42d3-a456-426614174099'; s.holdCase = caseId;
  s.messages.push({ caseId, messageId: '01K00000000000000000000001', senderRole: 'student', body: '이전 학생의 늦은 답변', createdAt: new Date().toISOString() });
  await enter(page, 'manager', s);
  await expect.poll(() => Boolean(s.releaseReply)).toBe(true);
  await page.getByLabel('상담 메시지', { exact: true }).fill('이전 학생용 초안');
  page.once('dialog', dialog => dialog.accept()); await page.getByLabel('상담 선택').selectOption(s.secondCase);
  await expect(page.getByLabel('상담 메시지', { exact: true })).toHaveValue('');
  s.releaseReply();
  await expect(page.getByRole('log')).not.toContainText('이전 학생의 늦은 답변');
  expect(s.calls.some(call => call.type === 'counselor_send_written_message')).toBe(false);
});


test('서비스 보류 중에는 대화와 내부 메모·완료 모두 읽기 전용이다', async ({ page }) => {
  const s = fixture(); s.phase = 'held'; await enter(page, 'manager', s);
  await expect(page.getByLabel('상담 메시지', { exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '메모', exact: true }).click();
  await expect(page.getByLabel('내부 메모')).toBeDisabled();
  await expect(page.getByRole('button', { name: '상담 완료 및 기록 고정' })).toBeDisabled();
});

for (const role of ['student', 'manager']) test(`${role} 입력창은 기본 높이를 유지하고 다섯 줄로 펼쳐도 글·커서·전송을 보존한다`, async ({ page }, testInfo) => {
  const s = fixture(); await page.setViewportSize({ width: 360, height: 740 }); await enter(page, role, s);
  const composer = page.getByLabel('상담 메시지', { exact: true });
  const body = '첫 번째 질문입니다.\n두 번째 줄도 확인해주세요.\n세 번째 줄입니다.\n네 번째 줄입니다.\n다섯 번째 줄입니다.\n여섯 번째 줄은 스크롤합니다.';
  await composer.fill(body);
  await composer.evaluate(node => { node.focus(); node.setSelectionRange(4, 9); });
  const initial = (await composer.boundingBox()).height;
  const expand = page.getByRole('button', { name: '입력창 넓히기', exact: true }); await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expand.click();
  await expect(composer).toBeFocused(); await expect(composer).toHaveValue(body);
  expect(await composer.evaluate(node => [node.selectionStart, node.selectionEnd])).toEqual([4, 9]);
  const metrics = await composer.evaluate(node => { const css = getComputedStyle(node); return { visible: node.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom), line: parseFloat(css.lineHeight), scroll: node.scrollHeight, height: node.clientHeight }; });
  expect(metrics.visible).toBeGreaterThanOrEqual(metrics.line * 5 - 1); expect(metrics.scroll).toBeGreaterThan(metrics.height);
  expect(s.calls.filter(call => call.type.endsWith('send_written_message'))).toHaveLength(0);
  await page.getByRole('button', { name: '입력창 접기', exact: true }).click();
  expect((await composer.boundingBox()).height).toBeCloseTo(initial, 0); await expect(composer).toHaveValue(body);
  await page.getByRole('button', { name: '입력창 넓히기', exact: true }).click();
  await page.setViewportSize({ width: 360, height: 480 }); await fits(page);
  const send = page.getByRole('button', { name: '전송', exact: true }); await expect(send).toBeInViewport();
  await send.click(); await expect(composer).toHaveValue('');
  await expect(page.getByRole('button', { name: '입력창 접기', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await page.screenshot({ path: testInfo.outputPath(`written-composer-five-lines-${role}.png`), fullPage: true });
});

// test('상담 종료 뒤 선택 계정 입력을 동의 후 등록·수정·삭제하며 대화에 남기지 않는다', async ({ page }, testInfo) => {
//   const s = { ...fixture(), phase:'completed' };
//   await page.setViewportSize({width:320,height:680});
//   await enter(page,'student',s);
//   const open=page.getByRole('button',{name:'진학사 계정 등록·수정'});
//   await expect(open).toBeVisible();
//   await expect(page.getByText(/입력하지 않아도 보고서를 받을 수 있어요/)).toBeVisible();
//   expect(s.calls.some(r=>r.type.includes('reference_id'))).toBe(false);
//   await open.click();
//   const form=page.getByRole('dialog',{name:/진학사 계정/});
//   const id=form.getByLabel('진학사 계정',{exact:true});
//   await expect(id).toBeVisible();
//   await expect(form.locator('input[type="password"]')).toHaveCount(0);
//   expect(await form.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
//   await page.screenshot({path:testInfo.outputPath('reference-dialog.png')});
//   await id.fill('demo_27');
//   const save=form.getByRole('button',{name:'계정 저장'});
//   await expect(save).toBeDisabled();
//   await form.getByRole('checkbox').check(); await save.click();
//   await expect(form).toBeHidden();
//   await expect(page.getByText('진학사 계정을 저장했어요.')).toBeVisible();
//   expect(s.referenceId).toBe('demo_27');
//   s.reentry=true;
//   await open.click(); await expect(id).toHaveValue('demo_27');
//   await expect(form).toContainText('담당자가 계정을 다시 확인해 달라고 요청했어요');
//   await id.fill('demo_28'); await form.getByRole('checkbox').check();
//   s.changedId=true;
//   await form.getByRole('button',{name:'수정 저장'}).click();
//   await expect(form.getByRole('alert')).toContainText('다시 확인');
//   s.changedId=false;
//   await form.getByRole('button',{name:'다시 확인'}).click();
//   await expect(id).toHaveValue('demo_27');
//   await id.fill('demo_28'); await form.getByRole('checkbox').check();
//   await form.getByRole('button',{name:'수정 저장'}).click();
//   await expect(form).toBeHidden();
//   await page.reload(); await open.click();
//   await expect(id).toHaveValue('demo_28');
//   page.once('dialog',d=>d.accept());
//   await form.getByRole('button',{name:'계정 삭제'}).click();
//   await expect(form).toBeHidden(); expect(s.referenceId).toBeNull();
//   await expect(page.getByRole('log')).not.toContainText('demo_');
//   expect(s.calls.some(r=>r.type==='student_send_written_message')).toBe(false);
//   await fits(page);
// });

function candidateFixture() {
  const state = fixture();
  state.sessionTimes = { revision:4, endAt:new Date(Date.now()+900000).toISOString() };
  const row = (key,unit,group,band,percent,difference)=>({
    key,university:'예시대학교',unit,campus:'본교',admission:'일반전형',tracks:['공학'],regions:['REGION_SEOUL'],
    group,band,percent,score:730,scoreDisplay:'730.00',pass:730-difference,passDisplay:(730-difference).toFixed(2),difference,availability:'eligible'
  });
  const rows = [row('a','건축공학과','ga','stable',95,10),row('b','도시공학과','na','appropriate',73,2),
    row('c','환경공학과','da','stable',87,6),row('d','소프트웨어학과','ga','neutral',45,-4)];
  const board = { status:'ready',resultId:'sample-v1',year:2027,verified:true,revision:6,selected:4,
    profile:{explicit:{riskTolerance:'safe'},wishes:[{rank:1,university:'예시대학교'}]},rejected:[],missing:0,
    criteria:{tracks:['공학']},options:{tracks:['공학','자연'],regions:['REGION_SEOUL','REGION_GYEONGGI']},
    cells:rows.map(r=>({group:r.group,track:'공학',priority:1,rows:[r]})) };
  state.candidates=async (type,data)=>{
    if(type==='counselor_get_preparation_board') return board;
    if(type!=='counselor_search_preparation_board') throw Error(type);
    if(data.query.keys) {
      if(state.conflict)return {http:409};
      return {rows:data.query.keys.map(k=>rows.find(r=>r.key===k))};
    }
    return {total:1,rows:[rows[1]]};
  };
  return state;
}

const pickButton=(root,name)=>root.getByRole('button',{name,exact:true});
const pickPanel=page=>page.getByRole('complementary',{name:'담당자 지원 후보'});
const pickCard=(root,name)=>root.getByRole('article').filter({hasText:name});
async function openCandidate(root,name) {
  const card=pickCard(root,name);
  const summary=card.locator('summary');
  await expect(summary).toBeVisible();
  if (!await card.locator('details').evaluate(item=>item.open)) await summary.click();
  await expect(card.locator('.sc-score-detail')).toBeVisible();
  return card;
}
for (const width of [320,390,1280]) test('지원 후보 · 세 군 비교, 교체, 초안 보존과 직접 전송 '+width,async({page},testInfo)=>{
  const s=candidateFixture();
  await page.setViewportSize({width,height:850});
  await enter(page,'manager',s);
  const composer=page.locator('#written-message');
  await composer.fill('작성하던 답변');
  const panel=pickPanel(page);
  await pickButton(page,'지원 후보').click();
  await expect(panel).toContainText('4개 전형');
  await expect(panel.locator('.sc-score-row[open]')).toHaveCount(0);
  await expect(pickCard(panel,'건축공학과').locator('summary')).toHaveAccessibleName(/건축공학과.*10.00점.*안정/);
  await expect(pickCard(panel,'건축공학과').locator('.sc-picks-metrics')).toBeHidden();
  await panel.screenshot({path:testInfo.outputPath('list-'+width+'.png'),scale:'css'});
  await fits(page);
  await expect.poll(()=>panel.locator('.sc-picks-body').evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  await pickButton(await openCandidate(panel,'건축공학과'),'가군에 담기').click();
  await pickButton(await openCandidate(panel,'도시공학과'),'나군에 담기').click();
  await pickButton(await openCandidate(panel,'환경공학과'),'다군에 담기').click();
  await pickButton(panel,'조합 3/3').click();
  await expect(panel).toContainText('목표와 다름');
  await expect(panel.getByLabel('목표 조합')).toHaveValue('safe');
  await panel.getByLabel('목표 조합').selectOption('balanced');
  await expect(panel).toContainText('목표와 다름');
  await panel.getByLabel('나군 등록 의향').selectOption('yes');
  await pickButton(panel,'추천표 4').click();
  await pickButton(await openCandidate(panel,'소프트웨어학과'),'교체 비교').click();
  await expect(panel.locator('.sc-picks-replace')).toContainText('건축공학과');
  await pickButton(panel,'이 군만 교체').click();
  await pickButton(panel,'조합 3/3').click();
  await expect(panel).toContainText('목표와 일치');
  await expect(panel.getByLabel('나군 등록 의향')).toHaveValue('yes');
  await pickButton(panel,'조합 근거 보기').click();
  await expect(panel).not.toContainText('건축공학과');
  await expect(panel).toContainText('734.00점');
  await expect(panel).not.toContainText('등록 의향');
  await pickButton(panel,'입력창에 넣기').click();
  await expect(composer).toHaveValue(/^작성하던 답변\n가군 .*소프트웨어학과/);
  expect(await composer.inputValue()).toContain('환경공학과');
  expect(await composer.inputValue()).not.toContain('학생에게 보이지');
  expect(s.calls.filter(c=>c.type.endsWith('_written_message'))).toHaveLength(0);
  const check=s.calls.find(c=>c.data.query?.keys);
  expect(check.data).toMatchObject({caseId,sessionRevision:4,revision:6,resultId:'sample-v1',query:{keys:['d','b','c']}});
  await pickButton(page,'지원 후보').click();
  await expect(panel).toContainText('목표와 일치');
  await expect(panel).not.toContainText('전송 확인');
  await pickButton(panel,'닫기').click();
  await pickButton(page,'전송').click();
  await expect(page.getByRole('log')).toContainText('소프트웨어학과');
  await pickButton(page,'지원 후보').click();
  await expect(panel.getByText('전송 확인',{exact:true})).toHaveCount(3);
  expect(s.calls.filter(c=>c.type.endsWith('_written_message'))).toHaveLength(1);
  expect(s.calls.some(c=>c.type.includes('edit_preparation') || c.type.includes('generate'))).toBe(false);
  await panel.screenshot({path:testInfo.outputPath('comparison-'+width+'.png'),scale:'css'});
});

test('지원 후보 · 검색 필터 유지, 긴 초안 보호와 이전 자료 차단',async({page})=>{
  const s=candidateFixture();
  await enter(page,'manager',s);
  const panel=pickPanel(page), composer=page.locator('#written-message');
  await composer.fill('기'.repeat(1990));
  await pickButton(page,'지원 후보').click();
  await panel.locator('.sc-picks-filter > summary').click();
  await pickButton(panel,'서울 여대').click();
  await expect(panel).toContainText('1개 전형');
  expect(s.calls.find(c=>c.data.query)?.data.query).toMatchObject({schoolSet:'women',region:'REGION_SEOUL'});
  await panel.locator('.sc-picks-filter > summary').click();
  await panel.getByLabel('대학·학과·전형 검색').fill('도시공학');
  await pickButton(panel,'검색').click();
  await pickButton(await openCandidate(panel,'도시공학과'),'근거 보기').click();
  await expect(pickButton(panel,'입력창에 넣기')).toBeDisabled();
  await pickButton(panel,'닫기').click();
  await expect(composer).toHaveValue('기'.repeat(1990));
  await composer.fill('보존할 내용');
  await pickButton(page,'지원 후보').click();
  await pickButton(await openCandidate(panel,'도시공학과'),'근거 보기').click();
  expect(s.calls.filter(c=>c.data.query).at(-1).data.query.text).toBe('도시공학');
  s.conflict=true;
  await pickButton(panel,'입력창에 넣기').click();
  await expect(panel).toContainText('최신 자료');
  await expect(panel).not.toContainText('도시공학과');
  await pickButton(panel,'닫기').click();
  await expect(composer).toHaveValue('보존할 내용');
  expect(s.messages).toHaveLength(0);
});

for (const [role,phase] of [['student','open'],['observer','open'],['manager','held'],['manager','completed']]) test('지원 후보 · 접근 제한 '+role+' '+phase,async({page})=>{
  const s=candidateFixture(); s.phase=phase;
  await enter(page,role,s);
  await expect(pickButton(page,'지원 후보')).toHaveCount(0);
  await expect(page.locator('.sc-picks')).toHaveCount(0);
  expect(s.calls.some(c=>c.type.endsWith('_preparation_board'))).toBe(false);
});

test('지원 후보 · 모바일에서 채팅 위치 유지, 닫은 뒤 도착한 검증 결과 무시',async({page})=>{
  const s=candidateFixture();
  const initial=s.candidates;
  s.candidates=async(type,data)=>{
    if (data.query?.keys) await new Promise(resolve=>{s.resumeCheck=resolve;});
    return initial(type,data);
  };
  s.messages=Array.from({length:35},(_,i)=>({
    messageId:'01K'+String(i+1).padStart(23,'0'),sessionId:session(s,'manager').sessionId,
    senderRole:'student',body:'상담 질문 '+i,createdAt:new Date().toISOString()
  }));
  await page.setViewportSize({width:360,height:740});
  await enter(page,'manager',s);
  const panel=pickPanel(page), composer=page.locator('#written-message'), log=page.getByRole('log');
  await expect(log).toContainText('상담 질문 34');
  await composer.fill('남겨 둔 초안');
  await log.evaluate(el=>{el.scrollTop=170;});
  await expect.poll(()=>log.evaluate(el=>el.scrollTop)).toBeCloseTo(170,0);
  await pickButton(page,'지원 후보').click();
  await pickButton(await openCandidate(panel,'건축공학과'),'근거 보기').click();
  await pickButton(panel,'입력창에 넣기').click();
  await expect.poll(()=>!!s.resumeCheck).toBe(true);
  await pickButton(panel,'닫기').click();
  s.resumeCheck();
  await expect(log).toBeVisible();
  await expect.poll(()=>log.evaluate(el=>el.scrollTop)).toBeCloseTo(170,0);
  await pickButton(page,'지원 후보').click();
  await expect(panel).toContainText('4개 전형');
  await pickButton(panel,'닫기').click();
  await expect(composer).toHaveValue('남겨 둔 초안');
  expect(s.calls.some(c=>c.type.endsWith('send_written_message'))).toBe(false);
});

test('지원 후보 · 조회 도중 참관자로 전환되면 패널과 후보가 사라진다',async({page})=>{
  const s=candidateFixture();
  await enter(page,'manager',s);
  await pickButton(page,'지원 후보').click();
  await expect(pickPanel(page)).toContainText('건축공학과');
  s.sessionTimes={...s.sessionTimes,canManage:false,observer:true,readOnly:true,writable:false,canCompose:false};
  await expect(page.locator('.sc-picks')).toHaveCount(0);
  await expect(pickButton(page,'지원 후보')).toHaveCount(0);
  await expect(page.getByRole('log')).toBeVisible();
  await expect(page.locator('#written-message')).toBeDisabled();
});

test('지원 후보 · 같은 전형의 점수가 바뀌면 이전 근거를 추가하지 않는다',async({page})=>{
  const s=candidateFixture(), initial=s.candidates;
  s.candidates=async(type,data)=>{
    const result=await initial(type,data);
    if(data.query?.keys) return {rows:result.rows.map(row=>({...row,score:728,scoreDisplay:'728.00',difference:row.difference-2}))};
    return result;
  };
  await enter(page,'manager',s);
  const panel=pickPanel(page), composer=page.locator('#written-message');
  await composer.fill('수정 전 답변');
  await pickButton(page,'지원 후보').click();
  await pickButton(await openCandidate(panel,'환경공학과'),'근거 보기').click();
  await expect(panel).toContainText('730.00점');
  await pickButton(panel,'입력창에 넣기').click();
  await expect(panel).toContainText('최신 자료');
  await expect(panel).not.toContainText('730.00점');
  await pickButton(panel,'닫기').click();
  await expect(composer).toHaveValue('수정 전 답변');
  expect(s.messages).toHaveLength(0);
});

test('지원 후보 · 준비 대기, 전체 전형 조건과 페이지, 다른 자격 확인',async({page})=>{
  const s=candidateFixture(), initial=s.candidates;
  let waiting=true;
  s.candidates=async(type,data)=>{
    if(waiting) return {status:'working'};
    const result=await initial(type,data);
    if(!data.query) return result;
    if(data.query.page) return {rows:[{...result.rows[0],availability:'review',unit:'확인학과'}],total:13};
    return {rows:Array.from({length:12},(_,i)=>({...result.rows[0],key:'option'+i,unit:'후보학과 '+i})),total:13};
  };
  await page.setViewportSize({width:320,height:700});
  await enter(page,'manager',s);
  const panel=pickPanel(page);
  await pickButton(page,'지원 후보').click();
  await expect(panel).toContainText('계산하고 있어요');
  waiting=false;
  await pickButton(panel,'새로고침').click();
  await pickButton(panel,'전체 전형').click();
  await panel.locator('.sc-picks-filter > summary').click();
  for(const [label,value] of [['모집군','na'],['계열','공학'],['지역','REGION_SEOUL'],['지원 자격','']]){
    await panel.getByRole('combobox',{name:label,exact:true}).selectOption(value);
  }
  await pickButton(panel,'검색').click();
  await expect(panel).toContainText('후보학과 11');
  await pickButton(panel,'다음 쪽').click();
  const hold=await openCandidate(panel,'확인학과');
  await expect(hold).toContainText('자격 확인');
  await expect(hold.getByRole('button')).toHaveCount(0);
  expect(s.calls.filter(c=>c.data.query).at(-1).data.query).toMatchObject({group:'na',region:'REGION_SEOUL',track:'공학',availability:'',page:1});
  await pickButton(panel,'이전 쪽').click();
  await expect(panel).toContainText('후보학과 0');
  await fits(page);
});

const liveTime = {startAt:'2026-12-21T05:00:00.000Z',endAt:'2026-12-21T05:30:00.000Z',serverTime:'2026-12-21T05:12:00.000Z',revision:2};
const nextTime = {startAt:liveTime.endAt,endAt:'2026-12-21T06:00:00.000Z'};

test('서면상담 연장 · 상담방과 미전송 원고를 유지하고 학생에게 새 종료 시각을 알린다',async({page},testInfo)=>{
  const s=fixture();
  s.sessionTimes={...liveTime,canExtend:true};
  s.onExtension=data=>{
    if(data.action==='options') return {...nextTime,self:true,roles:['CTO']};
    s.sessionTimes={...liveTime,canExtend:false,endAt:nextTime.endAt,extension:{startAt:nextTime.startAt,handed:false}};
    return {...nextTime,status:'approved'};
  };
  await page.setViewportSize({width:1280,height:800});
  await enter(page,'manager',s);
  const compose=page.getByLabel('상담 메시지',{exact:true});
  await compose.fill('이어서 설명드릴게요.');
  await page.getByRole('button',{name:'30분 연장',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'서면상담 30분 연장'});
  await expect(panel).toContainText('14:30 – 15:00');
  await panel.screenshot({path:testInfo.outputPath('extension.png')});
  await panel.getByRole('button',{name:'내가 30분 더 상담하기'}).click();
  await expect(page.getByText('30분 연장 · 15:00까지')).toBeVisible();
  await expect(compose).toHaveValue('이어서 설명드릴게요.');
  await expect(page.getByRole('button',{name:'30분 연장',exact:true})).toHaveCount(0);
  expect(s.calls.filter(x=>x.type==='admin_manage_written_handoff').map(x=>x.data)).toEqual(['options','extend'].map(action=>({
    caseId,sessionId:session(s,'manager').sessionId,sessionRevision:2,action
  })));
  expect(s.calls.some(x=>x.type.endsWith('send_written_message'))).toBe(false);
  const student=await page.context().newPage();
  await enter(student,'student',s);
  await expect(student.getByText('30분 연장 · 15:00까지')).toBeVisible();
  await expect(student.getByRole('button',{name:'30분 연장'})).toHaveCount(0);
  await student.close();
});

test('서면상담 연장 · 내 시간이 마감된 경우 인계를 요청하고 대기 중 취소한다',async({page},testInfo)=>{
  const s=fixture();
  s.sessionTimes={...liveTime,canExtend:true};
  const requestId='HANDOFF_123e4567-e89b-42d3-a456-426614174003';
  s.onExtension=data=>{
    if(data.action==='options') return {...nextTime,self:false,roles:['CTO'],pending:s.sessionTimes.extensionRequest && {requestId,toRole:'CTO'}};
    if(data.action==='requestExtension') s.sessionTimes.extensionRequest={status:'pending',toRole:'CTO'};
    if(data.action==='cancel') delete s.sessionTimes.extensionRequest;
    return {status:data.action==='cancel'?'cancelled':'pending',requestId,...nextTime};
  };
  await page.setViewportSize({width:360,height:760});
  await enter(page,'manager',s);
  await page.getByRole('button',{name:'30분 연장',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'서면상담 30분 연장'});
  await expect(panel).toContainText('다음 시간에 직접 이어서 상담할 수 없습니다.');
  await expect(panel.getByRole('button',{name:'내가 30분 더 상담하기'})).toHaveCount(0);
  await fits(page);
  await panel.screenshot({path:testInfo.outputPath('extension-request.png')});
  await panel.getByRole('button',{name:'CTO에게 연장 인계 요청'}).click();
  await expect(panel).toContainText('수락 전까지는 연장이 확정되지 않습니다.');
  await panel.getByRole('button',{name:'닫기'}).click();
  await page.getByRole('button',{name:'CTO 수락 대기'}).click();
  await panel.getByRole('button',{name:'인계 요청 취소'}).click();
  await expect(panel).toContainText('원래 종료 시각은 그대로입니다.');
  const calls=s.calls.filter(x=>x.type==='admin_manage_written_handoff').map(x=>x.data);
  expect(calls.map(x=>x.action)).toEqual(['options','requestExtension','options','cancel']);
  expect(calls[1].targetRole).toBe('CTO');
  expect(calls[3].requestId).toBe(requestId);
});

for (const mode of ['auto','manual']) test('지원 후보 · '+mode+' 복구로 대기열을 벗어나고 작성 중인 답변 유지',async({page})=>{
  const s=candidateFixture(), ready=s.candidates;
  let done=false;
  s.candidates=async(type,data)=>{
    if(type==='counselor_retry_preparation_board') {done=true;return {status:'prepared'};}
    return done?ready(type,data):{status:mode==='auto'?'stalled':'retry',canRetry:true,autoRetry:mode==='auto',phase:'calculator',attempts:2};
  };
  await enter(page,'manager',s);
  const draft=page.locator('#written-message');
  await draft.fill('작성 중인 상담 답변');
  await pickButton(page,'지원 후보').click();
  const panel=pickPanel(page);
  if(mode==='manual') {
    await expect(panel).toContainText('환산점수 계산');
    await pickButton(panel,'후보 다시 계산').click();
  }
  await expect(panel).toContainText('4개 전형');
  await expect(draft).toHaveValue('작성 중인 상담 답변');
  const calls=s.calls.filter(c=>c.type==='counselor_retry_preparation_board');
  expect(calls).toHaveLength(1);
  expect(calls[0].data).toEqual({...s.calls.find(c=>c.type==='counselor_get_preparation_board').data,mode});
  expect(s.messages).toHaveLength(0);
});

test('지원 후보 · 1분을 지나서도 대기표를 다시 읽고 계산 중에는 중복 실행을 막는다',async({page})=>{
  const s=candidateFixture(), ready=s.candidates;
  let reads=0;
  s.candidates=async(type,data)=>++reads<=5?{status:'working',canRetry:false,autoRetry:false}:ready(type,data);
  await page.clock.install();
  await enter(page,'manager',s);
  await pickButton(page,'지원 후보').click();
  const panel=pickPanel(page);
  await expect(panel).toContainText('계산하고 있어요');
  await expect(pickButton(panel,'후보 다시 계산')).toHaveCount(0);
  for(let i=2;i<=6;i++){
    await page.clock.fastForward(16000);
    await expect.poll(()=>reads).toBeGreaterThanOrEqual(i);
    if(i<6) await expect(panel).toContainText('계산하고 있어요');
  }
  await expect(panel).toContainText('4개 전형');
  expect(s.calls.some(c=>c.type==='counselor_retry_preparation_board')).toBe(false);
});

for (const width of [320,1280]) test('지원 후보에서 입력한 대학을 비교하고 담아둔 조합으로 돌아간다 '+width,async({page})=>{
  const s=candidateFixture();
  s.compare=({schoolQuery})=>({scoreBasis:'official_reviewed',ranks:[
    {rank:1,query:schoolQuery,university:schoolQuery,status:'available',rows:[
      {key:'a',admissionGroup:'ga',unitName:'비교학과',status:'pass_only',score:720,pass:718,riskBand:'neutral'}
    ]}
  ]});
  await page.setViewportSize({width,height:780});
  await enter(page,'manager',s);
  const panel=pickPanel(page);
  await pickButton(page,'지원 후보').click();
  await pickButton(await openCandidate(panel,'건축공학과'),'가군에 담기').click();
  const compare=pickButton(panel,'입력한 대학 비교');
  await expect(compare).toBeDisabled();
  await panel.getByRole('searchbox',{name:'대학·학과·전형 검색'}).fill('비교대학');
  await compare.click();
  const school=page.getByRole('region',{name:'대학별 비교'});
  await expect(school).toContainText('비교학과');
  await expect(school.getByRole('searchbox')).toHaveValue('비교대학');
  await fits(page);
  await pickButton(page,'지원 후보').click();
  await pickButton(panel,'조합 1/3').click();
  await expect(panel).toContainText('건축공학과');
  expect(s.calls.filter(c=>c.type==='counselor_send_written_message')).toHaveLength(0);
});
