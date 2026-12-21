import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const numericalReply = JSON.parse(readFileSync(new URL('./fixtures/written-reply-evidence.json', import.meta.url)));

const caseId = 'CASE_123e4567-e89b-42d3-a456-426614174000', otherCase = 'CASE_123e4567-e89b-42d3-a456-426614174009';
const sessionId = 'SESSION_123e4567-e89b-42d3-a456-426614174001';
const otherSessionId = 'SESSION_123e4567-e89b-42d3-a456-426614174009';
const message = (index, senderRole, body) => ({ messageId: `01K${String(index).padStart(23, '0')}`, sessionId, senderRole, body, createdAt: new Date().toISOString() });
const bodies = ['희망 대학의 반영 기준과 확인된 성적을 함께 살펴보고, 현재 자료로 판단하기 어려운 부분부터 정리해보겠습니다.', '지원 방향이 고민되셨겠어요. 원하는 조건과 성적을 차근차근 비교하면서, 먼저 확인해야 할 자료를 함께 정리해볼게요.'];
function fixture() { return { calls: [], messages: [message(1, 'student', '원점수를 기준으로 지원 방향을 어떻게 정하면 좋을까요?'), message(2, 'counselor', '어떤 기준을 가장 중요하게 생각하나요?'), message(3, 'student', '지역과 전공을 함께 고려하고 싶어요.')], enabled: true, complete: true, jobs: new Map(), polls: 0, sequence: 3 }; }
function session(s, selectedCase = caseId) {
  return { caseId: selectedCase, sessionId: selectedCase === otherCase ? otherSessionId : sessionId, counselorId: 'operator', status: s.preparing ? 'booked' : 'open', startAt: s.startAt || new Date(Date.now() - 60000).toISOString(), endAt: s.endAt || new Date(Date.now() + 1800000).toISOString(), serverTime: s.serverTime || new Date().toISOString(), entryAllowed: true, canCompose: !s.readOnly && !s.observer, writable: !s.readOnly && !s.observer && !s.preparing, readOnly: Boolean(s.readOnly || s.observer), observer: Boolean(s.observer), canManage: !s.observer, ...(s.omitCapability ? {} : { canSuggestReplies: s.enabled && !s.observer }), replyContextVersion: s.version || 'v1' };
}
async function enter(page, s, { desktop = false } = {}) {
  for (const row of s.messages) expect(row.messageId, '추천 fixture는 실제 26자리 메시지 ID를 사용한다').toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  if (desktop) await page.setViewportSize({ width: 1200, height: 900 });
  const css = await page.request.get('/studycrack-mobile-app/dist/studycrack-mobile.css'); expect(css.ok()).toBe(true);
  const faces = (await css.text()).match(/@font-face\s*\{[^}]*\}/g) || []; expect(faces.length).toBeGreaterThan(0);
  const fonts = faces.join('\n').replace(/url\((["']?)(\/[^)]+?)\1\)/g, (_, quote, asset) => `url("${new URL(asset, css.url())}")`);
  await page.route('https://cdn.jsdelivr.net/gh/fonts-archive/Paperlogy/subsets/Paperlogy-dynamic-subset.css', route => route.fulfill({ contentType: 'text/css', body: fonts }));
  await page.route('**/js/shared/api.js*', route => route.fulfill({ contentType: 'application/javascript', body: `localStorage.setItem('userRole','admin');localStorage.setItem('userId','operator');window.hasClientSession=()=>true;window.apiFetch=(_url,options)=>fetch('/__written-replies',options);` }));
  await page.route('**/__written-replies', async route => {
    const { type, data = {} } = route.request().postDataJSON(); s.calls.push({ type, data });
    let result;
    if (type === 'counselor_list_written_sessions') result = { sessions: [session(s), ...(s.twoCases ? [session(s, otherCase)] : [])] };
    else if (type === 'counselor_get_written_session') result = { session: session(s, data.caseId), note: { body: '', revision: 0 } };
    else if (type === 'counselor_list_written_messages') result = { session: session(s, data.caseId), messages: data.caseId === otherCase ? [] : s.messages.filter(row => !data.afterMessageId || row.messageId > data.afterMessageId), hasMore: false };
    else if (type === 'counselor_mark_written_read') result = { marked: true };
    else if (type === 'counselor_get_written_preparation') result = { preparation: null };
    else if (type === 'counselor_get_active_written_reply') {
      if (s.board && data.replyLookup) return route.fulfill({ json: { success: true, data: { boardMatches: s.board } } });
      if (s.activeFailures > 0) { s.activeFailures--; return route.fulfill({ status: 503, json: { success: false } }); }
      if (s.probeGate) await s.probeGate;
      let job = [...s.jobs.values()].findLast(row => row.caseId === data.caseId && row.expectedSessionId === data.expectedSessionId && ['queued', 'running'].includes(row.status));
      if (job && job.contextVersion !== (s.version || 'v1')) { job.status = 'stale'; job = null; }
      if (job?.replyBudgetMs) job.remainingMs = s.remainingMs;
      result = { reply: job || null, retryAfterMs: job ? job.remainingMs ?? 110000 : s.cooldownMs || 0, reason: job ? 'running' : s.cooldownMs ? 'cooldown' : 'ready',
        ...(s.contractV2 ? { replyContractVersion: 2 } : {}), ...(s.numerical?.evidence?.draftPolicyVersion === 3 ? { replyDraftPolicyVersion: 3 } : {}),
        ...(s.board ? { supportsReplyBoard: true } : {}), ...(s.singleDraft ? { supportsSingleDraft: true } : {}), ...(s.options ? { supportsReplyOptions: true } : {}),
        ...(s.timed ? { replyTimingVersion: 1 } : {}),
        ...(s.supportsContextRange ? { supportsContextRange: true } : {}),
        ...(s.supportsPreviousContext ? { supportsPreviousContext: true } : {}) };
    }
    else if (type === 'counselor_create_written_reply') {
      if (s.busyOnce) { s.busyOnce = false; s.cooldownMs = 3000; return route.fulfill({ status: 429, json: { success: false, code: 'REPLY_BUSY' } }); }
      const jobId = `REPLY_${String(s.jobs.size + 1).padStart(64, 'a')}`;
      const job = { jobId, status: 'queued', caseId: data.caseId, expectedSessionId: data.expectedSessionId, contextVersion: s.version || 'v1', startMessageId: data.startMessageId, endMessageId: data.endMessageId, messageCount: s.messages.filter(row => row.messageId >= data.startMessageId && row.messageId <= data.endMessageId).length,
        ...(data.replyContractVersion === 2 ? { replyContractVersion: 2 } : {}),
        ...(s.timed && data.replyTimingVersion === 1 ? { replyBudgetMs: 180000, remainingMs: s.remainingMs } : {}),
        ...(data.includePreviousContext ? { previousContext: s.previousContext ?? {
          coverage: 'complete', messageCount: s.messages.filter(row => row.messageId < data.startMessageId).length
        }, ...(s.previousInspectedCount === undefined ? {} : { previousInspectedCount: s.previousInspectedCount }) } : {}) };
      if (s.dispatchFailure && !s.jobs.size) Object.assign(job, { status: 'failed', resultCode: 'REPLY_DISPATCH_FAILED', retryAfterMs: 3000 });
      s.jobs.set(jobId, job); result = { reply: job };
    } else if (type === 'counselor_get_written_reply') {
      s.polls++;
      if (s.failPollOnce) { s.failPollOnce = false; return route.fulfill({ status: 503, json: { success: false } }); }
      if (s.denied) return route.fulfill({ status: 403, json: { success: false, code: 'FORBIDDEN' } });
      const job = s.jobs.get(data.jobId);
      if (job.replyBudgetMs) job.remainingMs = s.remainingMs;
      const status = ['cancelled', 'stale', 'failed'].includes(job.status) ? job.status : s.terminal || (s.complete ? 'succeeded' : 'running');
      Object.assign(job, { status, ...(status === 'succeeded' ? { drafts: bodies.map((body, i) => ({ style: i ? 'empathic' : 'core', body, sourceRefs: ['M01', 'S1'] })), checks: ['공식 모집요강에서 반영 기준을 확인해주세요.'], ...(s.grounding ? { grounding: s.grounding } : {}), ...(s.options ? s.options.get(job.jobId) ?? s.numerical : s.numerical ?? {}) } : {}), ...(status === 'failed' && s.failureCode ? { resultCode: s.failureCode } : {}) });
      result = { reply: job };
    } else if (type === 'counselor_cancel_written_reply') { const job = s.jobs.get(data.jobId); job.status = 'cancelled'; result = { reply: job }; }
    else if (type === 'counselor_send_written_message') {
      const row = { ...message(++s.sequence, 'counselor', data.body), clientMessageId: data.clientMessageId }; s.messages.push(row); result = { message: row };
    } else throw new Error(`Unexpected written reply fixture request: ${type}`);
    await route.fulfill({ json: { success: true, data: result } }).catch(() => {});
  });
  await page.goto(`/2027-jungsi-consulting/written-session?caseId=${caseId}`);
  await expect(page.getByRole('heading', { name: '서면상담', exact: true })).toBeVisible();
  await expect(page.getByRole('log')).toContainText('원점수를 기준');
}
const panel = page => page.getByRole('region', { name: '답변 추천', exact: true });
const sent = s => s.calls.filter(call => call.type === 'counselor_send_written_message');
async function recent(page) { await page.getByRole('button', { name: '답변 추천', exact: true }).click(); await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); }
async function generate(page) { await panel(page).getByRole('button', { name: '추천답변 생성', exact: true }).click(); }

test('모바일에서 연속 범위를 선택해 두 초안을 검토하고, 명시적으로 가져온 뒤에만 전송한다', async ({ page }, testInfo) => {
  const s = fixture(); await page.setViewportSize({ width: 320, height: 740 }); await enter(page, s);
  await page.getByRole('button', { name: '대화를 선택해 답변 추천' }).click();
  await page.getByRole('button', { name: '1번째 메시지를 범위 시작으로 선택' }).click();
  await page.getByRole('button', { name: '2번째 메시지를 범위 끝으로 선택' }).click();
  expect(s.calls.filter(call => call.type === 'counselor_create_written_reply')).toHaveLength(0);
  await page.getByRole('button', { name: '선택 범위로 추천' }).click();
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  await expect(panel(page).getByRole('heading', { name: '공감·설명형' })).toBeVisible();
  expect(s.calls.find(call => call.type === 'counselor_create_written_reply').data).toMatchObject({ startMessageId: s.messages[0].messageId, endMessageId: s.messages[1].messageId, expectedSessionId: sessionId });
  expect(sent(s)).toHaveLength(0);
  await panel(page).getByRole('button', { name: '이 답변을 입력창으로' }).first().click();
  const composer = page.getByLabel('상담 메시지', { exact: true }); await expect(composer).toHaveValue(bodies[0]);
  expect(sent(s)).toHaveLength(0);
  await composer.fill(bodies[0] + ' 제가 확인한 내용도 함께 안내할게요.');
  await page.getByRole('button', { name: '전송', exact: true }).click(); await expect(composer).toHaveValue('');
  await expect.poll(() => sent(s).length).toBe(1); expect(sent(s)[0].data.body).toContain('제가 확인한 내용');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('reply-mobile-320.png'), fullPage: true });
});
test('대기 중 수동 작성은 유지되고 기존 글에 이어 붙이기와 바꾸기는 따로 선택한다', async ({ page }) => {
  const s = fixture(); s.complete = false; await enter(page, s, { desktop: true });
  const composer = page.getByLabel('상담 메시지', { exact: true }); await composer.fill('작성하던 답변');
  await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  await expect(panel(page)).toContainText('두 가지 답변을 준비');
  await composer.fill('대기 중에도 수정한 최신 답변'); s.complete = true;
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  await expect(composer).toHaveValue('대기 중에도 수정한 최신 답변');
  await panel(page).getByRole('button', { name: '이 답변을 입력창으로' }).first().click();
  await expect(composer).toHaveValue('대기 중에도 수정한 최신 답변');
  await panel(page).getByRole('button', { name: '그대로 두기' }).click();
  await panel(page).getByRole('button', { name: '이 답변을 입력창으로' }).first().click();
  await panel(page).getByRole('button', { name: '뒤에 이어 붙이기' }).click();
  await expect(composer).toHaveValue('대기 중에도 수정한 최신 답변\n\n' + bodies[0]);
  await panel(page).getByRole('button', { name: '이 답변을 입력창으로' }).last().click();
  await panel(page).getByRole('button', { name: '작성 내용 바꾸기' }).click();
  await expect(composer).toHaveValue(bodies[1]); expect(sent(s)).toHaveLength(0);
});

test('한 개의 추천답변에서 비교 가능한 범위와 한계를 보고 입력창에 가져온다', async ({ page }) => {
  const s = fixture();
  s.singleDraft = true; s.contractV2 = true; s.complete = false; s.supportsPreviousContext = true;
  s.previousContext = { coverage: 'partial', messageCount: 18 }; s.previousInspectedCount = 81;
  const body = '현재 성적으로 어디까지 지원할 수 있는지에 대한 질문으로 이해했어요. 확인한 컷이 없어 합격 가능성은 아직 비교하기 어려워요. 같은 전형 기준선과 차이가 작다면 도전 후보에 두고, 차이가 크다면 실제로 다닐 의향이 있는 다른 후보도 같이 보세요.';
  s.numerical = { drafts: [{ style: 'core', body, sourceRefs: ['S1', 'M01'] }], checks: [], evidence: {
    version: 'written-reply-evidence-v2', draftPolicyVersion: 4, scoreBasis: 'unavailable', referenceYear: null, release: null,
    units: [], documents: [], catalogMatches: [], searchIncomplete: false,
    uses: [{ style: 'core', claims: [], catalogMatchIds: [] }],
    questions: [{ id: 'Q1', kind: 'admission_comparison', status: 'source_unavailable', sourceRefs: ['M01'],
      conditions: [], review: null, unitIds: [], catalogMatchIds: [], officialIndexes: [] }]
  } };
  await enter(page, s); await recent(page); await generate(page);
  await expect(panel(page)).toContainText('추천답변을 준비하고 있습니다.');
  expect(s.calls.find(call => call.type === 'counselor_create_written_reply').data).toMatchObject({ replyDraftPolicyVersion: 4, includePreviousContext: true });
  s.complete = true;
  await expect(panel(page).getByRole('heading', { name: '추천답변', exact: true })).toBeVisible();
  await expect(panel(page)).toContainText('앞 대화 81개 확인 · 18개 참고');
  await expect(panel(page).locator('.consulting-reply-card')).toHaveCount(1);
  await expect(panel(page)).toContainText('도전 후보에 두고');
  await panel(page).getByRole('button', { name: '이 답변을 입력창으로' }).click();
  await expect(page.getByLabel('상담 메시지', { exact: true })).toHaveValue(body);
  expect(sent(s)).toHaveLength(0);
});
test('새 메시지는 범위를 바꾸지 않고 알림만 표시하며 최신 조사서 변경은 추천을 지운다', async ({ page }) => {
  const s = fixture(); await enter(page, s, { desktop: true });
  await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  const chosen = s.calls.find(call => call.type === 'counselor_create_written_reply').data.endMessageId;
  s.messages.push(message(++s.sequence, 'student', '추가로 통학 조건도 확인해주세요.'));
  await expect(panel(page)).toContainText('선택 이후 새 대화 있음', { timeout: 12000 });
  expect(s.calls.filter(call => call.type === 'counselor_create_written_reply')).toHaveLength(1);
  expect(s.calls.find(call => call.type === 'counselor_create_written_reply').data.endMessageId).toBe(chosen);
  s.version = 'v2';
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toHaveCount(0, { timeout: 12000 });
  expect(sent(s)).toHaveLength(0);
});
test('취소와 권한 거절은 추천을 끝내며 초안은 전송하지 않는다', async ({ page }) => {
  const s = fixture(); s.complete = false; await enter(page, s); await recent(page); await generate(page);
  await panel(page).getByRole('button', { name: '추천 생성 취소' }).click();
  await expect(panel(page)).toContainText('추천 생성을 취소했습니다.');
  await expect.poll(() => s.calls.filter(call => call.type === 'counselor_cancel_written_reply').length).toBe(1);
  s.denied = true; await generate(page);
  await expect(panel(page).getByRole('button', { name: '추천 생성 취소' })).toHaveCount(0);
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toHaveCount(0);
  expect(sent(s)).toHaveLength(0);
});
test('상담 전환 중 이전 학생의 진행 작업과 결과를 정리한다', async ({ page }) => {
  const s = fixture(); s.complete = false; s.twoCases = true; await enter(page, s); await recent(page); await generate(page);
  const chooseSession = page.getByRole('combobox', { name: '상담 선택', exact: true });
  await expect(chooseSession).toBeVisible();
  await expect(chooseSession.locator('option')).toHaveCount(2);
  await expect(chooseSession).toHaveValue(caseId);
  await chooseSession.selectOption(otherCase);
  await expect(chooseSession).toHaveValue(otherCase);
  await expect.poll(() => new URL(page.url()).searchParams.get('caseId')).toBe(otherCase);
  s.complete = true;
  await expect(page.getByRole('heading', { name: '서면상담', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '답변 추천', exact: true }).click();
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toHaveCount(0);
  await expect.poll(() => s.calls.filter(call => call.type === 'counselor_cancel_written_reply').length).toBe(1);
  expect(s.calls.find(call => call.type === 'counselor_cancel_written_reply').data).toMatchObject({ caseId, expectedSessionId: sessionId });
  expect(sent(s)).toHaveLength(0);
});
test('2분 종료 이후 대기를 계속하지 않고 작성과 수동 전송은 가능하다', async ({ page }) => {
  await page.clock.install(); const s = fixture(); s.complete = false; await enter(page, s); await recent(page); await generate(page);
  await expect.poll(() => s.calls.filter(call => call.type === 'counselor_create_written_reply').length).toBe(1);
  await page.clock.fastForward(120001);
  await expect(panel(page)).toContainText('대기 시간이 끝났습니다.');
  await expect(panel(page).getByRole('button', { name: '추천 생성 취소' })).toHaveCount(0);
  expect(s.calls.filter(call => call.type === 'counselor_cancel_written_reply')).toHaveLength(0);
  await page.getByRole('button', { name: '대화', exact: true }).click();
  await page.getByLabel('상담 메시지', { exact: true }).fill('추천 없이 직접 작성한 답변');
  await page.getByRole('button', { name: '전송', exact: true }).click();
  await expect.poll(() => sent(s).length).toBe(1);
});
test('3분 추천은 새로고침과 2분 이후 통신 오류를 거쳐 마감 직전 초안을 복구한다', async ({ page }) => {
  await page.clock.install();
  const s = fixture();
  Object.assign(s, { complete: false, contractV2: true, timed: true, remainingMs: 179000, numerical: { evidence: {
    version: 'written-reply-evidence-v2', scoreBasis: 'unavailable', referenceYear: null, release: null, units: [], documents: [],
    searchIncomplete: false, catalogMatches: [], uses: ['core', 'empathic'].map(style => ({ style, claims: [], catalogMatchIds: [] }))
  } } });
  await enter(page, s);
  await recent(page);
  await generate(page);
  await expect(panel(page)).toContainText('최대 3분');
  expect(s.calls.find(call => call.type === 'counselor_create_written_reply').data.replyTimingVersion).toBe(1);
  s.remainingMs = 56000;
  s.failPollOnce = true;
  await page.clock.fastForward(123000);
  await expect.poll(() => s.failPollOnce).toBe(false);
  await expect(panel(page).getByRole('button', { name: '추천 생성 취소' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: '답변 추천', exact: true }).click();
  await expect(panel(page)).toContainText('최대 3분');
  s.remainingMs = 500;
  await page.clock.fastForward(55500);
  await expect(panel(page).getByRole('button', { name: '추천 생성 취소' })).toBeVisible();
  s.complete = true;
  await page.clock.fastForward(2000);
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  expect(s.calls.filter(call => call.type === 'counselor_create_written_reply')).toHaveLength(1);
  expect(s.calls.filter(call => call.type === 'counselor_cancel_written_reply')).toHaveLength(0);
});
test('추천 연결이 준비되지 않아도 진입점과 패널은 유지하고 생성은 제한한다', async ({ page }) => {
  const s = fixture(); s.enabled = false; await enter(page, s);
  await expect(page.getByRole('button', { name: '답변 추천', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '대화를 선택해 답변 추천' })).toBeDisabled();
  await page.getByRole('button', { name: '답변 추천', exact: true }).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText('AI 추천 연결이 활성화되지 않았습니다.');
  await expect(panel(page).getByRole('button', { name: '추천답변 생성', exact: true })).toBeDisabled();
  await expect(panel(page).getByRole('button', { name: '최근 학생 질문 선택' })).toBeDisabled();
  expect(s.calls.filter(call => call.type.includes('written_reply'))).toHaveLength(0);
  s.enabled = true;
  await panel(page).getByRole('button', { name: '추천 연결 다시 확인' }).click();
  await expect(panel(page).getByRole('button', { name: '최근 학생 질문 선택' })).toBeEnabled();
  await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  await expect(panel(page).getByRole('heading', { name: '공감·설명형' })).toBeVisible();
  expect(s.calls.filter(call => call.type === 'counselor_create_written_reply')).toHaveLength(1);
  expect(sent(s)).toHaveLength(0);
});

test('서버 활성화 응답이 누락되어도 추천 탭을 지우지 않고 확인 경로를 제공한다', async ({ page }) => {
  const s = fixture(); s.omitCapability = true; await enter(page, s);
  await page.getByRole('button', { name: '답변 추천', exact: true }).click();
  await expect(panel(page)).toContainText('AI 추천 연결이 활성화되지 않았습니다.');
  await expect(panel(page).getByRole('button', { name: '추천 연결 다시 확인' })).toBeVisible();
  await expect(panel(page).getByRole('button', { name: '추천답변 생성', exact: true })).toBeDisabled();
  expect(s.calls.filter(call => call.type.includes('written_reply'))).toHaveLength(0);
  expect(sent(s)).toHaveLength(0);
});

test('읽기 전용이나 검수 상담도 추천 불가 사유를 표시하고 생성·전송하지 않는다', async ({ page }) => {
  const s = fixture(); s.readOnly = true; await enter(page, s);
  await expect(page.getByLabel('상담 메시지', { exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '답변 추천', exact: true }).click();
  await expect(panel(page)).toContainText('상담 시작 10분 전부터');
  await expect(panel(page).getByRole('button', { name: '추천답변 생성', exact: true })).toBeDisabled();
  s.readOnly = false; s.observer = true; await page.reload();
  await page.getByRole('button', { name: '답변 추천', exact: true }).click();
  await expect(panel(page)).toContainText('배정된 상담 담당자만');
  await expect(panel(page).getByRole('button', { name: '추천답변 생성', exact: true })).toBeDisabled();
  expect(s.calls.filter(call => call.type.includes('written_reply'))).toHaveLength(0);
  expect(sent(s)).toHaveLength(0);
});

test('새로고침 뒤 진행 중인 같은 상담 추천을 이어 확인하고 작업을 중복 생성하지 않는다', async ({ page }) => {
  const s = fixture(); s.complete = false; await enter(page, s); await recent(page); await generate(page);
  await expect(panel(page).getByRole('button', { name: '추천 생성 취소' })).toBeVisible();
  const created = s.calls.find(call => call.type === 'counselor_create_written_reply').data;
  await page.reload(); await page.getByRole('button', { name: '답변 추천', exact: true }).click();
  await expect(panel(page).getByRole('button', { name: '추천 생성 취소' })).toBeVisible();
  expect(s.calls.filter(call => call.type === 'counselor_get_active_written_reply')).toHaveLength(2);
  expect(s.calls.filter(call => call.type === 'counselor_cancel_written_reply')).toHaveLength(0);
  await expect(panel(page)).toContainText('지역과 전공을 함께 고려하고 싶어요.');
  expect(s.calls.filter(call => call.type === 'counselor_create_written_reply')).toHaveLength(1);
  expect(s.jobs.size).toBe(1);
  s.complete = true;
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  expect(s.calls.filter(call => call.type === 'counselor_get_written_reply').every(call => call.data.jobId === [...s.jobs.keys()][0])).toBe(true);
  expect(s.calls.filter(call => call.type === 'counselor_get_written_reply').every(call => call.data.expectedSessionId === created.expectedSessionId)).toBe(true);
  expect(sent(s)).toHaveLength(0);
});

test('재요청 간격 제한은 남은 시간을 표시하고 연타를 막으며 시간이 지나면 직접 재시도한다', async ({ page }) => {
  await page.clock.install(); const s = fixture(); s.busyOnce = true; await enter(page, s, { desktop: true });
  await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  await expect(panel(page).getByRole('button', { name: /초 뒤 추천 가능/ })).toBeDisabled();
  expect(s.calls.filter(call => call.type === 'counselor_create_written_reply')).toHaveLength(1);
  await page.clock.fastForward(3001); s.cooldownMs = 0;
  await expect(panel(page).getByRole('button', { name: '추천답변 생성', exact: true })).toBeEnabled();
  await generate(page); await page.clock.fastForward(1001);
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  expect(s.jobs.size).toBe(1); expect(sent(s)).toHaveLength(0);
});

test('시작이 거부된 추천은 상태를 다시 조회하지 않고 같은 범위로 새 요청을 만든다', async ({ page }) => {
  await page.clock.install();
  const s = fixture(); s.dispatchFailure = true;
  await enter(page, s, { desktop: true });
  await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click();
  await generate(page);
  await expect(panel(page)).toContainText('추천을 시작하지 못했습니다.');
  await expect(panel(page).getByRole('button', { name: /초 뒤 추천 가능/ })).toBeDisabled();
  await expect(panel(page).getByRole('button', { name: '추천 진행 상태 다시 확인' })).toHaveCount(0);
  await page.clock.fastForward(3001);
  expect(s.polls).toBe(0);
  await panel(page).getByRole('button', { name: '추천답변 새로 요청' }).click();
  await expect.poll(() => s.jobs.size).toBe(2);
  const requests = s.calls.filter(row => row.type === 'counselor_create_written_reply').map(row => row.data);
  expect(requests[1].clientRequestId).not.toBe(requests[0].clientRequestId);
  expect(requests[1]).toMatchObject({ startMessageId: requests[0].startMessageId, endMessageId: requests[0].endMessageId });
  await page.clock.fastForward(1001);
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  expect(sent(s)).toHaveLength(0);
});

test('추천 실패는 작업 잠금 안내 대신 서버가 확인한 원인을 표시한다', async ({ page }) => {
  const s = fixture(); s.terminal = 'failed'; s.failureCode = 'REPLY_SECRET_INVALID';
  await enter(page, s, { desktop: true }); await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  await expect(panel(page)).toContainText('AI 연결 설정 형식을 확인해야 합니다.');
  await expect(panel(page)).not.toContainText('진행 중인 추천을 기다리거나');
  expect(sent(s)).toHaveLength(0);
});

test('관리자는 사전 질문으로 추천을 받아 초안을 준비하지만 예약 시각 이후 명시적으로만 전송한다', async ({ page }) => {
  await page.clock.install();
  const s = fixture(); s.preparing = true; s.startAt = new Date(Date.now() + 600000).toISOString(); s.endAt = new Date(Date.parse(s.startAt) + 1800000).toISOString();
  s.messages = s.messages.filter(row => row.senderRole === 'student');
  await enter(page, s, { desktop: true });
  await expect(page.locator('.consulting-written-meta')).toContainText('상담 준비 중');
  const input = page.getByLabel('상담 메시지', { exact: true }), send = page.getByRole('button', { name: '전송', exact: true });
  await expect(input).toBeEnabled(); await expect(send).toBeDisabled();
  await input.fill('미리 작성하는 답변'); await input.press('Enter');
  await expect(input).toHaveValue('미리 작성하는 답변'); expect(sent(s)).toHaveLength(0);
  await input.fill('');
  await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  await expect(panel(page).getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  await expect(panel(page).getByRole('heading', { name: '공감·설명형' })).toBeVisible();
  await panel(page).getByRole('button', { name: '이 답변을 입력창으로' }).first().click();
  await expect(input).toHaveValue(bodies[0]); await input.press('Enter');
  await expect(input).toHaveValue(bodies[0]); await expect(send).toBeDisabled(); expect(sent(s)).toHaveLength(0);
  s.preparing = false; s.serverTime = s.startAt;
  await page.clock.fastForward(1001); await expect(send).toBeEnabled();
  await expect(input).toHaveValue(bodies[0]); expect(sent(s)).toHaveLength(0);
  await input.press('Enter'); await expect(input).toHaveValue('');
  await expect.poll(() => sent(s).length).toBe(1); expect(sent(s)[0].data.body).toBe(bodies[0]);
  expect(s.calls.filter(call => call.type === 'counselor_create_written_reply')).toHaveLength(1);
});

test('추천 근거는 성적 기준·분석 후보·자료 수를 표시하고 가져오기 전에는 전송하지 않는다', async ({ page }) => {
  const s = fixture(); s.grounding = { status: 'partial', scoreBasis: 'historical_reference', referenceYear: 2026, candidateCount: 3, sourceCount: 2, reasonCodes: ['CUT_REFERENCE_REVIEW_REQUIRED'] };
  await enter(page, s, { desktop: true }); await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  await expect(panel(page)).toContainText('2026 수능 참고 성적 · 분석 후보 3개 · 입시 근거 2건');
  expect(sent(s)).toHaveLength(0);
});

for (const desktop of [false, true]) test(`추천 수치의 학과·학년도·컷 통계와 원문은 초안별 근거를 펼쳐 확인한다 (${desktop ? '넓은 화면' : '모바일'})`, async ({ page }, testInfo) => {
  const s = fixture(); s.numerical = structuredClone(numericalReply);
  await page.setViewportSize({ width: 360, height: 800 }); await enter(page, s, { desktop });
  if (!desktop) await recent(page); else await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click();
  await generate(page);
  const first = panel(page).locator('.consulting-reply-card').first(), evidence = first.locator('.consulting-reply-evidence');
  await expect(first.getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  await expect(evidence).not.toHaveAttribute('open', '');
  await expect(evidence.getByRole('heading', { name: '합성대학교', exact: true })).not.toBeVisible();
  await evidence.locator(':scope > summary').click();
  await expect(evidence.getByRole('heading', { name: '합성대학교', exact: true })).toBeVisible();
  await expect(evidence).toContainText('합성캠퍼스 · 합성공학과'); await expect(evidence).toContainText('2027학년도 · 가군');
  await expect(evidence).toContainText('63점'); await expect(evidence).toContainText('60점'); await expect(evidence).toContainText('65점');
  await expect(evidence).toContainText('등록자 70% 추정선'); await expect(evidence).toContainText('2026학년도 자료를 2027학년도 환산 척도');
  await expect(evidence).toContainText('17쪽'); await expect(evidence.getByRole('link', { name: '원문 확인 ↗' }).first()).toHaveAttribute('href', 'https://admission.example.ac.kr/guide.pdf');
  await expect(evidence.getByRole('link', { name: '원문 확인 ↗' }).first()).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(evidence).not.toContainText('다른합성대학교');
  await evidence.getByText('사용한 자료 버전', { exact: true }).click(); await expect(evidence).toContainText('ADMISSION_RELEASE_SYNTHETIC');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('reply-evidence-' + (desktop ? 'desktop' : 'mobile') + '.png'), fullPage: true });
  await first.getByRole('button', { name: '이 답변을 입력창으로' }).click();
  await expect(page.getByLabel('상담 메시지', { exact: true })).toHaveValue(numericalReply.drafts[0].body);
  expect(sent(s)).toHaveLength(0); expect(numericalReply.drafts[0].body).not.toContain('SOURCE_');
});

test('출처가 맞지 않는 수치 응답은 초안이나 가져오기 버튼으로 제공하지 않는다', async ({ page }) => {
  const s = fixture(); s.numerical = structuredClone(numericalReply);
  s.numerical.evidence.units[0].proof.cut.passSourceIds = ['SOURCE_UNKNOWN'];
  await enter(page, s, { desktop: true }); await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  await expect(panel(page)).toContainText('추천 응답을 확인하지 못했습니다.');
  await expect(panel(page).getByRole('button', { name: '이 답변을 입력창으로' })).toHaveCount(0); expect(sent(s)).toHaveLength(0);
});

test('검수 자료가 없으면 수치 없는 초안을 유지하고 근거 부족을 명확하게 표시한다', async ({ page }) => {
  const s = fixture(), sample = structuredClone(numericalReply);
  sample.drafts = bodies.map((body, index) => ({ style: index ? 'empathic' : 'core', body, sourceRefs: ['M01', 'S1'] }));
  sample.evidence = { ...sample.evidence, release: null, units: [], documents: [], uses: ['core', 'empathic'].map(style => ({ style, claims: [] })) };
  s.numerical = sample;
  await enter(page, s, { desktop: true }); await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click(); await generate(page);
  const first = panel(page).locator('.consulting-reply-card').first();
  await expect(first.getByRole('button', { name: '이 답변을 입력창으로' })).toBeEnabled();
  const evidence = first.locator('.consulting-reply-evidence'); await evidence.locator(':scope > summary').click();
  await expect(evidence).toContainText('이 초안에는 대학·학과별 수치를 사용하지 않았습니다.');
  await expect(evidence.locator('.consulting-reply-unit')).toHaveCount(0); await expect(evidence.getByRole('link')).toHaveCount(0);
  expect(sent(s)).toHaveLength(0);
});

test('후속 질문은 앞선 대화를 포함하고 수치 없는 모집 근거도 가져오기 전에 최신성을 확인한다', async ({ page }) => {
  const s = fixture(), sample = structuredClone(numericalReply);
  s.contractV2 = true;
  s.supportsPreviousContext = true;
  s.messages[1].body = '합성대학교 합성캠퍼스 보건행정학과를 말씀하시는 건가요?';
  s.messages[2].body = '그 학과는 어때요?';
  s.messages.unshift(message(0, 'student', '서울만 보고 싶어요.'));
  const catalog = { id: 'UNIT_SYNTHETIC_NOTICE', universityName: '합성대학교', campusName: '합성캠퍼스', unitName: '보건행정학과',
    admissionGroup: 'na', trackName: '수능 일반전형', reasonCode: 'FORMULA_REVIEW_PENDING', sourceIds: [sample.evidence.documents[0].sourceId] };
  s.numerical = { drafts: bodies.map((body, index) => ({ style: index ? 'empathic' : 'core', body, sourceRefs: ['S1', 'M03'] })), evidence: {
    ...sample.evidence, version: 'written-reply-evidence-v2', units: [], searchIncomplete: false, catalogMatches: [catalog], documents: [sample.evidence.documents[0]],
    uses: ['core', 'empathic'].map(style => ({ style, claims: [], catalogMatchIds: [catalog.id] })) } };
  await enter(page, s, { desktop: true });
  await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click();
  await expect(panel(page)).toContainText('선택한 대화 3개');
  const include = panel(page).getByRole('checkbox', { name: '앞 대화도 참고' });
  await expect(include).toBeChecked();
  await generate(page);
  const first = panel(page).locator('.consulting-reply-card').first(), evidence = first.locator('.consulting-reply-evidence');
  await expect(first.getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  expect(s.calls.find(call => call.type === 'counselor_create_written_reply').data).toMatchObject({ replyContractVersion: 2, includePreviousContext: true,
    startMessageId: s.messages[1].messageId, endMessageId: s.messages[3].messageId });
  await expect(panel(page)).toContainText('앞 대화 1개 참고');
  await evidence.locator(':scope > summary').click();
  await expect(evidence).toContainText('보건행정학과');
  await expect(evidence).toContainText('환산식 검수 중');
  await expect(evidence).toContainText('모집 정보 출처');
  await include.uncheck();
  await panel(page).getByRole('button', { name: '다시 추천받기' }).click();
  await expect(first.getByRole('heading', { name: '핵심 전달형' })).toBeVisible();
  expect(s.calls.filter(call => call.type === 'counselor_create_written_reply').at(-1).data.includePreviousContext).toBeUndefined();
  await expect(panel(page).getByText('앞 대화 1개 참고', { exact: true })).toHaveCount(0);
  const polls = s.polls;
  s.terminal = 'stale';
  await first.getByRole('button', { name: '이 답변을 입력창으로' }).click();
  await expect(panel(page)).toContainText('최신 자료로 다시 추천해주세요');
  await expect(page.getByLabel('상담 메시지', { exact: true })).toHaveValue('');
  expect(s.polls).toBeGreaterThan(polls);
  expect(sent(s)).toHaveLength(0);
});

test('질문마다 공식 출처와 검토가 필요한 초안을 확인하고 입력창에 가져올 수 있다', async ({ page }) => {
  const s = fixture(), sample = structuredClone(numericalReply);
  s.contractV2 = true;
  s.messages[0].body += ' 모집인원도 알고 싶어요.';
  s.messages[2].body = '그러면 전과는 어떻게 하나요?';
  const doc = sample.evidence.documents[0];
  s.numerical = { drafts: bodies.map((body, index) => ({ style: index ? 'empathic' : 'core', body, sourceRefs: ['S1', 'M01', 'M03'] })),
    checks: ['질문 2의 초안을 검토해 주세요.'], evidence: {
    ...sample.evidence, version: 'written-reply-evidence-v2', draftPolicyVersion: 3, units: [], searchIncomplete: false, catalogMatches: [], documents: [doc],
    officialEvidence: [{ topic: 'history', target: '합성대학교 보건행정학과', year: 2027, status: 'verified',
      text: '2027학년도 모집인원은 14명이에요.', sourceIds: [doc.sourceId] }],
    questions: [
      { id: 'Q1', kind: 'admission_policy', status: 'comparable', sourceRefs: ['M01'], conditions: [], review: null, unitIds: [], catalogMatchIds: [], officialIndexes: [0] },
      { id: 'Q2', kind: 'academic_transfer', status: 'source_unavailable', sourceRefs: ['M03'], conditions: [], review: 'draft_needed', unitIds: [], catalogMatchIds: [], officialIndexes: [] }
    ],
    uses: ['core', 'empathic'].map(style => ({ style, claims: [], catalogMatchIds: [] })) } };
  await enter(page, s, { desktop: true });
  await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click();
  await generate(page);
  const evidence = panel(page).locator('.consulting-reply-evidence').first();
  await expect(evidence.locator(':scope > summary')).toContainText('공식 근거 1건');
  await evidence.locator(':scope > summary').click();
  await expect(evidence.getByRole('heading', { name: '질문 1 · 모집 안내' })).toBeVisible();
  await expect(evidence.getByRole('heading', { name: '질문 2 · 전과·복수전공' })).toBeVisible();
  await expect(evidence).toContainText('모집인원은 14명');
  await expect(evidence).toContainText('공식 자료 출처');
  await expect(evidence).toContainText('이 질문의 답변 문장을 검토해 주세요.');
  await expect(evidence.getByRole('link')).toHaveAttribute('href', doc.url);
  await panel(page).getByRole('button', { name: '이 답변을 입력창으로' }).first().click();
  await expect(page.getByLabel('상담 메시지', { exact: true })).toHaveValue(bodies[0]);
  expect(sent(s)).toHaveLength(0);
});
for (const scoped of [false, true]) test(scoped ? '공식 자료가 없는 학과 비교도 전형과 실제 비교 건수를 표시한다' : '계산기 지원 단계와 상담사의 조합 판단을 구분한다', async ({ page }) => {
  const s = fixture(), sample = structuredClone(numericalReply), unit = sample.evidence.units[0];
  Object.assign(unit, { admissionTrackName: '일반전형', preferenceRank: 1, scoreScope: 'admission_score', projectedInputs: false,
    peerEstimate: false, scoreInputEstimated: false, possibilityIndex: null, riskBand: 'unknown',
    calculator: { scope: 'admission_score', assumed: 0, band: 'neutral', percent: 63, low: 60, high: 66, floor: false, capacity: 7, history: false, seatsChanged: false },
    assessment: { candidateRef: unit.admissionUnitId, passDelta: 3, registered70Delta: -2, role: 'near', reasonCodes: [] } });
  s.contractV2 = true;
  s.numerical = { drafts: bodies.map((body, index) => ({ style: index ? 'empathic' : 'core', body, sourceRefs: ['S1', 'M03'] })), evidence: {
    ...sample.evidence, version: 'written-reply-evidence-v2', units: [unit], searchIncomplete: false, catalogMatches: [],
    uses: ['core', 'empathic'].map(style => ({ style, claims: sample.evidence.uses[0].claims, catalogMatchIds: [] })) } };
  if (scoped) {
    unit.peerEstimate = true;
    unit.convertedScore = 63.019;
    unit.referenceLines.passLine = 60.001;
    Object.assign(unit.assessment, { passDelta: 3.018, registered70Delta: -1.981 });
    unit.referenceLines.precision = 'standard';
    Object.assign(s.numerical.evidence, {
      draftPolicyVersion: 3,
      questions: [{ id: 'Q1', kind: 'admission_comparison', status: 'comparable', sourceRefs: ['M03'], conditions: [], review: null,
        unitIds: [unit.admissionUnitId], catalogMatchIds: [], officialIndexes: [] }]
    });
  }
  await enter(page, s, { desktop: !scoped });
  if (scoped) await recent(page); else await panel(page).getByRole('button', { name: '최근 학생 질문 선택' }).click();
  await generate(page);
  const evidence = panel(page).locator('.consulting-reply-card').first().locator('.consulting-reply-evidence');
  await evidence.locator(':scope > summary').click();
  await expect(evidence).toContainText('소신 · 약 63% (60~66%)');
  if (scoped) {
    await expect(evidence.locator(':scope > summary')).toContainText('컷 비교 1건');
    await expect(evidence.locator(':scope > summary')).not.toContainText('공식 근거 0건');
    await expect(evidence).toContainText('유사 모집단위 참고');
    await expect(evidence).toContainText('+3.01점');
  }
  await expect(evidence).toContainText('원서 조합');
  await expect(evidence).toContainText('컷 근처');
  await expect(evidence).not.toContainText('적정 검토');
  expect(sent(s)).toHaveLength(0);
});

for (const desktop of [false, true]) test('상담사는 초안을 비교하고 선택한 관점으로 재추천하고 원래 답변을 불러올 수 있다 ' + (desktop ? '데스크톱' : '모바일'), async ({ page }, testInfo) => {
  const s = fixture();
  Object.assign(s, { singleDraft: true, contractV2: true, supportsPreviousContext: true, options: new Map() });
  const styles = ['core', 'strategy', 'empathic'];
  const words = [bodies[0], '올해 진학을 우선한다면 붙었을 때 다닐 수 있는 전공부터 정하는 게 좋아요.', bodies[1]];
  const revised = '원하는 전공과 지역 사이에서 고민이 될 수 있어요. 합격하면 다닐 마음이 있는 학교부터 골라 봐요.';
  s.numerical = { drafts: styles.map((style, i) => ({ style, body: words[i], sourceRefs: ['S1', 'M01'] })), checks: [],
    evidence: { version: 'written-reply-evidence-v2', draftPolicyVersion: 5, scoreBasis: 'unavailable', referenceYear: null, release: null,
      units: [], documents: [], catalogMatches: [], searchIncomplete: false,
      uses: styles.map(style => ({ style, claims: [], catalogMatchIds: [] })),
      questions: [{ id: 'Q1', kind: 'admission_comparison', status: 'source_unavailable', sourceRefs: ['M01'],
        conditions: [], review: null, unitIds: [], catalogMatchIds: [], officialIndexes: [] }] } };
  await enter(page, s, { desktop });
  const p = panel(page);
  if (desktop) await p.getByRole('button', { name: '최근 학생 질문 선택' }).click();
  else await recent(page);
  await generate(page);
  await expect(p.getByRole('tab')).toHaveCount(3);
  const id = [...s.jobs.keys()][0];
  s.options.set(id, structuredClone(s.numerical));
  const card = p.getByRole('tabpanel');
  await expect(card).toContainText(words[0]);
  await p.getByRole('tab', { name: /옵션 A/ }).click();
  await expect(card).toContainText(words[1]);
  await card.getByRole('button', { name: '비교하기' }).click();
  const dialog = p.getByRole('dialog', { name: '추천답변 비교' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '옵션 B 선택' }).click();
  await expect(dialog).toBeHidden();
  await expect(card).toContainText(words[2]);
  await p.getByText('옵션 B 반영해 재추천', { exact: true }).click();
  await p.getByRole('button', { name: '공감 먼저' }).click();
  const note = p.getByLabel(/상담사 수정 요청/);
  await expect(note).toHaveValue('학생의 걱정에 먼저 답해 주세요.');
  const instruction = '옵션 B의 공감은 살리고 판단 기준을 덧붙여 주세요.';
  await note.fill(instruction);
  await expect(p).toBeVisible();
  expect(await p.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('draft-options.png'), scale: 'css' });
  s.complete = false;
  s.numerical.drafts[0].body = revised;
  await p.getByRole('button', { name: '수정 요청 반영하기' }).click();
  await expect(p.getByRole('button', { name: '추천 생성 취소' })).toBeVisible();
  await expect(card).toContainText(words[2]);
  const requests = s.calls.filter(c => c.type === 'counselor_create_written_reply');
  expect(requests).toHaveLength(2);
  expect(requests[1].data).toMatchObject({ replyDraftPolicyVersion: 5, includePreviousContext: true,
    startMessageId: requests[0].data.startMessageId, endMessageId: requests[0].data.endMessageId });
  expect(requests[1].data.replyRevision).toEqual({ jobId: id, style: 'empathic', instruction });
  s.complete = true;
  await expect(card).toContainText(revised);
  await p.getByRole('button', { name: '이전 추천으로 돌아가기' }).click();
  await expect(card).toContainText(words[0]);
  await p.getByRole('tab', { name: /옵션 A/ }).click();
  await card.getByRole('button', { name: '이 답변을 입력창으로' }).click();
  await expect(page.getByLabel('상담 메시지', { exact: true })).toHaveValue(words[1]);
  if (!desktop) await page.getByRole('button', { name: '답변 추천', exact: true }).click();
  await p.locator('.consulting-reply-range > summary').click();
  await p.getByLabel('앞 대화도 참고').uncheck();
  await expect(p.getByRole('tab')).toHaveCount(0);
  expect(sent(s)).toHaveLength(0);
});

test('동일한 단일 재추천은 변경 없음으로 알리고 복원 시 안내를 지운다', async ({ page }) => {
  const s = fixture();
  Object.assign(s, { singleDraft: true, contractV2: true, supportsPreviousContext: true, options: new Map() });
  s.numerical = { drafts: [{ style: 'core', body: bodies[0], sourceRefs: ['S1', 'M01'] }], checks: [],
    evidence: { version: 'written-reply-evidence-v2', draftPolicyVersion: 5, scoreBasis: 'unavailable', referenceYear: null, release: null,
      units: [], documents: [], catalogMatches: [], searchIncomplete: false, uses: [{ style: 'core', claims: [], catalogMatchIds: [] }],
      questions: [{ id: 'Q1', kind: 'admission_comparison', status: 'source_unavailable', sourceRefs: ['M01'],
        conditions: [], review: null, unitIds: [], catalogMatchIds: [], officialIndexes: [] }] } };
  await enter(page, s, { desktop: true });
  const p = panel(page);
  await p.getByRole('button', { name: '최근 학생 질문 선택' }).click();
  await generate(page);
  const notice = p.getByText('추천답변이 이전과 같아요. 문구가 바뀌지 않았어요.', { exact: true });
  await expect(notice).toHaveCount(0);
  await p.getByText('추천답변 반영해 재추천', { exact: true }).click();
  await p.getByRole('button', { name: '두 문장', exact: true }).click();
  await p.getByRole('button', { name: '수정 요청 반영하기' }).click();
  await expect(notice).toBeVisible();
  await expect(p.getByRole('tab')).toHaveCount(0);
  await expect(page.getByLabel('상담 메시지', { exact: true })).toHaveValue('');
  await p.getByRole('button', { name: '이전 추천으로 돌아가기' }).click();
  await expect(notice).toHaveCount(0);
  await expect(p).toContainText(bodies[0]);
  expect(sent(s)).toHaveLength(0);
});

test('마지막 질문만 선택해도 설정 재확인 후 직전 상담을 참고하고 범위를 변경할 수 있다', async ({ page }) => {
  const s = fixture();
  let release;
  Object.assign(s, { contractV2: true, supportsPreviousContext: true, supportsContextRange: true,
    activeFailures: 1, probeGate: new Promise(resolve => { release = resolve; }) });
  s.messages[1].body = '합성대학교 인문 모집단위를 살펴봤어요.';
  s.messages[2].body = '다른 합격할 만한 전형 없나요? 낮은 과도 괜찮아요.';
  await enter(page, s, { desktop: true });
  const p = panel(page);
  await page.getByRole('button', { name: '대화를 선택해 답변 추천' }).click();
  await expect.poll(() => s.calls.filter(call => call.type === 'counselor_get_active_written_reply').length).toBe(2);
  release();
  await p.getByRole('button', { name: '최근 학생 질문 선택' }).click();
  await expect(p.getByLabel('앞 대화도 참고')).toBeChecked();
  await expect(p).toContainText('선택한 대화 1개');
  await p.getByText(/직전 상담사 답변 참고/).click();
  await expect(p).toContainText(s.messages[1].body);
  await p.getByLabel('참고 시작').selectOption(s.messages[1].messageId);
  await p.getByLabel('후속 질문의 대학').selectOption('합성대학교');
  await generate(page);
  await expect.poll(() => s.calls.find(call => call.type === 'counselor_create_written_reply')?.data).toMatchObject({
    startMessageId: s.messages[2].messageId, endMessageId: s.messages[2].messageId, includePreviousContext: true,
    contextStartMessageId: s.messages[1].messageId, contextAnchorId: s.messages[1].messageId, contextSchool: '합성대학교'
  });
  expect(sent(s)).toHaveLength(0);
});

test('추천 설정을 계속 읽지 못하면 앞 대화를 빼고 요청하지 않는다', async ({ page }) => {
  const s = fixture();
  Object.assign(s, { contractV2: true, supportsPreviousContext: true, activeFailures: 2 });
  await enter(page, s, { desktop: true });
  const p = panel(page);
  await p.getByRole('button', { name: '최근 학생 질문 선택' }).click();
  await expect(p.getByRole('button', { name: '추천답변 생성' })).toBeDisabled();
  await p.getByRole('button', { name: '추천 진행 상태 다시 확인' }).click();
  await expect(p.getByLabel('앞 대화도 참고')).toBeChecked();
  await expect(p.getByRole('button', { name: '추천답변 생성' })).toBeEnabled();
  expect(s.jobs.size).toBe(0);
});

for (const desktop of [false, true]) test('지원 전형 교정은 상담별로 고정과 제외를 구분하고 전송하지 않는다 ' + (desktop ? '데스크톱' : '모바일'), async ({page}, testInfo) => {
  const s = fixture();
  const choice = { key: 'PICK_' + 'a'.repeat(32), school: '테스트대학교', label: '테스트대학교 서울 나군 경영학부 일반전형', group: 'na' };
  const second = { key: 'PICK_' + 'b'.repeat(32), school: '비교대학교', label: '비교대학교 서울 다군 경제학과 일반전형', group: 'da' };
  Object.assign(s, { singleDraft: true, contractV2: true, supportsPreviousContext: true, supportsContextRange: true, options: new Map(), board: [choice, second] });
  s.messages[0].body += ' 통학이 가능한 곳만 원해요.';
  const styles = ['core','strategy','empathic'];
  const controls = { pins: { na: choice.key, ga: 'empty' }, excluded: [], schools: [second.school], current: [], focus: [], alternatives: false };
  s.numerical = { replyBoard: { controls, current: [choice], compared: [choice], selections: [choice],
    review: { task: desktop ? 'distance' : 'comparison', filters: ['통학 필수', '비교대학교 제외'], refs: [{ kind: 'condition', id: s.messages[0].messageId }] } },
    drafts: styles.map((style,i) => ({style,body:bodies[i] || '지원 대상과 겹치는 군이 있는지 먼저 비교해 보세요.',sourceRefs:['S1','M01']})), checks: [],
    evidence: { version:'written-reply-evidence-v2', draftPolicyVersion:5, scoreBasis:'unavailable', referenceYear:null, release:null, units:[], documents:[], catalogMatches:[], searchIncomplete:false,
      uses:styles.map(style=>({style,claims:[],catalogMatchIds:[]})),questions:[{id:'Q1',kind:'admission_comparison',status:'source_unavailable',sourceRefs:['M01'],conditions:[],review:null,unitIds:[],catalogMatchIds:[],officialIndexes:[]}]} };
  await enter(page,s,{desktop});
  const p = panel(page);
  if (desktop) await p.getByRole('button', { name: '최근 학생 질문 선택' }).click();
  else await recent(page);
  await p.getByText('전형 확인·교정',{exact:true}).click();
  await p.getByRole('searchbox').fill('테스트대 경영');
  await p.getByRole('button',{name:'전형 찾기'}).click();
  const results=p.getByRole('list',{name:'전형 검색 결과'});
  await results.getByRole('listitem').filter({hasText:choice.label}).getByRole('button',{name:'나군 고정'}).click();
  await p.getByRole('button',{name:'가군 비우기'}).click();
  await results.getByRole('listitem').filter({hasText:second.label}).getByRole('button',{name:'이 대학 제외'}).click();
  await expect(p.getByText(/전형 확인·교정 · 고정 2 · 제외 1/)).toBeVisible();
  await expect(p.getByRole('button',{name:'나군 고정 해제'})).toBeEnabled();
  expect(await p.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await p.screenshot({path:testInfo.outputPath('board.png')});
  await generate(page);
  await expect(p.getByRole('tab')).toHaveCount(3);
  expect(s.calls.find(x=>x.type==='counselor_create_written_reply').data.replyBoard).toEqual(controls);
  const review = p.locator('details').filter({ has: page.getByText(desktop ? '답변 근거 · 대학별 예상선 차이' : '답변 근거 · 전형 비교', { exact: true }) });
  await review.locator('summary').click();
  await expect(review).toContainText('통학 필수');
  await expect(review).toContainText(s.messages[0].body);
  await expect(review).toContainText(choice.label);
  expect(await review.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await review.screenshot({ path: testInfo.outputPath('answer-review.png') });
  await review.getByRole('button',{name:desktop ? '여기부터 참고' : '여기까지 제외'}).click();
  await expect(p.getByRole('tab')).toHaveCount(0);
  const newStart = s.messages[desktop ? 0 : 1].messageId;
  await expect(p.getByLabel('참고 시작')).toHaveValue(newStart);
  delete s.numerical.replyBoard.review;
  await generate(page);
  await expect(p.getByRole('tab')).toHaveCount(3);
  const narrowed = s.calls.filter(x=>x.type==='counselor_create_written_reply').at(-1).data;
  expect(narrowed.contextStartMessageId).toBe(newStart);
  expect(narrowed.replyBoard).toEqual(controls);
  await expect(review).toHaveCount(0);
  await p.getByRole('button',{name:'선택과 교정 초기화'}).click();
  await expect(p.getByRole('tab')).toHaveCount(0);
  expect(sent(s)).toHaveLength(0);
});
