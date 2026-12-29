import test from 'node:test';
import assert from 'node:assert/strict';
import { comparisonKind,countComparisons,schoolGroups,schoolDisplayRow } from '../../studycrack-mobile-app/src/features/consulting-v2/written-school.js';

const row = (score,status='comparable')=>({status,score,pass:10,registered70:status==='pass_only'?null:11});
test('합격선만 있는 경우 70% 구간에 섞지 않고 경계의 동점을 포함한다',()=>{
  const data=[row(10),row(11),row(9),row(10,'pass_only'),row(9,'pass_only'),row(15,'score_only'),
    {status:'eligibility_review'}, {status:'ineligible'}, {status:'ineligible'}];
  assert.deepEqual(countComparisons(data),{both:3,above:1,between:1,below:1,pass:2,met:1,score:1,missing:3,
    reasons:[['eligibility_review',1],['ineligible',2]]});
});
test('0과 미제공을 구별하고 잘못된 값이나 일치하지 않는 상태로 합격을 판정하지 않는다',()=>{
  assert.equal(comparisonKind(row(0,'score_only')),'score');
  assert.equal(comparisonKind({...row(0),pass:0}),'both');
  for (const unit of [row(NaN),row(null),row(-1),row(Infinity),row('22'),{...row(11),pass:null},
    {...row(10),registered70:9},{...row(10),registered70:null},row(10,'ineligible'),{...row(11),status:'pass_only'}]) {
    assert.equal(comparisonKind(unit),'missing');
  }
  assert.deepEqual(countComparisons([]).reasons,[]);
});
test('군별로 묶으면서 중복 학과와 군 미정 전형도 보존한다',()=>{
  const data=['da','na','na','ga',null,'wrong'].map((admissionGroup,key)=>({key,admissionGroup,unitName:'동일학과'}));
  assert.deepEqual(schoolGroups(data).map(g=>[g.label,g.rows.map(r=>r.key)]),[['가군',[3]],['나군',[1,2]],['다군',[0]],['기타',[4,5]]]);
  assert.deepEqual(schoolGroups([]),[]);
});
test('조건부 비교는 자료 확인이 필요한 전형에만 열리고 일반 구간과 위험도에서 빠진다',()=>{
  const detail={...row(13),comparisonOnly:true,riskBand:'stable'};
  for (const status of ['ineligible','carryover','formula_pending','eligibility_unverified']) {
    assert.equal(comparisonKind(schoolDisplayRow({status,conditionalComparison:detail})),'missing');
  }
  for (const status of ['interview_review','school_record_review','practical_review','eligibility_review']) {
    const shown=schoolDisplayRow({status,conditionalComparison:detail});
    assert.equal(shown.reviewStatus,status);
    assert.equal(shown.riskBand,null);
    assert.equal(comparisonKind(shown),'both');
    assert.equal(comparisonKind(schoolDisplayRow({status,conditionalComparison:row(20)})),'missing');
    const c=countComparisons([shown,row(11)]);
    assert.equal(c.conditional,1);
    assert.equal(c.above,1);
    assert.equal(c.both,1);
    assert.equal(c.missing,0);
  }
});
