import { expect, test } from '@playwright/test';

const caseId = 'CASE_123e4567-e89b-42d3-a456-426614174000', otherCase = 'CASE_123e4567-e89b-42d3-a456-426614174009';
const sessionId = 'SESSION_123e4567-e89b-42d3-a456-426614174001';
const otherSessionId = 'SESSION_123e4567-e89b-42d3-a456-426614174009';
const message = (index, senderRole, body) => ({ messageId: `01K${String(index).padStart(23, '0')}`, sessionId, senderRole, body, createdAt: new Date().toISOString() });
function fixture() { return { calls: [], messages: [message(1, 'student', '원점수를 기준으로 지원 방향을 어떻게 정하면 좋을까요?'), message(2, 'counselor', '어떤 기준을 가장 중요하게 생각하나요?'), message(3, 'student', '지역과 전공을 함께 고려하고 싶어요.')], enabled: true, compare: compareSchools, sequence: 3 }; }
function session(s, selectedCase = caseId) {
  return { caseId: selectedCase, sessionId: selectedCase === otherCase ? otherSessionId : sessionId, counselorId: 'operator', revision: 4, status: s.preparing ? 'booked' : 'open', startAt: s.startAt || new Date(Date.now() - 60000).toISOString(), endAt: s.endAt || new Date(Date.now() + 1800000).toISOString(), serverTime: s.serverTime || new Date().toISOString(), entryAllowed: true, canCompose: !s.readOnly && !s.observer, writable: !s.readOnly && !s.observer && !s.preparing, readOnly: Boolean(s.readOnly || s.observer), observer: Boolean(s.observer), canManage: !s.observer, ...(s.omitCapability ? {} : { canSuggestReplies: s.enabled && !s.observer }), replyContextVersion: s.version || 'v1' };
}
async function enter(page, s, { desktop = false } = {}) {
  for (const row of s.messages) expect(row.messageId, '상담 fixture는 실제 26자리 메시지 ID를 사용한다').toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  if (desktop) await page.setViewportSize({ width: 1200, height: 900 });
  const css = await page.request.get('/studycrack-mobile-app/dist/studycrack-mobile.css'); expect(css.ok()).toBe(true);
  const faces = (await css.text()).match(/@font-face\s*\{[^}]*\}/g) || []; expect(faces.length).toBeGreaterThan(0);
  const fonts = faces.join('\n').replace(/url\((["']?)(\/[^)]+?)\1\)/g, (_, quote, asset) => `url("${new URL(asset, css.url())}")`);
  await page.route('https://cdn.jsdelivr.net/gh/fonts-archive/Paperlogy/subsets/Paperlogy-dynamic-subset.css', route => route.fulfill({ contentType: 'text/css', body: fonts }));
  await page.route('**/js/shared/api.js*', route => route.fulfill({ contentType: 'application/javascript', body: `localStorage.setItem('userRole','admin');localStorage.setItem('userId','operator');window.hasClientSession=()=>true;window.apiFetch=(_url,options)=>fetch('/__written-replies',options);` }));
  await page.route('**/__written-replies', async route => {
    const { type, data = {} } = route.request().postDataJSON(); s.calls.push({ type, data });
    let result;
    if (type === 'counselor_list_written_sessions') result = { sessions: [session(s), ...(s.twoCases ? [session(s, otherCase)] : [])] };
    else if (type === 'counselor_get_written_session') result = { session: session(s, data.caseId), note: { body: '', revision: 0 } };
    else if (type === 'counselor_list_written_messages') result = { session: session(s, data.caseId), messages: data.caseId === otherCase ? [] : s.messages.filter(row => !data.afterMessageId || row.messageId > data.afterMessageId), hasMore: false };
    else if (type === 'counselor_mark_written_read') result = { marked: true };
    else if (type === 'counselor_get_written_preparation') {
      const rankedChoices = data.caseId === otherCase ? [] : s.choices || [];
      result = { preparation: { preferences: { rankedChoices }, scores: { records: [] } } };
      if (data.includeComparison) result.comparison = await s.compare(data);
    }
    else if (type === 'counselor_send_written_message') {
      const row = { ...message(++s.sequence, 'counselor', data.body), clientMessageId: data.clientMessageId }; s.messages.push(row); result = { message: row };
    } else throw new Error(`Unexpected written reply fixture request: ${type}`);
    await route.fulfill({ json: { success: true, data: result } }).catch(() => {});
  });
  await page.goto(`/2027-jungsi-consulting/written-session?caseId=${caseId}`);
  await expect(page.getByRole('heading', { name: '서면상담', exact: true })).toBeVisible();
  await expect(page.getByRole('log')).toContainText('원점수를 기준');
}
const panel = page => page.getByRole('region', { name: '대학별 비교', exact: true });
const button = (root,name) => root.getByRole('button',{name,exact:true});
const searched = s => s.calls.filter(c=>c.data.includeComparison);
const direct = (name,rows,options={})=>({scoreBasis:'official_reviewed',ranks:[{
  rank:1,university:name,query:name,status:'available',rows,...options
}]});
const single = {key:'s01', unitName:'경제통계학부',admissionGroup:'ga',campusName:'세종캠퍼스',trackName:'수능(일반전형)',
  status:'pass_only',score:812.5,pass:810,registered70:null,riskBand:'appropriate',comparisonOnly:true};
const sejong = Array.from({length:30},(_,i)=>({
  ...single,key:'s'+i,admissionGroup:i<9?'ga':i<18?'na':'da',
  unitName:i===0?single.unitName:i===9?'응용수리과학부(데이터계산과학)':i===18?'공공사회·통일외교학부':i+'번 학과',
  ...(i===3?{riskBand:null}:{}),
  ...(i===7||i===8?{unitName:'약학과',trackName:i===7?'수능(일반전형)':'수능(지역인재전형)',status:i===7?'ineligible':'eligibility_review',
    score:null,pass:null,riskBand:null}:{})
}));
function compareSchools({schoolQuery:q}) {
  if(!q) return {scoreBasis:'student_reported',ranks:[
    {rank:1,university:'예시대',status:'university_unresolved'},
    {rank:2,university:'고려대학교',region:'세종',rows:sejong,status:'available'},
    {rank:3,university:'셋째대',status:'score_unavailable'}]};
  if(q==='고려대') return direct(q,[],{status:'university_ambiguous',options:['고려대학교 본교','고려대학교(세종)']});
  if(q==='고려대학교(세종)') return direct(q,sejong);
  return direct(q,[{...single,unitName:'회계학과',status:'comparable',registered70:815}]);
}
async function search(page,q) {
  const p=panel(page);
  await p.getByRole('searchbox',{name:'비교할 대학명'}).fill(q);
  await button(p,'조회').click();
}
async function noReplies(page,s) {
  await expect(page.getByRole('button',{name:/답변 추천|추천답변|다시 추천/})).toHaveCount(0);
  await expect(page.getByRole('region',{name:'답변 추천'})).toHaveCount(0);
  expect(s.calls.map(c=>c.type).filter(type=>type.includes('written_reply'))).toEqual([]);
}
const choices = ['예시대','고려대학교','셋째대'].map(university=>({university}));
for(const width of [320,390,760,761,1280]) test('직접 조회 · 캠퍼스 구분, 세 군, 상세, 수동 답변 '+width, async({page},testInfo)=>{
  const s=fixture();
  await page.setViewportSize({width,height:780});
  await enter(page,s);
  const editor=page.locator('#written-message');
  await editor.fill('확인한 내용입니다.');
  if(width<=760) await button(page,'대학 비교').click();
  const p=panel(page);
  await expect(p).toContainText('등록한 지망 대학이 없어요.');
  await expect(button(p,'조회')).toBeDisabled();
  await search(page,' 고려대 ');
  await button(p,'고려대학교(세종)').click();
  await expect(p).toContainText('30개 전형 중 28개 비교');
  await expect(p).toContainText('합격선만 비교 28개');
  await expect(p.getByLabel('점수 차이가 표시된 회색 전형 1개는 위험도 미판정')).toBeVisible();
  await expect(p.locator('summary').filter({hasText:/^3번 학과/})).toHaveAccessibleName(/위험도 미판정/);
  await expect(p).not.toContainText('70% 컷 이상');
  await expect(p).toContainText('자격·과목 미충족 · 1개');
  await expect(p).toContainText('지원 조건·서류 확인 · 1개');
  await expect(p.locator('.sc-score-row')).toHaveCount(30);
  await expect(p.locator('.sc-score-row[open]')).toHaveCount(0);
  await page.screenshot({path:testInfo.outputPath('school-'+width+'.png'),scale:'css'});
  const row=p.locator('summary').filter({hasText:'경제통계학부'});
  await expect(row).toBeInViewport({ratio:0.95});
  await expect(row).toHaveAccessibleName(/경제통계학부.*2.5점.*적정/);
  await row.focus();
  await row.press('Enter');
  await expect(p.locator('details[open]').getByText('학생 환산점수')).toBeVisible();
  await expect(p.locator('details[open]')).toContainText('812.5점');
  await expect(p.locator('details[open]')).toContainText('70% 컷 자료가 없어');
  await expect(p.locator('details[open]')).toContainText('비교 전용');
  await button(p,'가군 9').click();
  await expect(p).toContainText('9개 전형 중 7개 비교');
  await expect(p.locator('summary').filter({hasText:'약학과'})).toHaveCount(2);
  const group=p.getByRole('region',{name:'가군 모집단위'});
  await group.locator('summary').filter({hasText:'지역인재전형'}).tap();
  await expect(group.getByText('전형별 지원 조건과 제출 서류 확인 필요',{exact:true})).toBeVisible();
  await button(p,'나군 9').click();
  await expect(p).toContainText('9개 전형 중 9개 비교');
  await expect(p).not.toContainText('약학과');
  await expect(p).toContainText('응용수리과학부');
  await button(p,'다군 12').click();
  await expect(p).toContainText('12개 전형 중 12개 비교');
  await expect(p).toContainText('공공사회·통일외교학부');
  await button(p,'전체 30').click();
  await expect.poll(()=>p.evaluate(el=>Math.max(...[el,el.parentElement,document.documentElement].map(x=>x.scrollWidth-x.clientWidth)))).toBeLessThanOrEqual(1);
  const last=p.locator('summary').last();
  await last.click();
  await expect(last).toBeInViewport();
  expect(searched(s).map(c=>c.data)).toEqual(['고려대','고려대학교(세종)'].map(schoolQuery=>({caseId,includeComparison:true,schoolQuery})));
  if(width<=760) await button(page,'대화').click();
  await expect(editor).toHaveValue('확인한 내용입니다.');
  expect(s.calls.some(c=>c.type==='counselor_send_written_message')).toBe(false);
  await button(page,'전송').click();
  await expect(page.getByRole('log')).toContainText('확인한 내용입니다.');
  await noReplies(page,s);
});

for(const flag of ['enabled','disabled','omitted']) test('지망에서 직접 조회 후 복귀 · 기존 추천 권한 '+flag,async({page})=>{
  const s={...fixture(),enabled:flag==='enabled',omitCapability:flag==='omitted',choices};
  await enter(page,s,{desktop:true});
  const p=panel(page);
  await expect(p).toContainText('찾지 못했어요');
  await p.getByRole('button',{name:/2지망/}).click();
  await expect(p).toContainText('30개 전형 중 28개 비교');
  await expect(p.getByRole('heading',{name:/2지망/})).toContainText('세종캠퍼스');
  await button(p,'나군 9').click();
  await search(page,'예시대학교');
  await expect(p).toContainText('합격 컷 이상 · 70% 컷 미만');
  await expect(p).toContainText('회계학과');
  await p.locator('summary').click();
  await expect(p.locator('details[open]')).toContainText('815점');
  await p.getByRole('button',{name:/2지망/}).click();
  await expect(button(p,'전체 30')).toHaveAttribute('aria-pressed','true');
  await p.getByRole('button',{name:/3지망/}).click();
  await expect(p).toContainText('영어·한국사 등급');
  expect(searched(s).map(c=>c.data.schoolQuery)).toEqual([undefined,'예시대학교',undefined]);
  await noReplies(page,s);
});
for(const mode of ['readOnly','observer']) test('읽기 권한으로 임의의 대학을 조회할 수 없다 · '+mode,async({page})=>{
  const s={...fixture(),[mode]:true};
  await enter(page,s,{desktop:true});
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole('searchbox')).toHaveCount(0);
  await expect(button(page,'지원 후보')).toHaveCount(0);
  expect(searched(s)).toEqual([]);
  await noReplies(page,s);
});
for(const status of ['pending','score','mixed','unavailable']) test('자료가 일부만 있을 때 비교 가능 범위를 분리한다 · '+status,async({page})=>{
  const s=fixture();
  const pending={key:'p',unitName:'신설학부',admissionGroup:'ga',status:'formula_pending'};
  const score={...single,key:'t',status:'score_only',pass:null,riskBand:null};
  const all={...single,key:'b',unitName:'경영학과',status:'comparable',registered70:812.5};
  s.compare=({schoolQuery:q})=>direct(q,{pending:[pending],score:[score],mixed:[pending,score,single,all],unavailable:[]}[status],
    status==='unavailable'?{status:'university_unresolved'}:{});
  await enter(page,s,{desktop:true});
  await search(page,'테스트대학');
  const p=panel(page);
  if(status==='unavailable') await expect(p).toContainText('찾지 못했어요');
  else if(status==='mixed') {
    await expect(p).toContainText('4개 전형 중 2개 비교');
    await expect(p).toContainText('합격선만 비교 1개');
    await expect(p).toContainText('점수만 표시한 전형 1개');
    await expect(p).toContainText('환산점수를 확인할 수 없어요.');
    await expect(p.locator('dt').filter({hasText:'70% 컷 이상'}).locator('..')).toContainText('1개');
  } else {
    await expect(p).toContainText('합격선과 비교 가능한 전형 없음');
    await expect(p).not.toContainText('70% 컷 이상');
    await p.locator('summary').click();
    await expect(p.locator('details[open]')).toContainText(status==='score'?'점수만 표시해요.':'환산점수를 확인할 수 없어요.');
  }
  await noReplies(page,s);
});
for(const mode of ['legacy','changed','failed']) test('자료 불일치와 실패는 이전 응답을 숨기고 재조회한다 · '+mode,async({page})=>{
  const s=fixture();
  s.compare=()=>({legacy:compareSchools({}),changed:{status:'changed'},failed:null})[mode];
  await enter(page,s,{desktop:true});
  await search(page,'다른대학');
  const p=panel(page);
  await expect(p.getByRole('alert')).toBeVisible();
  await expect(p).not.toContainText('경제통계학부');
  s.compare=compareSchools;
  await button(p,'다시 조회').click();
  await expect(p).toContainText('회계학과');
  expect(searched(s).length).toEqual(2);
  await noReplies(page,s);
});
for(const switchCase of [true,false]) test('뒤늦게 도착한 응답 무시 · '+(switchCase?'다른 상담':'다른 검색'),async({page})=>{
  const s={...fixture(),twoCases:true};
  let release;
  s.compare=data=>data.schoolQuery==='지연대' ? new Promise(done=>{release=()=>done(direct('지연대',sejong));}) : compareSchools(data);
  await enter(page,s,{desktop:true});
  await search(page,'지연대');
  await expect.poll(()=>Boolean(release)).toBe(true);
  if(switchCase) await page.getByRole('combobox',{name:'상담 선택'}).selectOption(otherCase);
  else await search(page,'새대학');
  const p=panel(page);
  await expect(p).toContainText(switchCase?'등록한 지망 대학이 없어요.':'회계학과');
  release();
  await expect(p.getByRole('searchbox')).toHaveValue(switchCase?'':'새대학');
  await expect(p).not.toContainText('경제통계학부');
  await noReplies(page,s);
});

for (const width of [320, 1280]) test('조건부 비교를 분리하고 학생부 가정과 지원 자격을 표시한다 · '+width,async({page},testInfo)=>{
  const s=fixture();
  s.compare=({schoolQuery:q})=>direct(q,[
    {key:'a',unitName:'가정교육과',trackName:'교과우수전형',admissionGroup:'ga',status:'school_record_review',
      conditionalComparison:{status:'comparable',score:700.511771,pass:714.23,registered70:715.99,
        scoreScope:'csat_component',assumedSchoolRecordPoints:200,precision:'standard',comparisonOnly:true,riskBand:null}},
    {key:'b',unitName:'의예과',trackName:'지역인재전형',admissionGroup:'na',status:'eligibility_review',
      conditionalComparison:{status:'pass_only',score:900,pass:897.12345678,registered70:null,comparisonOnly:true,precision:'cut'}},
    {key:'c',unitName:'간호학과',admissionGroup:'na',status:'ineligible'},
    {...single,unitName:'경제학과',admissionGroup:'na'}
  ]);
  await page.setViewportSize({width,height:780});
  await enter(page,s);
  if(width<=760) await button(page,'대학 비교').click();
  await search(page,'예시대');
  const p=panel(page);
  await expect(p).toContainText('4개 전형 중 3개 비교');
  await expect(p).toContainText('조건부 비교 2개');
  await expect(p).toContainText('합격선만 비교 1개');
  await expect(p).not.toContainText('70% 컷 이상');
  const department=p.locator('summary').filter({hasText:'가정교육과'});
  await expect(department).toHaveAccessibleName(/학생부 200점 가정.*-13.72점.*위험도 미판정/);
  await department.click();
  const detail=p.locator('.sc-score-row[open]');
  await expect(detail).toContainText('학생부 만점(200점)을 가정');
  await expect(detail).toContainText('700.51점');
  await expect(detail).toContainText('715.99점');
  await expect(detail).not.toContainText('학생 수능 반영분');
  await page.screenshot({path:testInfo.outputPath('school-conditional-'+width+'.png'),scale:'css'});
  await button(p,'나군 3').click();
  await expect(p).toContainText('조건부 비교 1개');
  await p.locator('summary').filter({hasText:'의예과'}).click();
  await expect(detail).toContainText('전형별 지원 조건과 제출 서류 확인 필요');
  await expect(detail).toContainText('897.12345678점');
  await expect(detail).not.toContainText('예상 등록자 70% 컷');
  await expect(p.locator('summary').filter({hasText:'간호학과'})).toContainText('확인 필요');
  await expect.poll(()=>p.evaluate(el=>Math.max(...[el,el.parentElement,document.documentElement].map(x=>x.scrollWidth-x.clientWidth)))).toBeLessThanOrEqual(1);
});

for(const width of [320,1280]) test('대학 비교에서 이월과 수능 미반영 사유를 표시하고 비교 건수는 유지한다 · '+width, async({page},testInfo)=>{
  const s=fixture();
  s.compare=({schoolQuery:q})=>direct(q,[
    {key:'x',unitName:'예시음악과',admissionGroup:'da',status:'score_only',score:17.87,scoreScope:'csat_component',
      programInfo:{method:'csat_practice',initialSeats:5,score:17.87}},
    {key:'y',unitName:'예시무용과',admissionGroup:'da',status:'practical_review',programInfo:{method:'practice_school',initialSeats:4}},
    {key:'z',unitName:'예시상담과',admissionGroup:'na',status:'carryover',programInfo:{method:'weight_conflict',initialSeats:0}}
  ]);
  await page.setViewportSize({width,height:780});
  await enter(page,s);
  if(width<=760) await button(page,'대학 비교').click();
  await search(page,'예시대');
  const p=panel(page);
  await expect(p).toContainText('3개 전형 중 합격선과 비교 가능한 전형 없음');
  await expect(p).toContainText('점수만 표시한 전형 1개');
  await expect(p).not.toContainText('70% 컷 이상');
  for(const [unit,label,detail] of [['예시상담과','반영 비율 확인','국어와 영어'],['예시무용과','수능 미반영','학생부 20%'],['예시음악과','수능 반영분만','17.87점']]) {
    const summary=p.locator('summary').filter({hasText:unit});
    await expect(summary).toContainText(label);
    await summary.click();
    await expect(p.locator('.sc-score-row[open]').filter({hasText:unit})).toContainText(detail);
    expect(await summary.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('programs-'+width+'.png'),scale:'css'});
});
