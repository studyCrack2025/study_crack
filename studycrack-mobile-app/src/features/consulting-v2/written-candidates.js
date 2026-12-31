export const groups = { ga:'가군', na:'나군', da:'다군' };
export const bands = { stable:'안정', appropriate:'적정', neutral:'소신', challenge:'상향', risky:'위험' };
export const availability = { eligible:'추천 가능', review:'자격 확인', pending:'판정 대기', ineligible:'요건 미충족' };
const regions = {SEOUL:'서울',GYEONGGI:'경기',INCHEON:'인천',BUSAN:'부산',DAEGU:'대구',GWANGJU:'광주',DAEJEON:'대전',ULSAN:'울산',
  SEJONG:'세종',GANGWON:'강원',CHUNGBUK:'충북',CHUNGNAM:'충남',JEONBUK:'전북',JEONNAM:'전남',GYEONGBUK:'경북',GYEONGNAM:'경남',JEJU:'제주'};
export const area = id => regions[id?.split('_')[1]] || '지역 미확인';
export const emptyFilters = { text:'', group:'', track:'', region:'', band:'', schoolSet:'', availability:'eligible', rank:0, page:0 };
export const quickSearch = [
  ['서울 적정',{region:'REGION_SEOUL',band:'appropriate'}],
  ['경기 안정',{region:'REGION_GYEONGGI',band:'stable'}],
  ['서울 여대',{region:'REGION_SEOUL',schoolSet:'women'}],
  ['지방 거점국립대',{schoolSet:'regional'}]
];

export function canSeePicks(session, manager, caseId) {
  return manager && session?.canManage === true && !session.observer && !session.serviceHold && !session.readOnly
    && ['booked','open'].includes(session.status) && session.caseId === caseId && Boolean(session.sessionId)
    && Number.isSafeInteger(session.revision) && Date.parse(session.serverTime) < Date.parse(session.endAt);
}

export function recommended(board, filters) {
  const words=filters.text.toLowerCase().trim().split(/\s+/);
  const rows=board.cells.filter(c=>(!filters.track || c.track===filters.track) && (!filters.group || c.group===filters.group))
    .flatMap(c=>c.rows.map(r=>({...r,slot:c.track,priority:c.priority})))
    .filter(r=>(!filters.band || r.band===filters.band) && (!filters.region || r.regions.includes(filters.region))
      && words.every(w=>[r.university,r.campus,r.unit,r.admission].join(' ').toLowerCase().includes(w)))
    .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned) || a.priority-b.priority || b.percent-a.percent);
  if (filters.group || filters.band || filters.text || board.criteria.order==='probability') return rows;
  const target=targets[board.profile.explicit.riskTolerance] || targets.balanced;
  const first=[];
  for (const band of target) {
    const row=rows.find(r=>r.priority===rows[0].priority && r.band===band && !first.some(x=>x.group===r.group));
    if(row) first.push(row);
  }
  return [...new Set([...rows.filter(r=>r.pinned),...first,...rows])];
}

export function comparisonOnly(row) {
  return Boolean(row && !row.excluded && row.kind==='preview'
    && ['track_review','school_record_review','eligibility_review','practical_review','interview_review'].includes(row.requirement)
    && (row.availability==='review' && Object.hasOwn(bands,row.band) || row.availability==='pending' && row.band==null)
    && [row.score,row.pass,row.difference,row.percent].every(Number.isFinite) && row.percent>=0 && row.percent<=100
    && row.scoreDisplay && row.passDisplay);
}

export function eligible(row) {
  return row?.availability==='eligible' && !row.excluded && Boolean(bands[row.band]) && Boolean(groups[row.group])
    && [row.score,row.pass,row.difference,row.percent].every(Number.isFinite) && row.percent>=0 && row.percent<=100
    && Boolean(row.university && row.unit && row.key && row.scoreDisplay && row.passDisplay);
}
export const marker = row => [groups[row.group],row.university,row.campus,row.unit,row.admission].filter(Boolean).join(' · ');
export const gap = row => row.difference===0?'예상선과 동일':(row.difference>0?'+':'')+row.difference.toFixed(2)+'점';
export function conditions(row) {
  const lines = [];
  if (comparisonOnly(row) && row.scoreScope==='csat_component' && !row.excludedSchoolRecordPercent && row.assumedSchoolRecordPoints==null)
    lines.push('수능 점수만 비교한 값이에요. 최종 선발에 반영되는 다른 평가도 확인해 주세요.');
  if (row.requirement==='school_record_review' && !row.excludedSchoolRecordPercent && row.assumedSchoolRecordPoints==null)
    lines.push('학생부 반영 조건을 별도로 확인해 주세요.');
  if (row.requirement==='practical_review') lines.push('실기·체력 점수는 포함하지 않았어요.');
  if (row.requirement==='interview_review') lines.push('면접은 별도로 확인해 주세요.');
  if (row.requirement==='eligibility_review') lines.push('전형별 자격을 충족한 경우에만 비교할 수 있어요.');
  if (row.excludedSchoolRecordPercent) lines.push('수능 반영분만 비교했고 학생부 '+row.excludedSchoolRecordPercent+'%는 포함하지 않았어요.');
  if (row.assumedSchoolRecordPoints!=null) lines.push('학생부는 '+row.assumedSchoolRecordPoints+'점으로 가정했어요.');
  if (row.projectedInputs) lines.push('환산점수에는 추정값이 포함돼요.');
  return lines;
}
const rationale = {
  stable:'다른 군에서 더 도전할 때 부담을 낮추는 선택지예요.',
  appropriate:'현재 성적으로 적정 지원을 고려할 수 있어요.',
  neutral:'소신 지원으로 보고 다른 군에 안정 후보를 함께 두는 게 좋아요.',
  challenge:'상향 지원에 해당해 다른 군에서 합격 가능성을 확보하는 게 좋아요.',
  risky:'합격을 기대하기에는 위험이 커서 참고용으로 비교해 주세요.'
};
export function evidence(row, board) {
  if (!eligible(row)) return '';
  const cell=board?.cells.find(c=>c.rows.some(r=>r.key===row.key));
  const track=cell?.track && row.tracks.includes(cell.track) ? cell.track : null;
  const match=track ? groups[row.group]+'에서 '+track+(cell.rows.find(r=>r.key===row.key).related?' 관련':'')+' 계열을 고려할 때 살펴볼 수 있어요.' : '';
  const distance = row.difference===0 ? '같아요' : '약 '+Math.abs(row.difference).toFixed(2)+'점 '+(row.difference>0?'높아요':'낮아요');
  const scale = row.scoreScope==='csat_component'?'수능 반영점수':'환산점수';
  const basis = row.capacityStage==='guide_before_carryover' ? '이월 전 요강 기준 '
    : /^20\d\d-\d\d-\d\d$/.test(row.capacityAsOf) ? row.capacityAsOf+' 공고 기준 ' : '';
  const seats = Number.isInteger(row.capacity) && row.capacity>0 && ['guide_before_carryover','confirmed'].includes(row.capacityStage)
    ? basis+'모집 인원은 '+row.capacity+'명이에요.' : '';
  return marker(row)+'\n'+[
    '이 전형의 '+scale+'는 '+row.scoreDisplay+'점으로, 예상 합격선 '+row.passDisplay+'점과 비교하면 '+distance+'.',
    '추정 합격 가능성은 '+row.percent+'%이고 판정은 ‘'+bands[row.band]+'’입니다.',
    match, row.band==='risky'?rationale.risky:cell?.explanation?.strategy || rationale[row.band],seats,...conditions(row)
  ].filter(Boolean).join(' ');
}
export function confirmed(messages,sessionId,row) {
  return messages.some(m=>m.sessionId===sessionId && ['counselor','tutor'].includes(m.senderRole) && m.messageId
    && m.body?.split('\n').includes(marker(row)));
}
export const targets = {
  safe:['stable','stable','neutral'],balanced:['stable','appropriate','neutral'],challenge:['stable','neutral','challenge']
};
export function distribution(values) {
  return Object.keys(bands).map(k=>[bands[k],values.filter(x=>x===k).length]).filter(([,n])=>n).map(([label,n])=>label+' '+n).join(' · ');
}
export function appendEvidence(draft, text) {
  if (!text || draft.includes(text)) return null;
  const joined = draft + (draft && !draft.endsWith('\n') ? '\n' : '') + text;
  return joined.length<=2000 ? joined : null;
}
