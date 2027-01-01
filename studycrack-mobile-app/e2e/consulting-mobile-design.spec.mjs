import { expect, test } from '@playwright/test';
import { createEmptySurvey } from '../src/features/consulting-v2/survey-model.js';

const widths = [320, 360, 390, 430, 768, 1440];
const steps = ['onboarding', 'survey', 'materials', 'written_consultation', 'report', 'final_call'];
const states = [
  ['ONBOARDING', 'ACCEPT_SERVICE_TERMS', 0, '기초조사서 작성하기', 'survey'],
  ['SURVEY_DRAFT', 'COMPLETE_SURVEY', 1, '이어서 작성하기', 'survey'],
  ['MATERIAL_REVIEW', 'WAIT_FOR_MATERIAL_REVIEW', 2, '제출 자료 보기', 'materials'],
  ['SUPPLEMENT_REQUIRED', 'SUBMIT_SUPPLEMENT', 2, '보완 요청 확인', 'materials'],
  ['AVAILABILITY_REQUIRED', 'SUBMIT_WRITTEN_AVAILABILITY', 3, '가능 시간 선택하기', 'schedule'],
  ['SCHEDULING', 'WAIT_FOR_WRITTEN_ASSIGNMENT', 3, '가능 시간 확인하기', 'schedule'],
  ['WRITTEN_SESSION_BOOKED', 'ATTEND_WRITTEN_SESSION', 3, '서면 상담 열기', 'written-session'],
  ['WRITTEN_SESSION_COMPLETED', 'WAIT_FOR_REPORT', 4, '보고서 상태 보기', 'report'],
  ['REPORT_GENERATING', 'WAIT_FOR_REPORT', 4, '보고서 상태 보기', 'report'],
  ['REPORT_REVIEW', 'WAIT_FOR_REPORT', 4, '보고서 상태 보기', 'report'],
  ['REPORT_SCHEDULED', 'WAIT_FOR_REPORT_RELEASE', 4, '보고서 상태 보기', 'report'],
  ['FINAL_CALL_SCHEDULING', 'SUBMIT_FINAL_CALL_AVAILABILITY', 5, '파이널 콜 시간 선택하기', 'final-call'],
  ['FINAL_CALL_BOOKED', 'ATTEND_FINAL_CALL', 5, '통화 일정 확인하기', 'final-call'],
  ['SERVICE_COMPLETED', null, 6, '공개 보고서 보기', 'report']
];
const homeFor = ([workflowState, nextAction, current]) => ({ available: true, workflowState, nextAction, nextDueAt: null, progress: steps.map((step, index) => ({ step, status: index < current ? 'completed' : index === current ? 'current' : 'upcoming' })), session: null, report: null, alerts: [] });

function pendingSupplement(fixture, fields) {
  const snapshot = createEmptySurvey();
  Object.assign(snapshot.studentStatus, { applicantType: 'graduate', graduationYear: 2026, schoolName: '기존 학교', residenceRegion: '서울' });
  snapshot.qualitative.consultationQuestions = ['기존 상담 질문'];
  snapshot.consent = { accurateInformation: true, analysisUse: true };
  fixture.survey = { ...fixture.survey, workflowState: 'SUPPLEMENT_REQUIRED',
    draft: { snapshot, draftRevision: 3 }, submission: { snapshot, fileIds: ['FILE_previous'], revision: 0, submittedAt: '2026-11-10T03:00:00.000Z' },
    files: [{ fileId: 'FILE_previous', displayName: '기존 성적표.pdf', status: 'linked' }],
    supplement: { requestId: 'TASK_synthetic', fields } };
}

test('보완은 요청한 답변만 편집하고 임시 저장과 재제출을 명확히 구분한다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  pendingSupplement(fixture, [{ field: 'studentStatus.residenceRegion', label: '거주 지역', note: '<img src=x> 구 단위로 적어주세요.' }]);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/survey');
  await expect(page.getByRole('textbox', { name: '거주 지역', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: '학교명', exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '상담에서 답을 받고 싶은 질문' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: '수능 성적표 첨부' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '저장하고 다음' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '보완 답변 재제출' })).toBeDisabled();
  await expect(page.locator('.consulting-supplement-request')).toHaveText('<img src=x> 구 단위로 적어주세요.');
  await expect(page.locator('.consulting-supplement-request img')).toHaveCount(0);
  await page.getByRole('textbox', { name: '거주 지역', exact: true }).fill('서울 송파구');
  await expect(page.locator('.consulting-supplement-item-heading')).toContainText('수정함');
  expect(await page.evaluate(() => window.__design.saves)).toHaveLength(0);
  await page.getByRole('button', { name: '임시 저장', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '운영팀에는 아직 재제출되지 않았어요.' })).toBeVisible();
  expect(await page.evaluate(() => window.__design.submissions)).toHaveLength(0);
  const save = await page.evaluate(() => window.__design.saves[0]);
  expect(save.supplementRequestId).toBe('TASK_synthetic');
  expect(save.snapshot.studentStatus.schoolName).toBe('기존 학교');
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('student-supplement-only-320.png'), fullPage: true });
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '보완 답변 재제출' }).click();
  await expect(page.getByRole('heading', { name: '보완 답변이 재접수됐어요' })).toBeVisible();
  await expect(page.getByRole('region', { name: '보완 재제출 접수 내역' })).toContainText('거주 지역');
  await expect(page.getByRole('region', { name: '보완 재제출 접수 내역' })).toContainText('접수 완료');
  expect(await page.evaluate(() => window.__design.submissions[0].fileIds)).toEqual(['FILE_previous']);
});

test('성적표 전체 보완은 원점수 없이 임시 저장하고 공식 성적을 모두 확인한 후 한 건으로 재제출한다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  pendingSupplement(fixture, [{ field: 'scores', label: '성적표 전체', note: '새 수능 성적을 입력해 주세요.' }]);
  const rows = fixture.survey.draft.snapshot.scores.records;
  Object.assign(rows[0], { selection: '화법과작문', commonRawScore: 60, electiveRawScore: 20, rawScore: 80, standardScore: 117,
    percentile: 74, grade: 4, conversionExamType: 'csat_estimate', convertedFromRaw: true });
  rows[1].selection = '미적분';
  rows[3].subject = '세계사';
  rows[4].subject = '생활과 윤리';
  rows.pop();
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/survey');
  const sheet = page.getByRole('region', { name: '성적표 전체', exact: true });
  const subject = name => sheet.getByRole('group', { name, exact: true });
  const score = name => subject(name).getByRole('spinbutton', { name: '표준점수' });
  const submit = page.getByRole('button', { name: '보완 답변 재제출' });
  await expect(sheet.getByRole('spinbutton')).toHaveCount(4);
  await expect(sheet.getByText('요청 전 답변 보기')).toHaveCount(0);
  await expect(page.getByRole('region', { name: '수능 성적표 첨부' })).toHaveCount(0);
  await expect(subject('제2외국어·한문')).toBeVisible();
  await expect(score('국어')).toHaveValue('');
  await expect(submit).toBeDisabled();
  await score('국어').fill('139');
  await expect(subject('국어').getByRole('textbox', { name: '백분위' })).toHaveValue('100');
  await page.getByRole('button', { name: '임시 저장', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '운영팀에는 아직 재제출되지 않았어요.' })).toBeVisible();
  await expect(submit).toBeDisabled();
  for (const [name, value] of [['수학', '117'], ['탐구 1', '65'], ['탐구 2', '66']]) await score(name).fill(value);
  await subject('영어').getByRole('combobox').selectOption('2');
  await subject('한국사').getByRole('combobox').selectOption('1');
  await expect(subject('수학').getByRole('textbox', { name: '백분위' })).toHaveValue('74');
  await expect(submit).toBeEnabled();
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('whole-score-supplement.png'), fullPage: true });
  page.once('dialog', dialog => dialog.accept());
  await submit.click();
  await expect(page.getByRole('region', { name: '보완 재제출 접수 내역' })).toContainText('성적표 전체');
  const { saves, submissions } = await page.evaluate(() => window.__design);
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ fileIds: ['FILE_previous'], supplementRequestId: 'TASK_synthetic' });
  expect(saves.at(-1).snapshot.studentStatus.schoolName).toBe('기존 학교');
  expect(saves.at(-1).snapshot.scores.records).toHaveLength(6);
  for (const save of saves) for (const row of save.snapshot.scores.records) {
    expect([row.rawScore, row.commonRawScore, row.electiveRawScore].every(value => value == null)).toBe(true);
    expect(row.conversionExamType).not.toBe('csat_estimate');
  }
});

test('성적·지원 조건·희망 계열 보완은 같은 항목의 다른 입력까지 열지 않는다', async ({ page }) => {
  const fixture = await prepare(page);
  pendingSupplement(fixture, [
    { field: 'scores.english', label: '영어 성적', note: '영어 등급을 확인해주세요.' },
    { field: 'conditions.dormitoryAllowed', label: '기숙사 생활', note: '기숙사 가능 여부를 확인해주세요.' },
    { field: 'preferences.rankedChoices.0.track', label: '1지망 계열', note: '희망 계열을 선택해주세요.' }
  ]);
  await page.goto('/2027-jungsi-consulting/survey');
  await expect(page.getByRole('group', { name: '영어', exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: '국어', exact: true })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: '기숙사 생활 가능' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: '재수 가능성' })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: '희망 계열' })).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '지망 삭제' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /지망 추가/ })).toHaveCount(0);
  expect(await page.evaluate(() => window.__design.calls.filter(type => type === 'get_univ_list_only'))).toHaveLength(0);
});

test('성적표만 보완할 때 기존 세 첨부를 보존하고 새 파일로 교체할 수 있다', async ({ page }) => {
  const fixture = await prepare(page);
  await page.route('**/__score-photo-upload', route => route.fulfill({ status: 204, body: '' }));
  pendingSupplement(fixture, [{ field: 'files', label: '성적표 첨부', note: '선명한 성적표로 바꿔주세요.' }]);
  fixture.survey.files = [1, 2, 3].map(index => ({ fileId: `FILE_old_${index}`, displayName: `기존 성적표 ${index}.pdf`, status: 'linked' }));
  fixture.survey.submission.fileIds = fixture.survey.files.map(file => file.fileId);
  await page.goto('/2027-jungsi-consulting/survey');
  await expect(page.getByRole('textbox', { name: '거주 지역' })).toHaveCount(0);
  for (const checkbox of await page.getByRole('checkbox', { name: /보완 제출에 포함/ }).all()) await checkbox.uncheck();
  await page.getByLabel('성적표 파일', { exact: true }).setInputFiles({ name: '교체 성적표.jpeg', mimeType: 'image/jpeg', buffer: Buffer.from('synthetic-upload') });
  await expect(page.getByText('교체 성적표.jpeg', { exact: true })).toBeVisible();
  await page.evaluate(() => { window.__design.photo.status = 'ready'; });
  await expect(page.getByText('보안 검사 통과', { exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '보완 답변 재제출' }).click();
  await expect(page.getByRole('heading', { name: '보완 답변이 재접수됐어요' })).toBeVisible();
  const submitted = await page.evaluate(() => window.__design.submissions[0]);
  expect(submitted.fileIds).toEqual(['FILE_synthetic']);
  expect(await page.evaluate(() => window.__design.survey.files.filter(file => file.status === 'linked').length)).toBe(3);
});

test('동의 재확인 보완은 이미 동의한 값을 바꾸지 않고도 명확히 재제출한다', async ({ page }) => {
  const fixture = await prepare(page);
  pendingSupplement(fixture, [{ field: 'consent.analysisUse', label: '분석 이용 동의', note: '자료 이용 동의를 다시 확인해주세요.' }]);
  await page.goto('/2027-jungsi-consulting/survey');
  await expect(page.getByRole('checkbox', { name: '컨설팅 분석을 위한 자료 이용에 동의합니다.' })).toBeChecked();
  await expect(page.getByText('운영팀에는 변경 없음으로 표시돼요.', { exact: false })).toBeVisible();
  await expect(page.getByRole('region', { name: '수능 성적표 첨부' })).toHaveCount(0);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '보완 답변 재제출' }).click();
  await expect(page.getByRole('heading', { name: '보완 답변이 재접수됐어요' })).toBeVisible();
  expect(await page.evaluate(() => window.__design.survey.submission.snapshot.consent.analysisUse)).toBe(true);
});

async function prepare(page, { loggedIn = true } = {}) {
  const state = { home: homeFor(states[1]), error: false, defer: false, campaign: { campaignSlug: '2027-jungsi-consulting', admissionYear: 2027, enrollmentStatus: 'open', price: 300000, applicationUrl: 'https://docs.google.com/forms/d/e/synthetic/viewform' } };
  state.survey = { caseId: 'CASE_synthetic', workflowState: 'ONBOARDING', draft: null, files: [] };
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://www.googletagmanager.com/**', route => route.abort());
  const fontResponse = await page.request.get('/studycrack-mobile-app/dist/studycrack-mobile.css');
  expect(fontResponse.ok(), 'The preview must serve the built font stylesheet').toBe(true);
  const fonts = ((await fontResponse.text()).match(/@font-face\s*\{[^}]*\}/g) || []).filter(rule => /\bfont-family:\s*(["']?)Paperlogy\1\s*[;}]/.test(rule));
  expect(fonts.length, 'The preview stylesheet must contain the Paperlogy font faces').toBeGreaterThan(0);
  const previewFonts = fonts.join('\n').replace(/url\((["']?)(\/[^)]+?)\1\)/g, (_, quote, asset) => `url("${new URL(asset, fontResponse.url())}")`);
  await page.route('https://cdn.jsdelivr.net/gh/fonts-archive/Paperlogy/subsets/Paperlogy-dynamic-subset.css', route => route.fulfill({ contentType: 'text/css', body: previewFonts }));
  await page.route('**/js/config.js*', route => route.fulfill({ contentType: 'application/javascript', body: `window.CONFIG={api:{consulting:'https://api.example.invalid/consulting',consultingPublic:'https://api.example.invalid/public',file:'https://api.example.invalid/file',analysis:'https://api.example.invalid/analysis'}};` }));
  await page.route('**/js/shared/api.js*', route => route.fulfill({ contentType: 'application/javascript', body: `
    localStorage.setItem('userRole','student');
    window.hasClientSession=()=>${loggedIn};
    window.__design={home:${JSON.stringify(state.home)},error:${state.error},defer:${state.defer},survey:${JSON.stringify(state.survey)},booking:${JSON.stringify(state.booking || null)},calls:[],saves:[],revisionSaves:[],submissions:[],conversions:[]};
    window.apiFetch=async(_url,options)=>{
      const {type,data:input}=JSON.parse(options.body), f=window.__design; f.calls.push(type);
      if(type==='student_get_v2_consulting_home'){
        if(f.defer) await new Promise(resolve=>{window.__releaseHome=resolve;});
        return new Response(JSON.stringify(f.error?{success:false,code:'SERVER_ERROR'}:{success:true,data:f.home}),{status:f.error?503:200});
      }
      let data={};
      if(type==='student_get_v2_survey_schema') data={caseId:'CASE_synthetic'};
      else if(type==='student_get_v2_survey_draft') data=f.survey;
      else if(type==='get_univ_list_only'){
        if(f.catalogUnavailable) return new Response(JSON.stringify({error:'목록 조회 실패'}),{status:503});
        return new Response(JSON.stringify([
          {univName:'인하공업전문대학교',regions:['인천']},{univName:'한양대학교(ERICA)',regions:['경기']},
          {univName:'가상대학교',regions:['서울']},{univName:'예시대학교(분교)',regions:['경기']},
          {univName:'한국외국어대학교',regions:['서울']},{univName:'한국외국어대학교(글로벌)',regions:['경기']}
        ]));
      }
      else if(type==='student_convert_v2_survey_scores'){
        f.conversions.push(input);
        if(f.deferScore){f.deferScore=false;await new Promise(resolve=>{f.releaseScore=resolve;});}
        if(f.failScoreOnce){f.failScoreOnce=false;return new Response(JSON.stringify({success:false,code:'SCORE_CONVERSION_UNAVAILABLE'}),{status:503});}
        data={results:input.records.map(row=>{
          if(f.scoreboardUnavailable) return {status:'board_unavailable'};
          if(row.standardScore === 138) return {status:'score_unavailable'};
          const [percentile,grade] = ({45:[0,9],64:[4,8],81:[20,7],82:[22,7],117:[74,4]})[row.standardScore] || [100,1];
          return {status:'converted',metrics:{standardScore:row.standardScore,percentile,grade},conversionAdmissionYear:2027,...(f.estimateScores?{conversionExamType:'csat_estimate'}:{})};
        })};
      }
      else if(type==='consulting_create_score_upload') {
        if(f.createUploadFailure) return new Response(JSON.stringify({success:false,code:'INTERNAL_SERVER_ERROR'}),{status:500});
        f.photo={fileId:f.uploadFileId || 'FILE_synthetic',displayName:input.fileName,contentType:input.contentType,size:input.size,status:'quarantined'};
        data={fileId:f.photo.fileId,fields:{key:'synthetic'},uploadUrl:'/__score-photo-upload'};
      }
      else if(type==='consulting_complete_score_upload') {
        if(input.fileId!==f.photo.fileId) throw new Error('Unexpected file ID');
        if(f.confirmUploadFailure) return new Response(JSON.stringify({success:false,code:'INTERNAL_SERVER_ERROR'}),{status:500});
        if(!f.survey.files.some(file=>file.fileId===input.fileId)) f.survey.files.push(f.photo);
        data=f.photo;
      }
      else if(type==='consulting_delete_unsubmitted_score_file') {
        f.survey.files=f.survey.files.filter(file=>file.fileId!==input.fileId);
        data={fileId:input.fileId,deleted:true};
      }
      else if(type==='student_save_v2_survey_draft'){
        f.saves.push(input);
        if(f.saveMode==='defer') await new Promise(resolve=>{f.releaseSave=resolve;});
        if(f.saveMode==='error') return new Response(JSON.stringify({success:false,code:'INVALID_SURVEY_INPUT'}),{status:400});
        const revision=f.survey.draft?.draftRevision||0;
        if(input.expectedDraftRevision!==revision) return new Response(JSON.stringify({success:false,code:'REVISION_CONFLICT'}),{status:409});
        f.survey.draft={snapshot:input.snapshot,draftRevision:revision+1};
        if(f.survey.workflowState!=='SUPPLEMENT_REQUIRED') f.survey.workflowState='SURVEY_DRAFT';
        data={caseId:f.survey.caseId,workflowState:f.survey.workflowState,draftRevision:revision+1};
      }
      else if(type==='student_save_v2_survey_revision'){
        f.revisionSaves.push(input);
        const submission=f.survey.submission;
        if(input.expectedSurveyRevision!==submission.revision) return new Response(JSON.stringify({success:false,code:'REVISION_CONFLICT'}),{status:409});
        f.survey.submission={...submission,revision:submission.revision+1,snapshot:{...submission.snapshot,...input.changes}};
        data={caseId:f.survey.caseId,workflowState:f.survey.workflowState,submission:f.survey.submission,changed:true};
      }
      else if(type==='student_submit_v2_survey'||type==='student_submit_v2_supplement'){
        f.submissions.push(input);
        if(f.failSupplementOnce&&type==='student_submit_v2_supplement'){
          f.failSupplementOnce=false;
          return new Response(JSON.stringify({success:false,code:'SERVER_ERROR'}),{status:503});
        }
        f.survey.workflowState='MATERIAL_REVIEW';
        const isSupplement=type==='student_submit_v2_supplement';
        const supplementReceipt=isSupplement?{submittedAt:'2026-11-10T03:30:00.000Z',fields:(f.survey.supplement?.fields||[]).map(({field,label})=>({field,label,changed:true}))}:undefined;
        f.survey.submission={snapshot:f.survey.draft.snapshot,fileIds:input.fileIds,revision:(f.survey.submission?.revision||0)+(isSupplement?1:0),supplementAttempt:isSupplement?1:0,supplementReceipt,submittedAt:'2026-11-10T03:30:00.000Z'};
        f.survey.supplement=null;
        data={caseId:f.survey.caseId,workflowState:f.survey.workflowState};
      }
      else if(type==='student_list_v2_written_slots') data={caseId:f.survey.caseId,window:{startDate:'2026-12-07',endDate:'2026-12-20'},slots:['2026-12-07','2026-12-08','2026-12-20'].flatMap(localDate=>['10:00','10:30'].map(localTime=>({slotId:'WST_'+localDate.replaceAll('-','')+'_'+localTime.replace(':',''),localDate,localTime,startAt:localDate+'T'+localTime+':00+09:00',endAt:localDate+'T11:00:00+09:00'})))};
      else if(type==='student_get_v2_written_availability') data={caseId:f.survey.caseId,selectedSlots:[],revision:0,...f.availability};
      else if(type==='student_submit_v2_written_availability'){
        f.availability={revision:input.expectedAvailabilityRevision+1,selectedSlots:input.selectedSlots};
        f.survey.workflowState='SCHEDULING';
        data=f.availability;
      }
      else if(type==='student_get_v2_written_booking') data={caseId:f.survey.caseId,session:null,serverTime:'2026-12-06T02:00:00.000Z',...f.booking};
      else if(type==='student_respond_written_reschedule'){
        f.lastResponse=input;
        const change=f.booking.change;
        const choices=change.offers || [change.offer];
        if(input.decision==='accept'){
          const selected=input.slotId ? choices.find(offer=>offer.slotId===input.slotId&&offer.counselorId===input.counselorId) : choices[0];
          if(!selected) throw new Error('Unexpected proposed slot');
          f.booking.session={...f.booking.session,...selected,revision:2};
        }
        f.booking.change=null; f.booking.changeRevision++;
        data=f.booking;
      }
      else if(type==='student_request_written_reschedule'){
        f.lastRequest=input;
        f.booking.changeRevision++;
        f.booking.change={kind:'student',selectedSlots:input.selectedSlots,revision:f.booking.changeRevision};
        data=f.booking;
      }
      else if(type==='student_get_written_session') data={session:{caseId:'CASE_synthetic',status:'booked',entryAllowed:true,startAt:'2099-01-01T01:00:00.000Z',endAt:'2099-01-01T01:30:00.000Z'}};
      else if(type==='student_list_written_messages') data={messages:[],nextCursor:null,hasMore:false};
      else if(type==='student_get_report_reference_id') data={caseId:f.survey.caseId,loginId:null,version:null};
      else if(type==='student_get_v2_report') data={available:false,report:null};
      else return new Response(JSON.stringify({success:false,code:'NOT_FOUND'}),{status:404});
      return new Response(JSON.stringify({success:true,data}));
    };
  ` }));
  await page.route('https://api.example.invalid/public', route => route.fulfill({ json: { success: true, data: state.campaign } }));
  return state;
}

async function fits(page) {
  const box = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
  expect(box.scroll).toBeLessThanOrEqual(box.width + 1);
  expect(box.body).toBeLessThanOrEqual(box.width + 1);
}

test('공개 메인은 여덟 화면 크기에서 운영과 같은 탭·가격·시연·과정·문의와 FAQ를 제공한다', async ({ page }, testInfo) => {
  await prepare(page);
  for (const width of [...new Set([...widths, 375, 1024])]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/2027-jungsi-consulting#consulting');
    await expect(page.locator('#consultingApply')).toContainText('컨설팅 신청하기');
    await page.evaluate(() => document.fonts.ready);
    await fits(page);
    await expect(page.getByRole('tab', { name: '정시 컨설팅', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#consultingPrice')).toContainText('30만원');
    await expect(page.locator('#consultingPrice')).toContainText('얼리버드 종료');
    expect(await page.locator('.header').evaluate(node => node.getBoundingClientRect().height)).toBeLessThanOrEqual(width <= 700 ? 103 : 85);
    expect(await page.locator('#consultingApply').evaluate(node => node.getBoundingClientRect().bottom)).toBeLessThan(900);
    await expect(page.locator('#consultingPanel')).toBeVisible();
    await expect(page.locator('#calculator')).toBeHidden();
    await expect(page.locator('#process .steps > li')).toHaveCount(5);
    const circles = await page.locator('#process .step-n').evaluateAll(nodes => nodes.map(node => { const box = node.getBoundingClientRect(); return Math.abs(box.width - box.height); }));
    expect(circles.every(value => value < 1)).toBe(true);
    const rows = await page.locator('#process .steps > li').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().top));
    expect(width <= 700 ? rows[1] > rows[0] : Math.abs(rows[1] - rows[0]) < 2).toBe(true);
    await page.getByRole('tab', { name: '합격 계산기', exact: true }).click();
    await expect(page.locator('#calculator')).toBeVisible(); await expect(page.locator('#consultingPanel')).toBeHidden();
    await expect(page.locator('#calculator .hero-title')).toContainText('내 성적으로,');
    await expect(page.locator('#calculator .hero-price')).toContainText('25,000원');
    await expect(page.locator('#calculatorApply')).toHaveAttribute('href', '#application');
    await expect(page.locator('#calculator input, #calculator select, #calculator form')).toHaveCount(0);
    const hero = page.locator('#calculator .hero-photo');
    await expect.poll(() => hero.evaluate(node => node.complete && node.naturalWidth > 0)).toBe(true);
    const demo = page.locator('#calculator .demo-window');
    await demo.scrollIntoViewIfNeeded();
    const example = demo.getByRole('region', { name: '합격 계산기 결과 예시' });
    await expect(example).toBeVisible();
    await expect(example.locator('.jcalc-basic-result-card')).toHaveCount(2);
    await expect(example.getByText('857.00점', { exact: true })).toBeVisible();
    await expect(example).toContainText('약 70%');
    await expect.poll(() => demo.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
    await fits(page);
    if ([320, 1440].includes(width)) await page.screenshot({ path: testInfo.outputPath(`consulting-landing-calculator-${width}.png`), fullPage: true });
  }
  await page.getByRole('tab', { name: '정시 컨설팅', exact: true }).click();
  const question = page.locator('#faq summary').first();
  await question.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('#faq details').first()).toHaveAttribute('open', '');
  await expect(page.locator('#faq details').first().locator('p')).not.toBeEmpty();
});

test('홈페이지·정시 소개·연결 가이드는 같은 로컬 서체를 쓰고 작은 안내문도 읽을 수 있다', async ({ page }) => {
  await prepare(page);
  for (const url of ['/', '/2027-jungsi-consulting#calculator', '/jungsi-score-guide']) {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator('body')).toHaveCSS('font-family', /Paperlogy/);
    expect(await page.evaluate(() => document.fonts.check('400 16px Paperlogy', '합격 대학 25,000원'))).toBe(true);
    await fits(page);
  }
  await page.goto('/2027-jungsi-consulting#calculator');
  await page.evaluate(() => document.fonts.ready);
  for (const selector of ['#calculator .fine', '#calculator .demo-context', '.photo-note']) {
    const text = page.locator(selector).first();
    const ratio = await text.evaluate(element => {
      const values = value => (value.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
      const light = rgb => rgb.map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
      let parent = element, background = 'rgba(0, 0, 0, 0)';
      while (parent && background === 'rgba(0, 0, 0, 0)') { background = getComputedStyle(parent).backgroundColor; parent = parent.parentElement; }
      const foreground = light(values(getComputedStyle(element).color)), back = light(values(background === 'rgba(0, 0, 0, 0)' ? 'rgb(255,255,255)' : background));
      return (Math.max(foreground, back) + .05) / (Math.min(foreground, back) + .05);
    });
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(await text.evaluate(e => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(12);
  }
  expect(await page.locator('.login').evaluate(e => e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
});

test('학생 상태는 같은 높이의 입력을 제공하고 검정고시 전환·저장 후에도 기존 학교정보를 보존한다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/2027-jungsi-consulting/survey');
    await page.getByRole('radio', { name: '졸업생', exact: true }).check();
    await page.getByRole('textbox', { name: '학교명', exact: true }).fill('보존할 가상고');
    const heights = await page.locator('.consulting-student-details input,.consulting-student-details select').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().height));
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
    await fits(page);
    if (width === 1440) await page.screenshot({ path: testInfo.outputPath('student-status-1440.png'), fullPage: true });
    await page.getByRole('radio', { name: '검정고시', exact: true }).check();
    await expect(page.getByLabel('학교명', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('학교 유형', { exact: true })).toHaveCount(0);
    await expect(page.getByRole('spinbutton', { name: '졸업 연도', exact: true })).toHaveCount(0);
    await page.getByLabel('검정고시 합격 연도 (선택)', { exact: true }).fill('2015');
    await page.getByLabel('거주 지역', { exact: true }).fill('서울');
    await fits(page);
    if (width === 320) await page.screenshot({ path: testInfo.outputPath('student-qualification-320.png'), fullPage: true });
    await page.getByRole('button', { name: '저장하고 다음' }).click();
    await expect(page.getByRole('heading', { name: '성적', exact: true })).toBeVisible();
    const saved = await page.evaluate(() => window.__design.survey);
    expect(saved.draft.snapshot.studentStatus).toMatchObject({ applicantType: 'qualification_exam', qualificationExamYear: 2015, schoolName: '보존할 가상고' });
    fixture.survey = saved;
    await page.reload();
    await expect(page.getByLabel('검정고시 합격 연도 (선택)', { exact: true })).toHaveValue('2015');
    await page.getByRole('radio', { name: '졸업생', exact: true }).check();
    await expect(page.getByLabel('학교명', { exact: true })).toHaveValue('보존할 가상고');
  }
});

test('지원 조건·희망 지원·지원 전략은 화면 폭에 맞게 묶이고 저장한 선택을 유지한다', async ({ page }, testInfo) => {
  await prepare(page);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/2027-jungsi-consulting/survey');
    const next = page.getByRole('button', { name: '저장하고 다음' });
    await next.click(); await next.click();
    const commute = page.getByRole('combobox', { name: '최대 편도 통학 시간' });
    expect(await commute.evaluate(e => e.getBoundingClientRect().width)).toBeLessThanOrEqual(360);
    const choices = await page.locator('.consulting-condition-choice').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return { top: r.top, left: r.left, height: r.height }; }));
    expect(choices).toHaveLength(2);
    if (width > 640) expect(Math.abs(choices[0].top - choices[1].top)).toBeLessThan(1);
    else expect(choices[1].top).toBeGreaterThan(choices[0].top);
    await commute.selectOption('90');
    await page.getByRole('checkbox', { name: '기숙사 생활 가능', exact: true }).check();
    await fits(page);
    await page.screenshot({ path: testInfo.outputPath(`student-conditions-${width}.png`), fullPage: true });
    await next.click();
    const first = page.getByRole('group', { name: '1지망', exact: true });
    await first.getByRole('searchbox', { name: '대학명 검색' }).fill('가상대');
    await first.getByRole('button', { name: /가상대학교/ }).click();
    await first.getByRole('combobox', { name: '희망 계열' }).selectOption('공학');
    const boxes = await first.locator('.consulting-preference-fields > *').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return { top: r.top, left: r.left, width: r.width }; }));
    if (width > 640) { expect(Math.abs(boxes[0].top - boxes[1].top)).toBeLessThan(1); expect(boxes[0].width).toBeGreaterThan(boxes[1].width); }
    else expect(boxes[1].top).toBeGreaterThan(boxes[0].top);
    await fits(page);
    await page.screenshot({ path: testInfo.outputPath(`student-preferences-${width}.png`), fullPage: true });
    await next.click();
    await page.getByRole('radio', { name: '도전 중심', exact: true }).check();
    await page.getByRole('combobox', { name: '통학 순위' }).selectOption('0');
    const heights = await page.locator('.consulting-priority-row select').evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().height));
    expect(heights.every(height => height >= 44)).toBe(true);
    await fits(page);
    await page.screenshot({ path: testInfo.outputPath(`student-strategy-${width}.png`), fullPage: true });
    await next.click();
    const draft = await page.evaluate(() => window.__design.survey.draft.snapshot);
    expect(draft.conditions).toMatchObject({ commuteLimit: '90', dormitoryAllowed: true });
    expect(draft.preferences.rankedChoices[0]).toMatchObject({ university: '가상대학교', track: '공학' });
    expect(draft.strategy).toMatchObject({ riskTolerance: 'challenge', priorityOrder: ['commute', 'major', 'brand', 'employment', 'region'] });
  }
});

test('검정고시는 졸업·합격연도 공란으로 최종 제출하고 제출한 답변에도 선택 연도로 표시한다', async ({ page }) => {
  const fixture = await prepare(page);
  const snapshot = createEmptySurvey();
  Object.assign(snapshot.studentStatus, { applicantType: 'qualification_exam', graduationYear: null, residenceRegion: '서울' });
  snapshot.conditions.commuteLimit = '60';
  snapshot.preferences.rankedChoices = [{ region: '', university: '', track: '공학' }];
  snapshot.strategy.riskTolerance = 'balanced';
  snapshot.qualitative.consultationQuestions = ['지원 조합을 비교하고 싶어요.'];
  snapshot.consent = { accurateInformation: true, analysisUse: true };
  fixture.survey.draft = { snapshot, draftRevision: 0 };
  fixture.survey.files = [{ fileId: 'FILE_ready', displayName: '합성 성적표.pdf', status: 'ready' }];
  await page.goto('/2027-jungsi-consulting/survey');
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: '저장하고 다음' }).click();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '최종 제출', exact: true }).click();
  await expect(page).toHaveURL(/\/materials$/);
  fixture.survey = await page.evaluate(() => window.__design.survey);
  expect(fixture.survey.submission.snapshot.studentStatus.graduationYear).toBeNull();
  expect(fixture.survey.submission.snapshot.studentStatus.qualificationExamYear).toBeUndefined();
  await page.goto('/2027-jungsi-consulting/survey');
  const answers = page.locator('.consulting-survey-answer-list');
  await expect(answers).toContainText('검정고시 합격 연도 (선택)');
  await expect(answers).toContainText('입력하지 않음');
  await expect(answers).not.toContainText('졸업 연도');
});

test('검정고시에 해당하지 않는 과거 보완 요청은 확인 후 재제출할 수 있다', async ({ page }) => {
  const fixture = await prepare(page);
  pendingSupplement(fixture, [{ field: 'studentStatus.graduationYear', label: '졸업 연도', note: '이전 요청입니다.' }]);
  for (const row of [fixture.survey.draft, fixture.survey.submission]) row.snapshot.studentStatus.applicantType = 'qualification_exam';
  await page.goto('/2027-jungsi-consulting/survey');
  await expect(page.getByText('현재 지원자 구분에 해당 없음', { exact: true })).toBeVisible();
  await expect(page.getByRole('spinbutton')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '보완 답변 재제출' })).toBeEnabled();
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: '보완 답변 재제출' }).click();
  await expect(page.getByRole('heading', { name: '보완 답변이 재접수됐어요' })).toBeVisible();
});

test('메인 정시 링크는 서비스 안내로 연결하고 Basic 진입을 유지한다', async ({ browser, baseURL }, testInfo) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${baseURL}/`);
      const entry = page.locator('.hero-main-content').getByRole('link', { name: '2027 정시컨설팅 비용·상담 안내 →', exact: true });
      await expect(entry).toHaveAttribute('href', '/2027-jungsi-consulting#consulting');
      await expect(entry).toBeInViewport();
      await expect(page.locator('.hero-main-content .basic-preview-entry')).toHaveAttribute('href', '/basic-preview');
      expect(await page.locator('.hero-main').evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
      await page.screenshot({ path: testInfo.outputPath(`main-service-entry-${width}.png`) });
      await entry.click();
      await expect(page).toHaveURL(`${baseURL}/2027-jungsi-consulting#consulting`);
      await expect(page.locator('#landingTitle')).toContainText('정시컨설팅,');
      for (const policy of ['/terms', '/refund', '/privacy']) {
        const link = page.locator('.footer').locator(`a[href="${policy}"]`);
        await expect(link).toBeVisible(); expect((await page.request.get(policy)).status()).toBe(200);
      }
    }
  } finally { await context.close(); }
});

test('계산기·컨설팅 해시·새로고침·키보드 전환은 운영과 같은 단일 패널을 연다', async ({ page }) => {
  await prepare(page, { loggedIn: false });
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/2027-jungsi-consulting');
    await expect(page).toHaveURL(/\/2027-jungsi-consulting#calculator$/);
    await expect(page.getByRole('tab', { name: '합격 계산기', exact: true })).toHaveAttribute('aria-selected', 'true');
    for (const [fragment, panel, label] of [['calculator', '#calculator', '합격 계산기'], ['consulting', '#consultingPanel', '정시 컨설팅']]) {
      await page.goto(`/2027-jungsi-consulting#${fragment}`);
      await expect(page.getByRole('tab', { name: label, exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator(panel + ' .hero-title')).toBeInViewport();
      await expect(page.getByRole('tabpanel')).toHaveCount(1);
      await expect(page.getByRole('link', { name: '이용자 로그인 ↗', exact: true })).toHaveAttribute('href', '/2027-jungsi-consulting/login');
      await page.reload(); await expect(page.locator(panel + ' .hero-title')).toBeInViewport(); await fits(page);
    }
    await page.getByRole('tab', { name: '정시 컨설팅', exact: true }).focus();
    await page.keyboard.press('ArrowRight'); await expect(page.getByRole('tab', { name: '합격 계산기', exact: true })).toBeFocused();
    await expect(page.getByRole('tab', { name: '합격 계산기', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home'); await expect(page.getByRole('tab', { name: '정시 컨설팅', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.goto('/2027-jungsi-consulting#calculator-benefits');
    await expect(page.getByRole('tab', { name: '합격 계산기', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#calculator-benefits')).toBeInViewport();
  }
});

test('계산기 시연 화면은 전체 보기·확대·닫기를 키보드로 조작하고 포커스를 돌려준다', async ({ page }, testInfo) => {
  await prepare(page, { loggedIn: false });
  await page.setViewportSize({ width: 320, height: 900 }); await page.goto('/2027-jungsi-consulting#calculator');
  const opener = page.getByRole('button', { name: '합격 계산기 시연 화면 전체 보기' });
  await opener.click(); const dialog = page.getByRole('dialog', { name: '합격 계산기 시연 화면' });
  await expect(dialog).toBeVisible(); const zoom = dialog.locator('.demo-zoom');
  await expect(zoom).toHaveText('원본 크기로 확대 +');
  await zoom.click(); await expect(zoom).toHaveAttribute('aria-pressed', 'true');
  await expect(zoom).toHaveText('화면에 맞추기 −');
  await expect(dialog.getByRole('region', { name: '합격 계산기 결과 예시' })).toBeVisible();
  await expect(dialog).toContainText('857.00점');
  await expect(dialog).toContainText('약 70%');
  await expect(dialog.getByLabel('지원 단계: 적정', { exact: true })).toBeVisible();
  await expect(dialog.locator('.demo-dialog-preview')).toHaveCSS('min-width', '941px');
  await page.screenshot({ path: testInfo.outputPath('calculator-demo-dialog-320.png') });
  await page.keyboard.press('Escape'); await expect(dialog).toBeHidden(); await expect(opener).toBeFocused();
  await opener.click(); await expect(zoom).toHaveAttribute('aria-pressed', 'false');
  await dialog.getByRole('button', { name: '시연 화면 닫기' }).click(); await expect(opener).toBeFocused();
});

test('구글폼이 닫혔거나 URL이 잘못돼도 사이트 진입은 유지하며 외부 주소를 열지 않는다', async ({ page }) => {
  const state = await prepare(page);
  for (const patch of [{ enrollmentStatus: 'unavailable' }, { enrollmentStatus: 'open', applicationUrl: 'javascript:alert(1)' }]) {
    Object.assign(state.campaign, patch); await page.goto('/2027-jungsi-consulting');
    await expect(page.locator('#consultingApply')).toHaveAttribute('href', '#application');
    await expect(page.locator('#jungsiGoogleForm')).toBeHidden();
  }
});

test('조회 실패 시 사이트 신청 진입에서 안내·입금 전 차단과 재시도를 제공한다', async ({ page }) => {
  await prepare(page, { loggedIn: false });
  await page.route('https://api.example.invalid/public', route => route.fulfill({ status: 503, json: { success: false } }));
  const response = page.waitForResponse('https://api.example.invalid/public'); await page.goto('/2027-jungsi-consulting');
  expect((await response).status()).toBe(503); await expect(page.locator('#consultingApply')).toHaveAttribute('href', '#application');
  await expect(page.locator('#consultingPrice')).toContainText('30만원'); await expect(page.locator('#offer')).toContainText('얼리버드 종료');
  await page.getByRole('tab', { name: '합격 계산기', exact: true }).click();
  await expect(page.locator('#calculatorApply')).toHaveAttribute('href', '#application');
  await page.locator('#calculatorApply').click();
  await expect(page.locator('#jungsiEnrollmentFields input').first()).toBeDisabled();
  await expect(page.locator('#jungsiEnrollmentRetry')).toBeVisible();
  await expect(page.locator('#jungsiEnrollmentReceipt')).toBeHidden();
});

for (const width of [320, 768, 1440]) test(`홈 14개 상태는 ${width}px에서 현재 행동과 문서 스크롤을 제공한다`, async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  for (const state of states) {
    await page.setViewportSize({ width, height: 900 });
    fixture.home = homeFor(state);
    await page.goto('/2027-jungsi-consulting/home');
    await expect(page.locator('#nextTitle')).toBeVisible();
    await fits(page);
    await expect(page.getByRole('heading', { name: '전체 진행 단계' })).toHaveCount(0);
    const next = page.getByRole('button', { name: state[3], exact: true });
    await expect(page.locator('.consulting-v2-next .consulting-v2-primary')).toHaveCount(1);
    expect(await next.evaluate(node => node.getBoundingClientRect().bottom)).toBeLessThan(900);
    if (state[0] === 'SERVICE_COMPLETED') {
      await expect(page.getByRole('button', { name: '통화 완료 확인' })).toBeVisible();
    } else {
      await expect(page.locator('#nextTitle')).not.toContainText('모든 컨설팅 과정이 완료');
    }
    if (state[0] === 'SURVEY_DRAFT') {
      await expect.poll(() => page.locator('.consulting-v2-next-art img').evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
      await page.screenshot({ path: testInfo.outputPath(`consulting-home-${width}.png`), fullPage: true });
    }
    if (width === 320) await page.setViewportSize({ width, height: 420 });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator('.consulting-v2-home-footer')).toBeInViewport();
    if (width === 320) {
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await next.click();
      await expect(page).toHaveURL(new RegExp(`/2027-jungsi-consulting/${state[4]}$`));
    }
  }
});

test('보류·빈 상태·일시 오류·미제공 다음 행동은 완료로 오인하지 않는다', async ({ page }) => {
  const fixture = await prepare(page);
  await page.setViewportSize({ width: 320, height: 900 });
  fixture.home = { ...homeFor(states[1]), serviceHold: true, nextAction: null };
  await page.goto('/2027-jungsi-consulting/home');
  await expect(page.locator('#nextTitle')).toHaveText('서비스가 일시 보류되었습니다.');
  await expect(page.locator('.consulting-v2-next button')).toHaveCount(0);
  fixture.home = { ...homeFor(states[1]), nextAction: null };
  await page.reload();
  await expect(page.locator('#nextTitle')).toHaveText('진행 상황을 확인해주세요.');
  fixture.home = { available: false }; await page.reload();
  await expect(page.getByRole('heading', { name: '등록된 컨설팅이 없습니다' })).toBeVisible();
  await expect(page.getByRole('link', { name: '다른 계정으로 로그인' })).toHaveAttribute('href', '/login?returnUrl=%2F2027-jungsi-consulting%2Fhome');
  fixture.error = true; await page.reload();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.evaluate(() => { window.__design.error = false; window.__design.home = { available: false }; });
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByRole('heading', { name: '등록된 컨설팅이 없습니다' })).toBeVisible();
  await fits(page);
});

test('긴 조회가 진행 중이어도 중립 상태와 브랜드를 유지한다', async ({ page }) => {
  const fixture = await prepare(page); fixture.defer = true;
  await page.goto('/2027-jungsi-consulting/home');
  await expect(page.getByRole('status')).toHaveText('잠시만 기다려주세요.');
  await expect(page.locator('.consulting-v2-brand')).toBeVisible();
  await expect.poll(() => page.evaluate(() => typeof window.__releaseHome)).toBe('function');
  await page.evaluate(() => window.__releaseHome());
  await expect(page.locator('#nextTitle')).toBeVisible();
});

test('신청자 로그인 진입도 작은 화면과 확대된 레이아웃에서 두 버튼이 모두 접근 가능하다', async ({ page }) => {
  await prepare(page, { loggedIn: false });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/2027-jungsi-consulting/login');
    await expect(page.getByRole('heading', { name: '계정으로 시작하기' })).toBeVisible();
    await fits(page);
    for (const name of ['로그인', '회원가입']) {
      const link = page.getByRole('link', { name, exact: true });
      expect(await link.evaluate(node => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
      await link.scrollIntoViewIfNeeded(); await expect(link).toBeInViewport();
    }
  }
  await page.evaluate(() => { document.body.style.zoom = '2'; });
  await fits(page);
  await page.getByRole('link', { name: '회원가입', exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('link', { name: '회원가입', exact: true })).toBeInViewport();
});

test('쿠키 로그인 상태에서 서비스 안내와 나의 컨설팅을 오가며 다시 로그인하지 않는다', async ({ page, baseURL }) => {
  const fixture = await prepare(page);
  await page.unroute('**/js/shared/api.js*');
  await page.unroute('**/js/config.js*');
  await page.route('**/js/config.js*', route => route.fulfill({ contentType: 'application/javascript', body: `
    window.IS_LOCAL=false;
    window.CONFIG={api:{consulting:'/__consulting',consultingPublic:'https://api.example.invalid/public',auth:'/__auth'}};
  ` }));
  await page.addInitScript(() => {
    const fetchFromPage = window.fetch.bind(window);
    window.__consultingCredentials = [];
    window.fetch = (url, options) => {
      if (url === '/__consulting') window.__consultingCredentials.push(options?.credentials);
      return fetchFromPage(url, options);
    };
  });
  await page.route('**/__auth', route => route.fulfill({ json: { success: true } }));
  let protectedCalls = 0;
  await page.route('**/__consulting', async route => {
    const request = route.request();
    const headers = await request.allHeaders();
    expect(headers.authorization).toBeUndefined();
    protectedCalls++;
    const data = {
      student_get_v2_consulting_home: fixture.home,
      student_get_v2_survey_schema: { caseId: fixture.survey.caseId },
      student_get_v2_survey_draft: fixture.survey
    }[request.postDataJSON().type];
    return route.fulfill({ json: { success: Boolean(data), data } });
  });
  await page.goto('/2027-jungsi-consulting');
  const publicLogin = page.getByRole('link', { name: '이용자 로그인 ↗', exact: true });
  await expect(publicLogin).toHaveAttribute('href', '/2027-jungsi-consulting/login');
  await publicLogin.click();
  await expect(page.getByRole('heading', { name: '계정으로 시작하기' })).toBeVisible();

  await page.evaluate(() => {
    localStorage.setItem('userId', 'student-synthetic');
    localStorage.setItem('userRole', 'student');
  });
  await page.context().addCookies([{ name: 'fixture-session', value: 'active', url: baseURL, httpOnly: true }]);
  expect(await page.context().cookies(baseURL)).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'fixture-session', httpOnly: true })]));
  await page.goto('/2027-jungsi-consulting/login');
  await expect(page).toHaveURL(/\/2027-jungsi-consulting\/home$/);
  await expect(page.getByRole('heading', { name: '나의 정시 컨설팅' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: '이어서 작성하기' })).toBeVisible();
  await page.getByRole('link', { name: '서비스 안내', exact: true }).click();
  const returnLink = page.getByRole('link', { name: '나의 컨설팅 ↗', exact: true });
  await expect(returnLink).toHaveAttribute('href', '/2027-jungsi-consulting/home');
  await returnLink.click();
  await page.getByRole('button', { name: '이어서 작성하기' }).click();
  await expect(page.getByRole('heading', { name: '학생 상태', exact: true })).toBeVisible();
  expect(protectedCalls).toBeGreaterThanOrEqual(5);
  expect(await page.evaluate(() => window.__consultingCredentials)).toEqual(['include', 'include', 'include']);
  await page.goto('/2027-jungsi-consulting/home');
  await page.evaluate(() => window.clearClientSession());
  await page.goto('/2027-jungsi-consulting');
  await expect(publicLogin).toHaveAttribute('href', '/2027-jungsi-consulting/login');
});

test('기초조사 7개 입력 단계와 자료·일정·서면상담은 320px에서도 하단까지 조작한다', async ({ page }, testInfo) => {
  await prepare(page); await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/survey');
  await expect.poll(() => page.locator('.consulting-survey-mascot').evaluate(node => node.naturalWidth)).toBeGreaterThan(0);
  await page.screenshot({ path: testInfo.outputPath('consulting-survey-320.png'), fullPage: true });
  for (let i = 0; i < 7; i++) {
    await expect(page.locator('.consulting-survey-card h1')).toBeVisible();
    await fits(page);
    const next = page.getByRole('button', { name: i === 6 ? '최종 제출' : '저장하고 다음' });
    await next.scrollIntoViewIfNeeded(); await expect(next).toBeInViewport();
    if (i < 6) await next.click();
  }
  await page.goto('/2027-jungsi-consulting/materials');
  await expect(page.getByRole('button', { name: '← 나의 컨설팅', exact: true })).toBeVisible(); await fits(page);
  await page.goto('/2027-jungsi-consulting/schedule');
  await expect(page.getByRole('button', { name: '가능 시간 저장' })).toBeVisible(); await fits(page);
  await page.goto('/2027-jungsi-consulting/written-session');
  await expect(page.locator('.consulting-written-chat footer textarea')).toBeVisible(); await fits(page);
});

test('제출 대기에서 보완 항목으로 이동해 첨부를 유지하고, 확인 후 가능한 시간을 제출한다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  fixture.home = homeFor(states.find(row => row[0] === 'MATERIAL_REVIEW'));
  await page.setViewportSize({ width: 320, height: 900 });
  const snapshot = createEmptySurvey();
  Object.assign(snapshot.studentStatus, { applicantType: 'graduate', graduationYear: 2026, residenceRegion: '서울' });
  snapshot.conditions.commuteLimit = '60';
  snapshot.preferences.additionalPreference = '통학할 수 있는 서울 대학';
  snapshot.strategy.riskTolerance = 'balanced';
  snapshot.qualitative.consultationQuestions = ['나군 선택이 궁금합니다.'];
  snapshot.consent = { accurateInformation: true, analysisUse: true };
  const fileId = 'FILE_123e4567-e89b-42d3-a456-426614174005';
  fixture.survey = { ...fixture.survey, workflowState: 'MATERIAL_REVIEW', draft: { snapshot, draftRevision: 2 },
    files: [{ fileId, displayName: '제출한 성적표.pdf', status: 'linked' }],
    submission: { snapshot, fileIds: [fileId], revision: 0, submittedAt: '2026-11-10T03:00:00.000Z' } };
  await page.goto('/2027-jungsi-consulting/materials');
  await expect(page.getByRole('heading', { name: '기초조사서가 접수됐어요' })).toBeVisible();
  await expect(page.getByText('제출 시각')).toBeVisible();
  await expect(page.getByRole('button', { name: '내 답변 보기·수정' })).toBeVisible();
  await expect(page.getByRole('button', { name: '서면상담 가능 시간 선택' })).toHaveCount(0);
  const beforeHome = await page.evaluate(() => ({ reads: window.__design.calls.filter(type => type === 'student_get_v2_survey_draft').length, homes: window.__design.calls.filter(type => type === 'student_get_v2_consulting_home').length }));
  await page.getByRole('button', { name: '나의 컨설팅', exact: true }).click();
  await expect(page).toHaveURL(/\/2027-jungsi-consulting\/home$/);
  await expect(page.getByRole('heading', { name: '나의 정시 컨설팅', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__design.calls.filter(type => type === 'student_get_v2_consulting_home').length)).toBe(beforeHome.homes + 1);
  expect(await page.evaluate(() => window.__design.calls.filter(type => type === 'student_get_v2_survey_draft').length)).toBe(beforeHome.reads);
  expect(await page.evaluate(() => window.__design.submissions)).toHaveLength(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/materials$/);
  await expect(page.getByRole('heading', { name: '기초조사서가 접수됐어요' })).toBeVisible();

  await page.evaluate(home => {
    const fixture = window.__design;
    fixture.home = home;
    fixture.survey.workflowState = 'SUPPLEMENT_REQUIRED';
    fixture.survey.supplement = { fields: [
      { field: 'qualitative.consultationQuestions', label: '상담에서 답을 받고 싶은 질문', note: '나군에서 비교할 대학을 적어주세요.' },
      { field: 'studentStatus.residenceRegion', label: '거주 지역', note: '<img src=x> 구 단위로 알려주세요.' }
    ] };
    fixture.failSupplementOnce = true;
  }, homeFor(states.find(row => row[0] === 'SUPPLEMENT_REQUIRED')));
  await page.getByRole('button', { name: '나의 컨설팅', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.getByRole('button', { name: '보완 요청 확인', exact: true }).click();
  await expect(page).toHaveURL(/\/materials$/);
  const notes = page.getByRole('region', { name: '보완 요청 내용' });
  await expect(notes).toContainText('<img src=x> 구 단위로 알려주세요.');
  await expect(notes.locator('img')).toHaveCount(0);
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('consulting-supplement-320.png'), fullPage: true });
  await page.getByRole('button', { name: '상담에서 답을 받고 싶은 질문 수정하기' }).click();
  const question = page.getByRole('textbox', { name: '상담에서 답을 받고 싶은 질문' });
  await expect(question).toBeFocused();
  await expect(page.getByRole('heading', { name: '요청받은 답변만 보완해 주세요' })).toBeVisible();
  await question.fill('나군에서 가상대와 예시대의 통학과 계열을 비교하고 싶어요.');
  expect(await page.evaluate(() => window.__design.saves)).toHaveLength(0);
  const submit = page.getByRole('button', { name: '보완 답변 재제출' });
  page.once('dialog', dialog => dialog.accept());
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('서버 응답을 확인하지 못했어요.');
  page.once('dialog', dialog => dialog.accept());
  await submit.click();
  await expect(page.getByRole('heading', { name: '보완 답변이 재접수됐어요' })).toBeVisible();
  const attempts = await page.evaluate(() => window.__design.submissions);
  expect(attempts).toHaveLength(2);
  expect(attempts[0].fileIds).toEqual([fileId]);
  expect(attempts[1]).toEqual(attempts[0]);
  await expect(page.getByRole('region', { name: '보완 요청 내용' })).toHaveCount(0);

  await page.evaluate(home => { window.__design.survey.workflowState = 'AVAILABILITY_REQUIRED'; window.__design.home = home; }, homeFor(states.find(row => row[0] === 'AVAILABILITY_REQUIRED')));
  await page.getByRole('button', { name: '나의 컨설팅', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('button', { name: '가능 시간 선택하기', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/materials$/);
  await page.getByRole('button', { name: '서면상담 가능 시간 선택' }).click();
  await expect(page).toHaveURL(/\/schedule$/);
  const dates = page.getByRole('group', { name: '상담 날짜', exact: true }).locator('button:enabled');
  await expect(dates).toHaveCount(3);
  for (const date of await dates.all()) {
    await date.click();
    for (const slot of await page.locator('.consulting-schedule-time-grid button').all()) await slot.click();
  }
  await page.getByRole('button', { name: '가능 시간 저장' }).click();
  await expect(page.getByText('서면상담 일정 · 가능 시간 제출 완료')).toBeVisible();
  await expect(page.getByRole('heading', { name: '가능 시간을 전달했어요' })).toBeVisible();
  await expect(page.getByText('3일 · 6개 시간', { exact: true })).toBeVisible();
  await fits(page);
});

test('입력 중 저장 요청 없이 저장 버튼 실패와 재시도 뒤 답변을 복원한다', async ({ page }) => {
  await page.clock.install();
  const fixture = await prepare(page);
  await page.goto('/2027-jungsi-consulting/survey');
  await page.evaluate(() => { window.__design.saveMode = 'error'; });
  await page.getByLabel('학교명', { exact: true }).fill('가상고');
  await page.clock.runFor(6500);
  expect(await page.evaluate(() => window.__design.saves.length)).toBe(0);
  await page.getByRole('button', { name: '저장하고 다음' }).click();
  await expect(page.locator('.consulting-survey-save-state')).toHaveText('저장 실패');
  await page.clock.runFor(6500);
  expect(await page.evaluate(() => window.__design.saves.length)).toBe(1);
  await expect(page.getByLabel('학교명', { exact: true })).toHaveValue('가상고');
  await page.evaluate(() => { window.__design.saveMode = 'success'; });
  await page.getByRole('button', { name: '다시 저장', exact: true }).click();
  await expect(page.locator('.consulting-survey-save-state')).toHaveText('저장됨');
  const saves = await page.evaluate(() => window.__design.saves);
  expect(saves).toHaveLength(2);
  expect(saves[1].snapshot.qualitative.consultationQuestions).toEqual([]);
  await page.getByRole('button', { name: '저장하고 다음' }).click();
  await expect(page.getByRole('heading', { name: '성적', exact: true })).toBeVisible();
  fixture.survey = await page.evaluate(() => window.__design.survey);
  await page.reload();
  await expect(page.getByLabel('학교명', { exact: true })).toHaveValue('가상고');
});

test('저장하고 다음은 최신 입력 한 건을 저장하고 완료될 때만 이동한다', async ({ page }) => {
  await page.clock.install();
  await prepare(page);
  await page.goto('/2027-jungsi-consulting/survey');
  await page.evaluate(() => { window.__design.saveMode = 'defer'; });
  const school = page.getByLabel('학교명', { exact: true });
  await school.fill('첫 입력');
  await page.clock.runFor(2100);
  expect(await page.evaluate(() => window.__design.saves.length)).toBe(0);
  await school.fill('최신 입력');
  await page.getByRole('button', { name: '저장하고 다음' }).click();
  await expect(page.locator('.consulting-survey-save-state')).toHaveText('저장 중…');
  await expect(school).toBeDisabled();
  await expect(page.getByRole('heading', { name: '학생 상태', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__design.saves.length)).toBe(1);
  await page.evaluate(() => { window.__design.saveMode = 'success'; window.__design.releaseSave(); });
  await expect(page.getByRole('heading', { name: '성적', exact: true })).toBeVisible();
  const saves = await page.evaluate(() => window.__design.saves);
  expect(saves.map(save => [save.expectedDraftRevision, save.snapshot.studentStatus.schoolName])).toEqual([[0, '최신 입력']]);
});

test('제출한 답변을 열어 수정하고 충돌 시 최신본과 비교해 다시 저장한다', async ({ page }) => {
  await page.clock.install();
  const fixture = await prepare(page);
  const snapshot = createEmptySurvey();
  snapshot.studentStatus = { ...snapshot.studentStatus, applicantType: 'high_school_senior', schoolName: '제출한 학교', residenceRegion: '서울' };
  Object.assign(snapshot.scores.records[0], { selection: '화법과작문', commonRawScore: 76, electiveRawScore: 20, rawScore: 96 });
  fixture.home = homeFor(states.at(-1));
  const fileId = 'FILE_123e4567-e89b-42d3-a456-426614174001';
  fixture.survey = { ...fixture.survey, workflowState: 'SERVICE_COMPLETED', submission: { snapshot, fileIds: [fileId], revision: 0 },
    files: [{ fileId, displayName: '검사된 성적표.pdf', status: 'linked' }] };
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/home');
  await page.getByRole('link', { name: /내 답변 보기/ }).click();
  await expect(page.getByText('제출한 학교', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: '조사서 항목' }).selectOption({ label: '최종 확인' });
  await expect(page.getByText('검사된 성적표.pdf')).toBeVisible();
  await expect(page.getByRole('button', { name: '파일 추가' })).toHaveCount(0);
  await page.getByRole('combobox', { name: '조사서 항목' }).selectOption({ label: '학생 상태' });
  await page.getByRole('button', { name: '이 항목 수정' }).click();
  await page.getByLabel('학교명', { exact: true }).fill('내 수정 학교');
  await page.clock.runFor(5000);
  expect(await page.evaluate(() => window.__design.revisionSaves.length)).toBe(0);
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: '← 나의 컨설팅' }).click();
  await expect(page).toHaveURL(/\/survey$/);
  await page.evaluate(() => {
    const submission = window.__design.survey.submission;
    submission.revision = 1;
    submission.snapshot.studentStatus.residenceRegion = '부산';
  });
  await page.getByRole('button', { name: '저장하고 다음' }).click();
  await expect(page.getByRole('alert')).toContainText('다른 화면에서 먼저 저장했습니다.');
  await expect(page.getByLabel('학교명', { exact: true })).toHaveValue('내 수정 학교');
  await page.getByRole('button', { name: '최신 답변과 비교' }).click();
  const comparison = page.getByRole('region', { name: '저장 충돌 비교' });
  await expect(comparison).toContainText('부산');
  await expect(comparison).toContainText('내 수정 학교');
  await fits(page);
  await page.getByRole('button', { name: '내 변경 이어서 편집' }).click();
  await expect(page.getByLabel('거주 지역', { exact: true })).toHaveValue('부산');
  await page.getByRole('button', { name: '저장하고 다음' }).click();
  await expect(page.getByRole('heading', { name: '성적', exact: true })).toBeVisible();
  await page.clock.runFor(2000);
  const { revisionSaves, survey, submissions, conversions } = await page.evaluate(() => window.__design);
  expect(revisionSaves.map(input => input.expectedSurveyRevision)).toEqual([0, 1]);
  expect(Object.keys(revisionSaves[1].changes)).toEqual(['studentStatus']);
  expect(survey.submission.snapshot.studentStatus).toMatchObject({ residenceRegion: '부산', schoolName: '내 수정 학교' });
  expect(survey.submission.fileIds).toEqual([fileId]);
  expect(survey.workflowState).toBe('SERVICE_COMPLETED');
  expect(submissions).toHaveLength(0);
  expect(conversions).toHaveLength(0);
  fixture.survey = survey;
  await page.reload();
  await expect(page.getByText('내 수정 학교', { exact: true })).toBeVisible();
});

test('구형 상담 답변은 숨기고 새 비교 기준과 다른 탭의 상담 주제를 유지한다', async ({ page }) => {
  const fixture = await prepare(page);
  const snapshot = createEmptySurvey();
  snapshot.formVersion = 3;
  snapshot.qualitative = { strengths: '기존 강점 메모', concerns: '구형 고민', guardianOpinion: '구형 보호자 의견', specialCircumstances: '현재 상황 메모', consultationQuestions: ['안정 지원을 어디에 둘까요?'] };
  fixture.survey = { ...fixture.survey, workflowState: 'MATERIAL_REVIEW', submission: { snapshot, fileIds: [], revision: 0 } };
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/survey');
  const sections = page.getByRole('combobox', { name: '조사서 항목' });
  await sections.selectOption({ label: '지원 조건' });
  await expect(page.locator('.consulting-survey-answer-list').getByText('재수 가능성', { exact: true })).toBeVisible();
  await expect(page.locator('.consulting-survey-answer-list').getByText('아니요', { exact: true })).toHaveCount(2);
  await sections.selectOption({ label: '상담 질문' });
  await expect(page.locator('.consulting-survey-answer-list')).toContainText('현재 상황 메모');
  for (const answer of ['기존 강점 메모', '구형 고민', '구형 보호자 의견']) await expect(page.getByText(answer, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '이 항목 수정' }).click();
  await expect(page.getByText('이전에 작성한 답변', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '강점', exact: true })).toHaveCount(0);
  const question = page.getByRole('textbox', { name: '상담에서 답을 받고 싶은 질문', exact: true });
  await expect(question).toHaveValue('안정 지원을 어디에 둘까요?');
  await page.getByRole('textbox', { name: /비교 중인 선택지와 기준/ }).fill('가상대와 예시대의 통학 거리 비교');
  await page.evaluate(() => {
    const submission = window.__design.survey.submission;
    submission.revision = 1;
    submission.snapshot.qualitative.consultationTopics = ['group_plan'];
  });
  const next = page.getByRole('button', { name: '저장하고 다음' });
  await next.click();
  await page.getByRole('button', { name: '최신 답변과 비교' }).click();
  await expect(page.getByRole('region', { name: '저장 충돌 비교' })).toContainText('가·나·다군 조합');
  await page.getByRole('button', { name: '내 변경 이어서 편집' }).click();
  await expect(page.getByRole('checkbox', { name: '가·나·다군 조합' })).toBeChecked();
  await next.click();
  await expect(page.getByRole('heading', { name: '최종 확인', exact: true })).toBeVisible();
  const saved = await page.evaluate(() => window.__design.revisionSaves.at(-1));
  expect(saved).toEqual({ expectedSurveyRevision: 1, changes: { qualitative: {
    specialCircumstances: '현재 상황 메모', consultationQuestions: ['안정 지원을 어디에 둘까요?'],
    consultationTopics: ['group_plan'], decisionOptions: '가상대와 예시대의 통학 거리 비교'
  } } });
  await page.getByRole('button', { name: '변경 저장', exact: true }).click();
  await sections.selectOption({ label: '상담 질문' });
  await expect(page.locator('.consulting-survey-answer-list')).toContainText('가상대와 예시대의 통학 거리 비교');
  await fits(page);
});

test('이전 원점수 초안의 등급을 유지하고 성적표 입력만 제공한다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  const snapshot = createEmptySurvey();
  snapshot.formVersion = 2;
  snapshot.scores.records[0].rawScore = 91;
  snapshot.scores.records[3].subject = '';
  snapshot.scores.records[2].rawScore = 89;
  snapshot.scores.records[5].rawScore = 0;
  fixture.survey.draft = { snapshot, draftRevision: 1 };
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/survey');
  const next = page.getByRole('button', { name: '저장하고 다음' });
  await next.click();
  await expect(page.locator('.consulting-score-exam')).toContainText('2027학년도 수능');
  await expect(page.getByRole('combobox', { name: '시험 종류', exact: true })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: '응시 연도', exact: true })).toHaveCount(0);
  const korean = page.getByRole('group', { name: '국어', exact: true });
  const math = page.getByRole('group', { name: '수학', exact: true });
  for (const group of [korean, math]) await expect(group.getByRole('spinbutton', { name: '표준점수' })).toHaveAttribute('max', '200');
  await expect(page.getByRole('spinbutton', { name: /원점수/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /가채점/ })).toHaveCount(0);
  await expect(page.getByRole('spinbutton', { name: '표준점수' })).toHaveCount(4);
  await expect(page.locator('.consulting-score-results input[readonly]')).toHaveCount(8);
  await expect(korean.getByRole('spinbutton', { name: '표준점수' })).toHaveValue('');
  await expect(page.getByRole('spinbutton', { name: /백분위|등급/ })).toHaveCount(0);
  for (const [area, grade] of [['영어', '2'], ['한국사', '9']]) {
    const group = page.getByRole('group', { name: area, exact: true });
    await expect(group.getByRole('combobox', { name: '등급' })).toHaveValue(grade);
    await expect(group.getByRole('spinbutton', { name: '원점수' })).toHaveCount(0);
  }
  const foreign = page.getByRole('group', { name: '제2외국어·한문', exact: true });
  await expect(foreign.getByRole('combobox', { name: '등급' })).toHaveCount(0);
  await foreign.getByRole('combobox', { name: '응시 과목 (선택)' }).selectOption('한문Ⅰ');
  await foreign.getByRole('combobox', { name: '등급' }).selectOption('4');
  await korean.getByRole('combobox', { name: '선택과목', exact: true }).selectOption('화법과작문');
  await korean.getByRole('spinbutton', { name: '표준점수', exact: true }).fill('139');
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('100');
  await expect(korean.getByRole('textbox', { name: '등급', exact: true })).toHaveValue('1');
  await expect(korean.getByRole('status')).toHaveText('2027학년도 수능 기준');
  await expect(korean.getByRole('checkbox')).toHaveCount(0);
  await page.evaluate(() => { window.__design.scoreboardUnavailable = true; });
  await math.getByRole('combobox', { name: '선택과목', exact: true }).selectOption('미적분');
  await math.getByRole('spinbutton', { name: '표준점수' }).fill('117');
  await expect(page.getByText(/입력한 표준점수는 유지됩니다/)).toBeVisible();
  await expect(math.getByRole('textbox', { name: '등급' })).toHaveValue('—');
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('consulting-scores-320.png'), fullPage: true });
  await next.click();
  await expect(page.getByRole('heading', { name: '지원 조건', exact: true })).toBeVisible();
  const persisted = await page.evaluate(() => window.__design.survey.draft.snapshot);
  expect(persisted.formVersion).toBe(4);
  expect(persisted.scores).toMatchObject({ examYear: 2026, examType: 'csat' });
  expect(persisted.scores.records[0]).toMatchObject({ rawScore: null, standardScore: 139, percentile: 100, grade: 1, conversionExamType: 'csat' });
  expect(persisted.scores.records[1]).toMatchObject({ standardScore: 117, percentile: null });
  expect(persisted.scores.records[3].subject).toBe('탐구 1');
  expect(persisted.scores.records[2]).toMatchObject({ area: 'english', grade: 2 });
  expect(persisted.scores.records[2]).not.toHaveProperty('rawScore');
  expect(persisted.scores.records[6]).toMatchObject({ area: 'foreign_language', subject: '한문Ⅰ', grade: 4 });
  await page.getByRole('button', { name: '이전', exact: true }).click();
  await expect(math.getByRole('spinbutton', { name: '표준점수' })).toHaveValue('117');
  await foreign.getByRole('combobox', { name: '응시 과목 (선택)' }).selectOption('');
  await next.click();
  await expect(page.getByRole('heading', { name: '지원 조건', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__design.survey.draft.snapshot.scores.records.some(row => row.area === 'foreign_language'))).toBe(false);
  const conversions = await page.evaluate(() => window.__design.conversions);
  expect(conversions.every(({ examYear, examType }) => examYear === 2026 && examType === 'csat')).toBe(true);
});

test('성적표 표준점수로 백분위와 등급을 조회하고 기준 연도를 저장한다', async ({ page }) => {
  await prepare(page);
  await page.goto('/2027-jungsi-consulting/survey');
  const next = page.getByRole('button', { name: '저장하고 다음' });
  await next.click();
  await expect(page.getByText('실제 수능 성적표를 보고 그대로 입력해 주세요.', { exact: false })).toBeVisible();
  const korean = page.getByRole('group', { name: '국어', exact: true });
  await korean.getByRole('combobox', { name: '선택과목', exact: true }).selectOption('언어와매체');
  const standard = korean.getByRole('spinbutton', { name: '표준점수', exact: true });
  await standard.fill('138');
  await expect(korean.getByRole('status')).toContainText('성적표의 과목과 표준점수를 확인');
  await standard.fill('139');
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('100');
  await expect(korean.getByRole('textbox', { name: '등급', exact: true })).toHaveValue('1');
  await next.click();
  await expect(page.getByRole('heading', { name: '지원 조건', exact: true })).toBeVisible();
  const saved = await page.evaluate(() => window.__design.survey.draft.snapshot.scores.records[0]);
  expect(saved).toMatchObject({ standardScore: 139, percentile: 100, grade: 1, conversionAdmissionYear: 2027, conversionExamType: 'csat' });
  expect(saved.convertedFromRaw).toBeUndefined();
});

test('표준점수 조회 시 늦은 응답과 재시도에도 입력을 보존한다', async ({ page }, testInfo) => {
  await prepare(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/survey');
  const next = page.getByRole('button', { name: '저장하고 다음' });
  await next.click();
  const korean = page.getByRole('group', { name: '국어', exact: true });
  const standard = korean.getByRole('spinbutton', { name: '표준점수', exact: true });
  await expect(korean.getByRole('textbox', { name: '백분위' })).toHaveAttribute('readonly', '');
  await expect(korean.getByRole('spinbutton', { name: /원점수/ })).toHaveCount(0);
  await korean.getByRole('combobox', { name: '선택과목', exact: true }).selectOption('화법과작문');
  await page.evaluate(() => { window.__design.deferScore = true; });
  await standard.fill('81');
  await expect.poll(() => page.evaluate(() => typeof window.__design.releaseScore)).toBe('function');
  await standard.fill('82');
  await page.evaluate(() => { window.__design.releaseScore(); });
  await expect(standard).toHaveValue('82');
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('22');
  await expect(korean.getByRole('textbox', { name: '등급', exact: true })).toHaveValue('7');
  await standard.fill('81');
  await expect(standard).toHaveValue('81');
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('20');
  await expect(korean.getByRole('status')).toHaveText('2027학년도 수능 기준');
  const math = page.getByRole('group', { name: '수학', exact: true });
  await page.evaluate(() => { window.__design.failScoreOnce = true; });
  await math.getByRole('combobox', { name: '선택과목', exact: true }).selectOption('미적분');
  await math.getByRole('spinbutton', { name: '표준점수' }).fill('117');
  await expect(page.getByText('성적표 점수를 확인하지 못했어요. 입력한 표준점수는 유지됩니다.')).toBeVisible();
  await expect(math.getByRole('spinbutton', { name: '표준점수' })).toHaveValue('117');
  await page.getByRole('button', { name: '다시 확인', exact: true }).click();
  await expect(math.getByRole('spinbutton', { name: '표준점수' })).toHaveValue('117');
  await expect(math.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('74');
  await expect(math.getByRole('textbox', { name: '등급', exact: true })).toHaveValue('4');
  expect(await page.evaluate(() => window.__design.conversions.every(call => call.records.every(row => Number.isInteger(row.standardScore) && row.rawScore == null)))).toBe(true);
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('consulting-official-conversion-320.png'), fullPage: true });
  await next.click();
  await expect(page.getByRole('heading', { name: '지원 조건', exact: true })).toBeVisible();
  const saved = await page.evaluate(() => window.__design.survey.draft.snapshot.scores);
  expect(saved).toMatchObject({ examYear: 2026, examType: 'csat' });
  expect(saved.records[0]).toMatchObject({ standardScore: 81, percentile: 20, grade: 7, conversionAdmissionYear: 2027, conversionExamType: 'csat' });
  await page.getByRole('button', { name: '이전', exact: true }).click();
  await expect(standard).toHaveValue('81');
  await expect(korean.getByRole('status')).toHaveText('2027학년도 수능 기준');
  await standard.fill('');
  await expect(standard).toHaveValue('');
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('—');
  await expect(korean.getByRole('status')).not.toContainText('2027학년도 수능 기준');
  await expect(math.getByRole('spinbutton', { name: '표준점수', exact: true })).toHaveValue('117');
});

test('성적표 조회가 추정치를 거부하고 백분위 0도 저장·복원한다', async ({ page }) => {
  const fixture = await prepare(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/survey');
  await page.evaluate(() => { window.__design.estimateScores = true; });
  const next = page.getByRole('button', { name: '저장하고 다음' });
  await next.click();
  const korean = page.getByRole('group', { name: '국어', exact: true });
  await korean.getByRole('combobox', { name: '선택과목', exact: true }).selectOption('화법과작문');
  const standard = korean.getByRole('spinbutton', { name: '표준점수' });
  await standard.fill('45');
  await expect(page.getByText(/입력한 표준점수는 유지됩니다/)).toBeVisible();
  await expect(korean.getByRole('textbox', { name: '백분위' })).toHaveValue('—');
  await page.evaluate(() => { window.__design.estimateScores = false; });
  await page.getByRole('button', { name: '다시 확인' }).click();
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('0');
  await expect(korean.getByRole('textbox', { name: '등급', exact: true })).toHaveValue('9');
  await expect(korean.getByRole('status')).toHaveText('2027학년도 수능 기준');
  await fits(page);
  await next.click();
  await expect(page.getByRole('heading', { name: '지원 조건', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__design.survey.draft.snapshot.scores.records[0])).toMatchObject({
    standardScore: 45, percentile: 0, grade: 9, conversionAdmissionYear: 2027, conversionExamType: 'csat', confirmed: false
  });
  fixture.survey = await page.evaluate(() => window.__design.survey);
  await page.reload();
  await expect(page.getByRole('heading', { name: '학생 상태', exact: true })).toBeVisible();
  await next.click();
  await expect(korean.getByRole('status')).toHaveText('2027학년도 수능 기준');
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('0');
  expect(await page.evaluate(() => window.__design.conversions.length)).toBe(0);
  await standard.fill('64');
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('4');
  await expect(korean.getByRole('status')).toHaveText('2027학년도 수능 기준');
});

test('성적은 직접 입력하고 최종 확인에서 기존 첨부와 새 파일의 상태를 표시한다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  const existing = { fileId: 'FILE_existing_score', displayName: '이전에 첨부한 성적표.jpeg', contentType: 'image/jpeg', size: 100, status: 'ready' };
  fixture.survey.files = [existing];
  let uploads = 0;
  await page.route('**/__score-photo-upload', route => {
    uploads += 1;
    return route.fulfill({ status: 204, body: '' });
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/2027-jungsi-consulting/survey');
  const next = page.getByRole('button', { name: '저장하고 다음' });
  await next.click();
  await expect(page.getByRole('heading', { name: '성적', exact: true })).toBeVisible();
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  const englishGrade = page.getByRole('group', { name: '영어', exact: true }).getByRole('combobox', { name: '등급' });
  await englishGrade.selectOption('6');
  for (let step = 0; step < 5; step += 1) await next.click();
  await expect(page.getByRole('heading', { name: '최종 확인', exact: true })).toBeVisible();
  const panel = page.getByRole('region', { name: '수능 성적표 첨부' });
  await expect(panel.getByText('1개 첨부됨', { exact: true })).toBeVisible();
  await expect(panel.getByText(existing.displayName, { exact: true })).toBeVisible();
  await expect(panel.getByText('보안 검사 통과', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: '파일 추가', exact: true })).toBeVisible();
  page.once('dialog', dialog => dialog.accept());
  await panel.getByRole('button', { name: `${existing.displayName} 삭제`, exact: true }).click();
  await expect(panel.getByText('첨부된 파일이 없어요.', { exact: true })).toBeVisible();

  await page.evaluate(() => { window.__design.confirmUploadFailure = true; });
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    panel.getByRole('button', { name: '파일 선택', exact: true }).click()
  ]);
  await chooser.setFiles({ name: '성적표.jpeg', mimeType: 'image/jpeg', buffer: Buffer.from('synthetic') });
  await expect(page.getByRole('alert')).toHaveText('첨부 확인에 실패했어요. 파일 옆에서 다시 확인할 수 있어요.');
  await expect(panel.getByText('성적표.jpeg', { exact: true })).toBeVisible();
  await expect(panel.getByText('첨부 확인 대기', { exact: true })).toBeVisible();
  await page.evaluate(() => { window.__design.confirmUploadFailure = false; });
  await panel.getByRole('button', { name: '첨부 다시 확인' }).click();
  await expect(panel.getByText('보안 검사 중', { exact: true })).toBeVisible();
  expect(uploads).toBe(1);
  await page.evaluate(() => { window.__design.photo.status = 'ready'; });
  await expect(panel.getByText('보안 검사 통과', { exact: true })).toBeVisible();
  await expect(panel.getByText('1개 첨부됨', { exact: true })).toBeVisible();
  await expect(panel.getByLabel('성적표 파일')).toBeHidden();
  await expect(panel.getByText(/판독|자동 반영/)).toHaveCount(0);
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('consulting-final-attachment-390.png'), fullPage: true });

  const previous = page.getByRole('button', { name: '이전', exact: true });
  for (let step = 0; step < 5; step += 1) await previous.click();
  await expect(englishGrade).toHaveValue('6');
  const historyGrade = page.getByRole('group', { name: '한국사', exact: true }).getByRole('combobox', { name: '등급' });
  await expect(historyGrade).toHaveValue('');
  expect(await page.evaluate(() => window.__design.calls)).not.toContain('consulting_read_score_photo');
});

test('통학·3지망·숫자 순위를 선택하고 파일 검사가 끝난 최신 저장본을 제출한다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  await page.route('**/__score-photo-upload', route => route.fulfill({ status: 204, body: '' }));
  await page.setViewportSize({ width: 320, height: 900 });
  const snapshot = createEmptySurvey();
  snapshot.formVersion = 3;
  snapshot.preferences.rankedChoices = [{ region: '부산', university: '', track: '' }];
  Object.assign(snapshot.studentStatus, { applicantType: 'graduate', residenceRegion: '서울' });
  snapshot.strategy.riskTolerance = 'balanced';
  snapshot.qualitative.strengths = '이전 초안에 저장한 메모';
  snapshot.qualitative.consultationQuestions = ['지원 조합이 궁금합니다.'];
  snapshot.consent.accurateInformation = true;
  const fileId = 'FILE_123e4567-e89b-12d3-a456-426614174001';
  fixture.survey = { ...fixture.survey, workflowState: 'SURVEY_DRAFT', draft: { snapshot, draftRevision: 1 } };
  await page.goto('/2027-jungsi-consulting/survey');
  const next = page.getByRole('button', { name: '저장하고 다음' });
  await expect(next).toBeVisible();
  for (let step = 0; step < 6; step += 1) await next.click();
  const submit = page.getByRole('button', { name: '최종 제출' });
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('최대 편도 통학 시간을 선택해주세요.');
  const commute = page.getByRole('combobox', { name: '최대 편도 통학 시간' });
  await expect(commute.locator('option')).toHaveText(['선택해 주세요', '30분 이내', '1시간 이내', '1시간 30분 이내', '2시간 이내', '2시간 이상도 가능']);
  await expect(page.getByLabel(/등록금/)).toHaveCount(0);
  await page.getByRole('checkbox', { name: '재수 가능성', exact: true }).check();
  await commute.selectOption('over_120');
  await page.evaluate(() => { window.__design.catalogUnavailable = true; });
  await next.click();
  await expect(page.getByRole('heading', { name: '희망 지원', exact: true })).toBeVisible();
  await expect(page.getByRole('status', { name: '' }).filter({ hasText: '대학 목록을 불러오지 못했어요.' })).toBeVisible();
  const note = '가상대 전자공학과 우선 검토\n목록 외 대학도 검토';
  await page.getByLabel('추가 희망 (선택)', { exact: true }).fill(note);
  await page.evaluate(() => { window.__design.catalogUnavailable = false; });
  await page.getByRole('button', { name: '대학 목록 다시 불러오기' }).click();
  const first = page.getByRole('group', { name: '1지망', exact: true });
  await expect(page.getByText('최대 3지망', { exact: true })).toBeVisible();
  await expect(first.getByLabel('희망 지역')).toHaveCount(0);
  await expect(first.getByText('이전에 입력한 희망 지역 · 부산')).toBeVisible();
  const search = first.getByRole('searchbox', { name: '대학명 검색' });
  await search.fill('없는대학');
  await expect(first.getByText(/일치하는 대학이 없어요/)).toBeVisible();
  const schools = first.getByRole('list', { name: '대학 검색 결과' });
  await search.fill('한양대 에리카');
  await expect(schools.getByRole('button', { name: /한양대학교\(ERICA\)/ })).toBeVisible();
  await search.fill('인하공전');
  await schools.getByRole('button', { name: /인하공업전문대학 인천/ }).click();
  await expect(first.getByRole('status').getByText('인하공업전문대학', { exact: true })).toBeVisible();
  await first.getByRole('button', { name: '선택 변경' }).click();
  await search.fill('가 상 대');
  await first.getByRole('button', { name: /가상대학교/ }).click();
  await expect(search).toHaveCount(0);
  await expect(first.getByRole('status').getByText('가상대학교', { exact: true })).toHaveCSS('font-size', '18px');
  await first.getByRole('button', { name: '선택 변경' }).click();
  await expect(search).toBeFocused();
  await search.fill('예시대');
  await expect(first.getByRole('button', { name: /예시대학교/ })).toBeVisible();
  await first.getByRole('button', { name: '검색 닫기' }).click();
  await expect(search).toHaveCount(0);
  await expect(first.getByRole('status').getByText('가상대학교', { exact: true })).toBeVisible();
  await first.getByLabel('희망 계열').selectOption('공학');
  await page.getByRole('button', { name: /2지망 추가/ }).click();
  const second = page.getByRole('group', { name: '2지망', exact: true });
  await second.getByRole('searchbox', { name: '대학명 검색' }).fill('한국외대 글로벌');
  await expect(second.getByRole('list', { name: '대학 검색 결과' })).toBeVisible();
  await fits(page);
  await second.getByRole('button', { name: /한국외국어대학교\(글로벌\)/ }).click();
  await expect(second.getByRole('searchbox', { name: '대학명 검색' })).toHaveCount(0);
  await expect(first.getByRole('status').getByText('가상대학교', { exact: true })).toBeVisible();
  await expect(second.getByRole('status').getByText('한국외국어대학교(글로벌)', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /3지망 추가/ }).click();
  await page.getByRole('group', { name: '3지망', exact: true }).getByLabel('희망 계열').selectOption('자유전공·융합');
  await expect(page.getByRole('button', { name: '지망 추가' })).toHaveCount(0);
  await expect(page.getByLabel(/희망 학과|제외할 후보/)).toHaveCount(0);
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('consulting-preferences-320.png'), fullPage: true });
  await next.click();
  await page.getByRole('combobox', { name: '통학 순위' }).selectOption({ label: '1순위' });
  await expect(page.getByRole('combobox', { name: '지역 순위' })).toHaveValue('4');
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('consulting-priorities-320.png'), fullPage: true });
  await next.click();
  const primaryQuestion = page.getByRole('textbox', { name: '상담에서 답을 받고 싶은 질문', exact: true });
  await expect(primaryQuestion).toHaveValue('지원 조합이 궁금합니다.');
  await expect(page.getByRole('textbox', { name: '강점', exact: true })).toHaveCount(0);
  await expect(page.getByText('이전에 작성한 답변', { exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: '올해 진학과 재수 결정', exact: true }).check();
  await page.getByRole('checkbox', { name: '가·나·다군 조합', exact: true }).check();
  await expect(page.getByRole('checkbox', { name: '상향·적정·안정 배분', exact: true })).toBeDisabled();
  await page.getByRole('textbox', { name: /비교 중인 선택지와 기준/ }).fill('통학과 전공을 비교하고 싶어요.');
  await primaryQuestion.fill('');
  await next.click();
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('상담에서 확인할 질문을 한 가지 이상 입력해주세요.');
  await primaryQuestion.fill('가군에 상향을 쓴다면 나군에 어느 후보를 두면 좋을까요?');
  await page.getByRole('button', { name: '질문 추가', exact: true }).click();
  await page.getByRole('textbox', { name: '추가 질문 1', exact: true }).fill('올해 진학할 수 있는 조합도 비교하고 싶어요.');
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('consulting-questions-320.png'), fullPage: true });
  await next.click();
  const consent = page.getByRole('checkbox', { name: '컨설팅 분석을 위한 자료 이용에 동의합니다.', exact: true });
  await consent.check();
  await page.evaluate(id => { window.__design.createUploadFailure = true; window.__design.uploadFileId = id; }, fileId);
  const fileInput = page.getByLabel('성적표 파일');
  const attachment = { name: '성적표.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-') };
  await fileInput.setInputFiles(attachment);
  await expect(page.getByRole('alert')).toHaveText('성적표 업로드를 시작하지 못했어요. 잠시 후 파일을 다시 선택해 주세요.');
  await page.evaluate(() => { window.__design.createUploadFailure = false; });
  await fileInput.setInputFiles(attachment);
  await expect(page.getByText('보안 검사 중', { exact: true })).toBeVisible();
  await submit.click();
  await expect(page.getByRole('alert')).toHaveText('검사가 완료된 성적표 파일이 필요합니다.');
  await page.evaluate(() => { window.__design.survey.files[0].status = 'ready'; });
  await expect(page.getByText('보안 검사 통과', { exact: true })).toBeVisible();
  await expect(page.getByText('성적표.pdf', { exact: true })).toBeVisible();
  await expect(page.getByText('1개 첨부됨', { exact: true })).toBeVisible();
  await fits(page);
  expect(await page.evaluate(() => window.__design.calls)).not.toContain('consulting_read_score_photo');
  await expect(consent).toBeChecked();
  page.once('dialog', dialog => dialog.accept());
  await submit.click();
  await expect(page).toHaveURL(/\/2027-jungsi-consulting\/materials$/);
  const { draft, submissions } = await page.evaluate(() => ({ draft: window.__design.survey.draft, submissions: window.__design.submissions }));
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ fileIds: [fileId], expectedDraftRevision: draft.draftRevision });
  expect(draft.snapshot).toMatchObject({
    formVersion: 4,
    conditions: { commuteLimit: 'over_120', commuteMaxMinutes: null, repeatStudyAllowed: true },
    preferences: { rankedChoices: [
      { region: '부산', university: '가상대학교', track: '공학' },
      { region: '', university: '한국외국어대학교(글로벌)', track: '' },
      { region: '', university: '', track: '자유전공·융합' }
    ], additionalPreference: note },
    strategy: { priorityOrder: ['commute', 'major', 'brand', 'employment', 'region'] },
    qualitative: {
      consultationTopics: ['group_plan', 'retake_decision'],
      decisionOptions: '통학과 전공을 비교하고 싶어요.',
      consultationQuestions: ['가군에 상향을 쓴다면 나군에 어느 후보를 두면 좋을까요?', '올해 진학할 수 있는 조합도 비교하고 싶어요.']
    },
    consent: { analysisUse: true }
  });
  expect(draft.snapshot.qualitative).not.toHaveProperty('strengths');
});

test('기존 모의평가 초안의 점수는 수능으로 복사하지 않고 지망 메모와 이전 통학 시간은 이어받는다', async ({ page }) => {
  const fixture = await prepare(page);
  const snapshot = createEmptySurvey();
  delete snapshot.formVersion;
  snapshot.scores.examType = 'september_mock';
  Object.assign(snapshot.scores.records[0], { rawScore: 91, standardScore: 130, grade: 2, confirmed: true });
  snapshot.conditions = { commuteMaxMinutes: 45, tuitionBudgetAnnual: 5000000 };
  snapshot.preferences = { desiredUniversities: ['가상대'], requiredCandidates: ['가상대 전자공학과'], excludedCandidates: ['제외대'] };
  fixture.survey.draft = { snapshot, draftRevision: 4 };
  fixture.survey.workflowState = 'SURVEY_DRAFT';
  await page.goto('/2027-jungsi-consulting/survey');
  const next = page.getByRole('button', { name: '저장하고 다음' });
  await expect(next).toBeVisible();
  expect(await page.evaluate(() => window.__design.saves.length)).toBe(0);
  await next.click();
  await expect(page.getByText(/이전에 다른 시험으로 저장한 점수는 가져오지 않았어요/)).toBeVisible();
  const korean = page.getByRole('group', { name: '국어', exact: true });
  await expect(korean.getByRole('spinbutton', { name: '표준점수', exact: true })).toHaveValue('');
  await expect(korean.getByRole('textbox', { name: '백분위', exact: true })).toHaveValue('—');
  await next.click();
  await expect(page.getByText('이전에 45분으로 입력했어요.', { exact: false })).toBeVisible();
  await expect(page.getByLabel('최대 편도 통학 시간')).toHaveValue('');
  await next.click();
  await expect(page.getByRole('textbox', { name: '추가 희망 (선택)', exact: true })).toHaveValue('이전 조사서에 적은 희망\n대학 — 가상대\n꼭 검토할 후보 — 가상대 전자공학과');
  const migrated = await page.evaluate(() => window.__design.survey.draft.snapshot);
  expect(migrated.scores).toMatchObject({ examYear: 2026, examType: 'csat' });
  expect(migrated.conditions).not.toHaveProperty('tuitionBudgetAnnual');
  expect(migrated.preferences).not.toHaveProperty('excludedCandidates');
});

test('학생이 마이페이지에서 변경 제안을 수락하고 남은 시간으로 다시 변경을 요청한다', async ({ page }) => {
  const fixture = await prepare(page);
  fixture.booking = {
    canRequestChange: true, changeRevision: 3,
    session: { status: 'booked', revision: 1, startAt: '2026-12-07T02:00:00.000Z', endAt: '2026-12-07T02:30:00.000Z' },
    change: { kind: 'admin', requestId: 'WCR_synthetic', revision: 3, offer: { startAt: '2026-12-08T02:00:00.000Z', endAt: '2026-12-08T02:30:00.000Z' } }
  };
  fixture.home = { ...homeFor(states.find(([state]) => state === 'WRITTEN_SESSION_BOOKED')), writtenChangePending: true, writtenSessionStartAt: fixture.booking.session.startAt };
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/home');
  const confirmedStart = page.locator('.consulting-v2-next time');
  await expect(confirmedStart).toHaveText(/12월 7일.*11:00/);
  await expect(confirmedStart).toHaveAttribute('datetime', fixture.booking.session.startAt);
  await fits(page);
  await page.getByRole('link', { name: /새 상담 시간 제안이 도착했어요/ }).click();
  await expect(page.getByRole('heading', { name: '상담 일정 변경을 부탁드립니다' })).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: '선택한 시간으로 변경' }).click();
  await expect(page.getByText('새 상담 일정으로 변경됐어요.')).toBeVisible();
  expect(await page.evaluate(() => window.__design.lastResponse)).toEqual({
    expectedSessionRevision: 1, expectedChangeRevision: 3, requestId: 'WCR_synthetic', decision: 'accept'
  });
  await page.getByRole('button', { name: '일정 변경 요청' }).click();
  await expect(page.getByText(/^12월 7일.*~.*12월 20일.*한국시간$/)).toBeVisible();
  await page.getByRole('button', { name: /12월 20일.*개 선택/ }).click();
  await page.getByRole('button', { name: '10:30' }).last().click();
  await page.getByRole('button', { name: '변경 요청 보내기' }).click();
  await expect(page.getByText('변경 요청을 확인 중이에요. 확정 전까지 기존 예약이 유지됩니다.')).toBeVisible();
  expect(await page.evaluate(() => window.__design.lastRequest)).toEqual({
    expectedSessionRevision: 2, expectedChangeRevision: 4, selectedSlots: [{ slotId: 'WST_20261220_1030', priority: 2 }]
  });
  await fits(page);
});

test('학생 홈은 종료된 서면상담의 다음 단계와 대화 내역을 보여준다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  fixture.home = { ...homeFor(states.find(([state]) => state === 'WRITTEN_SESSION_BOOKED')), writtenSessionEnded: true, writtenHistoryAvailable: true };
  await page.goto('/2027-jungsi-consulting/home');
  await expect(page.getByRole('heading', { name: '서면 상담 시간이 끝났어요.' })).toBeVisible();
  await expect(page.getByText('다음 단계가 준비되면 이 화면에서 확인할 수 있어요.', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: /상담 일정 확인·변경/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /상담 대화 내역 보기/ })).toBeVisible();
  // 진학사 계정 자동 검증 임시 중지
  // const account = page.getByRole('region', { name: '진학사 계정 관리', exact: true });
  // const open = account.getByRole('button', { name: '진학사 계정 등록·수정', exact: true });
  // await expect(open).toBeVisible();
  // await expect(account).toContainText('진학사 계정을 남길 수 있어요.');
  // await page.screenshot({path:testInfo.outputPath('reference-home.png'),fullPage:true});
  // await open.click();
  // const dialog = page.getByRole('dialog', { name: /진학사 계정/ });
  // await expect(dialog.getByLabel('진학사 계정', { exact: true })).toBeVisible();
  // await expect(dialog).toContainText('입력하지 않아도 보고서를 받을 수 있어요.');
  // await dialog.getByRole('button', { name: '닫기', exact: true }).click();
  // await expect(dialog).toBeHidden();
  fixture.home = { ...homeFor(states.find(([state]) => state === 'WRITTEN_SESSION_COMPLETED')), writtenHistoryAvailable: true };
  await page.reload();
  await expect(page.getByRole('button', { name: /보고서 상태 보기/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /상담 대화 내역 보기/ })).toHaveAttribute('href', '/2027-jungsi-consulting/written-session');
});

test('복수 변경 제안은 학생이 고른 두 번째 시간으로 확정한다', async ({ page }, testInfo) => {
  const fixture = await prepare(page);
  fixture.booking = {
    canRequestChange: true, changeRevision: 3,
    session: { status: 'booked', revision: 1, startAt: '2026-12-07T02:00:00.000Z', endAt: '2026-12-07T02:30:00.000Z' },
    change: { kind: 'admin', requestId: 'WCR_synthetic', revision: 3, offers: [
      { slotId: 'WST_20261208_1000', counselorId: 'tutor-synthetic', startAt: '2026-12-08T01:00:00.000Z', endAt: '2026-12-08T01:30:00.000Z' },
      { slotId: 'WST_20261220_1030', counselorId: 'tutor-synthetic', startAt: '2026-12-20T01:30:00.000Z', endAt: '2026-12-20T02:00:00.000Z' }
    ] }
  };
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/schedule');
  await expect(page.getByText(/일정 변경으로 번거로움을 드려 죄송합니다/)).toBeVisible();
  const accept = page.getByRole('button', { name: '선택한 시간으로 변경' });
  await expect(accept).toBeDisabled();
  await expect(page.getByRole('radio')).toHaveCount(2);
  await fits(page);
  await page.screenshot({ path: testInfo.outputPath('written-change-options-320.png'), fullPage: true });
  await page.getByRole('radio').nth(1).check();
  await accept.click();
  await expect(page.getByText('새 상담 일정으로 변경됐어요.')).toBeVisible();
  expect(await page.evaluate(() => window.__design.lastResponse)).toEqual({
    expectedSessionRevision: 1, expectedChangeRevision: 3, requestId: 'WCR_synthetic', decision: 'accept',
    slotId: 'WST_20261220_1030', counselorId: 'tutor-synthetic'
  });
});

test('운영팀 제안에 답하는 중에도 학생이 다른 가능 시간을 재제안한다', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2035-01-01T00:00:00.000Z'));
  const fixture = await prepare(page);
  fixture.booking = {
    canRequestChange: true, changeRevision: 3,
    session: { status: 'booked', revision: 1, startAt: '2026-12-07T02:00:00.000Z', endAt: '2026-12-07T02:30:00.000Z' },
    change: { kind: 'admin', requestId: 'WCR_synthetic', revision: 3, offers: [
      { slotId: 'WST_20261208_1000', counselorId: 'tutor-synthetic', startAt: '2026-12-08T01:00:00.000Z', endAt: '2026-12-08T01:30:00.000Z' }
    ] }
  };
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/2027-jungsi-consulting/schedule');
  const propose = page.getByRole('button', { name: '다른 시간 제안하기' });
  await expect(propose).toBeEnabled();
  await propose.click();
  await page.getByRole('button', { name: /12월 20일.*개 선택/ }).click();
  await page.getByRole('button', { name: '10:30' }).last().click();
  await page.getByRole('button', { name: '변경 요청 보내기' }).click();
  await expect(page.getByText('변경 요청을 확인 중이에요. 확정 전까지 기존 예약이 유지됩니다.')).toBeVisible();
  const result = await page.evaluate(() => ({ response: window.__design.lastResponse, request: window.__design.lastRequest, booking: window.__design.booking }));
  expect(result.response).toBeUndefined();
  expect(result.request).toEqual({ expectedSessionRevision: 1, expectedChangeRevision: 3, selectedSlots: [{ slotId: 'WST_20261220_1030', priority: 2 }] });
  expect(result.booking.session.startAt).toBe('2026-12-07T02:00:00.000Z');
  await fits(page);
});
