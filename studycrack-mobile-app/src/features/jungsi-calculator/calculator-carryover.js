import { formatCalculatorScore } from './calculator-display.js';

export function validatedCarryover(value, row, target) {
  if (!value || !target.selection || row.selectionKey !== target.selection.key || row.reasonCodes.includes('UNIT_SELECTION_CHANGED')) return null;
  const { state, capacity, asOf } = value;
  if (!['offered', 'unconfirmed', 'not_offered', 'not_listed'].includes(state)) return null;
  if (state !== 'unconfirmed' && !/^20\d\d-\d\d-\d\d$/.test(asOf)) return null;
  if (state === 'offered' && !(Number.isSafeInteger(capacity) && capacity > 0) || state === 'not_offered' && capacity !== 0) return null;
  const base = { state, capacity, asOf, foreignRequired: value.foreignRequired === true };
  if (state === 'not_offered' || state === 'not_listed' || row.status === 'ineligible') return base;
  function validateLine(line) {
    if (!Number.isFinite(line.pass) || line.pass <= 0 || !['workbook', 'peer', 'prior_cohort'].includes(line.passSource)) return null;
    const has70 = Number.isFinite(line.estimated70) && line.estimated70 >= line.pass && ['same_scale', 'similar_field', 'prior_cohort'].includes(line.method70);
    return { pass: line.pass, passSource: line.passSource, convertedScore: Number.isFinite(line.convertedScore) ? line.convertedScore : null,
      estimated70: has70 ? line.estimated70 : null, method70: has70 ? line.method70 : null };
  }
  const options = value.options?.length === 2 && Array.isArray(value.options) ? value.options.map((line, i) => {
    const checked = line && validateLine(line);
    return checked && line.label === ['인문', '자연'][i] && { ...checked, label: line.label };
  }) : null;
  return { ...base, ...validateLine(value), ...(options?.every(Boolean) ? { options } : {}) };
}

export function carryoverDisplay(result) {
  const r = result?.carryoverReference;
  if (!r) return null;
  const label = { offered: '모집 확정 · ' + r.capacity + '명', unconfirmed: '모집인원 미확정',
    not_offered: '올해 미모집', not_listed: '지역인재 모집 미표기' }[r.state];
  if (r.state === 'not_offered' || r.state === 'not_listed') return { label, note: r.asOf + ' 정시 공고 기준입니다.', lines: [] };
  if (!Number.isFinite(r.pass) && !r.options) return null;
  const score = n => formatCalculatorScore(n) + '점';
  const entries = r.options ?? [r];
  const lines = entries.flatMap(l => {
    const prefix = l.label ? l.label + ' · ' : l.passSource === 'prior_cohort' ? '전년 1,000점 척도 · ' : '';
    return [...(l.label && Number.isFinite(l.convertedScore) ? [{ label: prefix + '내 수능 환산점수', value: score(l.convertedScore) }] : []),
      { label: prefix + '예상 합격 컷', value: score(l.pass) },
      ...(Number.isFinite(l.estimated70) ? [{ label: prefix + '예상 등록자 70% 컷', value: score(l.estimated70) }] : [])];
  });
  const note = entries[0].passSource === 'prior_cohort'
    ? '합격 컷은 전년 70% 컷에서 50~70% 점수 차를 뺀 추정치입니다. 자율전공은 두 학부 평균입니다. 개인 가중합과 직접 비교할 수 없습니다.'
    : (entries[0].passSource === 'peer' ? '합격 컷과 70% 컷은 같은 대학 유사 전형 추정입니다.' : '예상 합격 컷은 고속 12월 20일 실채점판, 70% 컷은 유사 전형 추정입니다.')
      + ' 수능 기준이며 실기·면접 등은 별도입니다.';
  return { label, score: Number.isFinite(r.convertedScore) ? { label: r.passSource === 'prior_cohort' ? '내 수능 영역별 가중합' : '내 수능 환산점수 · 고속 기준', value: score(r.convertedScore) } : null, lines, note };
}
