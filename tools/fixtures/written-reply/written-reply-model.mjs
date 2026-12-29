export const WRITTEN_REPLY_LIMITS = Object.freeze({ messages: 30, characters: 12000, waitMs: 120000, standardBudgetMs: 110000, extendedBudgetMs: 180000 });
export const WRITTEN_REPLY_TIMING_VERSION = 1;
export const SINGLE_REPLY_DRAFT_VERSION = 4;
export const OPTIONS_REPLY_DRAFT_VERSION = 5;
export function replyChangeNotice(before, after, selected = 'core') {
  if (!before?.length || !after?.length) return '';
  const normalize = text => text.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const previous = new Map(before.map(row => [row.style, normalize(row.body)]));
  const core = normalize(after[0].body);
  if (before.length === after.length && after.every(row => previous.get(row.style) === normalize(row.body)))
    return before.length === 1 ? '추천답변이 이전과 같아요. 문구가 바뀌지 않았어요.' : '추천답변과 옵션 모두 이전과 같아요.';
  if (core === previous.get('core')) return '추천답변은 그대로이고 옵션만 달라졌어요.';
  if (selected !== 'core' && core === previous.get(selected))
    return '추천답변이 선택하신 ' + (selected === 'strategy' ? '옵션 A' : '옵션 B') + ' 원문과 같아요.';
  return '';
}
export const replyBudgetMs = job => job.replyBudgetMs ?? WRITTEN_REPLY_LIMITS.standardBudgetMs;
export const replyWaitDeadline = (reply, at, previous = Infinity) => Math.min(previous, at + reply.remainingMs + 2000);
const failureMessages = {
  REPLY_DISABLED: '추천 기능이 비활성 상태입니다. 운영 설정을 확인해주세요.',
  REPLY_SECRET_UNAVAILABLE: 'AI 연결 정보를 읽지 못했습니다. 서버 접근 권한을 확인해주세요.',
  REPLY_SECRET_INVALID: 'AI 연결 설정 형식을 확인해야 합니다. 운영 설정을 확인해주세요.',
  REPLY_MODEL_INVALID: '추천 모델 설정을 확인해야 합니다.',
  REPLY_DISPATCH_FAILED: '추천을 시작하지 못했습니다. 잠시 후 같은 대화로 새로 요청해 주세요. 계속 실패하면 직접 답변을 작성해 주세요.',
  REPLY_PROVIDER_RATE_LIMITED: 'AI 서비스의 요청 한도에 도달했습니다. 잠시 후 다시 추천해주세요.',
  REPLY_PROVIDER_UNAVAILABLE: 'AI 서비스에 연결하지 못했습니다. 모델과 서비스 접근 설정을 확인해주세요.',
  REPLY_PROVIDER_NETWORK: 'AI 서비스 연결이 끊겼습니다. 잠시 후 다시 추천해주세요.',
  REPLY_PROVIDER_TIMEOUT: 'AI 응답 시간이 초과됐습니다. 직접 답변을 작성하거나 다시 추천해주세요.',
  REPLY_PROVIDER_REFUSAL: '선택한 대화로 추천을 만들지 못했습니다. 질문 범위를 확인해주세요.',
  REPLY_WORKER_TIMEOUT_CONFIG: '3분 추천을 위한 서버 실행 시간이 부족합니다. 운영 설정을 확인해주세요.',
  REPLY_PROVIDER_INCOMPLETE: 'AI 응답이 완료되지 않았습니다. 다시 추천해주세요.',
  REPLY_PROVIDER_INVALID: 'AI 응답 형식을 확인하지 못했습니다. 다시 추천해주세요.',
  REPLY_OUTPUT_INVALID: '추천답변 검증을 통과하지 못했습니다. 다시 추천해주세요.'
};
Object.assign(failureMessages, {
  REPLY_GROUNDING_UNAVAILABLE: '입시 분석 자료를 불러오지 못했습니다. 분석 연결과 조회 권한을 확인해주세요.',
  REPLY_GROUNDING_INVALID: '입시 분석 근거의 형식을 확인하지 못했습니다. 운영팀에서 연결 버전을 확인해주세요.',
  REPLY_GROUNDING_STAGE_MISMATCH: '입시 분석 연결 환경이 일치하지 않습니다. 운영 설정을 확인해주세요.',
  REPLY_GROUNDING_BUDGET_EXCEEDED: '선택한 대화와 분석 자료가 너무 많습니다. 질문 범위를 줄여 다시 추천해주세요.',
  REPLY_GROUNDING_CHANGED: '추천 중 입시자료가 변경되었습니다. 최신 자료로 다시 추천해주세요.',
  REPLY_EVIDENCE_INVALID: '답변의 수치와 출처가 일치하는지 확인하지 못했습니다. 새로 추천해주세요.'
});
export function replyGroundingLabel(value) {
  if (!value || !['ready', 'partial', 'unavailable'].includes(value.status)) return '';
  const basis = { official_reviewed: '검수 성적', historical_reference: '2026 수능 참고 성적', student_reported: '학생 입력 성적', unavailable: '성적 근거 확인 필요' }[value.scoreBasis];
  if (!basis || !Number.isInteger(value.candidateCount) || value.candidateCount < 0 || value.candidateCount > 12 || !Number.isInteger(value.sourceCount) || value.sourceCount < 0 || value.sourceCount > 48) return '';
  if (value.reasonCodes?.includes('ANALYSIS_CONNECTION_NOT_CONFIGURED')) return '입시자료 연결 전 · 조사서와 대화 기준 답변';
  return `${basis} · 분석 후보 ${value.candidateCount}개 · 입시 근거 ${value.sourceCount}건${value.status === 'ready' ? '' : ' · 일부 근거 확인 필요'}`;
}
export const replyFailureMessage = code => failureMessages[code] || '추천을 만들지 못했습니다. 대화 범위를 확인하고 다시 시도해주세요.';
export function writtenReplyUnavailableReason(session, connection) {
  if (!session) return '상담 정보를 불러온 뒤 추천을 사용할 수 있습니다.';
  if (connection === 'denied') return '상담 접근 권한을 확인한 뒤 다시 연결해주세요.';
  if (connection === 'changed') return '상담 일정이 변경되었습니다. 변경된 상담을 다시 열어주세요.';
  if (session.observer || session.canManage !== true) return '배정된 상담 담당자만 추천답변을 생성할 수 있습니다.';
  if (session.serviceHold) return '서비스 보류 중에는 추천을 생성할 수 없습니다.';
  if (session.status === 'completed') return '완료된 상담은 기록 조회만 가능합니다.';
  if ((session.canCompose ?? session.writable) !== true) return '상담 시작 10분 전부터 추천답변을 생성할 수 있습니다.';
  if (session.canSuggestReplies !== true) return 'AI 추천 연결이 활성화되지 않았습니다. 다시 확인해도 같다면 운영 설정을 확인해주세요.';
  return '';
}
export function priorReplyMessages(messages, range, sessionId, extended = false) {
  if (!range?.start) return [];
  return messages.filter(row => row.messageId < range.start && row.sessionId === sessionId
    && !row.internal && !row.draft && !row.deletedAt && !row.archivedAt
    && ['student', 'counselor'].includes(row.senderRole) && row.body?.trim()).slice(extended ? -180 : -18);
}

export function mentionedReplySchools(rows) {
  return [...new Set(rows.flatMap(row => row.body.match(/[가-힣]{2,18}대학교/gu) ?? []))];
}

export function validReplyAvailability(value) {
  return Boolean(value && ['ready', 'running', 'cooldown'].includes(value.reason)
    && (value.replyContractVersion === undefined || value.replyContractVersion === 2)
    && (value.replyDraftPolicyVersion === undefined || value.replyDraftPolicyVersion === 3 && value.replyContractVersion === 2)
    && (value.supportsReplyOptions === undefined || value.supportsReplyOptions === true && value.supportsSingleDraft === true && value.replyContractVersion === 2)
    && (value.supportsSingleDraft === undefined || value.supportsSingleDraft === true && value.replyContractVersion === 2)
    && (value.replyTimingVersion === undefined || value.replyTimingVersion === WRITTEN_REPLY_TIMING_VERSION && value.replyContractVersion === 2)
    && (value.supportsContextRange === undefined || value.supportsContextRange === true && value.supportsPreviousContext === true)
    && (value.supportsPreviousContext === undefined || value.supportsPreviousContext === true && value.replyContractVersion === 2)
    && Number.isFinite(value.retryAfterMs) && value.retryAfterMs >= 0
    && value.retryAfterMs <= (value.replyTimingVersion === WRITTEN_REPLY_TIMING_VERSION ? WRITTEN_REPLY_LIMITS.extendedBudgetMs : WRITTEN_REPLY_LIMITS.standardBudgetMs)
    && (value.reply === null || validReplyJob(value.reply) && ['queued', 'running'].includes(value.reply.status)
      && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(value.reply.startMessageId || '') && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(value.reply.endMessageId || '')
      && value.reply.startMessageId <= value.reply.endMessageId
      && (value.reply.replyBudgetMs === undefined || value.replyTimingVersion === WRITTEN_REPLY_TIMING_VERSION)));
}
export function recentReplyRange(messages) {
  const index = messages.findLastIndex(row => row.senderRole === 'student' && row.body?.trim());
  if (index < 0) return null;
  const question = messages[index], followUp = /^(?:그럼|그러면|그렇다면|그 학교|그 학과|거기)|계열을? 바꾸|다른\s*(?:계열|학과)|(?:천안|죽전)은\s*(?:요|어때)/u.test(question.body.trim());
  return { start: messages[followUp ? Math.max(0, index - 2) : index].messageId, end: question.messageId };
}
export function selectedReplyMessages(messages, range) {
  if (!range?.start || !range?.end) return [];
  const start = messages.findIndex(row => row.messageId === range.start), end = messages.findIndex(row => row.messageId === range.end);
  return start >= 0 && end >= start ? messages.slice(start, end + 1) : [];
}
export function replyRangeIssue(messages) {
  if (!messages.length) return '답변할 대화의 시작과 끝을 선택해주세요.';
  if (messages.length > WRITTEN_REPLY_LIMITS.messages) return '메시지는 최대 30개까지 선택해주세요.';
  if (messages.reduce((sum, row) => sum + (row.body?.length || 0), 0) > WRITTEN_REPLY_LIMITS.characters) return '선택 대화는 12,000자 이내로 줄여주세요.';
  if (!messages.some(row => row.senderRole === 'student' && row.body?.trim())) return '학생의 텍스트 질문을 포함해주세요. 사진 내용은 글로 확인해야 합니다.';
  return '';
}
export function mergeReplyDraft(draft, body, mode) {
  if (typeof body !== 'string' || !body.trim() || !['replace', 'append'].includes(mode)) return null;
  const next = mode === 'append' && draft ? `${draft}\n\n${body}` : body;
  return next.length <= 2000 ? next : null;
}
export function validReplyJob(job, { range, jobId } = {}) {
  if (!job || !/^REPLY_[a-f0-9]{64}$/.test(job.jobId || '') || jobId && job.jobId !== jobId
      || range && (job.startMessageId !== range.start || job.endMessageId !== range.end)
      || job.replyContractVersion !== undefined && job.replyContractVersion !== 2
      || !['queued', 'running', 'succeeded', 'failed', 'cancelled', 'expired', 'stale'].includes(job.status)) return false;
  if (job.replyBudgetMs !== undefined && (job.replyContractVersion !== 2 || ![WRITTEN_REPLY_LIMITS.standardBudgetMs, WRITTEN_REPLY_LIMITS.extendedBudgetMs].includes(job.replyBudgetMs))
    || job.remainingMs !== undefined && (!Number.isSafeInteger(job.remainingMs) || job.remainingMs < 0 || job.remainingMs > replyBudgetMs(job))
    || job.replyBudgetMs !== undefined && job.remainingMs === undefined) return false;
  if (job.previousContext !== undefined) {
    const context = job.previousContext;
    if (job.replyContractVersion !== 2 || !context || !['complete', 'partial', 'unavailable'].includes(context.coverage)
        || !Number.isInteger(context.messageCount) || context.messageCount < 0 || context.messageCount > 18
        || context.coverage === 'unavailable' && context.messageCount !== 0 || Object.keys(context).length !== 2) return false;
  }
  if (job.previousInspectedCount !== undefined && (!job.previousContext || !Number.isInteger(job.previousInspectedCount)
      || job.previousInspectedCount < job.previousContext.messageCount || job.previousInspectedCount > 198
      || job.previousContext.coverage === 'unavailable' && job.previousInspectedCount !== 0)) return false;
  if (job.status !== 'succeeded') return true;
  if ((job.replyContractVersion === 2) !== (job.evidence?.version === 'written-reply-evidence-v2')) return false;
  if (job.evidence !== undefined && !validReplyEvidence(job.evidence)) return false;
  const single = job.evidence?.draftPolicyVersion === SINGLE_REPLY_DRAFT_VERSION;
  const options = job.evidence?.draftPolicyVersion === OPTIONS_REPLY_DRAFT_VERSION;
  const styles = options ? job.evidence.uses.map(use => use.style) : single ? ['core'] : ['core', 'empathic'];
  if (options && (!Array.isArray(job.drafts) || new Set(job.drafts.map(row => row?.body?.trim?.())).size !== job.drafts.length)) return false;
  return Array.isArray(job.drafts) && job.drafts.length === styles.length && job.drafts.every((row, index) => row?.style === styles[index]
    && typeof row.body === 'string' && row.body.length >= 20 && row.body.length <= (single || options ? 1600 : 900) && Array.isArray(row.sourceRefs) && row.sourceRefs.length > 0
    && row.sourceRefs.every(ref => ref === 'S1' || /^M(?:0[1-9]|[12]\d|30)$/.test(ref)))
    && Array.isArray(job.checks) && job.checks.length <= 3 && job.checks.every(text => typeof text === 'string' && text.length <= 180);
}
import { validReplyEvidence } from './written-reply-evidence.mjs';
