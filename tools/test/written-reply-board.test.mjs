import test from 'node:test';
import assert from 'node:assert/strict';
import { blankBoard, correctBoard, readReplyBoard } from '../../studycrack-mobile-app/src/features/consulting-v2/written-reply-board.js';
const row = { key:'PICK_'+'a'.repeat(32), group:'na', school:'시험대',label:'시험대 나군' };
const init = () => readReplyBoard({controls:blankBoard(),current:[row],compared:[row],selections:[]});
test('manual exclusion clears prior focus, pins and automatic selections together', () => {
  const focus=correctBoard(correctBoard(init(),'pin',row),'focus',row);
  const excluded=correctBoard(focus,'school',row);
  assert.deepEqual(excluded.board,{...blankBoard(),schools:[row.school]});
  assert.deepEqual(correctBoard(excluded,'reset').board,blankBoard());
});
test('invalid stored replies and stale locks never become selection controls',()=>{
  assert.equal(readReplyBoard({controls:blankBoard(),current:[{...row,key:'unknown'}],compared:[],selections:[]}),null);
  assert.equal(readReplyBoard({controls:{...blankBoard(),pins:{ga:row.key}},current:[row],compared:[],selections:[]}),null);
  const next=correctBoard(correctBoard(init(),'focus',row),'alternatives');
  assert.equal(next.board.alternatives,true);assert.deepEqual(next.board.focus,[]);
});

import { signedVisibleDifference } from '../../studycrack-mobile-app/src/features/consulting-v2/written-reply-evidence.js';
test('displayed differences use the two displayed point values, including ties', () => {
  assert.equal(signedVisibleDifference(856.804, 922.825), '-66.03점');
  assert.equal(signedVisibleDifference(922.825, 856.804), '+66.03점');
  assert.equal(signedVisibleDifference(700.004, 700.001), '0점');
  assert.equal(signedVisibleDifference(1000.005, 999.995), '+0.01점');
});
