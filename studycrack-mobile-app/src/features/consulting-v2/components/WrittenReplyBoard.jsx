import React from 'react';

const slots = { ga: '가군', na: '나군', da: '다군' };
export function WrittenReplyBoard({ suggestion, busy }) {
  const { boardState: { board, choices, compared }, correct, lookup } = suggestion;
  const [term, setTerm] = React.useState(''), [matches, setMatches] = React.useState(null), [status, setStatus] = React.useState('');
  const request = React.useRef(null);
  const results = React.useRef(null);
  React.useEffect(() => () => request.current?.abort(), []);
  const search = async () => {
    if (!term.trim() || busy) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller; setStatus('전형을 찾고 있어요.'); setMatches([]);
    const rows = await lookup(term.trim(), controller.signal).catch(() => null);
    if (controller.signal.aborted) return;
    setStatus(!rows ? '검색하지 못했습니다. 다시 시도해 주세요.' : !rows.length ? '일치하는 전형이 없어요. 대학명이나 학과명을 줄여 보세요.'
      : rows.length === 60 ? '앞 60개입니다. 학과명을 추가하면 더 좁힐 수 있어요.' : rows.length + '개 전형');
    setMatches(rows || []);
    if (rows?.length) requestAnimationFrame(() => results.current?.scrollIntoView({ block: 'nearest' }));
  };
  function act(action, label, row, disabled = false) {
    return <button type="button" disabled={disabled} onClick={() => correct(action, row)}>{label}</button>;
  }
  const count = Object.keys(board.pins).length, excluded = board.excluded.length + board.schools.length;
  const carry = suggestion.includePreviousContext && !suggestion.contextStart && !suggestion.contextSchool;
  return <details className="consulting-reply-range consulting-reply-board">
    <summary>전형 확인·교정{count ? ' · 고정 ' + count : ''}{excluded ? ' · 제외 ' + excluded : ''}{board.focus.length ? ' · 지정 ' + board.focus.length : ''}{board.alternatives ? ' · 대안만' : ''}</summary>
    <fieldset disabled={busy || suggestion.checkingApply}>
      <legend>이 상담에서만 적용</legend>
      {Object.entries(slots).map(([group, label]) => {
        const fixed = board.pins[group], key = fixed || (carry && board.current.find(k => choices[k]?.group === group));
        return <div key={group} className="consulting-reply-slot">
          <span><strong>{label}</strong> {fixed ? '고정' : key ? '직전 선택' : '자동'}</span>
          {fixed === 'empty' ? <span>빈자리</span> : key ? <span>{choices[key]?.label}</span> : null}
          <div className="consulting-reply-hints">
            {fixed ? act('unlock', label + ' 고정 해제', { group }) : <>{key && act('pin', label + ' 유지', choices[key])}{act('empty', label + ' 비우기', { group })}</>}
          </div>
        </div>;
      })}
      <label>대학·학과·전형 검색
        <input type="search" value={term} maxLength={80} placeholder="예) 건국대 서울 경영"
          onChange={e => { request.current?.abort(); setTerm(e.target.value); setMatches(null); setStatus(''); }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); void search(); } }} />
      </label>
      <button type="button" disabled={!term.trim()} onClick={search}>전형 찾기</button>
      <small role="status">{status || (compared.length ? '최근 비교 전형' : '')}</small>
      {(matches ?? compared).length ? <ul ref={results} aria-label={matches ? '전형 검색 결과' : '최근 비교 전형'}>
        {(matches ?? compared).map(row => <li key={row.key}>
          <span>{row.label}</span>
          <div className="consulting-reply-hints">
            {act('pin', slots[row.group] + ' 고정', row, board.pins[row.group] === row.key)}
            {act('focus', '비교 지정', row, board.focus.length >= 5 || board.focus.includes(row.key))}
            {act('exclude', '이 전형 제외', row, board.excluded.length >= 16 || board.excluded.includes(row.key))}
            {act('school', '이 대학 제외', row, board.schools.length >= 10 || board.schools.includes(row.school))}
          </div>
        </li>)}
      </ul> : null}
      <div className="consulting-reply-hints">
        {board.focus.map(k => <React.Fragment key={k}>{act('unfocus', '비교 해제 · ' + choices[k].label, choices[k])}</React.Fragment>)}
        {board.excluded.map(k => <React.Fragment key={k}>{act('allow', '제외 취소 · ' + choices[k].label, choices[k])}</React.Fragment>)}
        {board.schools.map(school => <React.Fragment key={school}>{act('allow-school', '제외 취소 · ' + school, { school })}</React.Fragment>)}
      </div>
      <label><input type="checkbox" checked={board.alternatives} onChange={() => correct('alternatives')} /> 고정하지 않은 군에서 새 대안만 찾기</label>
      <small>비교를 지정하면 해당 전형만 조회합니다. 조건을 고친 뒤 추천을 다시 요청하세요. 학생에게 전송되거나 조사서에 저장되지 않습니다.</small>
      <div className="consulting-reply-hints">{act('reset', '선택과 교정 초기화')}</div>
    </fieldset>
  </details>;
}
