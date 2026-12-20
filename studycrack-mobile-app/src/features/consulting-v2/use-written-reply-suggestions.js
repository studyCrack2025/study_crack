import React from 'react';
import { createClientMessageId } from './message-model.js';
import { blankBoard, correctBoard, readReplyBoard } from './written-reply-board.js';
import { searchReplyChoices, cancelWrittenReply, createWrittenReply, getActiveWrittenReply, getWrittenReply } from './written-reply-api.js';
import { priorReplyMessages, mentionedReplySchools, recentReplyRange, replyChangeNotice, replyBudgetMs, replyFailureMessage, replyRangeIssue, replyWaitDeadline, selectedReplyMessages,
  validReplyJob, OPTIONS_REPLY_DRAFT_VERSION, SINGLE_REPLY_DRAFT_VERSION, WRITTEN_REPLY_LIMITS, WRITTEN_REPLY_TIMING_VERSION } from './written-reply-model.js';

const empty = { phase: 'idle', reply: null, error: '' };
const terminal = { cancelled: '추천 생성을 취소했습니다.', expired: '대기 시간이 끝났습니다. 직접 답변을 작성하거나 다시 추천해주세요.', stale: '상담 상태나 답변에 사용한 자료가 변경됐습니다. 최신 자료로 다시 추천해주세요.' };
const duration = (value, max) => Number.isFinite(value) && value >= 0 && value <= max ? value : 0;

export function useWrittenReplySuggestions(binding, session, messages, enabled) {
  const [range, setRange] = React.useState(null), [selecting, setSelecting] = React.useState(false), [state, setState] = React.useState(empty);
  const [retryUntil, setRetryUntil] = React.useState(0), [retrySeconds, setRetrySeconds] = React.useState(0), [waiting, setWaiting] = React.useState(false);
  const [checkingApply, setCheckingApply] = React.useState(false);
  const [supportsPreviousContext, setSupportsPreviousContext] = React.useState(false);
  const [supportsSingleDraft, setSupportsSingleDraft] = React.useState(false);
  const [supportsOptions, setSupportsOptions] = React.useState(false);
  const [confirmed, setConfirmed] = React.useState(false);
  const [supportsContextRange, setSupportsContextRange] = React.useState(false);
  const [contextStart, setContextStart] = React.useState(''), [contextSchool, setContextSchool] = React.useState('');
  const [supportsBoard, setSupportsBoard] = React.useState(false);
  const [boardState, setBoardState] = React.useState(() => ({ board: blankBoard(), choices: {}, compared: [] }));
  const [revisions, setRevisions] = React.useState([]);
  const [includePreviousContext, setIncludePreviousContext] = React.useState(true);
  const active = React.useRef(null), probe = React.useRef(null), live = React.useRef(true), revision = React.useRef(0);
  const selectingNow = React.useRef(false);
  const applyCheck = React.useRef(null);
  const replyVersion = React.useRef(1);
  const timingVersion = React.useRef(null);
  const scope = [session?.caseId, session?.sessionId, session?.replyContextVersion, range?.start, range?.end, includePreviousContext, contextStart, contextSchool].join('/');
  const history = enabled && revisions[0]?.scope === scope ? revisions : [];
  const shown = state.reply || history[0]?.reply || null;
  const selected = selectedReplyMessages(messages, range), issue = replyRangeIssue(selected);
  const prior = priorReplyMessages(messages, range, session?.sessionId, supportsContextRange && supportsBoard);
  const included = prior.filter(row => !contextStart || row.messageId >= contextStart);
  const lastAdvisor = included.findLast(row => row.senderRole === 'counselor');
  const schools = mentionedReplySchools(included);
  const abortProbe = () => { probe.current?.abort(); probe.current = null; };
  const cancelActive = React.useCallback((cancelServer = true) => {
    const job = active.current; active.current = null;
    if (!job) return;
    job.cancelRequested = cancelServer;
    clearTimeout(job.timer); clearTimeout(job.deadlineTimer); job.controller.abort();
    const ticket = revision.current;
    if (cancelServer && job.jobId) void cancelWrittenReply(binding, { caseId: job.caseId, expectedSessionId: job.sessionId, jobId: job.jobId }).then(result => {
      if (live.current && ticket === revision.current && result.ok) setRetryUntil(Date.now() + duration(result.data.retryAfterMs, 15000));
    });
  }, [binding]);

  function monitor(targetRange) {
    const job = { caseId: session.caseId, sessionId: session.sessionId, range: { ...targetRange }, controller: new AbortController(), started: performance.now(), jobId: null };
    active.current = job; setWaiting(false); setSelecting(false); setState({ phase: 'pending', reply: null, error: '' });
    const current = () => live.current && active.current === job && !job.controller.signal.aborted;
    const finish = (phase, error = '', reply = null, failed = false) => {
      if (!current()) return;
      clearTimeout(job.timer); clearTimeout(job.deadlineTimer); active.current = null; job.controller.abort();
      const changeNotice = reply && job.previousDrafts ? replyChangeNotice(job.previousDrafts, reply.drafts, job.selectedStyle) : '';
      setState({ phase, error, reply, failed, changeNotice });
    };
    const accept = result => {
      if (!current()) return false;
      if (!result.ok) {
        if (['REPLY_SOURCE_CHANGED', 'REPLY_SESSION_CHANGED', 'REPLY_NOT_FOUND', 'FORBIDDEN'].includes(result.code)) setRevisions([]);
        finish('error', result.error); return false;
      }
      const reply = result.data;
      if (!validReplyJob(reply, { range: job.range, jobId: job.jobId }) || job.version === 2 && reply.replyContractVersion !== 2
          || job.policy && reply.status === 'succeeded' && reply.evidence?.draftPolicyVersion !== job.policy
          || job.budgetMs !== undefined && replyBudgetMs(reply) !== job.budgetMs
          || job.includePreviousContext !== Boolean(reply.previousContext)) { finish('error', '추천 응답을 확인하지 못했습니다. 다시 추천해주세요.'); return false; }
      job.jobId = reply.jobId;
      setRetryUntil(Date.now() + duration(reply.retryAfterMs, 15000));
      if (reply.status === 'succeeded') {
        if (reply.replyBoard || job.withBoard) {
          const next = readReplyBoard(reply.replyBoard);
          if (!next) { finish('error', '전형 선택을 확인할 수 없습니다. 다시 추천해 주세요.'); return false; }
          setBoardState(next);
        }
        finish('ready', '', reply); return false; }
      if (reply.status === 'stale' || reply.status === 'expired' || reply.resultCode === 'REPLY_GROUNDING_CHANGED') setRevisions([]);
      if (reply.status === 'failed') { finish('error', replyFailureMessage(reply.resultCode), null, true); return false; }
      if (terminal[reply.status]) { finish('error', terminal[reply.status]); return false; }
      if (job.budgetMs === undefined) {
        job.budgetMs = replyBudgetMs(reply);
        setState(previous => ({ ...previous, waitMinutes: job.budgetMs === WRITTEN_REPLY_LIMITS.extendedBudgetMs ? 3 : 2 }));
      }
      if (reply.remainingMs !== undefined && !job.closing) {
        job.serverWaitUntil = replyWaitDeadline(reply, performance.now(), job.serverWaitUntil);
        armDeadline(job.serverWaitUntil);
      }
      return true;
    };
    const poll = async () => {
      if (!current()) return;
      job.polling = true;
      const result = await getWrittenReply(binding, { caseId: job.caseId, expectedSessionId: job.sessionId, jobId: job.jobId }, job.controller.signal);
      job.polling = false;
      if (!current()) return;
      if (!result.ok && ![401, 403, 404].includes(result.status) && !job.closing && performance.now() < job.waitUntil) {
        job.timer = setTimeout(poll, 2500); return;
      }
      if (accept(result)) {
        if (job.closing) finish('error', terminal.expired);
        else job.timer = setTimeout(poll, 1500);
      }
    };
    const armDeadline = at => {
      clearTimeout(job.deadlineTimer);
      job.waitUntil = at;
      job.deadlineTimer = setTimeout(() => {
        if (!current()) return;
        job.closing = true;
        clearTimeout(job.timer);
        if (!job.jobId) finish('error', terminal.expired);
        else if (!job.polling) void poll();
      }, Math.max(1, at - performance.now()));
    };
    armDeadline(job.started + WRITTEN_REPLY_LIMITS.waitMs);
    return { job, current, finish, accept, pollLater: () => { job.timer = setTimeout(poll, 1000); } };
  }

  async function checkActive({ expectedRange, expectedPreviousContext } = {}) {
    if (!enabled || active.current) return;
    abortProbe(); const controller = new AbortController(), ticket = ++revision.current;
    probe.current = controller; setConfirmed(false); setState({ ...empty, phase: 'checking' });
    const result = await getActiveWrittenReply(binding, { caseId: session.caseId, expectedSessionId: session.sessionId }, controller.signal);
    if (!live.current || ticket !== revision.current || controller.signal.aborted) return;
    probe.current = null;
    if (!result.ok) { setWaiting(false); setState({ ...empty, phase: 'error', error: '추천 설정을 확인하지 못했습니다. 진행 상태를 다시 확인해주세요.' }); return; }
    if (!confirmed && result.data.supportsReplyBoard && result.data.lastBoard) {
      const saved = readReplyBoard(result.data.lastBoard);
      if (saved) setBoardState(saved);
    }
    setConfirmed(true);
    setSupportsContextRange(result.data.supportsContextRange === true);
    const info = result.data;
    replyVersion.current = info.replyContractVersion ?? 1;
    timingVersion.current = info.replyTimingVersion ?? null;
    setSupportsPreviousContext(info.supportsPreviousContext === true);
    setSupportsSingleDraft(info.supportsSingleDraft === true);
    setSupportsOptions(info.supportsReplyOptions === true);
    setSupportsBoard(info.supportsReplyBoard === true && info.supportsReplyOptions === true);
    setRetryUntil(Date.now() + info.retryAfterMs); setWaiting(info.reason === 'running');
    const job = info.reply;
    if (job && !selectingNow.current && (!expectedRange || job.startMessageId === expectedRange.start && job.endMessageId === expectedRange.end)
        && (expectedPreviousContext === undefined || expectedPreviousContext === Boolean(job.previousContext))) {
      const restored = { start: job.startMessageId, end: job.endMessageId };
      setRange(restored);
      const task = monitor(restored);
      task.job.version = job.replyContractVersion ?? 1;
      task.job.includePreviousContext = Boolean(job.previousContext);
      if (info.supportsPreviousContext) setIncludePreviousContext(task.job.includePreviousContext);
      if (task.accept({ ok: true, data: job })) task.pollLater();
      return;
    }
    const failed = info.reason !== 'running' && Boolean(info.lastFailureCode);
    setState({ ...empty, failed, error: info.reason === 'running' ? '진행 중인 추천이 있습니다. 상태를 다시 확인하거나 완료 후 다시 추천해주세요.' : failed ? replyFailureMessage(info.lastFailureCode) : '' });
  }

  React.useEffect(() => { live.current = true; return () => { live.current = false; revision.current++; abortProbe(); cancelActive(false); applyCheck.current?.abort(); }; }, [cancelActive]);
  React.useEffect(() => {
    revision.current++; abortProbe(); cancelActive(); replyVersion.current = 1; timingVersion.current = null; setSupportsPreviousContext(false); setIncludePreviousContext(true);
    setConfirmed(false); setSupportsContextRange(false); setContextStart(''); setContextSchool('');
    setSupportsSingleDraft(false); setSupportsOptions(false); setSupportsBoard(false); setBoardState(correctBoard(null, 'reset')); setRevisions([]);
    selectingNow.current = false; setRange(null); setSelecting(false); setRetryUntil(0); setWaiting(false); setState(empty);
    if (enabled) void checkActive();
  }, [session?.caseId, session?.sessionId, session?.replyContextVersion, enabled, cancelActive]);
  React.useEffect(() => {
    let timer;
    const tick = () => { const remaining = Math.max(0, Math.ceil((retryUntil - Date.now()) / 1000)); setRetrySeconds(remaining); if (!remaining) clearInterval(timer); };
    tick(); if (retryUntil > Date.now()) timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [retryUntil]);

  const changeRange = next => {
    setRevisions([]); cancelActive(); setRange(next);
    setContextStart(''); setContextSchool('');
    if (!probe.current && confirmed) { revision.current++; setState(empty); }
  };
  const changeContext = (start, school) => {
    if (probe.current || active.current || applyCheck.current) return;
    setRevisions([]); revision.current++; setState(empty); setContextStart(start); setContextSchool(school);
  };
  const correct = (action, row) => {
    if (probe.current || active.current || applyCheck.current || !enabled || !supportsBoard) return;
    setBoardState(value => correctBoard(value, action, row));
    revision.current++; setRevisions([]); setState(empty);
  };
  const lookup = (term, signal) => searchReplyChoices(binding, { caseId: session.caseId, expectedSessionId: session.sessionId, replyLookup: term }, signal);
  const choose = id => { changeRange(!range || range.end ? { start: id, end: null } : id < range.start ? { start: id, end: range.start } : { start: range.start, end: id }); };
  const recent = () => { changeRange(recentReplyRange(messages)); setSelecting(false); };
  const restore = () => {
    const index = state.reply ? 0 : 1;
    if (!history[index] || active.current || applyCheck.current || probe.current) return;
    revision.current++;
    setState({ ...empty, phase: 'ready', reply: history[index].reply });
    const restored = readReplyBoard(history[index].reply.replyBoard);
    if (restored) setBoardState(restored);
    setRevisions(history.slice(index + 1));
  };
  const generate = async (edit = null) => {
    if (!enabled || !confirmed || active.current || probe.current || Date.now() < retryUntil) return;
    if (applyCheck.current) return;
    if (edit && (!supportsOptions || shown?.evidence?.draftPolicyVersion !== OPTIONS_REPLY_DRAFT_VERSION
        || !shown.drafts.some(row => row.style === edit.style) || !edit.instruction.trim() || edit.instruction.length > 360)) return;
    if (state.reply?.evidence?.draftPolicyVersion === OPTIONS_REPLY_DRAFT_VERSION)
      setRevisions([{ scope, reply: state.reply }, ...history].slice(0, 3));
    if (issue) { setState({ ...empty, error: issue }); return; }
    if (navigator.onLine === false) { setState({ ...empty, error: '인터넷 연결을 확인하고 다시 추천해주세요.' }); return; }
    revision.current++;
    selectingNow.current = false;
    const task = monitor(range), job = task.job;
    if (shown?.evidence?.draftPolicyVersion === OPTIONS_REPLY_DRAFT_VERSION) {
      job.previousDrafts = shown.drafts;
      job.selectedStyle = edit?.style;
    }
    job.version = replyVersion.current;
    job.policy = job.version === 2 && supportsSingleDraft ? (supportsOptions ? OPTIONS_REPLY_DRAFT_VERSION : SINGLE_REPLY_DRAFT_VERSION) : null;
    job.includePreviousContext = job.version === 2 && supportsPreviousContext && includePreviousContext;
    job.withBoard = supportsBoard && job.policy === OPTIONS_REPLY_DRAFT_VERSION && (!edit || Boolean(shown?.replyBoard));
    const previousBoard = job.includePreviousContext && !contextStart && !contextSchool ? boardState.board.current : [];
    const data = { ...(job.withBoard ? { replyBoard: edit ? shown.replyBoard.controls : { ...boardState.board, current: previousBoard } } : {}),
      caseId: job.caseId, expectedSessionId: job.sessionId, clientRequestId: createClientMessageId(), startMessageId: range.start, endMessageId: range.end,
      ...(job.version === 2 ? { replyContractVersion: 2 } : {}), ...(job.includePreviousContext ? { includePreviousContext: true } : {}),
      ...(job.includePreviousContext && supportsContextRange ? {
        ...(lastAdvisor ? { contextAnchorId: lastAdvisor.messageId } : {}),
        ...(contextStart ? { contextStartMessageId: contextStart } : {}),
        ...(contextSchool ? { contextSchool } : {})
      } : {}),
      ...(job.policy ? { replyDraftPolicyVersion: job.policy } : {}),
      ...(edit ? { replyRevision: { jobId: shown.jobId, style: edit.style, instruction: edit.instruction.trim() } } : {}),
      ...(timingVersion.current === WRITTEN_REPLY_TIMING_VERSION ? { replyTimingVersion: timingVersion.current } : {}) };
    const discardLate = result => {
      if (job.cancelRequested && result.ok && /^REPLY_[a-f0-9]{64}$/.test(result.data?.jobId || '')) void cancelWrittenReply(binding, { caseId: job.caseId, expectedSessionId: job.sessionId, jobId: result.data.jobId });
    };
    let result = await createWrittenReply(binding, data);
    if (!task.current()) { discardLate(result); return; }
    if (!result.ok && (!result.status || result.code === 'TIMEOUT')) result = await createWrittenReply(binding, data);
    if (!task.current()) { discardLate(result); return; }
    if (!result.ok && result.code === 'REPLY_BUSY') { task.finish('error', result.error); await checkActive({ expectedRange: job.range, expectedPreviousContext: job.includePreviousContext }); return; }
    if (task.accept(result)) task.pollLater();
  };
  const cancel = () => { revision.current++; abortProbe(); cancelActive(); setState({ ...empty, error: terminal.cancelled }); };
  const confirmForApply = async body => {
    const reply = shown;
    if (!enabled || !reply?.drafts.some(draft => draft.body === body) || applyCheck.current) return false;
    if (reply.replyContractVersion !== 2 && !reply.evidence?.units.some(unit => unit.admissionTrackName)) return true;
    const controller = new AbortController(), ticket = revision.current;
    applyCheck.current = controller;
    setCheckingApply(true);
    try {
      const result = await getWrittenReply(binding, { caseId: session.caseId, expectedSessionId: session.sessionId, jobId: reply.jobId }, controller.signal);
      if (!live.current || controller.signal.aborted || ticket !== revision.current) return false;
      if (!result.ok) {
        if (['REPLY_SOURCE_CHANGED', 'REPLY_SESSION_CHANGED', 'REPLY_NOT_FOUND', 'FORBIDDEN'].includes(result.code)) {
          setRevisions([]); setState({ ...empty, phase: 'error', error: result.error });
        } else setState(previous => ({ ...previous, error: result.error }));
        return false;
      }
      const latest = result.data;
      if (!validReplyJob(latest, { range, jobId: reply.jobId }) || latest.replyContractVersion !== reply.replyContractVersion
        || latest.status !== 'succeeded' || !latest.drafts.some(draft => draft.body === body)) {
        setRevisions([]); setState({ ...empty, phase: 'error', error: terminal.stale });
        return false;
      }
      setState(previous => ({ ...previous, error: '' }));
      return true;
    } finally {
      applyCheck.current = null;
      if (live.current) setCheckingApply(false);
    }
  };
  return { ...state, reply: shown, supportsBoard, boardState, correct, lookup, boardScope: session?.sessionId + '/' + session?.replyContextVersion, range, selected, issue, selecting, choose, recent, generate: () => generate(), revise: generate, cancel,
    supportsOptions, restore: history[state.reply ? 0 : 1] ? restore : null, retrySeconds, confirmForApply, checkingApply,
    supportsPreviousContext, includePreviousContext, supportsSingleDraft, confirmed,
    supportsContextRange, prior, lastAdvisor, schools, contextStart, contextSchool, changeContext,
    setIncludePreviousContext: value => {
      if (supportsContextRange || shown?.evidence?.draftPolicyVersion === OPTIONS_REPLY_DRAFT_VERSION) changeContext('', '');
      setIncludePreviousContext(value);
    },
    canRecheck: !confirmed && state.phase === 'error' || waiting || (!state.failed && retrySeconds > 0), recheck: () => checkActive({ expectedRange: range?.end ? range : undefined }),
    beginSelection: () => { selectingNow.current = true; changeRange(null); setSelecting(true); }, clear: () => { selectingNow.current = false; changeRange(null); setSelecting(false); },
    hasNewMessages: Boolean(range?.end && messages.at(-1)?.messageId > range.end) };
}
