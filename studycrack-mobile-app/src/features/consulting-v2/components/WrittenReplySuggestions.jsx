import { WrittenReplyBoard } from './WrittenReplyBoard.jsx';
import React from 'react';
import { OPTIONS_REPLY_DRAFT_VERSION, mergeReplyDraft, replyGroundingLabel } from '../written-reply-model.js';
import { WrittenReplyEvidence } from './WrittenReplyEvidence.jsx';

const sourceLabel = ref => ref === 'S1' ? '학생 정보·분석 근거' : `선택 대화 ${Number(ref.slice(1))}`;
const emptyPreviousContextLabel = { complete: '참고할 앞 대화 없음', partial: '참고 범위 제한으로 앞 대화 생략', unavailable: '앞 대화를 불러오지 못했어요.' };
const optionLabels = { core: '추천답변', strategy: '옵션 A', empathic: '옵션 B' };
const angle = { core: '결론 중심', strategy: '판단·전략', empathic: '공감·설명' };
const revisionHints = ['두 문장으로 줄여 주세요.', '선택을 유지하거나 바꿀 조건을 설명해 주세요.', '학생의 걱정에 먼저 답해 주세요.'];
function DraftOptions({ suggestion, disabled, onUse, onSwitch }) {
  const { reply, revise, restore, retrySeconds, supportsOptions } = suggestion;
  const { drafts } = reply;
  const [style, setStyle] = React.useState('core');
  const [instruction, setInstruction] = React.useState('');
  const dialog = React.useRef(null);
  const edit = React.useRef(null);
  const tabs = React.useRef(null);
  const uid = React.useId();
  const current = drafts.find(d => d.style === style) ?? drafts[0];
  const choose = value => {
    setStyle(value);
    onSwitch();
    dialog.current?.close();
    tabs.current?.querySelector('[data-style="' + value + '"]')?.focus();
  };
  const cycle = event => {
    const i = drafts.indexOf(current);
    const index = { ArrowRight: (i + 1) % drafts.length, ArrowLeft: (i + drafts.length - 1) % drafts.length, Home: 0, End: drafts.length - 1 }[event.key];
    if (index === undefined) return;
    event.preventDefault();
    choose(drafts[index].style);
  };
  const canRevise = supportsOptions;
  return <section className="consulting-reply-options" aria-label="추천 초안 검토">
    {suggestion.changeNotice && <small role="status">{suggestion.changeNotice}</small>}
    {drafts.length > 1 && <div className="consulting-reply-tabs" ref={tabs} role="tablist" aria-label="답변 선택" onKeyDown={cycle}>
      {drafts.map(({ style: key }) => <button type="button" key={key} role="tab" data-style={key} id={uid + key}
        aria-controls={uid + '-draft'} aria-selected={current.style === key} tabIndex={current.style === key ? 0 : -1} onClick={() => choose(key)}>
        {optionLabels[key]}<small>{angle[key]}</small></button>)}
    </div>}
    <article key={current.style} className="consulting-reply-card" id={uid + '-draft'} role={drafts.length > 1 ? 'tabpanel' : undefined}
      aria-labelledby={drafts.length > 1 ? uid + current.style : undefined}>
      <div className="consulting-reply-tools">
        <h3>{optionLabels[current.style]} · {current.body.length}자</h3>
        <button type="button" onClick={() => dialog.current?.showModal()}>{drafts.length > 1 ? '비교하기' : '크게 보기'}</button>
      </div>
      <p className="consulting-reply-text" tabIndex={0}>{current.body}</p>
      <button type="button" disabled={disabled} onClick={() => onUse(current.body)}>이 답변을 입력창으로</button>
      <WrittenReplyEvidence evidence={reply.evidence} style={current.style} />
    </article>
    {restore && <button type="button" disabled={disabled} onClick={restore}>이전 추천으로 돌아가기</button>}
    {canRevise && <details className="consulting-reply-edit">
      <summary>{optionLabels[current.style]} 반영해 재추천</summary>
      <div className="consulting-reply-hints">
        {revisionHints.map((hint, i) => <button type="button" key={hint} disabled={disabled || (instruction + ' ' + hint).length > 360}
          onClick={() => { setInstruction(text => [text.trim(), hint].filter(Boolean).join(' ')); edit.current?.focus(); }}>
          {['두 문장', '판단 기준', '공감 먼저'][i]}</button>)}
      </div>
      <label>상담사 수정 요청 · {instruction.length}/360
        <textarea ref={edit} maxLength={360} rows={3} disabled={disabled} value={instruction} onChange={event => setInstruction(event.target.value)}
          placeholder="예) 옵션 B의 첫 문장을 살리고, 추천 이유를 짧게 덧붙여 주세요." />
      </label>
      <small>학생에게 보이지 않습니다. 이름과 연락처 등 개인정보는 적지 마세요.</small>
      <button type="button" disabled={disabled || retrySeconds > 0 || !instruction.trim()} onClick={() => revise({ style: current.style, instruction })}>수정 요청 반영하기</button>
    </details>}
    <dialog ref={dialog} className="consulting-reply-compare" aria-label="추천답변 비교">
      <div className="consulting-reply-tools"><strong>추천답변 검토</strong><button type="button" onClick={() => dialog.current.close()}>닫기</button></div>
      <div className="consulting-reply-columns">{drafts.map(item => <section key={item.style}>
        <h3>{optionLabels[item.style]} · {angle[item.style]}</h3><p>{item.body}</p>
        <button type="button" onClick={() => choose(item.style)}>{optionLabels[item.style]} 선택</button>
      </section>)}</div>
    </dialog>
  </section>;
}
const reviewLabels = {
  comparison: '전형 비교', portfolio: '지원 조합', unknown: '학과명 확인 필요', clarify: '비교 대상 확인 필요',
  record: '검수 성적 확인', correction: '성적 정정 확인 필요', partial: '일부 조회 미완료', empty: '조건에 맞는 새 후보 없음',
  limited: '수능 외 평가 확인 필요', distance: '대학별 예상선 차이', reference: '비교용 전형', scenario: '가정 계산',
  location: '캠퍼스 확인', context: '상담 맥락'
};
const sourceKinds = { comparison: '이전 비교', selection: '지원 선택', condition: '적용 조건', correction: '성적 정정' };
function AnswerReview({ suggestion, disabled }) {
  const { reply, prior, supportsContextRange, contextStart, includePreviousContext, changeContext, setIncludePreviousContext } = suggestion;
  const review = reply?.replyBoard?.review;
  if (!review || !Object.hasOwn(reviewLabels, review.task) || !Array.isArray(review.filters) || !Array.isArray(review.refs)) return null;
  const filters = review.filters.filter(s => typeof s === 'string').slice(0, 16);
  const refs = includePreviousContext ? review.refs.filter(r => r && Object.hasOwn(sourceKinds, r.kind) && typeof r.id === 'string'
    && (!contextStart || r.id >= contextStart)).slice(0, 12) : [];
  const rows = refs.map(r => ({ ...r, index: prior.findIndex(row => row.messageId === r.id) })).filter(r => r.index >= 0);
  const adjust = supportsContextRange && includePreviousContext;
  return <details key={reply.jobId} className="consulting-reply-preview">
    <summary>답변 근거 · {reviewLabels[review.task]}</summary>
    {filters.length > 0 && <p><strong>적용 조건</strong> {filters.join(' · ')}</p>}
    {reply.replyBoard.compared.length > 0 && <><strong>이번 조회 대상</strong><ul>{reply.replyBoard.compared.map(r => <li key={r.key}>{r.label}</li>)}</ul></>}
    {rows.length > 0 && <ol>{rows.map(({ id, kind, index }) => {
      const row = prior[index], next = prior[index + 1];
      return <li key={id}><strong>{sourceKinds[kind]} · {row.senderRole === 'student' ? '학생' : '상담사'}</strong>
        <p>{row.body}</p>
        {adjust && <div className="consulting-reply-tools">
          <button type="button" disabled={disabled || id === contextStart} onClick={() => changeContext(id, '')}>여기부터 참고</button>
          <button type="button" disabled={disabled} onClick={() => next ? changeContext(next.messageId, '') : setIncludePreviousContext(false)}>여기까지 제외</button>
        </div>}
      </li>;
    })}</ol>}
    {refs.length > rows.length && <p>현재 화면에 불러오지 않은 이전 대화가 있어요.</p>}
    {adjust && <div className="consulting-reply-tools"><button type="button" disabled={disabled} onClick={() => setIncludePreviousContext(false)}>앞 대화 전체 제외</button></div>}
    {adjust && <small>범위를 바꾸면 초안이 닫힙니다. 새 범위로 다시 추천받으세요.</small>}
  </details>;
}

function ContextRange({ suggestion, disabled }) {
  const { prior, lastAdvisor, schools, contextStart, contextSchool, selected, changeContext, reply } = suggestion;
  if (!suggestion.supportsContextRange || !suggestion.includePreviousContext || !prior.length) return null;
  const checked = [...new Set(reply?.evidence?.units?.map(row => row.universityName) ?? [])];
  const followUp = /다른.{0,12}(전형|학과|학부|모집단위)|낮은\s*과|아무\s*과/u.test(selected.at(-1)?.body || '');
  return <details className="consulting-reply-preview">
    <summary>{checked.length ? '조회 대학 ' + checked.join(' · ') : lastAdvisor ? '직전 상담사 답변 참고' : '앞 대화 참고'} · 범위 수정</summary>
    {lastAdvisor && <p>{lastAdvisor.body}</p>}
    {followUp && <p>다른 모집단위 검토 · 현재 질문에 적힌 대학을 우선합니다.</p>}
    <label>참고 시작
      <select value={contextStart} disabled={disabled} onChange={event => changeContext(event.target.value, '')}>
        <option value="">자동 선택</option>
        {prior.map(row => <option key={row.messageId} value={row.messageId}>{row.senderRole === 'student' ? '학생' : '상담사'} · {row.body.slice(0, 25)}</option>)}
      </select>
    </label>
    {!!schools.length && <label>후속 질문의 대학
      <select disabled={disabled} value={contextSchool} onChange={event => changeContext(contextStart, event.target.value)}>
        <option value="">대화에서 자동 확인</option>
        {schools.map(school => <option key={school} value={school}>{school}</option>)}
      </select>
    </label>}
  </details>;
}

export function WrittenReplySuggestions({ suggestion, draft, onSelectRange, onApply, unavailable = '', onReconnect }) {
  const [pending, setPending] = React.useState(null);
  const busy = ['pending', 'checking'].includes(suggestion.phase);
  const options = suggestion.reply?.evidence?.draftPolicyVersion === OPTIONS_REPLY_DRAFT_VERSION;
  const previousContext = suggestion.reply?.previousContext;
  const inspected = suggestion.reply?.previousInspectedCount;
  const previousCount = previousContext?.messageCount;
  const previousLabel = inspected > previousCount ? `앞 대화 ${inspected}개 확인 · ${previousCount}개 참고`
    : previousCount ? `앞 대화 ${previousCount}개 참고${previousContext.coverage === 'partial' ? ' · 일부 대화만 포함' : ''}`
    : emptyPreviousContextLabel[previousContext?.coverage];
  React.useEffect(() => setPending(null), [suggestion.reply?.jobId, suggestion.phase]);
  const use = body => { if (draft) setPending(body); else void onApply(body, 'replace'); };
  const apply = async mode => { if (await onApply(pending, mode)) setPending(null); };
  const rangeControls = <>
    <p>선택 대화와 확정 조사서를 참고해 초안을 만듭니다. 내용을 검토하고 수정한 뒤 전송해주세요.</p>
    {replyGroundingLabel(suggestion.reply?.grounding) ? <p role="status">{replyGroundingLabel(suggestion.reply.grounding)}</p> : null}
    {unavailable ? <div role="status"><p>{unavailable}</p><button type="button" onClick={onReconnect}>추천 연결 다시 확인</button></div> : null}
    <div className="consulting-reply-actions"><button type="button" disabled={busy || Boolean(unavailable)} onClick={onSelectRange}>대화 범위 선택</button><button type="button" disabled={busy || Boolean(unavailable)} onClick={suggestion.recent}>최근 학생 질문 선택</button></div>
    {suggestion.supportsPreviousContext ? <label><input type="checkbox" checked={suggestion.includePreviousContext} disabled={busy || Boolean(unavailable)} onChange={event => suggestion.setIncludePreviousContext(event.target.checked)} />앞 대화도 참고</label> : null}
    <ContextRange suggestion={suggestion} disabled={busy || Boolean(unavailable) || suggestion.checkingApply} />
    {previousContext ? <p>{previousLabel}</p> : null}
    <p>{suggestion.selected.length ? `선택한 대화 ${suggestion.selected.length}개 · ${suggestion.selected.reduce((sum, row) => sum + (row.body?.length || 0), 0)}자` : '최대 30개 메시지 · 12,000자'}</p>
    {suggestion.selected.length ? <details className="consulting-reply-preview"><summary>선택 대화 확인</summary><ol>{suggestion.selected.map(row => <li key={row.messageId}><strong>{row.senderRole === 'student' ? '학생' : '상담사'}</strong><p>{row.body || '(사진 메시지)'}</p></li>)}</ol></details> : null}
  </>;
  return <section className="consulting-reply-panel" aria-label="답변 추천">
    {options ? <div className="consulting-reply-tools"><h2>답변 추천</h2>
      {!busy && <button type="button" disabled={!suggestion.confirmed || suggestion.checkingApply || Boolean(unavailable || suggestion.issue) || suggestion.retrySeconds > 0}
        onClick={suggestion.generate}>{suggestion.retrySeconds > 0 ? suggestion.retrySeconds + '초 뒤 추천 가능' : '다시 추천받기'}</button>}
    </div> : <h2>답변 추천</h2>}
    {options ? <details className="consulting-reply-range"><summary>선택 대화 {suggestion.selected.length}개{previousContext ? ' · ' + previousLabel : ''}</summary>{rangeControls}</details> : rangeControls}
    {suggestion.supportsBoard && <WrittenReplyBoard key={suggestion.boardScope} suggestion={suggestion} busy={busy} />}
    {options && <AnswerReview suggestion={suggestion} disabled={busy || suggestion.checkingApply || Boolean(unavailable)} />}
    {suggestion.hasNewMessages ? <p className="consulting-reply-notice">선택 이후 새 대화 있음 · 최신 질문도 확인해주세요.</p> : null}
    {suggestion.phase === 'pending' ? <div role="status"><p>{suggestion.supportsSingleDraft ? '추천답변을 준비하고 있습니다.' : '두 가지 답변을 준비하고 있습니다.'}{suggestion.waitMinutes ? ` 최대 ${suggestion.waitMinutes}분까지 걸릴 수 있어요.` : ''} 대화 작성은 계속할 수 있습니다.</p><button type="button" onClick={suggestion.cancel}>추천 생성 취소</button></div> : suggestion.phase === 'checking' ? <p role="status">진행 중인 추천 작업을 확인하고 있습니다.</p> : options ? null : <button type="button" disabled={!suggestion.confirmed || suggestion.checkingApply || Boolean(unavailable) || Boolean(suggestion.issue) || suggestion.retrySeconds > 0} onClick={suggestion.generate}>{suggestion.retrySeconds > 0 ? `${suggestion.retrySeconds}초 뒤 추천 가능` : suggestion.failed && suggestion.selected.length ? '추천답변 새로 요청' : suggestion.reply ? '다시 추천받기' : '추천답변 생성'}</button>}
    {suggestion.canRecheck && !busy ? <button type="button" onClick={suggestion.recheck}>추천 진행 상태 다시 확인</button> : null}
    {suggestion.error ? <p role="status">{suggestion.error}</p> : suggestion.issue ? <p>{suggestion.issue}</p> : null}
    {options ? <DraftOptions key={suggestion.reply.jobId} suggestion={suggestion} disabled={busy || Boolean(unavailable) || suggestion.checkingApply}
      onUse={use} onSwitch={() => setPending(null)} /> : suggestion.reply?.drafts.map((item, index, drafts) => <article className="consulting-reply-card" key={item.style}><h3>{drafts.length === 1 ? '추천답변' : index ? '공감·설명형' : '핵심 전달형'}</h3><p>{item.body}</p><small>참고: {item.sourceRefs.map(sourceLabel).join(', ')}</small><WrittenReplyEvidence key={suggestion.reply.jobId + item.style} evidence={suggestion.reply.evidence} style={item.style} /><button type="button" disabled={Boolean(unavailable)} onClick={() => use(item.body)}>이 답변을 입력창으로</button></article>)}
    {suggestion.reply?.checks.length ? <div className="consulting-reply-checks"><strong>상담사 확인 사항</strong><ul>{suggestion.reply.checks.map((text, index) => <li key={index}>{text}</li>)}</ul></div> : null}
    {suggestion.checkingApply && <p role="status">최신 입시자료를 확인하고 있습니다.</p>}
    {pending ? <div className="consulting-reply-choice" role="group" aria-label="작성 중인 메시지 처리"><strong>작성 중인 메시지가 있습니다.</strong><p>추천답변을 어떻게 가져올까요?</p><button type="button" disabled={suggestion.checkingApply || mergeReplyDraft(draft, pending, 'append') === null} onClick={() => apply('append')}>뒤에 이어 붙이기</button><button type="button" disabled={suggestion.checkingApply} onClick={() => apply('replace')}>작성 내용 바꾸기</button><button type="button" disabled={suggestion.checkingApply} onClick={() => setPending(null)}>그대로 두기</button>{mergeReplyDraft(draft, pending, 'append') === null ? <p>이어 붙이면 메시지 2,000자를 넘습니다.</p> : null}</div> : null}
    <small>{options ? '초안은 상담사가 직접 전송해야 합니다.' : '사진과 내부 메모는 추천 자료에 포함되지 않습니다. 추천을 가져와도 메시지는 전송되지 않습니다.'}</small>
  </section>;
}
