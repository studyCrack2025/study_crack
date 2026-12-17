import test from 'node:test';
import assert from 'node:assert/strict';
import { replyChangeNotice, selectedReplyMessages, replyRangeIssue, mergeReplyDraft, validReplyJob, validReplyAvailability, replyFailureMessage, replyWaitDeadline, writtenReplyUnavailableReason } from '../../studycrack-mobile-app/src/features/consulting-v2/written-reply-model.js';
import { createWrittenReply, getWrittenReply, cancelWrittenReply, getActiveWrittenReply } from '../../studycrack-mobile-app/src/features/consulting-v2/written-reply-api.js';
import { readFileSync } from 'node:fs';
import { validReplyEvidence, unitEvidenceSources } from '../../studycrack-mobile-app/src/features/consulting-v2/written-reply-evidence.js';

const messages = [{ messageId: 'a', senderRole: 'student', body: '질문' }, { messageId: 'b', senderRole: 'counselor', body: '답변' }, { messageId: 'c', senderRole: 'student', body: '추가 질문' }];
test('a visible recommendation panel still requires explicit server permission for an assigned, writable consultation', () => {
  const session = { canManage: true, canSuggestReplies: true, writable: true, status: 'open' };
  assert.equal(writtenReplyUnavailableReason(session, 'connected'), '');
  assert.equal(writtenReplyUnavailableReason(session, 'reconnecting'), '', 'a temporary reconnect must not abandon an active recommendation');
  for (const canSuggestReplies of [undefined, false, 'true']) assert.match(writtenReplyUnavailableReason({ ...session, canSuggestReplies }, 'connected'), /AI 추천 연결/);
  for (const patch of [{ observer: true }, { canManage: false }, { canManage: undefined }]) assert.match(writtenReplyUnavailableReason({ ...session, ...patch }, 'connected'), /배정된 상담 담당자/);
  assert.match(writtenReplyUnavailableReason({ ...session, writable: false }, 'connected'), /시작 10분 전/);
  assert.equal(writtenReplyUnavailableReason({ ...session, writable: false, canCompose: true }, 'connected'), '', 'preparation enables suggestions without granting transmission');
  assert.match(writtenReplyUnavailableReason({ ...session, writable: true, canCompose: false }, 'connected'), /시작 10분 전/);
  assert.match(writtenReplyUnavailableReason({ ...session, serviceHold: true }, 'connected'), /서비스 보류/);
  assert.match(writtenReplyUnavailableReason({ ...session, status: 'completed' }, 'connected'), /완료된 상담/);
  assert.match(writtenReplyUnavailableReason(session, 'denied'), /접근 권한/);
  assert.match(writtenReplyUnavailableReason(session, 'changed'), /상담 일정/);
  assert.match(writtenReplyUnavailableReason(null, 'connecting'), /상담 정보/);
});
test('range includes intervening counselor context without silently expanding on later messages', () => {
  const range = { start: 'a', end: 'b' };
  assert.deepEqual(selectedReplyMessages(messages, range), messages.slice(0, 2));
  assert.deepEqual(selectedReplyMessages([...messages, { messageId: 'd' }], range), messages.slice(0, 2));
  assert.deepEqual(selectedReplyMessages(messages, { start: 'a', end: null }), []);
  assert.deepEqual(selectedReplyMessages(messages, { start: 'b', end: 'a' }), []);
  assert.deepEqual(selectedReplyMessages(messages, { start: 'other', end: 'b' }), []);
});
test('empty, attachment-only, oversize and counselor-only selections require correction', () => {
  for (const selected of [[], [{ senderRole: 'student', body: '' }], [messages[1]], Array(31).fill(messages[0]), [{ senderRole: 'student', body: 'x'.repeat(12001) }]]) assert.ok(replyRangeIssue(selected));
  assert.equal(replyRangeIssue(messages), '');
});
test('explicit append preserves the latest composer verbatim; replace and length boundary require explicit choice', () => {
  assert.equal(mergeReplyDraft('이미 작성한 글\n', '추천답변', 'append'), '이미 작성한 글\n\n\n추천답변');
  assert.equal(mergeReplyDraft('기존 글', '추천답변', 'replace'), '추천답변');
  assert.equal(mergeReplyDraft('x'.repeat(1998), '답변', 'append'), null);
  assert.equal(mergeReplyDraft('기존 글', '', 'replace'), null);
  assert.equal(mergeReplyDraft('기존 글', '추천', 'auto'), null);
});
test('generation, polling and cancellation never invoke a message send endpoint or send browser context', async () => {
  const calls = [], reply = { jobId: `REPLY_${'a'.repeat(64)}`, status: 'queued' };
  const binding = { consultingApiUrl: 'https://example.invalid', apiFetch: async (_, options) => { calls.push(JSON.parse(options.body)); return { ok: true, status: 200, json: async () => ({ success: true, data: { reply } }) }; } };
  const data = { caseId: 'case', expectedSessionId: 'session', startMessageId: 'a', endMessageId: 'b', clientRequestId: 'id' };
  await createWrittenReply(binding, data); await getWrittenReply(binding, { jobId: reply.jobId }); await cancelWrittenReply(binding, { jobId: reply.jobId });
  assert.deepEqual(calls.map(call => call.type), ['counselor_create_written_reply', 'counselor_get_written_reply', 'counselor_cancel_written_reply']); assert.deepEqual(calls[0].data, data);
});
test('another request result or partial drafts cannot be offered for insertion', () => {
  const job = { jobId: `REPLY_${'a'.repeat(64)}`, status: 'succeeded', startMessageId: 'a', endMessageId: 'b', checks: [], drafts: [{ style: 'core', body: '상담자가 검토할 핵심 전달형 답변을 준비했습니다.', sourceRefs: ['M01'] }, { style: 'empathic', body: '학생의 상황과 마음을 고려해서 차근차근 확인해보겠습니다.', sourceRefs: ['M01', 'S1'] }] };
  assert.equal(validReplyJob(job, { range: { start: 'a', end: 'b' }, jobId: job.jobId }), true);
  assert.equal(validReplyJob(job, { range: { start: 'a', end: 'c' } }), false);
  assert.equal(validReplyJob(job, { jobId: `REPLY_${'b'.repeat(64)}` }), false);
  assert.equal(validReplyJob({ ...job, drafts: job.drafts.slice(0, 1) }), false);
});

test('active status is a read-only scoped request, retries one recovered authentication read, and never creates work', async () => {
  const calls = []; let reads = 0;
  const binding = { consultingApiUrl: 'https://example.invalid', apiFetch: async (_, options) => {
    calls.push(JSON.parse(options.body));
    if (++reads === 1) throw Object.assign(new Error('recover read'), { code: 'AUTH_RETRY_REQUIRED', status: 409 });
    return { ok: true, status: 200, json: async () => ({ success: true, data: { reply: null, retryAfterMs: 3000, reason: 'cooldown' } }) };
  } };
  const result = await getActiveWrittenReply(binding, { caseId: 'case', expectedSessionId: 'session' });
  assert.equal(result.ok, true); assert.equal(result.data.retryAfterMs, 3000);
  assert.deepEqual(calls, Array(2).fill({ type: 'counselor_get_active_written_reply', data: { caseId: 'case', expectedSessionId: 'session' } }));
});

test('active response validation accepts bounded waits and real message ranges, not malformed jobs or arbitrary provider errors', () => {
  const reply = { jobId: `REPLY_${'a'.repeat(64)}`, status: 'running', startMessageId: '01K00000000000000000000001', endMessageId: '01K00000000000000000000003' };
  assert.equal(validReplyAvailability({ reply, retryAfterMs: 110000, reason: 'running' }), true);
  assert.equal(validReplyAvailability({ reply: null, retryAfterMs: 0, reason: 'ready' }), true);
  for (const patch of [{ retryAfterMs: -1 }, { retryAfterMs: 120001 }, { retryAfterMs: '1000' }, { reason: 'unknown' }, { reply: { ...reply, startMessageId: 'invalid' } }, { reply: { ...reply, startMessageId: reply.endMessageId, endMessageId: reply.startMessageId } }]) assert.equal(validReplyAvailability({ reply, retryAfterMs: 0, reason: 'running', ...patch }), false);
  assert.match(replyFailureMessage('REPLY_MODEL_INVALID'), /모델 설정/);
  assert.match(replyFailureMessage('REPLY_SECRET_UNAVAILABLE'), /접근 권한/);
  assert.ok(!replyFailureMessage('private provider response').includes('private provider response'));
});
test('previous context negotiation and job summaries accept only the public v2 shape', () => {
  const availability = { reply: null, retryAfterMs: 0, reason: 'ready', replyContractVersion: 2 };
  assert.equal(validReplyAvailability({ ...availability, supportsPreviousContext: true }), true);
  assert.equal(validReplyAvailability({ ...availability, replyDraftPolicyVersion: 3 }), true);
  assert.equal(validReplyAvailability({ ...availability, replyContractVersion: undefined, supportsPreviousContext: true }), false);
  assert.equal(validReplyAvailability({ ...availability, replyContractVersion: undefined, replyDraftPolicyVersion: 3 }), false);
  const job = { jobId: `REPLY_${'a'.repeat(64)}`, status: 'queued', replyContractVersion: 2 };
  assert.equal(validReplyJob(job), true);
  assert.equal(validReplyJob({ ...job, previousContext: { coverage: 'partial', messageCount: 4 } }), true);
  for (const previousContext of [{ coverage: 'unavailable', messageCount: 1 }, { coverage: 'complete', messageCount: 19 },
    { coverage: 'complete', messageCount: 1, turns: [{ text: 'private' }] }]) assert.equal(validReplyJob({ ...job, previousContext }), false);
});
test('an extended job resumes with server time and repeated polls never extend its deadline', () => {
  const job = { jobId: 'REPLY_' + 'f'.repeat(64), status: 'running', replyContractVersion: 2, replyBudgetMs: 180000, remainingMs: 179000,
    startMessageId: '01K00000000000000000000001', endMessageId: '01K00000000000000000000003' };
  const availability = { reply: job, retryAfterMs: 179000, reason: 'running', replyTimingVersion: 1, replyContractVersion: 2 };
  assert.equal(validReplyAvailability(availability), true);
  assert.equal(validReplyAvailability({ ...availability, replyTimingVersion: undefined }), false);
  assert.equal(validReplyJob({ ...job, remainingMs: 181000 }), false);
  assert.equal(validReplyJob({ ...job, replyBudgetMs: 125000 }), false);
  assert.equal(validReplyJob({ ...job, replyBudgetMs: undefined }), false);
  const deadline = replyWaitDeadline(job, 10000);
  assert.equal(deadline, 191000);
  assert.equal(replyWaitDeadline(job, 11500, deadline), deadline);
  assert.equal(replyWaitDeadline({ ...job, remainingMs: 30000 }, 150000, deadline), 182000);
});
test('single drafts require the negotiated evidence format and remain within the message limit', () => {
  assert.equal(validReplyAvailability({ reply: null, retryAfterMs: 0, reason: 'ready', replyContractVersion: 2, supportsSingleDraft: true }), true);
  const body = '같은 전형의 컷과 가까우면 도전 후보로 볼 수 있어요.';
  const draft = { style: 'core', body, sourceRefs: ['M01'] };
  const evidence = { version: 'written-reply-evidence-v2', draftPolicyVersion: 4, scoreBasis: 'unavailable', referenceYear: null,
    release: null, units: [], documents: [], catalogMatches: [], searchIncomplete: false,
    uses: [{ style: 'core', claims: [], catalogMatchIds: [] }],
    questions: [{ id: 'Q1', kind: 'admission_comparison', status: 'source_unavailable', sourceRefs: ['M01'],
      conditions: [], review: null, unitIds: [], catalogMatchIds: [], officialIndexes: [] }] };
  const job = { jobId: 'REPLY_' + 'a'.repeat(64), status: 'succeeded', replyContractVersion: 2, checks: [], drafts: [draft], evidence };
  assert.equal(validReplyJob(job), true);
  const contextual = { ...job, previousContext: { coverage: 'partial', messageCount: 18 }, previousInspectedCount: 81 };
  assert.equal(validReplyJob(contextual), true);
  assert.equal(validReplyJob({ ...contextual, previousInspectedCount: 17 }), false);
  assert.equal(validReplyJob({ ...job, previousInspectedCount: 81 }), false);
  assert.equal(validReplyJob({ ...job, drafts: [{ ...draft, body: '가'.repeat(1600) }] }), true);
  assert.equal(validReplyJob({ ...job, drafts: [{ ...draft, body: '가'.repeat(1601) }] }), false);
  assert.equal(validReplyJob({ ...job, drafts: [draft, { ...draft, style: 'empathic' }] }), false);
  assert.equal(validReplyJob({ ...job, evidence: { ...evidence, draftPolicyVersion: 3 } }), false);
});
test('typed evidence binds visible units and original source roles while old completed replies stay compatible', () => {
  const sample = JSON.parse(readFileSync(new URL('../../studycrack-mobile-app/e2e/fixtures/written-reply-evidence.json', import.meta.url)));
  const job = { jobId: 'REPLY_' + 'a'.repeat(64), status: 'succeeded', ...sample };
  assert.equal(validReplyJob(job), true); assert.equal(validReplyEvidence(sample.evidence), true);
  const unit = sample.evidence.units[0];
  assert.deepEqual(unitEvidenceSources(sample.evidence, unit, 'score').flatMap(doc => doc.roles), ['환산점수 계산']);
  assert.ok(unitEvidenceSources(sample.evidence, unit, 'cut_comparison').some(doc => doc.roles.includes('등록자 70% 추정선')));
  for (const mutate of [
    value => value.units[0].proof.cut.scaleId = 'CANONICAL_' + 'f'.repeat(64),
    value => value.documents[0].url = 'javascript:alert(1)',
    value => value.units[0].proof.cut.passSourceIds = ['SOURCE_UNKNOWN'],
    value => value.uses[0].claims[0].admissionUnitId = 'UNIT_UNKNOWN',
    value => value.units[0].referenceLines.targetYear = 2026,
    value => value.release = { releaseId: {} }, value => value.units[0] = null, value => value.documents[0] = null, value => value.uses[0].claims[0] = null
  ]) { const evidence = structuredClone(sample.evidence); mutate(evidence); assert.equal(validReplyJob({ ...job, evidence }), false); }
  const old = { ...job }; delete old.evidence;
  assert.equal(validReplyJob(old), true);
});

test('상담사용 답변은 하나부터 세 개까지 같은 순서로 검증하고 근거가 어긋나거나 중복되면 거절한다', () => {
  const available = { reply: null, retryAfterMs: 0, reason: 'ready', replyContractVersion: 2, supportsSingleDraft: true, supportsReplyOptions: true };
  assert.equal(validReplyAvailability(available), true);
  assert.equal(validReplyAvailability({ ...available, supportsSingleDraft: false }), false);
  const example = styles => ({
    jobId: 'REPLY_' + 'a'.repeat(64), status: 'succeeded', replyContractVersion: 2, checks: [],
    drafts: styles.map((style, i) => ({ style, body: '우선 이번에 실제로 다닐 의사가 있는 전공을 골라 보세요. ' + i, sourceRefs: ['M01'] })),
    evidence: { version: 'written-reply-evidence-v2', draftPolicyVersion: 5, scoreBasis: 'unavailable', referenceYear: null, release: null,
      units: [], documents: [], catalogMatches: [], searchIncomplete: false,
      uses: styles.map(style => ({ style, claims: [], catalogMatchIds: [] })),
      questions: [{ id: 'Q1', kind: 'admission_comparison', status: 'source_unavailable', sourceRefs: ['M01'], conditions: [], review: null,
        unitIds: [], catalogMatchIds: [], officialIndexes: [] }] }
  });
  for (const extra of [[], ['strategy'], ['empathic'], ['strategy', 'empathic']]) assert.equal(validReplyJob(example(['core', ...extra])), true);
  for (const invalid of [[], ['empathic'], ['core', 'core'], ['core', 'empathic', 'strategy']]) assert.equal(validReplyJob(example(invalid)), false);
  const partial = example(['core', 'strategy']);
  partial.evidence.uses[1].style = 'empathic';
  assert.equal(validReplyJob(partial), false);
  const duplicate = example(['core', 'empathic']);
  duplicate.drafts[1].body = duplicate.drafts[0].body;
  assert.equal(validReplyJob(duplicate), false);
});

test('revision notices distinguish identical suggestions, changed options and reuse of a selected draft', () => {
  const one = [{ style: 'core', body: '처음 선택한 전형을 남겨 두세요.' }];
  const pair = [...one, { style: 'empathic', body: '이 점이 걱정되신 거군요.' }];
  const updated = [{ style: 'core', body: '이 점이  걱정되신 거군요.' }];
  assert.match(replyChangeNotice(one, one), /문구가 바뀌지/);
  assert.match(replyChangeNotice(pair, pair, 'empathic'), /모두 이전과/);
  assert.match(replyChangeNotice(pair, one), /옵션만/);
  assert.match(replyChangeNotice(pair, updated, 'empathic'), /옵션 B 원문/);
  assert.equal(replyChangeNotice(pair, updated), '');
  assert.equal(replyChangeNotice(null, pair), '');
});
