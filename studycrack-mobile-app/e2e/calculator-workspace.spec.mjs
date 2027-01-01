import { expect, test } from '@playwright/test';
import { expectCalculatorScoreEntry } from './support/calculator-score-entry.mjs';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { calculatorLegacyDraft, calculatorAccessFixture, calculatorRawPreviewFixture, calculatorScoreFixture } from './support/calculator-fixture.mjs';
const path = '/2027-jungsi-consulting/calculator', appId = 'APP_11111111-1111-4111-8111-111111111111', at = '2026-11-21T00:00:00.000Z';
const workspaceTab = (page, name) => page.getByRole('tablist', { name: '계산기 이용 단계' }).getByRole('tab', { name, exact: true });
const raw = { admissionYear: 2027, basis: 'raw', exam: { kor: { opt: '언어와매체', common: 60, elective: 20, raw: 80 }, math: { opt: '미적분', common: 60, elective: 14, raw: 74 }, inq1: { name: '사회·문화', raw: 44 }, inq2: { name: '생활과 윤리', raw: 45 }, eng: { grd: 2 }, hist: { grd: 1 } } };
const catalogDigest = 'sha256:' + 'e'.repeat(64);
const groupedTargets = ['ga', 'na', 'da'].flatMap((group, index) => [1, 2].map(n => ({ university: '예시대학교', major: '예시학과', admissionUnitId: `UNIT_TEST_${group.toUpperCase()}_${n}`, selection: {
  key: 'PICK_' + (index * 2 + n).toString(16).padStart(32, '0'), recordId: 'U_' + (index * 2 + n).toString(16).padStart(16, '0'), trackId: `TRACK_TEST_${n}`, admissionGroup: group,
  universityName: '예시대학교', campusName: '서울캠퍼스', unitName: '예시학과', trackName: `일반전형${n}`, catalogDigest
} })));
const empty = () => ({ contractVersion: 'calculator-workspace-v2', applicationId: appId, workspaceId: 'WS_' + 'a'.repeat(32), revision: 0, legacyRevision: 0, updatedAt: null, status: 'empty', profile: null, plans: [], lastSavedPlanId: null,
  canSave: true, canDelete: false, consentAccepted: false, consentRevision: 'CALCULATOR_INPUT_STORAGE_20261120_V1', source: 'self_reported', reviewed: false });
async function setup(page, options = {}) {
  const state = { record: empty(), calls: [], catalogCalls: [], conversionCalls: [], receipts: new Map(), committedPlans: 0, lostReply: false, deferRead: false, readRelease: null, failRead: false, ...options };
  if (options.recommendations) state.record.recommendationPreferencesVersion = 1;
  if (options.eligibility) state.record.recommendationEligibilityVersion = 1;
  if (options.multiCandidate) state.record.planSelectionVersion = 2;
  const context = page.context();
  const token = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: 'workspace-student', exp: 4070908800 })).toString('base64url') + '.synthetic';
  await context.addInitScript(({ withoutOwner, token }) => { if (withoutOwner) sessionStorage.setItem('accessToken', token); else if (!localStorage.getItem('userId')) localStorage.setItem('userId', 'workspace-student'); localStorage.setItem('userRole', 'student'); }, { withoutOwner: options.withoutOwner === true, token });
  await context.route('https://www.googletagmanager.com/**', route => route.abort());
  await context.route('**/js/config.js*', route => route.fulfill({ contentType: 'application/javascript', body: `window.IS_LOCAL=false;window.CONFIG={api:{analysis:'/__workspace-analysis',consulting:'/__workspace-core',auth:'/__workspace-auth'}};` }));
  await context.route('**/__workspace-auth', route => route.fulfill({ json: { success: true } }));
  const recommend = async (route, recommendation) => {
    const { admissionGroup, preferences, previousUniversities } = recommendation;
    state.recommendationCalls ??= []; state.recommendationCalls.push(recommendation);
    if (state.deferRecommendation) await new Promise(resolve => { state.recommendationRelease = resolve; });
    const base = { success: true, contractVersion: 'calculator-recommendations-v1', admissionYear: 2027,
      admissionGroup, strategy: preferences.strategy, scoreBasis: (recommendation.scores ?? state.record.profile.scores).basis === 'official' ? 'official' : 'estimated', repeatedUniversities: 0 };
    if (state.recommendationReply) return route.fulfill({ json: { ...base, ...state.recommendationReply } });
    const rounds = [['예시서울대', '예시경기대'], ['새서울대', '새경기대'], ['다른서울대', '다른경기대']];
    const round = Math.min(2, previousUniversities.length / 2);
    const names = rounds[round];
    return route.fulfill({ json: { ...base,
      items: groupedTargets.filter(row => row.selection.admissionGroup === admissionGroup).map((row, index) => ({
        target: { ...row, university: names[index], selection: { ...row.selection, universityName: names[index] } },
        universityKey: 'UNIV_' + String(index + round * 2 + 1).repeat(32),
        tier: 0, riskBand: index ? 'appropriate' : preferences.strategy === 'safe' ? 'stable' : 'neutral',
        convertedScore: 725, cutoffs: { pass: 700, registered70: 735 },
        offerEstimate: { policy: 'consulting-offer-estimate-1.1.0', scope: 'converted_score', percent: 75, low: 72, high: 78 }
      })) } });
  };
  await context.route('**/__workspace-analysis', async route => {
    const body = route.request().postDataJSON();
    if (body.type === 'get_calculator_access') {
      if (state.failAccess) return route.fulfill({ status: 503, json: { success: false, code: 'CALCULATOR_ACCESS_UNAVAILABLE' } });
      const value = calculatorAccessFixture({ applicationId: appId, calculationEnabled: state.calculationEnabled, mode: state.calculationMode });
      if (state.officialScoreboardAvailable) value.service.officialScoreboardAvailable = true;
      Object.assign(value.service, state.openingSchedule, { workspaceVersion: 2 });
      if (options.grouped) value.service.selectionVersion = 1;
      if (options.recommendations) value.service.recommendationVersion = 1;
      return route.fulfill({ json: value });
    }
    if (body.type === 'get_calculator_recommendations') return recommend(route, body.data);
    if (body.type === 'get_calculator_score_conversion') return route.fulfill({ json: calculatorScoreFixture(body.data.records) });
    if (body.type === 'get_univ_list_only') return route.fulfill({ json: [{ univName: '예시대학교', majors: ['예시학과'] }] });
    if (body.type === 'get_calculator_catalog') {
      state.catalogCalls.push(body.data);
      if (state.deferCatalog) await new Promise(resolve => { state.catalogRelease = resolve; });
      expect(options.grouped).toBe(true); const { admissionGroup, query, cursor, view, universityKey } = body.data;
      const schoolKey = 'UNIV_' + '1'.repeat(32);
      const catalogTargets = (options.catalogTargets ?? groupedTargets).filter(row => row.selection.admissionGroup === admissionGroup);
      if (view === 'universities') {
        const items = '예시대학교'.includes(query) ? [{ universityKey: schoolKey, name: '예시대학교', campuses: ['서울캠퍼스'], unitCount: catalogTargets.length }] : [];
        return route.fulfill({ json: { success: true, contractVersion: 'calculator-universities-v1', admissionYear: 2027, catalogDigest, admissionGroup, query, total: items.length, items, nextCursor: null } });
      }
      expect(view).toBe('units'); expect(universityKey).toBe(schoolKey);
      const rows = catalogTargets.filter(row => !query || row.university.includes(query))
        .map(row => row.selection.key === options.holdSelectionKey
          ? { ...row, calculationHoldReason: 'SELECTION_EXTERNAL_REFERENCE_PENDING' } : row);
      return route.fulfill({ json: { success: true, contractVersion: 'calculator-catalog-v1', admissionYear: 2027, catalogDigest, admissionGroup, query, universityKey, total: rows.length, items: rows.slice(cursor), nextCursor: null } });
    }
    expect(body.type).toBe('get_calculator_conversion');
    expect(body.data.targets.length).toBeLessThanOrEqual(6);
    const converted = calculatorRawPreviewFixture(body.data.scores, body.data.targets);
    state.conversionCalls.push(body.data.targets);
    if (options.approvedRawCutoff) converted.release = { dataReleaseId: 'ADMISSION_RELEASE_2027_TEST', contentDigest: catalogDigest, formulaVersion: 'formula-1.0.0', eligibilityRuleVersion: 'eligibility-1.0.0' };
    converted.results.forEach((row, index) => {
      const target = body.data.targets[index];
      if (!target.selection) return;
      row.selectionKey = target.selection.key;
      if (options.programs?.[target.selection.key]) {
        row.reasonCodes = ['SELECTION_DIRECTORY_ONLY'];
        row.programInfo = options.programs[target.selection.key];
        delete row.referenceComparison;
        return;
      }
      Object.assign(row.referenceComparison, { recordId: target.selection.recordId, candidateAdmissionIdentity: { admissionUnitId: target.admissionUnitId }, riskBand: 'stable' });
      if (options.approvedRawCutoff && target.selection.admissionGroup === 'ga') {
        const csatComponent = target.selection.trackId === options.csatComponentTrackId;
        row.reasonCodes = ['RAW_SCOREBOARD_NOT_RELEASED'];
        row.referenceComparison.historical70 = { year: 2026, score: 704.2 };
        row.previewCutoff = { status: 'available',
          ...(body.data.scores.basis === 'official' ? { model: '2027-cohort-cut-estimate-v1', modelDigest: catalogDigest,
            selectionKey: target.selection.key, calculatorCatalogDigest: catalogDigest, peerEstimate: false, projectedInputs: false } : {}), dataReleaseId: converted.release.dataReleaseId, admissionUnitId: target.admissionUnitId,
          convertedScore: options.personalScore ?? (options.multiCandidate && target.selection.trackId === 'TRACK_TEST_2' ? 726.50 : 720.36),
          cutoffs: { pass: 700, registered70: 715 }, riskBand: 'stable', publicationId: 'CUT_RELEASE_TEST',
          publicationDigest: catalogDigest, referenceDigest: catalogDigest, sourceYear: 2026, targetYear: 2027,
          ...(csatComponent ? { scoreScope: 'csat_component' } : {}),
          offerEstimate: { policy: 'consulting-offer-estimate-1.1.0', scope: csatComponent ? 'csat_component' : 'converted_score', percent: 75, low: 72, high: 78 } };
      }
      if (options.carryover && target.selection.admissionGroup === 'ga') row.carryoverReference = options.carryover;
      const notice = options.selectionNotices?.[target.selection.admissionGroup];
      if (notice) row.reasonCodes = [notice];
      if (notice === 'SELECTION_CARRYOVER_ONLY' && options.unlistedAsOf) {
        Object.assign(row, { capacityStage: 'not_listed', capacityAsOf: options.unlistedAsOf });
      }
      if (options.referenceMissingGroups?.includes(target.selection.admissionGroup)) Object.assign(row.referenceComparison, { status: 'held', recordId: null, convertedScore: null, passReference: null, registered70Reference: null, referenceIndex: null, riskBand: null, reasonCodes: ['REFERENCE_DATA_UNAVAILABLE'] });
      if (options.externalCutoff && target.selection.admissionGroup === 'ga') row.externalCutoff = {
        selectionKey: target.selection.key, admissionUnitId: target.admissionUnitId, targetYear: 2027,
        match: 'different_group', sourceGroup: 'na', pass: 855.53, sourcePass: 855.53, scale: 'source'
      };
    });
    if (state.deferConversion) await new Promise(resolve => { state.conversionRelease = resolve; });
    if (state.failConversion) return route.fulfill({ status: 503, json: { success: false, code: 'CALCULATOR_TEMPORARILY_UNAVAILABLE' } });
    return route.fulfill({ json: converted });
  });
  await context.route('**/__workspace-core', async route => {
    const body = route.request().postDataJSON(); state.calls.push(body); const data = body.data;
    expect(data.applicationId).toBe(appId); expect(data.userId).toBeUndefined();
    if (body.type === 'student_get_calculator_workspace') {
      const snapshot = structuredClone(state.record);
      if (state.deferRead) await new Promise(resolve => { state.readRelease = resolve; });
      if (state.failRead) return route.fulfill({ status: 503, json: { success: false } });
      try { return await route.fulfill({ json: { success: true, data: snapshot } }); } catch (_) { return; }
    }
    if (body.type === 'student_get_calculator_profile_recommendations') {
      expect(Object.keys(data).sort()).toEqual(['admissionGroup', 'applicationId', 'previousUniversities', 'profileRevision']);
      expect(data.profileRevision).toBe(state.record.profile.revision);
      return recommend(route, { ...data, preferences: state.record.profile.recommendationPreferences });
    }
    const prior = state.receipts.get(data.requestId);
    if (prior) return route.fulfill({ json: { success: true, data: { ...prior, idempotent: true } } });
    if (data.expectedWorkspaceRevision !== state.record.revision) return route.fulfill({ status: 409, json: { success: false, code: 'REVISION_CONFLICT' } });
    expect(data.requestId).toMatch(/^workspace_[0-9a-f-]{36}$/i);
    if (body.type === 'student_save_calculator_profile') {
      if (!state.record.consentAccepted) expect(data.consented).toBe(true);
      const recommendationPreferences = data.recommendationPreferences ?? state.record.profile?.recommendationPreferences;
      const applicantGender = data.applicantGender ?? state.record.profile?.applicantGender;
      state.record.profile = { revision: (state.record.profile?.revision || 0) + 1, scores: data.scores, updatedAt: at,
        ...(recommendationPreferences ? { recommendationPreferences } : {}), ...(applicantGender ? { applicantGender } : {}) };
    } else if (body.type === 'student_save_calculator_plan') {
      if (state.deferPlan) await new Promise(resolve => { state.planRelease = resolve; });
      const old = state.record.plans.find(plan => plan.planId === data.planId);
      const groups = data.targets.map(target => target.selection?.admissionGroup);
      if (options.grouped) {
        expect(groups.every(Boolean)).toBe(true);
        if (options.multiCandidate) expect(data.planSelectionVersion).toBe(2);
        else expect(new Set(groups).size).toBe(groups.length);
      }
      const oldGroups = old?.targets.map(target => target.selection?.admissionGroup);
      const legacy = oldGroups && (!oldGroups.every(Boolean) || new Set(oldGroups).size !== oldGroups.length);
      const displaced = options.grouped && old ? old.targets.filter(target => options.multiCandidate ? !target.selection : legacy || groups.includes(target.selection?.admissionGroup)) : [];
      const previousTargets = [...displaced, ...(old?.previousTargets || [])].filter(target => !data.targets.some(current => current.selection?.key === target.selection?.key));
      const plan = { planId: old?.planId || 'PLAN_TEST_' + (state.record.plans.length + 1), revision: (old?.revision || 0) + 1, name: data.name, targets: data.targets, ...(previousTargets.length ? { previousTargets } : {}), ...(data.representatives ? { representatives: data.representatives } : {}), updatedAt: at };
      state.record.plans = old ? state.record.plans.map(row => row.planId === old.planId ? plan : row) : [...state.record.plans, plan]; state.record.lastSavedPlanId = plan.planId; state.committedPlans++;
    } else if (body.type === 'student_delete_calculator_plan') {
      state.record.plans = state.record.plans.filter(plan => plan.planId !== data.planId); state.record.lastSavedPlanId = state.record.plans.at(-1)?.planId || null;
    } else throw Error('Unexpected workspace type ' + body.type);
    Object.assign(state.record, { status: 'saved', revision: state.record.revision + 1, consentAccepted: true, canDelete: true, updatedAt: at });
    state.receipts.set(data.requestId, structuredClone(state.record));
    if (state.lostReply) { state.lostReply = false; return route.fulfill({ status: 503, json: { success: false } }); }
    return route.fulfill({ json: { success: true, data: state.record } });
  });
  await page.goto(path); return state;
}
async function saveScores(page, applicantGender) {
  for (const [title, option] of [['국어', '언어와매체'], ['수학', '미적분'], ['탐구 1', '사회·문화'], ['탐구 2', '생활과 윤리']]) {
    await page.getByRole('combobox', { name: `${title} 선택과목`, exact: true }).selectOption(option);
    await page.getByRole('textbox', { name: `${title} 표준점수`, exact: true }).fill(title.startsWith('탐구') ? '65' : '130');
  }
  await page.getByRole('combobox', { name: '영어 등급', exact: true }).selectOption('2'); await page.getByRole('combobox', { name: '한국사 등급', exact: true }).selectOption('1');
  if (applicantGender) await page.getByRole('combobox', { name: /^성별/ }).selectOption(applicantGender);
  await page.getByRole('checkbox', { name: '성적·지원 후보 저장과 운영팀 열람에 동의합니다', exact: true }).check();
  await page.getByRole('button', { name: '이 성적으로 시작하기', exact: true }).click();
  await expect(workspaceTab(page, '지원 조합')).toHaveAttribute('aria-selected', 'true');
}
const exampleUniversityResult = scope => scope.getByRole('list', { name: '대학 검색 결과', exact: true })
  .getByRole('button', { name: /^예시대학교(?:\s|$)/ });

test('계산기 하단과 성적 저장 안내에서 개인정보처리방침을 열어도 입력값과 동의 상태가 유지된다', async ({ page }) => {
  const { documents } = JSON.parse(await readFile(new URL('../../content/legal/legacy.json', import.meta.url), 'utf8'));
  await page.setViewportSize({ width: 320, height: 720 });
  await setup(page, { officialScoreboardAvailable: true });
  const initial = page.url();
  const score = page.getByRole('textbox', { name: '국어 표준점수', exact: true });
  await page.getByRole('combobox', { name: '국어 선택과목', exact: true }).selectOption('언어와매체');
  await score.fill('130');
  const consent = page.getByRole('checkbox', { name: '성적·지원 후보 저장과 운영팀 열람에 동의합니다', exact: true });
  const dialog = page.getByRole('dialog', { name: '개인정보처리방침', exact: true });
  for (const area of ['contentinfo', 'main']) {
    const trigger = page.getByRole(area).getByRole('link', { name: '개인정보처리방침', exact: true });
    await trigger.click();
    await expect(dialog.locator('section p')).toHaveText(documents.privacy.body);
    await expect(dialog.getByRole('link', { name: '앱으로 이동' })).toHaveCount(0);
    await expect(page).toHaveURL(initial);
    expect(page.context().pages()).toHaveLength(1);
    expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    const close = dialog.getByRole('button', { name: '규정 닫기' });
    if (area === 'contentinfo') await page.keyboard.press('Escape');
    else await close.click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(score).toHaveValue('130');
    await expect(consent).not.toBeChecked();
  }
});

test('성적표 공개 후 새 프로필은 성적표를 입력하고 저장 가채점은 그대로 열어 수정한다', async ({ page }) => {
  const state = await setup(page, { officialScoreboardAvailable: true });
  await expect(page.getByRole('textbox', { name: '국어 표준점수', exact: true })).toBeVisible();
  await expect(page.getByText(/백분위와 등급은 자동으로 표시됩니다/)).toBeVisible();
  state.record = { ...empty(), status: 'saved', revision: 1, updatedAt: at, consentAccepted: true, canDelete: true,
    profile: { revision: 1, updatedAt: at, scores: raw } };
  await page.reload();
  await page.getByRole('tab', { name: '내 성적', exact: true }).click();
  await expect(page.getByRole('region', { name: '저장한 내 성적', exact: true })).toContainText('실제 수능 성적표 성적으로 바꿔 주세요.');
  await page.getByRole('button', { name: '성적 수정', exact: true }).click();
  await expect(page.getByRole('textbox', { name: /원점수/ })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: '국어 표준점수', exact: true })).toHaveValue('');
  await expect(page.getByLabel('국어 선택과목')).toHaveValue('언어와매체');
  await expect(page.getByLabel('영어 등급')).toHaveValue('2');
  await expect(page.getByRole('button', { name: '성적 수정 저장' })).toBeDisabled();
  await page.getByRole('button', { name: '성적 수정 취소', exact: true }).click();
  expect(state.record.profile.scores).toEqual(raw);
});

async function addTarget(page) {
  await page.getByRole('searchbox', { name: '대학명 검색', exact: true }).fill('예시대학교');
  await exampleUniversityResult(page).click();
  await page.getByRole('button', { name: '예시학과 후보에 추가', exact: true }).click();
}

test('같은 모집군의 일곱 번째 후보를 추가하고 저장한 뒤 모두 계산한다', async ({ page }) => {
  const first = groupedTargets[0];
  const catalogTargets = Array.from({ length: 7 }, (_, index) => {
    const number = index + 1;
    return { ...first, admissionUnitId: `UNIT_TEST_GA_${number}`, selection: {
      ...first.selection, key: 'PICK_' + number.toString(16).padStart(32, '0'),
      recordId: 'U_' + number.toString(16).padStart(16, '0'), trackId: `TRACK_TEST_${number}`, trackName: `일반전형${number}`
    } };
  });
  const plan = { planId: 'PLAN_TEST_1', revision: 1, name: '가군 비교', targets: catalogTargets.slice(0, 6),
    representatives: { ga: first.selection.key, na: null, da: null }, updatedAt: at };
  const state = await setup(page, { grouped: true, multiCandidate: true, catalogTargets, approvedRawCutoff: true,
    record: { ...empty(), status: 'saved', updatedAt: at, revision: 1, consentAccepted: true, canDelete: true,
      profile: { revision: 1, updatedAt: at, scores: raw }, plans: [plan], lastSavedPlanId: plan.planId } });
  const group = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  const cards = group.locator('.jcalc-group-candidates > li');
  await expect(cards).toHaveCount(6);
  await group.getByRole('searchbox', { name: '대학명 검색' }).fill('예시대학교');
  await exampleUniversityResult(group).click();
  await group.getByRole('button', { name: /일반전형7 후보에 추가$/ }).click();
  await expect(page.getByText('담은 후보 7개', { exact: true })).toBeVisible();
  await expect.poll(() => state.record.plans[0].targets.length).toBe(7);
  await expect(cards.getByText('약 75%', { exact: true })).toHaveCount(7);
  state.conversionCalls.length = 0;
  await page.reload();
  await expect(cards).toHaveCount(7);
  await expect(cards.getByText('약 75%', { exact: true })).toHaveCount(7);
  expect(state.conversionCalls.map(batch => batch.length)).toEqual([6, 1]);
});

test('출시 전 추천 일정을 알리고 서버 공개 후 추천과 검색의 진행 상태를 표시한다', async ({ page }) => {
  const openingAt = '2026-12-09T20:00:00+09:00';
  await page.clock.setFixedTime(new Date('2026-12-09T20:20:00+09:00'));
  const state = await setup(page, { grouped: true, multiCandidate: true, recommendations: true, eligibility: true,
    calculationEnabled: false, openingSchedule: { openingAt, serverTime: '2026-12-09T19:55:00+09:00' },
    record: { ...empty(), status: 'saved', updatedAt: at, revision: 1, consentAccepted: true, canDelete: true,
      profile: { revision: 1, updatedAt: at, scores: raw, recommendationPreferences: { streams: [], regions: [], strategy: 'safe' } } } });
  const group = page.getByRole('region', { name: '가군 지원 후보' });
  const recommend = group.getByRole('button', { name: '추천 대학·학과', exact: true });
  const notice = page.getByRole('region', { name: '합격 계산기 출시 대기' });
  await expect(notice).toContainText('12월 9일 오후 8시 (한국시간)');
  await expect(notice.locator('time')).toHaveAttribute('datetime', new Date(openingAt).toISOString());
  await expect(recommend).toHaveCount(0);
  await expect(page.getByRole('searchbox')).toHaveCount(0);
  expect(state.calls).toHaveLength(0);
  expect(state.catalogCalls).toHaveLength(0);

  try {
    state.openingSchedule.serverTime = openingAt;
    await page.clock.setFixedTime(new Date('2026-12-09T20:21:00+09:00'));
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(notice).toContainText('합격 계산기 공개를 준비하고 있습니다.');
    await expect(recommend).toHaveCount(0);
    expect(state.recommendationCalls ?? []).toHaveLength(0);

    state.calculationEnabled = true; state.calculationMode = 'published_estimate';
    await page.clock.setFixedTime(new Date('2026-12-09T20:22:00+09:00'));
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    await expect(recommend).toBeEnabled();
    await expect(notice).toHaveCount(0);

    state.deferCatalog = true;
    await group.getByRole('searchbox', { name: '대학명 검색' }).fill('예시대학교');
    const searchLoading = group.getByRole('status').filter({ hasText: '대학을 검색하고 있습니다…' });
    await expect(searchLoading).toBeVisible();
    await expect.poll(() => Boolean(state.catalogRelease)).toBe(true);
    expect(await searchLoading.evaluate(node => getComputedStyle(node, '::before').animationName)).toBe('jcalc-loading-spin');
    state.deferCatalog = false; state.catalogRelease();
    await expect(exampleUniversityResult(group)).toBeVisible();
    await expect(searchLoading).toHaveCount(0);

    state.deferRecommendation = true;
    await recommend.click();
    const loading = group.getByRole('status').filter({ hasText: '추천 대학·학과를 찾고 있습니다…' });
    await expect(loading).toBeVisible();
    await expect.poll(() => Boolean(state.recommendationRelease)).toBe(true);
    expect(await loading.evaluate(node => getComputedStyle(node, '::before').animationName)).toBe('jcalc-loading-spin');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => loading.evaluate(node => getComputedStyle(node, '::before').animationName)).toBe('none');
    state.deferRecommendation = false; state.recommendationRelease();
    await expect(loading).toHaveCount(0);
    await expect(group.getByRole('region', { name: '군별 지원 추천' })).toContainText('예시서울대 · 안정');
    expect(state.recommendationCalls).toHaveLength(1);
  } finally {
    state.catalogRelease?.();
    state.recommendationRelease?.();
  }
});

test('지원 성향 밖 대안과 위험 후보만 있는 경우를 구분하고 대안을 지원 조합에 담는다', async ({ page }) => {
  const state = await setup(page, { grouped: true, recommendations: true, eligibility: true });
  const alternative = { target: groupedTargets[0], universityKey: 'UNIV_' + '1'.repeat(32), tier: 0,
    riskBand: 'stable', convertedScore: 745, cutoffs: { pass: 700, registered70: 735 } };
  state.recommendationReply = { items: [], alternative };
  await saveScores(page, 'male');
  await workspaceTab(page, '내 성적').click();
  await page.getByRole('button', { name: '성적 수정', exact: true }).click();
  await page.getByRole('combobox', { name: '지원 성향', exact: true }).selectOption('ambitious');
  await page.getByRole('button', { name: '추천 조건 저장', exact: true }).click();
  await expect(page.getByRole('region', { name: '저장한 내 성적', exact: true })).toBeVisible();
  await workspaceTab(page, '지원 조합').click();
  await page.getByRole('button', { name: '가군 후보 찾기', exact: true }).click();
  const picker = page.getByRole('dialog');
  await expect(picker).toContainText('다른 지원 단계의 후보를 보여드려요');
  await expect(picker).toContainText('예시대학교 · 안정');
  const reroll = picker.getByRole('button', { name: '다시 추천받기' });
  state.recommendationReply = { items: [], emptyReason: 'risky_only' };
  await reroll.click();
  await expect(picker).toContainText('현재 성적으로 비교 가능한 후보는 모두 위험 단계입니다.');
  await expect(picker.getByRole('button', { name: /이 후보 담기/ })).toHaveCount(0);
  expect(state.recommendationCalls[1].previousUniversities).toEqual([alternative.universityKey]);
  state.recommendationReply = { items: [], alternative };
  await reroll.click();
  await picker.getByRole('button', { name: '예시대학교 예시학과 이 후보 담기' }).click();
  await expect(page.getByRole('region', { name: '가군 지원 후보', exact: true })).toContainText('예시대학교');
});

test('군별 추천은 저장한 조건을 사용하고 재추천 후 선택한 학과만 조합에 담는다', async ({ page }) => {
  const state = await setup(page, { grouped: true, recommendations: true, eligibility: true });
  await saveScores(page, 'male');
  expect(state.record.profile.applicantGender).toBe('male');
  await workspaceTab(page, '내 성적').click();
  await page.getByRole('button', { name: '성적 수정', exact: true }).click();
  const originalViewport = page.viewportSize();
  const gender = page.getByRole('combobox', { name: '성별', exact: true });
  const strategy = page.getByRole('combobox', { name: '지원 성향', exact: true });
  await expect(gender).toBeVisible();
  await expect(strategy).toBeVisible();
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [left, right] of [
      [gender, strategy],
      [page.getByRole('button', { name: '성적 수정 저장', exact: true }), page.getByRole('button', { name: '성적 수정 취소', exact: true })]
    ]) {
      const [first, second] = await Promise.all([left.boundingBox(), right.boundingBox()]);
      expect(first).not.toBeNull();
      expect(second).not.toBeNull();
      expect(Math.abs(first.y - second.y)).toBeLessThanOrEqual(1);
      expect(first.x + first.width).toBeLessThan(second.x);
      expect(second.x + second.width).toBeLessThanOrEqual(width + 1);
      expect(Math.abs(first.width - second.width)).toBeLessThanOrEqual(1);
      expect(first.width).toBeLessThanOrEqual(180);
    }
  }
  const [firstRegion, lastRegion] = await Promise.all([
    page.getByRole('checkbox', { name: '서울', exact: true }).boundingBox(),
    page.getByRole('checkbox', { name: '제주', exact: true }).boundingBox()
  ]);
  expect(lastRegion.y).toBeGreaterThan(firstRegion.y);
  await page.setViewportSize(originalViewport);
  await page.getByRole('checkbox', { name: '인문사회', exact: true }).check();
  await page.getByRole('checkbox', { name: '상경', exact: true }).check();
  await page.getByRole('checkbox', { name: '자연·공학', exact: true }).check();
  await expect(page.getByRole('checkbox', { name: '의약학', exact: true })).toBeDisabled();
  await page.getByRole('checkbox', { name: '서울', exact: true }).check();
  await page.getByRole('checkbox', { name: '인천', exact: true }).check();
  await expect(page.getByRole('checkbox', { name: '경기', exact: true })).toBeDisabled();
  await page.getByRole('combobox', { name: '지원 성향' }).selectOption('ambitious');
  await page.getByRole('button', { name: '추천 조건 저장', exact: true }).click();
  await expect(page.getByRole('region', { name: '저장한 내 성적', exact: true })).toBeVisible();
  expect(state.record.profile.scores).toEqual(calculatorLegacyDraft('').confirmed);
  await workspaceTab(page, '지원 조합').click();
  await page.getByRole('button', { name: '가군 후보 찾기', exact: true }).click();
  const picker = page.getByRole('dialog');
  await expect(picker.getByRole('combobox', { name: '지원 성향' })).toHaveCount(0);
  await expect(picker).not.toContainText('저장한 지원 성향');
  await expect(picker).not.toContainText('가채점 추정 성적 기준');
  await expect(picker).toContainText('예시서울대 · 소신');
  await expect(picker).toContainText('예시경기대 · 적정');
  await expect(picker).not.toContainText('같은 권역까지 확대');
  await expect(picker).toContainText('약 75%');
  expect(state.record.profile.recommendationPreferences).toEqual({
    streams: ['business', 'humanities', 'natural'], regions: ['REGION_INCHEON', 'REGION_SEOUL'], strategy: 'ambitious'
  });
  await picker.getByRole('button', { name: '다시 추천받기' }).click();
  await expect(picker).toContainText('새서울대 · 소신');
  await expect(picker).toContainText('새경기대 · 적정');
  expect(state.recommendationCalls[1].previousUniversities).toEqual(['UNIV_' + '1'.repeat(32), 'UNIV_' + '2'.repeat(32)]);
  await picker.getByRole('button', { name: '다시 추천받기' }).click();
  await expect(picker).toContainText('다른서울대 · 소신');
  expect(state.recommendationCalls[2].previousUniversities).toEqual([3, 4, 1, 2].map(n => 'UNIV_' + String(n).repeat(32)));
  await picker.getByRole('button', { name: '다른서울대 예시학과 이 후보 담기' }).click();
  await expect(picker).toBeHidden();
  await expect(page.getByRole('region', { name: '가군 지원 후보', exact: true })).toContainText('다른서울대');
  expect(state.record.plans).toHaveLength(0);
  const save = page.getByRole('button', { name: '변경사항 저장', exact: true });
  const candidate = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  expect((await save.boundingBox()).y).toBeGreaterThan((await candidate.boundingBox()).y + (await candidate.boundingBox()).height);
  await save.click();
  await expect(page.getByRole('status').filter({ hasText: '지원 조합을 저장했습니다.' })).toBeVisible();
  expect(state.record.plans[0].targets[0].selection.universityName).toBe('다른서울대');
  await page.reload();
  await page.getByRole('button', { name: '가군 후보 바꾸기', exact: true }).click();
  await expect(picker).toContainText('예시서울대 · 소신');
  expect(state.calls.filter(call => call.type === 'student_save_calculator_profile')).toHaveLength(2);
});

test('내 성적 탭에서 새 탭·재접속 후에도 저장한 성적을 확인한다', async ({ page }, testInfo) => {
  const state = await setup(page, { withoutOwner: true });
  await expectCalculatorScoreEntry(page);
  expect(await page.evaluate(() => ({ owner: localStorage.getItem('userId'), persistentToken: localStorage.getItem('accessToken') }))).toEqual({ owner: null, persistentToken: null });
  await expect(page.getByRole('searchbox')).toHaveCount(0); await expect(page.getByText('다른 기기에서도 이어보기', { exact: true })).toHaveCount(0);
  await saveScores(page); expect(state.record.profile.scores).toEqual(calculatorLegacyDraft('').confirmed);
  await workspaceTab(page, '내 성적').click();
  const summary = page.getByRole('region', { name: '저장한 내 성적', exact: true });
  await expect(summary.locator('table')).toBeHidden(); await summary.getByText('성적 상세', { exact: true }).click();
  await expect(summary.locator('table')).toContainText('언어와매체'); await expect(summary.locator('table')).toContainText('130');
  await summary.getByText('성적 상세', { exact: true }).click(); await expect(summary.locator('table')).toBeHidden();
  expect((await summary.boundingBox()).height).toBeLessThan(320);
  await expect(page.getByRole('textbox', { name: '국어 표준점수', exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('userId'))).toBeNull();
  const other = await page.context().newPage(); await other.goto(path); await workspaceTab(other, '내 성적').click(); await expect(other.getByRole('region', { name: '저장한 내 성적', exact: true })).toContainText('표점 130'); await other.close();
  await page.reload(); await workspaceTab(page, '내 성적').click(); await expect(page.getByRole('region', { name: '저장한 내 성적', exact: true })).toBeVisible();
  expect(state.calls.filter(row => row.type === 'student_save_calculator_profile')).toHaveLength(1);
  for (const width of [320, 375, 390, 430, 768, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)).toBeLessThanOrEqual(1); }
  await page.screenshot({ path: testInfo.outputPath('workspace-saved-summary.png'), fullPage: true });
});

test('성적 수정 취소는 저장값을 보존하고 저장은 후보·조합을 유지하며 결과를 갱신한다', async ({ page }) => {
  const state = await setup(page); await saveScores(page); await addTarget(page); await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: '지원 조합을 저장했습니다.' })).toBeVisible(); const planId = state.record.lastSavedPlanId;
  await workspaceTab(page, '내 성적').click();
  await page.getByRole('button', { name: '성적 수정', exact: true }).click(); await page.getByRole('textbox', { name: '국어 표준점수', exact: true }).fill('129');
  await workspaceTab(page, '지원 조합').click();
  expect(state.record.profile.scores.exam.kor.std).toBe(130);
  await workspaceTab(page, '내 성적').click();
  await expect(page.getByRole('textbox', { name: '국어 표준점수', exact: true })).toHaveValue('129');
  await page.getByRole('button', { name: '성적 수정 취소', exact: true }).click(); expect(state.record.profile.scores.exam.kor.std).toBe(130);
  await page.getByRole('button', { name: '성적 수정', exact: true }).click(); await page.getByRole('textbox', { name: '국어 표준점수', exact: true }).fill('129');
  await page.getByRole('button', { name: '성적 수정 저장', exact: true }).click();
  await expect(page.getByRole('region', { name: '저장한 내 성적', exact: true })).toContainText('표점 129');
  expect(state.record.lastSavedPlanId).toBe(planId); expect(state.record.plans[0].targets).toHaveLength(1);
  await workspaceTab(page, '지원 조합').click();
  await expect(page.getByRole('region', { name: '자료 기준별 참고 비교', exact: true })).toContainText('709.25');
});

test('이름별 조합을 복제·선택·삭제해도 다른 조합과 성적은 유지한다', async ({ page }) => {
  const state = await setup(page); await saveScores(page); await addTarget(page); await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await expect(page.getByText('지원 조합을 저장했습니다.', { exact: true })).toBeVisible();
  await page.getByText('조합 관리', { exact: true }).click(); await page.getByRole('button', { name: '다른 조합으로 저장', exact: true }).click();
  await page.getByRole('textbox', { name: '새 조합 이름', exact: true }).fill('두 번째 조합'); await page.getByRole('button', { name: '새 조합 저장', exact: true }).click();
  await expect(page.getByText('새 조합으로 저장했습니다.', { exact: true })).toBeVisible(); expect(state.record.plans).toHaveLength(2);
  page.once('dialog', dialog => dialog.accept()); await page.getByRole('button', { name: '조합 삭제', exact: true }).click();
  await expect(page.getByRole('region', { name: '지원 조합 관리' }).getByRole('heading', { name: '기본 조합', exact: true })).toBeVisible(); expect(state.record.plans).toHaveLength(1); expect(state.record.profile.revision).toBe(1);
  await page.reload(); await expect(page.getByRole('combobox', { name: '저장한 조합', exact: true })).toHaveValue(state.record.plans[0].planId);
});

test('저장 응답이 끊겨도 같은 요청으로 재시도해 조합을 중복 생성하지 않는다', async ({ page }) => {
  const state = await setup(page); await saveScores(page); await addTarget(page); state.lostReply = true;
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click(); await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click(); await expect(page.getByText('지원 조합을 저장했습니다.', { exact: true })).toBeVisible();
  const writes = state.calls.filter(row => row.type === 'student_save_calculator_plan'); expect(writes).toHaveLength(2); expect(writes[0].data.requestId).toBe(writes[1].data.requestId);
  expect(state.committedPlans).toBe(1); expect(state.record.plans).toHaveLength(1);
});

test('조회 중에는 빈 폼을 열지 않고 실패 후 재시도로 저장 자료를 읽는다', async ({ page }) => {
  const state = await setup(page, { deferRead: true }); await expect.poll(() => typeof state.readRelease).toBe('function');
  await expect(page.getByText('저장한 성적과 조합을 불러오고 있습니다…', { exact: true })).toBeVisible(); await expect(page.locator('form')).toHaveCount(0);
  state.deferRead = false; state.failRead = true; state.readRelease(); await expect(page.getByRole('button', { name: '저장 자료 다시 불러오기', exact: true })).toBeVisible();
  state.failRead = false; await page.getByRole('button', { name: '저장 자료 다시 불러오기', exact: true }).click(); await expect(page.getByRole('button', { name: '이 성적으로 시작하기', exact: true })).toBeDisabled();
  expect(state.calls.filter(row => row.type.startsWith('student_save_'))).toHaveLength(0);
});

async function addGroupTarget(page, label, track = 1, replace = false) {
  await page.getByRole('navigation', { name: '모집군 선택', exact: true }).getByRole('button', { name: new RegExp(label) }).click();
  const title = `${label} 후보 ${replace ? '바꾸기' : '찾기'}`;
  await page.getByRole('button', { name: title, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: title, exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('searchbox', { name: '대학명 검색', exact: true }).fill('예시');
  await exampleUniversityResult(dialog).click();
  await dialog.getByRole('button', { name: `예시대학교 예시학과 일반전형${track} ${replace ? '후보로 바꾸기' : '후보에 추가'}`, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

test('모바일에서 같은 군 후보를 직접 담고 대표 변경·저장·포트폴리오를 확인한다', async ({ page }) => {
  const state = await setup(page, { grouped: true, multiCandidate: true, approvedRawCutoff: true, csatComponentTrackId: 'TRACK_TEST_2' });
  await expect(workspaceTab(page, '내 성적')).toHaveAttribute('aria-selected', 'true');
  await workspaceTab(page, '포트폴리오').click();
  await expect(page.getByText('성적을 저장하고 지원 후보를 담아주세요.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '내 성적 입력' }).click();
  await saveScores(page);
  await page.setViewportSize({ width: 320, height: 850 });
  const ga = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  const readRepresentative = () => page.getByRole('region', { name: '대표 조합', exact: true }).getByRole('listitem').first();
  await expect(page.getByRole('region', { name: '지원 조합 관리' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '변경사항 저장' })).toHaveCount(0);
  const groups = page.getByRole('tablist', { name: '모집군 선택' });
  const gaTab = groups.getByRole('tab', { name: '가군', exact: true }), naTab = groups.getByRole('tab', { name: '나군', exact: true });
  await expect(gaTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: '다군 지원 후보', exact: true })).toHaveCount(0);
  await gaTab.press('ArrowRight');
  await expect(naTab).toBeFocused();
  await expect(naTab).toHaveAttribute('aria-selected', 'true');
  await expect(ga).toHaveCount(0);
  await expect(page.getByRole('region', { name: '나군 지원 후보', exact: true })).toBeVisible();
  await naTab.press('Home');
  await page.setViewportSize({ width: 1280, height: 850 });
  await expect(ga).toBeVisible();
  await expect(page.getByRole('region', { name: '나군 지원 후보', exact: true })).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 850 });
  expect(state.catalogCalls).toHaveLength(0);
  await ga.getByRole('searchbox', { name: '대학명 검색' }).fill('예시대학교');
  await exampleUniversityResult(ga).click();
  state.deferPlan = true;
  await ga.getByRole('button', { name: /일반전형1 후보에 추가$/ }).click();
  await expect.poll(() => typeof state.planRelease).toBe('function');
  await ga.getByRole('button', { name: /일반전형2 후보에 추가$/ }).click();
  const cards = ga.locator('.jcalc-group-candidates > li');
  await expect(cards).toHaveCount(2);
  await expect(cards.first().getByText('약 75%', { exact: true })).toBeVisible();
  await expect(cards.nth(1).getByText('약 75%', { exact: true })).toBeVisible();
  await expect(cards.first().getByText('720.36점', { exact: true })).toBeHidden();
  const details = cards.nth(1).locator('details.jcalc-candidate-details');
  const disclosure = details.locator('summary').first();
  await expect(disclosure).toHaveAccessibleName(/^펼쳐보기/);
  await disclosure.press('Enter');
  await expect(disclosure).toHaveAccessibleName(/^접기/);
  await expect(cards.nth(1).getByText('726.50점', { exact: true })).toBeVisible();
  const calculations = state.conversionCalls.length;
  await cards.nth(1).getByRole('button', { name: /대표로 선택$/ }).click();
  await expect(cards.nth(1).getByText('대표', { exact: true })).toBeVisible();
  await expect(details).toHaveAttribute('open', '');
  expect(state.conversionCalls).toHaveLength(calculations);
  state.deferPlan = false; state.planRelease();
  await expect.poll(() => state.record.plans[0]?.representatives.ga).toBe(groupedTargets[1].selection.key);
  await expect(page.getByRole('button', { name: '포트폴리오 보기' })).toBeEnabled();
  expect(state.record.plans[0].targets).toHaveLength(2);
  expect(state.record.plans[0].representatives.ga).toBe(groupedTargets[1].selection.key);
  await expect(disclosure).toHaveAccessibleName(/^접기/);
  await page.reload();
  await expect(cards.nth(1).getByText('대표', { exact: true })).toBeVisible();
  await expect(readRepresentative()).toContainText('예시대학교');
  await naTab.click();
  await workspaceTab(page, '포트폴리오').click();
  const portfolio = page.getByRole('region', { name: '나의 정시 포트폴리오' });
  for (const label of ['가군', '나군', '다군']) await expect(portfolio.getByRole('article', { name: `${label} 지원 후보`, exact: true })).toBeVisible();
  await expect(portfolio.locator('.jcalc-portfolio-representative')).toHaveCount(1);
  await expect(portfolio.getByText('726.50점', { exact: true })).toBeVisible();
  await expect(portfolio.getByText('720.36점', { exact: true })).toHaveCount(0);
  const portfolioToggle = portfolio.locator('.jcalc-candidate-details > summary');
  await expect(portfolioToggle).toHaveAccessibleName(/^접기/);
  await portfolioToggle.press('Space');
  await expect(portfolioToggle).toHaveAccessibleName(/^펼쳐보기/);
  await expect(portfolio.getByText('726.50점', { exact: true })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  await portfolio.getByRole('button', { name: '지원 조합으로 돌아가기' }).click();
  await expect(workspaceTab(page, '지원 조합')).toBeFocused();
  await expect(naTab).toHaveAttribute('aria-selected', 'true');
  await gaTab.click();
  await cards.nth(1).getByRole('button', { name: /후보 삭제$/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(readRepresentative()).toContainText('대표 미선택');
});

test('자동 저장의 응답이 끊겨도 같은 요청을 복구한 뒤 새 후보를 이어서 저장한다', async ({ page }) => {
  const state = await setup(page, { grouped: true, multiCandidate: true });
  await saveScores(page);
  const ga = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  await ga.getByRole('searchbox', { name: '대학명 검색' }).fill('예시');
  await exampleUniversityResult(ga).click();
  state.lostReply = true;
  await ga.getByRole('button', { name: /일반전형1 후보에 추가$/ }).click();
  const retry = page.getByRole('button', { name: '저장 다시 시도' });
  await expect(retry).toBeVisible();
  await ga.getByRole('button', { name: /일반전형2 후보에 추가$/ }).click();
  await retry.click();
  await expect(page.getByRole('button', { name: '포트폴리오 보기' })).toBeEnabled();
  const saves = state.calls.filter(call => call.type === 'student_save_calculator_plan');
  expect(saves).toHaveLength(3);
  expect(saves[1].data).toEqual(saves[0].data);
  expect(saves[2].data.expectedPlanRevision).toBe(1);
  expect(state.record.plans).toHaveLength(1);
  expect(state.record.plans[0].targets).toEqual(groupedTargets.slice(0, 2));
});

test('조합 선택과 새 조합의 높이가 일치하고 이름만 저장해도 후보 초안이 유지된다', async ({ page }) => {
  const state = await setup(page, { grouped: true });
  await saveScores(page);
  const emptyToolbar = page.getByRole('region', { name: '지원 조합 관리' });
  await expect(emptyToolbar.getByText('저장한 조합 없음')).toBeVisible();
  await expect(emptyToolbar.getByRole('combobox', { name: '저장한 조합' })).toHaveCount(0);
  await addGroupTarget(page, '가군');
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await expect(page.getByRole('button', { name: '포트폴리오 보기' })).toBeEnabled();
  const before = structuredClone(state.record.plans[0]);
  const toolbar = page.getByRole('region', { name: '지원 조합 관리' });
  const select = toolbar.getByRole('combobox', { name: '저장한 조합' }), create = toolbar.getByRole('button', { name: '＋ 새 조합' });
  for (const width of [320, 430, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const [selection, button] = await Promise.all([select.boundingBox(), create.boundingBox()]);
    expect(Math.abs(selection.height - button.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(selection.y - button.y)).toBeLessThanOrEqual(1);
    expect(selection.height).toBeGreaterThanOrEqual(48);
  }
  await addGroupTarget(page, '가군', 2, true);
  const candidate = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  await expect(candidate).toContainText('일반전형2');
  await expect(candidate).toContainText('710.25점');
  const count = state.conversionCalls.length;
  await toolbar.getByRole('button', { name: '이름 변경' }).click();
  const input = toolbar.getByRole('textbox', { name: '조합 이름' });
  await expect(input).toBeFocused(); await input.fill('내 지원안'); await input.press('Enter');
  await expect(toolbar.getByRole('heading', { name: '내 지원안' })).toBeVisible();
  await expect(select.locator('option:checked')).toHaveText('내 지원안');
  expect(state.record.plans[0]).toMatchObject({ planId: before.planId, targets: before.targets, representatives: before.representatives, name: '내 지원안' });
  expect(state.conversionCalls).toHaveLength(count);
  await expect(candidate).toContainText('일반전형2');
  await expect(toolbar.getByRole('button', { name: '변경사항 저장' })).toBeEnabled();
});

test('한 군 교체와 재시도는 다른 군의 점수와 요청에 영향을 주지 않는다', async ({ page }) => {
  const state = await setup(page, { grouped: true });
  await saveScores(page); await page.setViewportSize({ width: 1440, height: 900 });
  const [ga, na, da] = ['가군', '나군', '다군'].map(label => page.getByRole('region', { name: `${label} 지원 후보`, exact: true }));
  for (const [label, region] of [['가군', ga], ['나군', na], ['다군', da]]) {
    await addGroupTarget(page, label); await expect(region).toContainText('710.25점');
  }
  state.deferConversion = true;
  await addGroupTarget(page, '가군', 2, true);
  await expect.poll(() => typeof state.conversionRelease).toBe('function');
  expect(state.conversionCalls.at(-1)).toEqual([groupedTargets[1]]);
  await expect(ga).toContainText('가군 후보를 계산하고 있습니다');
  for (const region of [na, da]) {
    await expect(region).toContainText('710.25점'); await expect(region).not.toContainText('계산하고 있습니다');
  }
  state.failConversion = true; state.deferConversion = false; state.conversionRelease();
  const retry = ga.getByRole('button', { name: '가군 후보 다시 계산' });
  await expect(retry).toBeVisible(); state.failConversion = false; await retry.click();
  await expect(ga).toContainText('710.25점'); expect(state.conversionCalls.at(-1)).toEqual([groupedTargets[1]]);
});

test('군별로 같은 이름의 모집단위를 구별하고 한 자리씩 교체·저장·복원·삭제한다', async ({ page }, testInfo) => {
  const state = await setup(page, { grouped: true }); await saveScores(page);
  for (const label of ['가군', '나군', '다군']) await addGroupTarget(page, label);
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await expect(page.getByText('지원 조합을 저장했습니다.', { exact: true })).toBeVisible();
  await addGroupTarget(page, '가군', 2, true);
  const ga = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  await expect(ga.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await expect(page.getByText('지원 조합을 저장했습니다.', { exact: true })).toBeVisible();
  expect(state.record.plans[0].targets).toHaveLength(3); expect(state.record.plans[0].representatives).toEqual({ ga: groupedTargets[1].selection.key, na: groupedTargets[2].selection.key, da: groupedTargets[4].selection.key });
  expect(state.record.plans[0].previousTargets).toEqual([groupedTargets[0]]);
  await page.reload(); await expect(page.getByRole('region', { name: '군별 지원 조합', exact: true })).toBeVisible();
  await expect(ga.getByRole('listitem')).toHaveCount(1); await expect(ga).toContainText('일반전형2');
  await expect(page.getByText('이전에 저장한 후보 (1)', { exact: true })).toBeVisible();
  for (const width of [320, 375, 430, 768, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)).toBeLessThanOrEqual(1); }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('navigation', { name: '모집군 선택', exact: true }).getByRole('button', { name: /나군/ }).click();
  await expect(ga).toBeHidden(); await expect(page.getByRole('region', { name: '나군 지원 후보', exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('grouped-mobile.png'), fullPage: true });
  await page.getByRole('navigation', { name: '모집군 선택', exact: true }).getByRole('button', { name: /가군/ }).click();
  await ga.getByRole('button', { name: '가군 예시대학교 예시학과 후보 삭제', exact: true }).click();
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await expect(page.getByText('지원 조합을 저장했습니다.', { exact: true })).toBeVisible(); expect(state.record.plans[0].representatives.ga).toBeNull(); expect(state.record.plans[0].targets).toHaveLength(2);
});

test('탭 복귀 이용권 조회가 일시 실패해도 재확인 후 저장 전 후보가 복원된다', async ({ page }) => {
  const state = await setup(page, { grouped: true }); await saveScores(page); await addGroupTarget(page, '가군');
  const ga = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  await expect(ga).toContainText('일반전형1');
  state.failAccess = true;
  await page.clock.setFixedTime(new Date(await page.evaluate(() => Date.now()) + 31_000));
  await page.evaluate(() => dispatchEvent(new Event('focus')));
  await expect(page.getByRole('heading', { name: '이용 정보를 확인하지 못했습니다.', exact: true })).toBeVisible();
  await expect(ga).toBeHidden();
  state.failAccess = false;
  await page.getByRole('button', { name: '다시 시도', exact: true }).click();
  await expect(ga).toContainText('일반전형1');
  await expect(page.getByRole('button', { name: '변경사항 저장', exact: true })).toBeEnabled();
  expect(state.committedPlans).toBe(0);
});

test('기존 후보는 군 미분류로 보존하고 정확한 선택으로 교체한다', async ({ page }) => {
  const value = empty(); Object.assign(value, { revision: 1, updatedAt: at, status: 'saved', profile: { revision: 1, scores: raw, updatedAt: at }, consentAccepted: true, canDelete: true,
    plans: [{ planId: 'PLAN_LEGACY_1', revision: 1, name: '기존 조합', targets: [{ university: '예시대학교', major: '예시학과' }], updatedAt: at }], lastSavedPlanId: 'PLAN_LEGACY_1' });
  const state = await setup(page, { grouped: true, record: value });
  const archive = page.getByText('이전에 저장한 후보 (1)', { exact: true });
  await expect(archive).toBeVisible();
  for (const label of ['가군', '나군', '다군']) await expect(page.getByRole('region', { name: `${label} 지원 후보`, exact: true }).getByRole('listitem')).toHaveCount(0);
  await addGroupTarget(page, '가군'); await expect(archive).toBeVisible();
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click(); await expect(page.getByText('지원 조합을 저장했습니다.', { exact: true })).toBeVisible();
  expect(state.record.plans[0].targets).toEqual([groupedTargets[0]]);
  expect(state.record.plans[0].previousTargets).toEqual([{ university: '예시대학교', major: '예시학과' }]);
  await page.reload(); await archive.click(); await expect(page.getByText('모집군을 확인하려면 군별 검색에서 다시 찾아보세요.')).toBeVisible();
});

test('저장한 지원 후보를 포트폴리오로 보고 돌아와도 성적·조합을 변경하지 않는다', async ({ page }, testInfo) => {
  const state = await setup(page, { grouped: true }); await saveScores(page);
  const open = page.getByRole('button', { name: '포트폴리오 보기', exact: true }); await expect(open).toBeDisabled();
  await addGroupTarget(page, '가군'); await expect(open).toBeDisabled();
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click(); await expect(open).toBeEnabled();
  const saved = structuredClone(state.record), writes = state.calls.filter(row => row.type.startsWith('student_save_')).length;
  await open.click(); const portfolio = page.getByRole('region', { name: '나의 정시 포트폴리오', exact: true }); await expect(portfolio).toBeVisible();
  await expect(portfolio.getByRole('heading', { name: '나의 정시 포트폴리오', exact: true })).toBeFocused();
  const ga = portfolio.getByRole('article', { name: '가군 지원 후보', exact: true });
  await expect(ga).toContainText('710.25점'); await expect(ga).toContainText('산출 보류'); await expect(ga.getByLabel('지원 단계: 판단 대기', { exact: true })).toBeVisible();
  await expect(ga.locator('.jcalc-forecast-badge')).toHaveAttribute('data-risk', 'unavailable');
  await expect(portfolio.getByRole('article', { name: '나군 지원 후보', exact: true })).toContainText('미선택');
  await expect(portfolio.getByRole('article', { name: '다군 지원 후보', exact: true })).toContainText('미선택');
  await expect(portfolio).toContainText('참고 환산점수'); await expect(portfolio).toContainText('실제 합격 확률이 아닙니다');
  for (const width of [320, 375, 430, 768, 1440]) { await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)).toBeLessThanOrEqual(1); }
  await page.screenshot({ path: testInfo.outputPath('portfolio-partial.png'), fullPage: true });
  await portfolio.getByRole('button', { name: '지원 조합으로 돌아가기', exact: true }).click(); await expect(portfolio).toHaveCount(0); await expect(open).toBeEnabled();
  expect(state.record).toEqual(saved); expect(state.calls.filter(row => row.type.startsWith('student_save_'))).toHaveLength(writes);
});

for (const [university, campusName, trackName, personalScore, text] of [
  ['연세대학교', '신촌캠퍼스(서울)', '일반전형', 725.2489, '725.2489점'],
  ['한양대학교', '서울', '수능(가군 일반)', 721.25, '수능 환산점수만 표시 · 학생부 10% 미포함']
]) test(`${university} 수능 반영점수 표시 기준을 저장한 지원 후보에 적용한다`, async ({ page }) => {
  const first = groupedTargets[0];
  const target = { ...first, university, selection: { ...first.selection, universityName: university, campusName, trackName } };
  const plan = { planId: 'PLAN_TEST_1', revision: 1, name: '가군 비교', targets: [target],
    representatives: { ga: target.selection.key, na: null, da: null }, updatedAt: at };
  await setup(page, { grouped: true, multiCandidate: true, approvedRawCutoff: true, personalScore,
    catalogTargets: [target], csatComponentTrackId: target.selection.trackId,
    record: { ...empty(), status: 'saved', updatedAt: at, revision: 1, consentAccepted: true, canDelete: true,
      profile: { revision: 1, updatedAt: at, scores: calculatorLegacyDraft('').confirmed }, plans: [plan], lastSavedPlanId: plan.planId } });
  const card = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  const disclosure = card.locator('details.jcalc-candidate-details > summary');
  await expect(disclosure).toHaveAccessibleName(/^펼쳐보기/);
  await disclosure.click();
  await expect(disclosure).toHaveAccessibleName(/^접기/);
  await expect(card.getByText(text, { exact: true })).toBeVisible();
  await expect(card).not.toContainText('학생부 만점');
  await workspaceTab(page, '포트폴리오').click();
  const portfolio = page.getByRole('region', { name: '나의 정시 포트폴리오' });
  await expect(portfolio.getByRole('article', { name: '가군 지원 후보', exact: true }).getByText(text, { exact: true })).toBeVisible();
});

test('가채점의 승인된 두 컷과 지원 단계를 계산기와 포트폴리오에 표시한다', async ({ page }) => {
  await setup(page, { grouped: true, approvedRawCutoff: true, record: { ...empty(), status: 'saved', revision: 1, updatedAt: at, consentAccepted: true, canDelete: true,
    profile: { revision: 1, updatedAt: at, scores: raw } } });
  await addGroupTarget(page, '가군'); await addGroupTarget(page, '나군');
  await page.getByRole('navigation', { name: '모집군 선택' }).getByRole('button', { name: /가군/ }).click();
  const gaCandidate = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  await expect(gaCandidate.getByText('가채점 환산점수', { exact: true })).toBeVisible();
  for (const score of ['720.36점', '700.00점', '715.00점']) {
    await expect(gaCandidate.getByText(score, { exact: true })).toBeVisible();
  }
  await expect(gaCandidate.getByLabel('지원 단계: 안정', { exact: true })).toBeVisible();
  const graph = gaCandidate.getByRole('img', { name: /^점수 위치 비교/ });
  await expect(graph).toBeVisible();
  await expect(graph).toHaveAccessibleName(/내 점수 720\.36점.*\+20\.36점.*\+5\.36점/);
  await expect(graph).toHaveAttribute('data-risk', 'stable');
  const chart = graph.locator('.jcalc-card-score-chart');
  const markers = ['pass', 'registered', 'own'].map(name => chart.locator(`[data-marker="${name}"]`));
  await expect(graph.getByText('내 점수', { exact: true })).toBeVisible();
  await expect(gaCandidate.locator('.jcalc-basic-result-card')).toHaveCSS('border-left-width', '5px');
  await expect(chart).toHaveCSS('height', '10px');
  await expect(markers[0]).toHaveCSS('background-color', 'rgb(59, 130, 246)');
  await expect(markers[1]).toHaveCSS('background-color', 'rgb(16, 185, 129)');
  await expect(chart.locator('.jcalc-card-score-fill')).toHaveCSS('background-color', 'rgb(16, 185, 129)');
  await expect(markers[2]).not.toHaveAttribute('data-offscale');
  await expect(gaCandidate.getByText('약 75% (72~78%)', { exact: true })).toBeVisible();
  await expect(gaCandidate.getByText('2026학년도 최종등록자 70% 컷', { exact: true })).toHaveCount(0);
  const notes = gaCandidate.getByText(/지원 단계는 실제 합격 확률이 아닙니다/);
  await expect(notes).toHaveCount(1);
  await expect(notes).toBeHidden();
  const cautions = gaCandidate.getByText('주의사항', { exact: true });
  const remove = gaCandidate.getByRole('button', { name: /후보 삭제$/ });
  const initialViewport = page.viewportSize();
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const chartBox = await chart.boundingBox();
    expect(chartBox.width).toBeGreaterThan(0);
    const actualPositions = await Promise.all(markers.map(async marker => {
      const box = await marker.boundingBox();
      return (box.x + box.width / 2 - chartBox.x) / chartBox.width * 100;
    }));
    [36, 64, 74.0053].forEach((expected, index) => expect(Math.abs(actualPositions[index] - expected)).toBeLessThan(0.6));
    const [cautionBox, removeBox] = await Promise.all([cautions.boundingBox(), remove.boundingBox()]);
    expect(Math.abs(cautionBox.y - removeBox.y)).toBeLessThanOrEqual(1);
    expect(cautionBox.x + cautionBox.width).toBeLessThan(removeBox.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize(initialViewport);
  await cautions.click();
  await expect(notes).toBeVisible();
  await cautions.click();
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await page.getByRole('button', { name: '포트폴리오 보기', exact: true }).click();
  const portfolio = page.getByRole('region', { name: '나의 정시 포트폴리오', exact: true });
  const ga = portfolio.getByRole('article', { name: '가군 지원 후보', exact: true });
  await expect(ga).toContainText('720.36점');
  await expect(ga).toContainText('700.00점');
  await expect(ga.getByText('715.00점', { exact: true })).toBeHidden();
  await ga.getByText('상세 보기', { exact: true }).click();
  await expect(ga.getByText('715.00점', { exact: true })).toBeVisible();
  await expect(ga.getByLabel('지원 단계: 안정', { exact: true })).toBeVisible();
  await expect(portfolio.getByRole('article', { name: '나군 지원 후보', exact: true })).toContainText('산출 보류');
});

test('지역인재 모집 미표기는 공고일을 보여 주고 합격확률을 제시하지 않는다', async ({ page }) => {
  await setup(page, { grouped: true, referenceMissingGroups: ['ga'], unlistedAsOf: '2026-12-30',
    selectionNotices: { ga: 'SELECTION_CARRYOVER_ONLY' } });
  await saveScores(page);
  await addGroupTarget(page, '가군');
  const candidate = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  await expect(candidate.getByLabel('지원 단계: 지역인재 모집 미표기', { exact: true })).toBeVisible();
  await expect(candidate).toContainText('2026-12-30 공고');
  await expect(candidate).not.toContainText(/수시 이월 대기중|추정 합격 가능성|모집 인원 0명/);
});

test('확정 모집 후보에서 내 환산점수와 예상 합격 컷·70% 컷을 함께 본다', async ({ page }) => {
  await setup(page, { grouped: true, referenceMissingGroups: ['ga'],
    carryover: { state: 'offered', capacity: 2, asOf: '2026-12-31', convertedScore: 293.5,
      pass: 233.282, passSource: 'workbook', estimated70: 236.015, method70: 'same_scale' } });
  await saveScores(page);
  await addGroupTarget(page, '가군');
  const candidate = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  for (const label of ['모집 확정 · 2명', '293.50점', '233.28점', '236.01점', '예상 등록자 70% 컷'])
    await expect(candidate).toContainText(label);
});

test('수시 이월과 학생부 전형의 실제 수능 최저 결과를 지원 조합과 포트폴리오에 표시한다', async ({ page }) => {
  await setup(page, { grouped: true, referenceMissingGroups: ['ga', 'da'],
    selectionNotices: { ga: 'SELECTION_CARRYOVER_ONLY', da: 'CSAT_MINIMUM_MET' } });
  await saveScores(page);
  const outcomes = [
    ['가군', '모집인원 미확정', /최종 정시 모집인원/],
    ['다군', '수능 최저 충족', /학생부 100%/]
  ];
  for (const [group, label, note] of outcomes) {
    await addGroupTarget(page, group);
    const candidate = page.getByRole('region', { name: `${group} 지원 후보`, exact: true });
    await expect(candidate.getByLabel(`지원 단계: ${label}`, { exact: true })).toBeVisible();
    await expect(candidate).toContainText(note);
    await expect(candidate).not.toContainText(/판단 대기|산출 보류/);
  }
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await page.getByRole('button', { name: '포트폴리오 보기', exact: true }).click();
  const portfolio = page.getByRole('region', { name: '나의 정시 포트폴리오', exact: true });
  for (const [group, label, note] of outcomes) {
    const card = portfolio.getByRole('article', { name: `${group} 지원 후보`, exact: true });
    await expect(card.getByLabel(`지원 단계: ${label}`, { exact: true })).toBeVisible();
    await expect(card.getByText(note)).toBeHidden();
    await card.getByText('상세 보기', { exact: true }).click();
    await expect(card.getByText(note)).toBeVisible();
    await expect(card).not.toContainText(/판단 대기|산출 보류/);
  }
});

test('입결 자료 보류 전형의 검색, 저장 및 포트폴리오에 보류 사유를 표시한다', async ({ page }) => {
  const target = groupedTargets[0];
  const state = await setup(page, { grouped: true, holdSelectionKey: target.selection.key, externalCutoff: true,
    referenceMissingGroups: ['ga'], selectionNotices: { ga: 'SELECTION_EXTERNAL_REFERENCE_PENDING' } });
  await saveScores(page);
  await page.getByRole('navigation', { name: '모집군 선택', exact: true }).getByRole('button', { name: /가군/ }).click();
  await page.getByRole('button', { name: '가군 후보 찾기', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '가군 후보 찾기', exact: true });
  await dialog.getByRole('searchbox', { name: '대학명 검색', exact: true }).fill('예시');
  await exampleUniversityResult(dialog).click();
  const heldButton = { name: '예시대학교 예시학과 일반전형1 후보에 추가', exact: true };
  const regularButton = { name: '예시대학교 예시학과 일반전형2 후보에 추가', exact: true };
  const held = dialog.getByRole('listitem').filter({ has: page.getByRole('button', heldButton) });
  const regular = dialog.getByRole('listitem').filter({ has: page.getByRole('button', regularButton) });
  await expect(held.getByText('입결 자료 확인 중', { exact: true })).toBeVisible();
  await expect(regular).toBeVisible();
  await expect(regular.getByText('입결 자료 확인 중', { exact: true })).toHaveCount(0);
  await held.getByRole('button', heldButton).click();

  const label = '지원 단계: 입결 자료 확인 중';
  const note = /계산과 추천을 보류합니다/;
  const cutoff = /합격 참고선|70% 컷|855\.53점/;
  const candidate = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  await expect(candidate.getByLabel(label, { exact: true })).toBeVisible();
  await expect(candidate).toContainText(note);
  await expect(candidate).not.toContainText(cutoff);
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  await page.getByRole('button', { name: '포트폴리오 보기', exact: true }).click();
  const card = page.getByRole('region', { name: '나의 정시 포트폴리오', exact: true })
    .getByRole('article', { name: '가군 지원 후보', exact: true });
  await expect(card.getByLabel(label, { exact: true })).toBeVisible();
  await card.getByText('상세 보기', { exact: true }).click();
  await expect(card).toContainText(note);
  await expect(card).not.toContainText(cutoff);
  await expect(card.getByText('—', { exact: true })).toHaveCount(2);
  expect(state.record.plans[0].targets).toEqual([target]);
});

test('저장된 제외 전형은 재접속 후에도 계산 제외 사유를 표시한다', async ({ page }) => {
  const target = groupedTargets[0];
  const plan = { planId: 'PLAN_EXCLUDED_1', revision: 1, name: '기존 지원 조합', targets: [target],
    representatives: { ga: target.selection.key, na: null, da: null }, updatedAt: at };
  const record = { ...empty(), revision: 1, updatedAt: at, status: 'saved',
    profile: { revision: 1, scores: raw, updatedAt: at }, plans: [plan], lastSavedPlanId: plan.planId, consentAccepted: true, canDelete: true };
  const state = await setup(page, { record, grouped: true, referenceMissingGroups: ['ga'],
    selectionNotices: { ga: 'SELECTION_SCORE_POLICY_UNCONFIRMED' } });
  const candidate = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  const label = '지원 단계: 현재 계산 대상 제외';
  const note = /대학의 환산 규정 확인이 남아 있습니다/;
  await expect(candidate.getByLabel(label, { exact: true })).toBeVisible();
  await expect(candidate).toContainText(note);
  await expect(candidate).not.toContainText(/판단 대기|산출 보류|예상 합격 컷/);

  await page.getByRole('button', { name: '포트폴리오 보기', exact: true }).click();
  const portfolio = page.getByRole('region', { name: '나의 정시 포트폴리오', exact: true });
  const card = portfolio.getByRole('article', { name: '가군 지원 후보', exact: true });
  await expect(card.getByLabel(label, { exact: true })).toBeVisible();
  await card.getByText('상세 보기', { exact: true }).click();
  await expect(card.getByText(note)).toBeVisible();
  await expect(card).not.toContainText(/판단 대기|산출 보류/);

  await page.reload();
  await expect(candidate.getByLabel(label, { exact: true })).toBeVisible();
  expect(state.record.plans[0].targets[0].selection.key).toBe(target.selection.key);
  expect(state.calls.filter(call => call.type.startsWith('student_save_'))).toHaveLength(0);
});

test('환산 대기 전형의 지원 조합과 포트폴리오에 참고 점수만 표시한다', async ({ page }) => {
  const target = groupedTargets[0];
  const plan = { planId: 'PLAN_EXTERNAL_1', revision: 1, name: '외부 점수 참고 조합', targets: [target],
    representatives: { ga: target.selection.key, na: null, da: null }, updatedAt: at };
  const record = { ...empty(), revision: 1, updatedAt: at, status: 'saved',
    profile: { revision: 1, scores: raw, updatedAt: at }, plans: [plan], lastSavedPlanId: plan.planId, consentAccepted: true, canDelete: true };
  await setup(page, { record, grouped: true, externalCutoff: true, referenceMissingGroups: ['ga'],
    selectionNotices: { ga: 'SELECTION_SCORE_POLICY_UNCONFIRMED' } });
  const candidate = page.getByRole('region', { name: '가군 지원 후보', exact: true });
  await expect(candidate.getByText('합격 참고선', { exact: true })).toBeVisible();
  await expect(candidate.getByText('약 855.53점', { exact: true })).toBeVisible();
  await expect(candidate).not.toContainText(/자료 출처|외부 자료|외부 추정/);
  await expect(candidate).not.toContainText(/70% 컷|내 점수 차이|추정 합격 가능성/);

  await page.getByRole('button', { name: '포트폴리오 보기', exact: true }).click();
  const portfolio = page.getByRole('region', { name: '나의 정시 포트폴리오', exact: true });
  const card = portfolio.getByRole('article', { name: '가군 지원 후보', exact: true });
  await expect(card.getByText('합격 참고선', { exact: true })).toBeVisible();
  await expect(card.getByText('약 855.53점', { exact: true })).toBeVisible();
  await expect(card).not.toContainText(/자료 출처|외부 자료|외부 추정/);
});

test('비교 보류인 군도 보존하며 성적 수정 후 이전 계산으로 포트폴리오를 열지 않는다', async ({ page }) => {
  const state = await setup(page, { grouped: true, referenceMissingGroups: ['na'] }); await saveScores(page);
  await addGroupTarget(page, '가군'); await addGroupTarget(page, '나군'); await page.getByRole('button', { name: '변경사항 저장', exact: true }).click();
  const open = page.getByRole('button', { name: '포트폴리오 보기', exact: true }); await expect(open).toBeEnabled(); await open.click();
  const portfolio = page.getByRole('region', { name: '나의 정시 포트폴리오', exact: true }), na = portfolio.getByRole('article', { name: '나군 지원 후보', exact: true });
  await expect(na).toContainText('판단 대기'); await expect(na.locator('[aria-current="true"]')).toHaveCount(0); await expect(na).not.toContainText('710.25');
  await portfolio.getByRole('button', { name: '지원 조합으로 돌아가기', exact: true }).click();
  await workspaceTab(page, '내 성적').click();
  await page.getByRole('button', { name: '성적 수정', exact: true }).click(); await page.getByRole('textbox', { name: '국어 표준점수', exact: true }).fill('129');
  state.deferConversion = true; await page.getByRole('button', { name: '성적 수정 저장', exact: true }).click();
  await expect(page.getByRole('region', { name: '저장한 내 성적', exact: true })).toContainText('표점 129');
  await workspaceTab(page, '포트폴리오').click();
  await expect(page.getByText('대표 후보의 계산을 기다리고 있습니다.', { exact: true })).toBeVisible();
  await expect(portfolio).toHaveCount(0);
  await workspaceTab(page, '지원 조합').click(); await expect(open).toBeDisabled();
  await expect.poll(() => typeof state.conversionRelease).toBe('function'); state.deferConversion = false; state.conversionRelease();
  await expect(open).toBeEnabled(); await open.click(); await expect(portfolio.getByRole('article', { name: '가군 지원 후보', exact: true })).toContainText('709.25점');
  expect(state.record.plans[0].targets).toHaveLength(2); expect(state.record.profile.revision).toBe(2);
});

async function openExportPortfolio(page) {
  const state = await setup(page, { grouped: true }); await saveScores(page); await addGroupTarget(page, '가군');
  await page.getByRole('button', { name: '변경사항 저장', exact: true }).click(); await page.getByRole('button', { name: '포트폴리오 보기', exact: true }).click();
  const region = page.getByRole('region', { name: '나의 정시 포트폴리오', exact: true }); await expect(region).toBeVisible(); return { state, region };
}
async function receivePng(download, testInfo, filename) {
  expect(download.suggestedFilename().normalize('NFC')).toBe('StudyCrack_2027_정시_포트폴리오.png');
  const path = testInfo.outputPath(filename); await download.saveAs(path); const bytes = await readFile(path);
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]); expect(bytes.readUInt32BE(16)).toBe(1080);
  expect(bytes.readUInt32BE(20)).toBeGreaterThan(400); expect(bytes.readUInt32BE(20)).toBeLessThan(900);
  return createHash('sha256').update(bytes).digest('hex');
}

test('실제 PNG는 모바일·데스크톱 화면 크기와 관계없이 같은1080px 이미지로 저장된다', async ({ page }, testInfo) => {
  const { state, region } = await openExportPortfolio(page), saved = structuredClone(state.record), save = region.getByRole('button', { name: 'PNG 저장', exact: true });
  await expect(save).toBeEnabled(); let digest;
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 }); expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth)).toBeLessThanOrEqual(1);
    const pending = page.waitForEvent('download'); await save.click(); const hash = await receivePng(await pending, testInfo, `portfolio-${width}.png`);
    if (digest) expect(hash).toBe(digest); digest = hash;
  }
  expect(state.record).toEqual(saved); await expect(region).toContainText('PNG 저장을 요청했습니다.');
});

async function mockImageClipboard(page) {
  await page.addInitScript(() => {
    const state = { calls: 0, mode: 'defer', blob: null }; window.__imageClipboard = state;
    window.ClipboardItem = class { constructor(values) { this.values = values; } static supports(type) { return type === 'image/png'; } };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write(items) {
      state.calls++; state.blob = items[0].values['image/png'];
      if (state.mode === 'reject') return Promise.reject(new Error('NotAllowedError'));
      return new Promise((resolve, reject) => { state.resolve = resolve; state.reject = reject; });
    } } });
  });
}

test('복사는 실제 PNG 쓰기 응답 뒤에만 성공하며 거절되면 동일 Blob을 저장한다', async ({ page }, testInfo) => {
  await mockImageClipboard(page); const { region } = await openExportPortfolio(page), copy = region.getByRole('button', { name: '이미지 복사', exact: true }); await expect(copy).toBeEnabled();
  await copy.click(); await expect(copy).toBeDisabled(); await expect(region).toContainText('이미지를 복사하고 있습니다…'); await expect(region).not.toContainText('포트폴리오 이미지를 복사했습니다.');
  expect(await page.evaluate(() => window.__imageClipboard.calls)).toBe(1);
  const digest = await page.evaluate(async () => { const state = window.__imageClipboard, bytes = await state.blob.arrayBuffer(), hash = await crypto.subtle.digest('SHA-256', bytes); state.resolve(); return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join(''); });
  await expect(region).toContainText('포트폴리오 이미지를 복사했습니다.'); await expect(copy).toBeEnabled();
  await page.evaluate(() => { window.__imageClipboard.mode = 'reject'; });
  const pending = page.waitForEvent('download'); await copy.click(); expect(await receivePng(await pending, testInfo, 'portfolio-copy-fallback.png')).toBe(digest);
  await expect(region).toContainText('이미지를 복사할 수 없어 PNG 저장을 요청했습니다.');
});

test('복사 대기 중 화면을 나가면 늦은 거절로 이전 이미지를 자동 저장하지 않는다', async ({ page }) => {
  await mockImageClipboard(page); const { region } = await openExportPortfolio(page), downloads = []; page.on('download', download => downloads.push(download));
  const copy = region.getByRole('button', { name: '이미지 복사', exact: true }); await expect(copy).toBeEnabled(); await copy.click();
  await region.getByRole('button', { name: '지원 조합으로 돌아가기', exact: true }).click();
  await page.evaluate(async () => { window.__imageClipboard.reject(new Error('NotAllowedError')); for (let n = 0; n < 10; n++) await Promise.resolve(); });
  await expect(region).toHaveCount(0); expect(downloads).toHaveLength(0); await expect(page.getByText('포트폴리오 이미지를 복사했습니다.', { exact: true })).toHaveCount(0);
});

test('필수 글꼴 준비 실패는 성공이나 빈 이미지로 숨기지 않고 재시도한다', async ({ page }) => {
  await page.addInitScript(() => { window.__originalFontLoad = document.fonts.load.bind(document.fonts); document.fonts.load = () => Promise.reject(new Error('필수 글꼴을 불러오지 못했습니다.')); });
  const { region } = await openExportPortfolio(page); await expect(region.getByRole('button', { name: '이미지 다시 준비', exact: true })).toBeVisible(); await expect(region.getByRole('button', { name: 'PNG 저장', exact: true })).toBeDisabled();
  await page.evaluate(() => { document.fonts.load = window.__originalFontLoad; }); await region.getByRole('button', { name: '이미지 다시 준비', exact: true }).click(); await expect(region.getByRole('button', { name: 'PNG 저장', exact: true })).toBeEnabled();
});


test('군별 대학 안내는 두 열 모달에서 현재 군 학과만 보여준다', async ({ page }) => {
  const state = await setup(page, { grouped: true, multiCandidate: true, recommendations: true }); await saveScores(page); const saved = structuredClone(state.record);
  await page.setViewportSize({ width: 320, height: 800 });
  const ga = page.getByRole('region', { name: '가군 지원 후보', exact: true }), trigger = ga.getByRole('button', { name: '분석 가능한 대학 보기', exact: true });
  await trigger.click(); const dialog = page.getByRole('dialog', { name: '가군 분석 가능한 대학', exact: true });
  const schools = dialog.getByRole('region', { name: '대학 목록' }), units = dialog.getByRole('region', { name: '학과 목록' });
  await expect(schools.getByRole('button', { name: '예시대학교' })).toBeVisible();
  expect(state.catalogCalls.every(call => call.view === 'universities')).toBe(true);
  await expect(units).toContainText('대학을 선택해주세요.');
  await schools.getByRole('button', { name: '예시대학교' }).click();
  await expect(units.getByRole('listitem')).toHaveCount(2);
  await expect(units.getByRole('listitem').first()).toContainText('예시학과');
  await expect(units.getByRole('button')).toHaveCount(0);
  expect((await schools.boundingBox()).x).toBeLessThan((await units.boundingBox()).x);
  expect(state.catalogCalls.at(-1)).toMatchObject({ admissionGroup: 'ga', view: 'units', universityKey: 'UNIV_' + '1'.repeat(32) });
  expect(state.recommendationCalls).toBeUndefined();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0); await expect(trigger).toBeFocused(); expect(state.record).toEqual(saved);
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
});

test('직접 검색은 검색어가 있을 때만 대학 목록을 조회한다', async ({ page }) => {
  const state = await setup(page, { grouped: true }); await saveScores(page);
  await page.clock.install();
  await page.getByRole('button', { name: '가군 후보 찾기', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '가군 후보 찾기', exact: true });
  const search = dialog.getByRole('searchbox', { name: '대학명 검색', exact: true });
  await expect(search).toBeFocused();
  await search.fill('  '); await page.clock.fastForward(350);
  await expect(dialog.getByText('대학명을 입력하면 검색 결과가 표시됩니다.')).toBeVisible();
  expect(state.catalogCalls).toHaveLength(0);
  await search.fill('예시'); await page.clock.fastForward(350);
  await expect(exampleUniversityResult(dialog)).toBeVisible();
  await search.clear(); await page.clock.fastForward(350);
  await expect(exampleUniversityResult(dialog)).toHaveCount(0);
  expect(state.catalogCalls).toMatchObject([{ admissionGroup: 'ga', view: 'universities', query: '예시' }]);
});

test('조회 전용 전형은 학과 선택과 재진입에서 수능 반영분과 미반영을 구분한다', async ({page}, testInfo) => {
  await page.setViewportSize({width: 360, height: 780});
  const [base, part] = groupedTargets;
  const practical = {...part, major:'예시실기학과', admissionUnitId:'UNIT_TEST_GA_3',
    selection:{...part.selection, unitName:'예시실기학과', key:'PICK_'+'9'.repeat(32), trackName:'실기전형', trackId:'TRACK_TEST_3'}};
  const first = {method:'csat_practice', initialSeats:5};
  const other = {method:'practice', initialSeats:0};
  const catalogTargets = [base, {...part,programInfo:first}, {...practical,programInfo:other}];
  const plan = {planId:'PLAN_TEST_1', revision:1, name:'가군 비교', targets:[base],
    representatives:{ga:base.selection.key, na:null, da:null}, updatedAt:at};
  const state = await setup(page, {grouped:true, multiCandidate:true, catalogTargets, officialScoreboardAvailable:true,
    programs:{[part.selection.key]:{...first,score:17.87},[practical.selection.key]:other},
    record:{...empty(), status:'saved', updatedAt:at, revision:1, consentAccepted:true, canDelete:true,
      profile:{revision:1, updatedAt:at, scores:calculatorLegacyDraft('fixture').confirmed}, plans:[plan], lastSavedPlanId:plan.planId}});
  const group = page.getByRole('region',{name:'가군 지원 후보',exact:true});
  const results = group.getByRole('list',{name:'학과 검색 결과',exact:true});
  await group.getByRole('searchbox',{name:'대학명 검색'}).fill('예시대학교');
  await exampleUniversityResult(group).click();
  await expect(results).toContainText('수능 반영분만');
  await expect(results).toContainText('모집인원 미확정 · 수능 미반영');
  await results.getByRole('button',{name:/일반전형2 후보에 추가$/}).click();
  await expect.poll(()=>state.record.plans[0].targets.length).toBe(2);
  await results.getByRole('button',{name:/실기전형 후보에 추가$/}).click();
  await expect.poll(()=>state.record.plans[0].targets.length).toBe(3);
  await page.reload();
  const cards=group.locator('.jcalc-group-candidates > li');
  await expect(cards).toHaveCount(3);
  for(const [i,label,expected] of [[1,'수능 반영분만','17.87점'],[2,'수능 미반영','실기 100%']]) {
    const card=cards.nth(i);
    await expect(card).toContainText(label);
    await card.locator('summary').first().click();
    await expect(card).toContainText(expected);
    await expect(card).not.toContainText('산출 보류');
    await expect(card).not.toContainText('안정');
  }
  expect(state.conversionCalls.flat().some(t=>t.programInfo)).toBe(false);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('directory-scores.png'),scale:'css'});
});
