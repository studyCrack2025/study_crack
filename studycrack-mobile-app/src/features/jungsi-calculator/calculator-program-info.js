const methods = {
  standard_weighted: { title: '수능 가중합', max: 200, note: '수능 100% 전형입니다. 영역별 반영 비율을 적용한 점수입니다.' },
  percentile_weighted: { title: '수능 환산점수', max: 1000, note: '수능 100% 전형으로 1,000점 만점입니다.' },
  csat_practice: { title: '수능 반영분', max: 20, note: '수능 20%와 실기 80%를 반영합니다. 총점 100점 기준으로 수능 반영분만 20점 만점으로 표시합니다.' },
  practice: { note: '실기 100%로 선발합니다.' },
  practice_school: { note: '실기 80%와 학생부 20%로 선발합니다.' },
  practice_interview: { note: '실기 70%와 면접 30%로 선발합니다.' },
  practice_minimum: { note: '실기 100% 전형입니다. 실기 원점수가 100점 만점에 60점 미만이면 불합격입니다.' },
  weight_conflict: { note: '수능 60%와 학생부 40%를 반영합니다. 국어와 영어의 반영 비율이 표와 총점 산식에서 달라 점수 계산을 보류합니다.' }
};

export function programDisplay(info) {
  if (!info || !Object.hasOwn(methods, info.method) || !Number.isInteger(info.initialSeats) || info.initialSeats < 0) return null;
  const method = methods[info.method];
  const pending = info.initialSeats === 0;
  const conflict = info.method === 'weight_conflict';
  const score = Number.isFinite(info.score) && info.score >= 0 && info.score <= method.max ? info.score : null;
  const label = conflict ? '반영 비율 확인' : !method.title ? '수능 미반영'
    : pending ? '이월 시 수능 점수' : '수능 반영분만';
  const seats = pending ? '최초 모집 0명입니다. 수시 이월 여부와 최종 모집인원을 확인해 주세요.'
    : '최초 모집 ' + info.initialSeats + '명입니다.';
  return { label, title: method.title, score, pending, conflict,
    summary: (pending ? '수시 이월 확인 · ' : '') + (pending && method.title ? '수능 점수만' : label),
    note: [seats, method.note, !method.title && !conflict && '수능 성적은 반영하지 않습니다.',
      score !== null && '합격선과 합격확률은 제공되지 않습니다.'].filter(Boolean).join(' ') };
}
