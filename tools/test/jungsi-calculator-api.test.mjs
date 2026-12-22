import test from 'node:test';
import assert from 'node:assert/strict';
import { requestCalculatorAccess, requestCalculatorConversion, sameCalculationBasis } from '../../studycrack-mobile-app/src/features/jungsi-calculator/calculator-api.js';
import { calculatorCutoffLines, calculatorOfferLine, previewScoreNote } from '../../studycrack-mobile-app/src/features/jungsi-calculator/calculator-display.js';
import { calculatorAccessAfterRefresh } from '../../studycrack-mobile-app/src/features/jungsi-calculator/useCalculatorAccess.js';

const entitlement = { applicationId: 'APP_123e4567-e89b-12d3-a456-426614174000', accessEndsAt: '2027-01-07T14:59:59.999Z' };
const scores = { admissionYear: 2027, basis: 'official', exam: {} };
const targets = [{ university: '예시대학교', major: '경영학과' }];

test('distinct models can share a calculation only within the same published set and input context', () => {
  const hash = digit => 'sha256:' + digit.repeat(64);
  const batch = (model, set) => ({ scoreDigest: hash('1'), estimateSetDigest: set, results: [{ previewCutoff: { modelDigest: hash(model) } }] });
  assert.equal(sameCalculationBasis([batch('2', hash('a')), batch('3', hash('a'))]), true);
  assert.equal(sameCalculationBasis([batch('2', hash('a')), batch('2', hash('b'))]), false);
  assert.equal(sameCalculationBasis([batch('2', hash('a')), batch('2')]), false);
  assert.equal(sameCalculationBasis([batch('2'), batch('3')]), false);
  assert.equal(sameCalculationBasis([batch('2', 'invalid'), batch('3', 'invalid')]), false);
  assert.equal(sameCalculationBasis([batch('2', hash('a')), { ...batch('3', hash('a')), scoreDigest: hash('9') }]), false);
});
const option = { admissionUnitId: 'UNIT_EXAMPLE_BUSINESS', campusName: '서울캠퍼스', unitName: '경영학과', trackName: '수능 일반', admissionGroup: 'na' };
function response() {
  return { success: true, contractVersion: 'jungsi-calculator-conversion-v1', admissionYear: 2027, basis: 'official', scoreSource: 'self_reported', scoreDigest: `sha256:${'1'.repeat(64)}`,
    release: { dataReleaseId: 'ADMISSION_RELEASE_2027_TEST', contentDigest: `sha256:${'2'.repeat(64)}`, formulaVersion: 'formula-1.0.0', eligibilityRuleVersion: 'eligibility-1.0.0' },
    results: [{ ...targets[0], status: 'available', reasonCodes: [], choices: [option], selected: option, convertedScore: 743.1256, maximumScore: 1000 }] };
}
async function run(body = response(), extra = {}) {
  return requestCalculatorConversion({ scores, targets, analysisApiUrl: '/read-only-analysis', apiFetch: async () => ({ ok: true, status: 200, json: async () => body }), ...extra });
}

test('calculator adapter submits only confirmed inputs/targets and preserves a finite actual score including zero', async () => {
  let sent;
  const body = response(); body.results[0].convertedScore = 0;
  const result = await run(body, { apiFetch: async (url, options) => {
    sent = JSON.parse(options.body); assert.equal(url, '/read-only-analysis');
    assert.equal(options.headers, undefined);
    return { ok: true, status: 200, json: async () => body };
  } });
  assert.deepEqual(sent, { type: 'get_calculator_conversion', data: { scores, targets } });
  assert.equal(result.ok, true); assert.equal(result.data.results[0].convertedScore, 0);
});

test('calculator batches more than six candidates in order and rejects results from different releases', async () => {
  const many = Array.from({ length: 13 }, (_, index) => ({ university: targets[0].university, major: `학과${index + 1}` }));
  for (const changeRelease of [false, true]) {
    const submitted = [];
    const result = await run(null, { targets: many, apiFetch: async (url, options) => {
      const batch = JSON.parse(options.body).data.targets;
      submitted.push(batch);
      const body = response();
      body.results = batch.map(target => ({ ...body.results[0], ...target }));
      if (changeRelease && submitted.length > 1) body.release.dataReleaseId = 'ADMISSION_RELEASE_2027_NEW';
      return { ok: true, status: 200, json: async () => body };
    } });
    assert.deepEqual(submitted.map(batch => batch.length), [6, 6, 1]);
    assert.deepEqual(submitted.flat(), many);
    if (changeRelease) assert.equal(result.code, 'INVALID_RESPONSE');
    else assert.deepEqual(result.data.results.map(row => row.major), many.map(row => row.major));
  }
});

function modeledCutoffFixture(university = targets[0].university) {
  const body = response();
  const selection = { key: `PICK_${'1'.repeat(32)}`, catalogDigest: `sha256:${'3'.repeat(64)}`, universityName: university };
  const target = { ...targets[0], university, admissionUnitId: option.admissionUnitId, selection };
  body.results[0].university = university;
  body.execution = {
    contractVersion: 'calculator-execution-v1', mode: 'development_preview',
    inputBasis: 'official', inputScoreDigest: body.scoreDigest, comparisonBasis: 'official', comparisonScores: null,
    scoreConversion: { status: 'not_required', scoreboardId: null, scoreboardDigest: null, reasonCodes: [] }
  };
  body.results[0].selectionKey = selection.key;
  body.results[0].previewCutoff = {
    model: '2027-cohort-cut-estimate-v1', modelDigest: `sha256:${'4'.repeat(64)}`,
    calculatorCatalogDigest: selection.catalogDigest, selectionKey: selection.key, admissionUnitId: target.admissionUnitId,
    sourceYear: 2026, targetYear: 2027, status: 'reference_only', riskBand: null,
    convertedScore: body.results[0].convertedScore, cutoffs: { pass: 740.255, registered70: 742.205 },
    peerEstimate: false, projectedInputs: false, csvCalibrated: true
  };
  return { body, target };
}

test('cutoffs preserve the third decimal place without a source note', async () => {
  const { body, target } = modeledCutoffFixture();
  const result = await run(body, { targets: [target] });
  assert.equal(result.ok, true);
  const { previewCutoff } = result.data.results[0];
  assert.equal(previewCutoff.convertedScore, 743.1256);
  assert.deepEqual(calculatorCutoffLines(null, previewCutoff).map(line => line.value), ['740.255점', '742.205점']);
  assert.equal(previewScoreNote(previewCutoff), null);

  Object.assign(body.results[0].previewCutoff, { scoreScope: 'csat_component',
    offerEstimate: { policy: 'consulting-offer-estimate-1.1.0', scope: 'csat_component', percent: 75, low: 72, high: 78 } });
  const scoped = (await run(body, { targets: [target] })).data.results[0].previewCutoff;
  assert.equal(scoped.scoreScope, 'csat_component');
  assert.deepEqual(calculatorCutoffLines(null, scoped, { showOffer: false }).map(line => line.value), ['740.255점', '742.205점']);
  assert.equal(calculatorOfferLine(scoped).summary, '약 75%');
});

test('mixed inquiry estimates keep their warning across the change in response format', async () => {
  for (const [school, basis, expected] of [
    ['명지대학교', 'preliminary_mixed_inquiry', true],
    ['명지대학교', 'source_20261129_mixed_inquiry', true],
    ['명지대학교', 'unknown_projection', false],
    ['예시대학교', 'source_20261129_mixed_inquiry', false]
  ]) {
    const { body, target } = modeledCutoffFixture(school);
    Object.assign(body.results[0].previewCutoff, { projectedInputs: true, scoreEstimateBasis: basis });
    const { previewCutoff } = (await run(body, { targets: [target] })).data.results[0];
    assert.equal(previewCutoff.scoreEstimateBasis, expected ? 'preliminary_mixed_inquiry' : undefined);
    assert.equal(previewScoreNote(previewCutoff).includes('혼합탐구 환산점수는 확정 결과와 다를 수 있습니다.'), expected);
  }
});

test('the external fallback accepts a past cutoff or a comparable 70% estimate', async () => {
  const body = response();
  const selection = { key: `PICK_${'1'.repeat(32)}`, admissionGroup: 'na' };
  const target = { ...targets[0], selection, admissionUnitId: option.admissionUnitId };
  const result = body.results[0];
  result.selectionKey = selection.key;
  const base = { selectionKey: selection.key, admissionUnitId: target.admissionUnitId, targetYear: 2027,
    sourceGroup: 'na', match: 'same_cohort', pass: 740, sourcePass: 740 };
  const peer = { basis: 'peer_estimate', year: 2027, score: 742 };
  const history = { basis: 'historical', year: 2026, score: 735 };
  for (const [scale, reference70, expected] of [
    ['calculator', peer, peer],
    ['source', peer, undefined],
    ['source', { ...peer, scale: 'source' }, { ...peer, scale: 'source' }],
    ['calculator', { ...peer, scale: 'source' }, undefined],
    ['source', history, history],
    ['calculator', { ...peer, score: 739 }, undefined],
    ['calculator', { ...history, year: 2027 }, undefined],
  ]) {
    result.externalCutoff = { ...base, scale, reference70 };
    const response = await run(body, { targets: [target] });
    assert.equal(response.ok, true);
    assert.deepEqual(response.data.results[0].externalCutoff.reference70, expected);
    assert.equal(response.data.results[0].previewCutoff, undefined);
  }
});

test('wrong-year/target, nonfinite or fabricated unapproved results are never displayed as scores', async () => {
  const mutations = [
    value => { value.admissionYear = 2026; }, value => { value.results[0].major = '다른 학과'; },
    value => { value.results[0].convertedScore = null; }, value => { value.results[0].convertedScore = Infinity; },
    value => { value.release = null; }, value => { value.results[0].status = 'unavailable'; },
    value => { value.results[0].selected = null; }, value => { value.results[0].choices = []; },
    value => { value.scoreSource = 'verified'; }, value => { value.basis = 'raw'; }
  ];
  for (const mutate of mutations) { const body = response(); mutate(body); assert.equal((await run(body)).code, 'INVALID_RESPONSE'); }
});

test('unavailable data is a successful explanation; insufficient access is distinct from login expiration', async () => {
  const body = response(); body.release = null;
  Object.assign(body.results[0], { status: 'unavailable', reasonCodes: ['DATA_RELEASE_NOT_READY'], selected: null, choices: [], convertedScore: null, maximumScore: null });
  assert.equal((await run(body)).ok, true);
  const denied = await run(null, { apiFetch: async () => ({ ok: false, status: 402, json: async () => ({ code: 'CALCULATOR_ACCESS_REQUIRED' }) }) });
  assert.equal(denied.ok, false); assert.match(denied.error, /이용 권한/);
  const thrown = await run(null, { apiFetch: async () => { throw Object.assign(new Error('membership needed'), { status: 402, code: 'CALCULATOR_ACCESS_REQUIRED' }); } });
  assert.equal(thrown.ok, false); assert.match(thrown.error, /이용 권한/);
});

test('an aborted calculation cannot return a result even if the transport resolves later', async () => {
  const controller = new AbortController(); controller.abort();
  const result = await run(response(), { signal: controller.signal });
  assert.equal(result.ok, false); assert.equal(result.code, 'REQUEST_ABORTED');
});

function possibility(body) {
  return { contractVersion: 'cut-reference-public-v1', policyVersion: 'cut-reference-possibility-1.0.0', basis: 'cut_reference_heuristic',
    status: 'available', validationState: 'passed', index: { points: 82 }, riskBand: 'stable', reasonCodes: [], probability: null, empiricallyCalibrated: false,
    publicationId: 'CUT_RELEASE_TEST', publicationDigest: `sha256:${'c'.repeat(64)}`, referenceDigest: `sha256:${'d'.repeat(64)}`,
    sourceYear: 2026, targetYear: 2027, validatedAt: '2026-11-01T00:00:00.000Z',
    dataReleaseId: body.release.dataReleaseId, admissionUnitId: body.results[0].selected.admissionUnitId };
}

test('reviewed index carries its source year, target year and five-band classification', async () => {
  const body = response(); body.results[0].possibility = possibility(body);
  const result = await run(body), row = result.data.results[0];
  assert.equal(result.ok, true); assert.equal(row.possibility.riskBand, 'stable'); assert.deepEqual(row.possibility.index, { points: 82 });
  assert.equal(row.possibility.sourceYear, 2026); assert.equal(row.possibility.targetYear, 2027);
});

test('old probability fields cannot become possibility points; converted scores remain available', async () => {
  const body = response(); body.results[0].forecast = { status: 'available', probability: { percent: 99 }, riskBand: 'stable' };
  const result = await run(body), row = result.data.results[0];
  assert.equal(result.ok, true); assert.equal(row.convertedScore, 743.1256); assert.equal(row.forecast, undefined);
  assert.equal(row.possibility.index, null); assert.deepEqual(row.possibility.reasonCodes, ['CUT_REFERENCE_BACKEND_UPDATE_REQUIRED']);
});

test('unreviewed, malformed, different unit/release, measured-probability or invalid-year indices are hidden', async () => {
  const mutations = [p => { p.validationState = 'failed'; }, p => { p.status = 'unavailable'; }, p => { p.dataReleaseId = 'ADMISSION_RELEASE_2027_OTHER'; },
    p => { p.admissionUnitId = 'UNIT_OTHER_MAJOR'; }, p => { p.riskBand = 'unknown'; }, p => { p.index.points = 100; }, p => { p.index.points = 0; },
    p => { p.index.points = NaN; }, p => { p.index.points = 82.4; }, p => { p.index.percent = 82; }, p => { p.probability = { percent: 82 }; },
    p => { p.empiricallyCalibrated = true; }, p => { p.reasonCodes = ['CUT_REFERENCE_REVIEW_REQUIRED']; }, p => { p.policyVersion = 'unreviewed'; },
    p => { p.publicationDigest = null; }, p => { p.referenceDigest = null; }, p => { p.sourceYear = 2028; }, p => { p.targetYear = 2026; }];
  for (const mutate of mutations) {
    const body = response(); body.results[0].possibility = possibility(body); mutate(body.results[0].possibility);
    const result = await run(body), row = result.data.results[0];
    assert.equal(result.ok, true); assert.equal(row.convertedScore, 743.1256); assert.equal(row.possibility.index, null); assert.equal(row.possibility.riskBand, null);
  }
});

test('missing data remains null while reviewed extreme points stay points', async () => {
  const body = response(); body.results[0].possibility = { ...possibility(body), status: 'unavailable', validationState: 'not_available', index: null, riskBand: null,
    dataReleaseId: null, admissionUnitId: null, publicationId: null, publicationDigest: null, referenceDigest: null, sourceYear: null, targetYear: null, validatedAt: null,
    reasonCodes: ['CUT_REFERENCE_REVIEW_REQUIRED'] };
  let result = await run(body); assert.equal(result.data.results[0].possibility.index, null);
  for (const [points, riskBand] of [[1, 'risky'], [99, 'stable']]) {
    body.results[0].possibility = { ...possibility(body), index: { points }, riskBand };
    result = await run(body); assert.deepEqual(result.data.results[0].possibility.index, { points });
  }
});

test('access preflight sends no client identity, drops member records and never enables checkout', async () => {
  let payload;
  const result = await requestCalculatorAccess({ analysisApiUrl: '/analysis', apiFetch: async (_, options) => {
    payload = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => ({ success: true, contractVersion: 'jungsi-calculator-access-v1', admissionYear: 2027,
      access: { allowed: true, source: 'purchase', student: { email: 'PRIVATE' } }, entitlement, service: { state: 'preparing', purchaseAvailable: false, calculationEnabled: true, calculationMode: 'development_preview' }, userId: 'PRIVATE' }) };
  } });
  assert.deepEqual(payload, { type: 'get_calculator_access' });
  assert.deepEqual(result.data, { access: { allowed: true, source: 'purchase' }, entitlement, service: { state: 'preparing', purchaseAvailable: false, earlyAccess: false, calculationEnabled: true, calculationMode: 'development_preview' } });
  assert.equal(JSON.stringify(result.data).includes('PRIVATE'), false);
});

test('missing or inconsistent preflight data cannot grant access or purchases', async () => {
  const base = () => ({ success: true, contractVersion: 'jungsi-calculator-access-v1', admissionYear: 2027, access: { allowed: true, source: 'purchase' }, service: { state: 'preparing', purchaseAvailable: false } });
  for (const mutate of [value => { value.admissionYear = 2026; }, value => { value.access.allowed = 'true'; }, value => { value.access.source = 'none'; },
    value => { value.service.purchaseAvailable = true; }, value => { value.service.state = 'open_for_sales'; }]) {
    const body = base(); mutate(body);
    const result = await requestCalculatorAccess({ analysisApiUrl: '/analysis', apiFetch: async () => ({ ok: true, status: 200, json: async () => body }) });
    assert.equal(result.ok, false); assert.equal(result.code, 'INVALID_RESPONSE');
  }
});

test('a legacy membership-only preflight does not open the calculator workspace', async () => {
  const result = await requestCalculatorAccess({ analysisApiUrl: '/synthetic', apiFetch: async () => ({ ok: true, json: async () => ({ success: true, contractVersion: 'jungsi-calculator-access-v1', admissionYear: 2027, access: { allowed: true, source: 'membership' }, service: { state: 'preparing', purchaseAvailable: false } }) }) });
  assert.equal(result.ok, true); assert.deepEqual(result.data.access, { allowed: false, source: 'none' });
});

test('active calculator policy requires a valid entitlement and refuses contradictory grants', async () => {
  const base = () => ({ success: true, contractVersion: 'jungsi-calculator-access-v1', admissionYear: 2027,
    access: { allowed: true, source: 'purchase' }, entitlement, service: { state: 'preparing', purchaseAvailable: false, earlyAccess: true, calculationEnabled: true, calculationMode: 'development_preview' } });
  const request = body => requestCalculatorAccess({ analysisApiUrl: '/synthetic', apiFetch: async () => ({ ok: true, json: async () => body }) });
  const result = await request(base());
  assert.equal(result.data.service.earlyAccess, true);
  for (const mutate of [value => { value.service.earlyAccess = 'true'; }, value => { value.access.source = 'membership'; },
    value => { value.access.source = 'manager'; }, value => { value.access = { allowed: false, source: 'none' }; }]) {
    const body = base(); mutate(body);
    assert.equal((await request(body)).code, 'INVALID_RESPONSE');
  }
  const old = base(); delete old.service.earlyAccess;
  assert.equal((await request(old)).data.service.earlyAccess, false);
});
test('temporary recheck errors keep a suspended workspace but access denials discard it', () => {
  const cached = { access: { allowed: true, source: 'purchase' } };
  const ready = { status: 'ready', data: cached, error: '' };
  for (const failure of [{ status: 503 }, { status: 429 }, { status: 0, code: 'OFFLINE' }, { status: 0, code: 'NETWORK_ERROR' }]) {
    const state = calculatorAccessAfterRefresh(ready, { ...failure, error: '다시 시도' });
    assert.equal(state.status, 'error');
    assert.equal(state.data, cached);
  }
  for (const failure of [{ status: 401 }, { status: 403 }, { status: 402 }, { status: 200, code: 'INVALID_RESPONSE' }, { status: 0, code: 'REQUEST_ABORTED' }]) {
    assert.equal(calculatorAccessAfterRefresh(ready, failure).data, null);
  }
  const denied = { access: { allowed: false, source: 'none' } };
  assert.equal(calculatorAccessAfterRefresh(ready, { ok: true, data: denied }).data, denied);
});

test('single reference display requires a reviewed official estimate and keeps the second line absent', async () => {
  const { body, target } = modeledCutoffFixture();
  body.estimateSetDigest = 'sha256:' + '8'.repeat(64);
  const raw = body.results[0].previewCutoff;
  const preview = async () => (await run(body, {targets:[target]})).data.results[0].previewCutoff;
  Object.assign(raw, { singleAnchor:true, comparisonOnly:true, status:'available', riskBand:'appropriate',
    cutoffs:{pass:740,registered70:740},offerEstimate:{scope:'converted_score',policy:'consulting-offer-estimate-1.1.0',percent:68,low:65,high:71} });
  assert.equal((await preview()).riskBand, 'appropriate');
  raw.singleAnchor = false;
  assert.equal(await preview(), undefined);
  Object.assign(raw, { singleAnchor:true, sourceYear:2027, cutoffs:{pass:740,registered70:null}, status:'reference_only',riskBand:null });
  const shown = await preview();
  assert.equal(shown.offerEstimate.percent,68);
  assert.deepEqual(calculatorCutoffLines(null,shown).map(r=>r.label),['예상 합격 컷','추정 합격 가능성']);
  for (const edit of [{sourceYear:2026},{offerEstimate:null},{projectedInputs:true},{peerEstimate:true},{comparisonOnly:false}]) {
    const copy = {...raw};
    Object.assign(raw,edit);
    assert.equal(await preview(),undefined);
    Object.assign(raw,copy);
  }
});

test('official single-line component estimates require the same score and selection when annual inputs are pending', async () => {
  const { body, target } = modeledCutoffFixture();
  target.selection.recordId = 'REC_EXAMPLE';
  body.estimateSetDigest = 'sha256:' + '8'.repeat(64);
  const row=body.results[0], raw=row.previewCutoff;
  Object.assign(raw, { singleAnchor:true, comparisonOnly:true, projectedInputs:true, sourceYear:2027, scoreScope:'csat_component',
    cutoffs:{pass:740,registered70:null}, offerEstimate:{scope:'csat_component',policy:'consulting-offer-estimate-1.1.0',percent:68,low:65,high:71} });
  row.referenceComparison = {recordId:target.selection.recordId, candidateAdmissionIdentity:{admissionUnitId:target.admissionUnitId},
    convertedScore:raw.convertedScore, status:'academic_score_without_cut', assumptions:['preliminary_annual_score_inputs']};
  const get = async () => (await run(body,{targets:[target]})).data.results[0].previewCutoff;
  assert.ok(previewScoreNote(await get()).includes('추정치'));
  const ref = row.referenceComparison;
  for (const changed of [{recordId:'OTHER'}, {candidateAdmissionIdentity:{}}, {convertedScore:0}, {assumptions:[]}, {status:'held'}]) {
    row.referenceComparison={...ref,...changed};
    assert.equal(await get(),undefined);
  }
  row.referenceComparison={...ref,currentEligibilityStatus:'manual_review',currentReasonCodes:['SPECIAL_REQUIREMENT_REVIEW_REQUIRED']};
  assert.match(previewScoreNote(await get()),/지원 자격/);
});

test('a missing optional subject gets a prompt only for an unscored bound selection requiring it',async()=>{
  const { calculatorSelectionNotice } = await import('../../studycrack-mobile-app/src/features/jungsi-calculator/calculator-indicators.js');
  const {body,target}=modeledCutoffFixture();
  target.selection.recordId='REC_EXAMPLE';
  const row=body.results[0];
  delete row.previewCutoff;
  Object.assign(row,{status:'unavailable',reasonCodes:['DATA_RELEASE_NOT_READY'],convertedScore:null,maximumScore:null,
    referenceComparison:{recordId:target.selection.recordId,candidateAdmissionIdentity:{admissionUnitId:target.admissionUnitId},
      currentReasonCodes:['SNU_FOREIGN_GRADE_REQUIRED']}});
  const get = async () => (await run(body,{targets:[target]})).data.results[0];
  assert.equal(calculatorSelectionNotice(await get()).label,'제2외국어·한문 확인');
  row.referenceComparison.currentReasonCodes=[];
  assert.equal((await get()).foreignGradeRequired,undefined);
  row.referenceComparison.reasonCodes=['BASELINE_FOREIGN_METRICS_REQUIRED'];
  assert.equal((await get()).foreignGradeRequired,true);
  row.referenceComparison.recordId='OTHER';
  assert.equal((await get()).foreignGradeRequired,undefined);
});

test('display precision requires a verified comparison and preserves the supplied precision',async()=>{
  const {body,target}=modeledCutoffFixture();
  body.estimateSetDigest='sha256:'+'7'.repeat(64);
  const raw=body.results[0].previewCutoff;
  delete raw.peerEstimate;
  delete raw.csvCalibrated;
  Object.assign(raw,{cutoffPrecision:'full',comparisonOnly:true,
    offerEstimate:{scope:'converted_score',policy:'consulting-offer-estimate-1.1.0',percent:68,low:65,high:71}});
  const get = async () => (await run(body,{targets:[target]})).data.results[0].previewCutoff;
  const result=await get();
  assert.equal(calculatorCutoffLines(null,result)[0].value,'740.255점');
  raw.cutoffPrecision='hundredths';
  assert.equal(calculatorCutoffLines(null,await get())[0].value,'740.25점');
  for(const patch of [{cutoffPrecision:'bad'},{comparisonOnly:false},{peerEstimate:false},{offerEstimate:null}]){
    const saved={...raw};Object.assign(raw,patch);
    assert.equal(await get(),undefined);
    for(const key of Object.keys(patch))delete raw[key];
    Object.assign(raw,saved);
  }
});

test('first-round and academic estimates keep their scope on the card and reject an unrelated assessment', async () => {
  const { body,target } = modeledCutoffFixture();
  body.estimateSetDigest = 'sha256:' + '8'.repeat(64);
  const raw = body.results[0].previewCutoff;
  Object.assign(raw, { singleAnchor:true, comparisonOnly:true, cutoffPrecision:'hundredths', projectedInputs:false, sourceYear:2027,
    assessmentScope:'first_round', scoreScope:'csat_component', cutoffs:{pass:740,registered70:null},
    offerEstimate:{scope:'csat_component',policy:'consulting-offer-estimate-1.1.0',percent:68,low:65,high:71} });
  delete raw.peerEstimate;
  delete raw.csvCalibrated;
  const get = async () => (await run(body,{targets:[target]})).data.results[0].previewCutoff;
  const first = await get();
  assert.match(calculatorOfferLine(first).label,/1단계 수능/);
  assert.match(calculatorOfferLine(first).summary,/1단계/);
  assert.match(previewScoreNote(first),/최종 선발/);
  raw.assessmentScope='academic';
  raw.projectedInputs=true;
  const academic=await get();
  assert.match(calculatorOfferLine(academic).label,/수능 기준/);
  assert.match(previewScoreNote(academic),/지원 자격/);
  for(const scope of ['first_round','unknown',undefined]){
    raw.assessmentScope=scope;
    assert.equal(await get(),undefined);
  }
});
