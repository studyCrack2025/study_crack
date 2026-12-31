import assert from 'node:assert/strict';
import test from 'node:test';
import { comparisonOnly, conditions, eligible, canSeePicks, recommended, emptyFilters, evidence, marker, appendEvidence, distribution, confirmed }
  from '../../studycrack-mobile-app/src/features/consulting-v2/written-candidates.js';

const sample = {
  university:'예시대',unit:'건축학과',campus:'본교',admission:'일반',key:'ga1',group:'ga',band:'appropriate',
  availability:'eligible',score:719,scoreDisplay:'719.00',pass:715,passDisplay:'715.00',difference:4,percent:75,
  regions:['REGION_SEOUL'],tracks:['공학'],capacity:12,capacityStage:'unconfirmed',entryNote:'내부 메모'
};
const other = {...sample,key:'na1',group:'na',unit:'토목학과',pinned:true,regions:['REGION_GYEONGGI']};
const board = {
  profile:{explicit:{riskTolerance:'safe'}},criteria:{order:'preference'},
  cells:[sample,other].map(row=>({priority:1,group:row.group,track:'공학',rows:[row]}))
};

test('지원 후보는 현재 배정과 조회 시각을 확인하고 학생, 참관, 보류, 종료, 다른 신청을 거른다',()=>{
  const session={caseId:'a',sessionId:'s',status:'open',canManage:true,revision:0,serverTime:'2026-12-21T03:30Z',endAt:'2026-12-21T04:00Z'};
  assert.equal(canSeePicks(session,true,'a'),true);
  assert.equal(canSeePicks(session,false,'a'),false);
  assert.equal(canSeePicks(session,true,'b'),false);
  for(const change of [{observer:true},{canManage:false},{serviceHold:true},{readOnly:true},{revision:undefined},
    {status:'completed'},{serverTime:session.endAt},{serverTime:'invalid'}]){
    assert.equal(canSeePicks({...session,...change},true,'a'),false);
  }
});
test('표의 고정과 조건을 지키고 조합의 실제 다섯 판정을 구별한다',()=>{
  const find=filters=>recommended(board,{...emptyFilters,...filters}).map(r=>r.key);
  assert.deepEqual(find({}),['na1','ga1']);
  assert.deepEqual(find({track:'공학',region:'REGION_SEOUL',group:'ga',text:'건축 예시대',band:'appropriate'}),['ga1']);
  assert.deepEqual(find({track:'공학',band:'challenge'}),[]);
  assert.equal(distribution(['risky','challenge','risky']),'상향 1 · 위험 2');
});
test('근거에는 실제 표시값과 반영 범위만 사용하고 미확정 모집 인원이나 메모를 섞지 않는다',()=>{
  const row={...sample,scoreScope:'csat_component',excludedSchoolRecordPercent:10};
  const text=evidence(row,board);
  for(const word of [marker(row),'수능 반영점수','719.00점','715.00점','4.00점','높아요','75%','적정','학생부 10%','공학']) assert.ok(text.includes(word),word);
  for(const word of ['12명',row.entryNote,row.key,'undefined']) assert.ok(!text.includes(word),word);
  assert.match(evidence({...row,capacityStage:'guide_before_carryover'}),/이월 전 요강 기준 모집 인원은 12명이에요/);
  const finalNotice = evidence({...row,capacityStage:'confirmed',capacityAsOf:'2026-12-30'});
  assert.match(finalNotice,/2026-12-30 공고 기준 모집 인원은 12명이에요/);
  assert.doesNotMatch(finalNotice,/이월 전/);
  assert.match(evidence({...row,capacityStage:'confirmed'}),/모집 인원은 12명이에요/);
  for(const change of [{capacityStage:'unconfirmed'},{capacityStage:'not_listed'},{capacityStage:'carryover_pending'},{capacity:0,capacityStage:'confirmed'}]){
    assert.doesNotMatch(evidence({...row,...change}),/모집 인원/);
  }
  for(const change of [{availability:'pending'},{availability:'review'},{availability:'ineligible'},{excluded:true},
    {percent:null},{score:null},{difference:NaN},{pass:null},{band:''},{group:''}]){
    assert.equal(evidence({...row,...change}),'');
  }
});
test('작성문과 줄바꿈을 보존하고 중복 및 길이 초과를 막는다',()=>{
  const text=evidence(sample);
  assert.equal(appendEvidence('내용\n',text),'내용\n'+text);
  assert.equal(appendEvidence(text,text),null);
  const before='가'.repeat(1999-text.length);
  assert.equal(appendEvidence(before,text).length,2000);
  assert.equal(appendEvidence(before+'가',text),null);
});
test('동일 상담에서 실제 전달된 전형만 전송 확인으로 표시한다',()=>{
  const message={sessionId:'s',senderRole:'counselor',messageId:'m',body:'앞 문장\n'+marker(sample)+'\n수정한 문장'};
  assert.ok(confirmed([message],'s',sample));
  for(const change of [{sessionId:'previous'},{senderRole:'student'},{messageId:null},{body:marker(other)}]){
    assert.equal(confirmed([{...message,...change}],'s',sample),false);
  }
});

test('comparison figures are readable without granting recommendation or combination access', () => {
  const review = { ...sample, kind:'preview', availability:'review', requirement:'track_review' };
  for (const row of [review, { ...review, availability:'pending', band:null }]) {
    assert.equal(comparisonOnly(row), true);
    assert.match(conditions({...row,scoreScope:'csat_component',excludedSchoolRecordPercent:null,assumedSchoolRecordPoints:null}).join(' '),/수능 점수만/);
    for (const requirement of ['school_record_review','eligibility_review','practical_review','interview_review']) {
      const conditional = {...row,requirement};
      assert.equal(comparisonOnly(conditional),true);
      assert.equal(eligible(conditional),false);
      assert.ok(conditions(conditional).length);
      assert.equal(evidence(conditional), '');
      assert.equal(comparisonOnly({...conditional,availability:'ineligible'}),false);
    }
    assert.equal(eligible(row), false);
    for (const edit of [{availability:'ineligible'}, {excluded:true}, {percent:null}, {score:null}, {pass:null}, {requirement:'other'}])
      assert.equal(comparisonOnly({...row,...edit}), false);
  }
});
