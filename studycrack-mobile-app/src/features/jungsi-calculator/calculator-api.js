import { validatedCarryover } from './calculator-carryover.js';
import { apiFailure, apiInvalidResponse, postJson } from '../../shared/api/client.js';
import { safeCalculatorReference } from './calculator-reference.js';
import { calculatorComparisonScores } from './calculator-execution.js';
import { admissionUnitId, calculatorDigest as digest, calculatorReasonCodes } from './calculator-validation.js';

const statuses = new Set(['available', 'unavailable', 'choice_required', 'ineligible']);
const text = value => typeof value === 'string' && value.length > 0 && value.length <= 200;
const unit = value => value && admissionUnitId(value.admissionUnitId)
  && ['campusName', 'unitName', 'trackName'].every(key => text(value[key])) && ['ga', 'na', 'da'].includes(value.admissionGroup);
const riskBands = new Set(['stable', 'appropriate', 'neutral', 'challenge', 'risky']);
const possibilityUnavailable = code => ({ status: 'unavailable', index: null, riskBand: null, reasonCodes: [code] });
const validCutoffs = cutoffs => Number.isFinite(cutoffs?.pass) && cutoffs.pass >= 0
  && Number.isFinite(cutoffs.registered70) && cutoffs.registered70 >= cutoffs.pass;
const boundCutoff = (value, release, admissionUnitId) => release && value.dataReleaseId === release.dataReleaseId
  && value.admissionUnitId === admissionUnitId && /^CUT_RELEASE_[A-Z0-9][A-Z0-9_-]{2,95}$/.test(value.publicationId || '')
  && digest(value.publicationDigest) && digest(value.referenceDigest)
  && Number.isInteger(value.sourceYear) && value.sourceYear >= 2000 && value.sourceYear <= 2027 && value.targetYear === 2027;

export function safeOfferEstimate(estimate, scope) {
  if (!estimate || Object.keys(estimate).length !== 5
    || estimate.scope !== (scope ?? 'converted_score')) return null;
  const { policy, percent, low, high } = estimate;
  const legacy = policy === 'consulting-offer-estimate-1.0.0';
  if (!legacy && policy !== 'consulting-offer-estimate-1.1.0') return null;
  if (![percent, low, high].every(value => Number.isInteger(value) && value >= 2 && value <= 98)
    || low > percent || percent > high) return null;
  const displayLow = Math.max(low, percent - 3), displayHigh = Math.min(high, percent + 3);
  if (!legacy && (low !== displayLow || high !== displayHigh)) return null;
  return { policy, scope: estimate.scope, percent, low: displayLow, high: displayHigh };
}

function safePossibility(value, row, body) {
  if (value === undefined) return possibilityUnavailable('CUT_REFERENCE_BACKEND_UPDATE_REQUIRED');
  const invalid = () => possibilityUnavailable('CUT_REFERENCE_RESPONSE_INVALID');
  if (!value || value.contractVersion !== 'cut-reference-public-v1' || value.policyVersion !== 'cut-reference-possibility-1.0.0'
    || value.basis !== 'cut_reference_heuristic' || value.probability !== null || value.empiricallyCalibrated !== false
    || !calculatorReasonCodes(value.reasonCodes)) return invalid();
  if (value.status === 'unavailable') return value.index === null && value.riskBand === null && value.validationState === 'not_available'
    && value.reasonCodes.length && ['dataReleaseId', 'admissionUnitId', 'publicationId', 'publicationDigest', 'referenceDigest', 'sourceYear', 'targetYear', 'validatedAt'].every(key => value[key] === null)
    ? possibilityUnavailable(value.reasonCodes[0]) : invalid();
  if (row.status !== 'available' || body.basis !== 'official'
    || !boundCutoff(value, body.release, row.selected?.admissionUnitId)
    || value.validationState !== 'passed'
    || typeof value.validatedAt !== 'string' || !Number.isFinite(Date.parse(value.validatedAt))) return invalid();
  const cutoffs = value.cutoffs;
  const referenceOnly = value.status === 'reference_only';
  if (referenceOnly) {
    if (value.index !== null || value.riskBand !== null || value.reasonCodes.length !== 1
      || value.reasonCodes[0] !== 'CUT_ANCHOR_SPREAD_UNRESOLVED' || !validCutoffs(cutoffs)) return invalid();
  } else if (value.status !== 'available' || value.reasonCodes.length || !riskBands.has(value.riskBand)
    || !value.index || Object.keys(value.index).length !== 1 || !Number.isInteger(value.index.points) || value.index.points < 1 || value.index.points > 99) return invalid();
  const hasCutoffs = validCutoffs(cutoffs) && (referenceOnly || cutoffs.registered70 > cutoffs.pass);
  const estimate = hasCutoffs ? safeOfferEstimate(value.offerEstimate, row.scoreScope) : null;
  return { status: value.status, index: referenceOnly ? null : { points: value.index.points }, riskBand: value.riskBand, reasonCodes: value.reasonCodes,
    ...(hasCutoffs ? { cutoffs: { pass: cutoffs.pass, registered70: cutoffs.registered70 } } : {}),
    ...(estimate ? { offerEstimate: estimate } : {}),
    sourceYear: value.sourceYear, targetYear: value.targetYear, policyVersion: value.policyVersion, publicationId: value.publicationId, publicationDigest: value.publicationDigest, validatedAt: value.validatedAt };
}

function safePreviewCutoff(value, row, body, target, comparisonScores) {
  const single = value?.singleAnchor === true;
  const singleCurrent = single && value.sourceYear === 2027 && value.cutoffs?.registered70 === null
    && Number.isFinite(value.cutoffs.pass) && value.cutoffs.pass > 0;
  if (!value || !target.selection || comparisonScores.basis !== 'official'
    || row.reasonCodes.includes('SELECTION_EXTERNAL_REFERENCE_PENDING')
    || !Number.isFinite(value.convertedScore) || value.convertedScore < 0 || (!validCutoffs(value.cutoffs) && !singleCurrent)
    || value.scoreScope !== undefined && value.scoreScope !== 'csat_component') return null;
  const modeled = value.model === '2027-cohort-cut-estimate-v1';
  const displayOnly = value.cutoffPrecision !== undefined;
  if (displayOnly && (!modeled || !['full', 'hundredths'].includes(value.cutoffPrecision)
    || body.basis !== 'official' || body.execution?.inputBasis !== 'official' || body.execution.comparisonBasis !== 'official'
    || value.comparisonOnly !== true || !digest(body.estimateSetDigest) || value.historicalGuideComparison
    || value.peerEstimate !== undefined || value.csvCalibrated !== undefined || !safeOfferEstimate(value.offerEstimate, value.scoreScope))) return null;
  if (modeled ? !['development_preview', 'published_estimate'].includes(body.execution?.mode) || !digest(value.modelDigest)
    || value.calculatorCatalogDigest !== target.selection.catalogDigest || value.selectionKey !== target.selection.key
    || value.admissionUnitId !== target.admissionUnitId || value.targetYear !== 2027
    || !Number.isInteger(value.sourceYear) || value.sourceYear < 2000 || (value.sourceYear >= 2027 && !singleCurrent)
    || (!displayOnly && typeof value.peerEstimate !== 'boolean') || typeof value.projectedInputs !== 'boolean'
    || !['available', 'unavailable'].includes(row.status) || row.reasonCodes.includes('UNIT_SELECTION_CHANGED')
    : body.basis !== 'raw' || row.status !== 'unavailable' || !row.reasonCodes.includes('RAW_SCOREBOARD_NOT_RELEASED')
      || !boundCutoff(value, body.release, target.admissionUnitId)) return null;
  const assessmentScope = displayOnly && ['academic', 'first_round'].includes(value.assessmentScope) ? value.assessmentScope : null;
  if (value.assessmentScope !== undefined && (!assessmentScope || (assessmentScope === 'first_round'
    && (!singleCurrent || value.scoreScope !== 'csat_component')))) return null;
  const scoredComponent = singleCurrent && Boolean(target.selection.recordId) && value.scoreScope === 'csat_component'
    && row.referenceComparison?.recordId === target.selection.recordId
    && row.referenceComparison?.candidateAdmissionIdentity?.admissionUnitId === target.admissionUnitId
    && row.referenceComparison?.convertedScore === value.convertedScore
    && row.referenceComparison?.status === 'academic_score_without_cut'
    && row.referenceComparison?.assumptions?.length === 1
    && row.referenceComparison.assumptions[0] === 'preliminary_annual_score_inputs';
  const tied = value.cutoffs.pass === value.cutoffs.registered70;
  if (single && (!modeled || body.basis !== 'official' || body.execution?.inputBasis !== 'official'
    || body.execution.comparisonBasis !== 'official' || value.comparisonOnly !== true || !digest(body.estimateSetDigest)
    || (!singleCurrent && !tied) || value.peerEstimate || (value.projectedInputs && !scoredComponent && !(assessmentScope === 'academic' && value.scoreScope === 'csat_component')) || value.historicalGuideComparison
    || !(value.cutoffs.pass > 0) || !safeOfferEstimate(value.offerEstimate, value.scoreScope))) return null;
  const status = value.status ?? (tied ? 'reference_only' : 'available');
  if (status === 'reference_only' ? value.riskBand != null
    : status !== 'available' || (tied && !single) || (modeled || value.riskBand !== undefined) && !riskBands.has(value.riskBand)) return null;
  const historicalGuideComparison = value.historicalGuideComparison === true;
  if (value.historicalGuideComparison !== undefined && (!historicalGuideComparison || !modeled || status !== 'reference_only'
    || value.peerEstimate || value.projectedInputs)) return null;
  const csvCalibrated = modeled && !historicalGuideComparison && value.csvCalibrated === true;
  const estimate = historicalGuideComparison ? null : safeOfferEstimate(value.offerEstimate, value.scoreScope);
  const mixedInquiry = modeled && !historicalGuideComparison && value.projectedInputs
    && target.selection.universityName === '명지대학교' && (value.scoreEstimateBasis === 'preliminary_mixed_inquiry'
      || typeof value.scoreEstimateBasis === 'string' && /^[a-z]{1,16}_20261129_mixed_inquiry$/.test(value.scoreEstimateBasis));
  const conditional = value.comparisonOnly === true && row.referenceComparison?.currentEligibilityStatus === 'manual_review'
    && Array.isArray(row.referenceComparison.currentReasonCodes)
    && row.referenceComparison.currentReasonCodes.includes('SPECIAL_REQUIREMENT_REVIEW_REQUIRED');
  const reference70 = single && assessmentScope !== 'first_round' && Number.isFinite(value.comparisonRegistered70)
    && value.comparisonRegistered70 > value.cutoffs.pass && value.comparisonRegistered70 < 10000 ? value.comparisonRegistered70 : null;
  return { status, convertedScore: value.convertedScore, ...(assessmentScope ? { assessmentScope } : {}), ...(conditional ? { conditional } : {}),
    ...(reference70 !== null ? { registrationProjection: true } : single ? { singleAnchor: true } : {}),
    cutoffs: { pass: value.cutoffs.pass, registered70: reference70 ?? value.cutoffs.registered70 }, sourceYear: value.sourceYear, targetYear: value.targetYear,
    ...(modeled ? { modeled, modelDigest: value.modelDigest, ...(displayOnly ? { cutoffPrecision:value.cutoffPrecision } : { peerEstimate:value.peerEstimate }), projectedInputs: value.projectedInputs, inputBasis: body.basis }
      : { publicationDigest: value.publicationDigest }),
    ...(historicalGuideComparison ? { historicalGuideComparison } : {}),
    ...(mixedInquiry ? { scoreEstimateBasis: 'preliminary_mixed_inquiry' } : {}),
    ...(csvCalibrated ? { csvCalibrated } : {}),
    ...(value.riskBand !== undefined ? { riskBand: value.riskBand } : {}),
    ...(estimate ? { offerEstimate: estimate } : {}),
    ...(value.targetYear === 2027 && value.scoreScope === 'csat_component' && value.assumedSchoolRecordPoints == null
      && target.selection.universityName === '한양대학교' && target.selection.campusName === '서울'
      && /^수능\([가나다]군 일반(?:·정원외)?\)$/.test(target.selection.trackName) ? { excludedSchoolRecordPercent: 10 } : {}),
    ...(value.scoreScope === 'csat_component' && [100, 200].includes(value.assumedSchoolRecordPoints) ? { assumedSchoolRecordPoints: value.assumedSchoolRecordPoints } : {}),
    ...(value.scoreScope ? { scoreScope: value.scoreScope } : {}) };
}

function safeExternalCutoff(value, row, target, preview, possibility) {
  if (!value || !target.selection || preview || possibility?.cutoffs
    || !['available', 'unavailable'].includes(row.status)
    || row.reasonCodes.some(code => ['UNIT_SELECTION_CHANGED', 'SELECTION_NON_CSAT_TRACK', 'SELECTION_CARRYOVER_ONLY', 'SELECTION_EXTERNAL_REFERENCE_PENDING'].includes(code))
    || value.targetYear !== 2027 || value.selectionKey !== target.selection.key || value.admissionUnitId !== target.admissionUnitId
    || !['ga', 'na', 'da'].includes(value.sourceGroup) || !['same_cohort', 'shared_unit', 'different_group'].includes(value.match)
    || (value.sourceGroup !== target.selection.admissionGroup) !== (value.match === 'different_group')
    || ![value.pass, value.sourcePass].every(score => Number.isFinite(score) && score > 0 && score < 10000)
    || !['calculator', 'source'].includes(value.scale)
    || (value.scale === 'source' ? value.pass !== value.sourcePass : value.match !== 'same_cohort')) return null;
  const ref = value.reference70;
  const valid70 = Number.isFinite(ref?.score) && ref.score > 0 && ref.score < 10000;
  const historical = valid70 && ref.basis === 'historical' && ref.year === 2026
    && (ref.group === undefined ? value.match === 'same_cohort' : ['ga', 'na', 'da'].includes(ref.group))
    && (value.match === 'shared_unit' ? ref.group === target.selection.admissionGroup && text(ref.combinedUnit) : ref.combinedUnit === undefined)
    && (ref.institution === undefined || text(ref.institution))
    && (ref.scoreKind === undefined || ref.scoreKind === 'selection_total');
  const estimated = valid70 && ref.basis === 'peer_estimate' && ref.year === 2027
    && value.match === 'same_cohort' && (ref.scale ?? 'calculator') === value.scale && ref.score > value.pass;
  return { pass: value.pass, sourcePass: value.sourcePass, match: value.match, sourceGroup: value.sourceGroup, scale: value.scale,
    ...(historical || estimated ? { reference70: { basis: ref.basis, year: ref.year, score: ref.score,
      ...(historical && ref.group ? { group: ref.group } : {}),
      ...(historical && ref.combinedUnit ? { combinedUnit: ref.combinedUnit } : {}),
      ...(historical && ref.institution ? { institution: ref.institution } : {}),
      ...(estimated && ref.scale === 'source' ? { scale: 'source' } : {}),
      ...(historical && ref.scoreKind ? { scoreKind: ref.scoreKind } : {}) } } : {}) };
}

function validResponse(body, scores, targets) {
  if (!body || body.success !== true || body.contractVersion !== 'jungsi-calculator-conversion-v1' || body.admissionYear !== 2027
    || body.basis !== scores.basis || body.scoreSource !== 'self_reported' || !digest(body.scoreDigest)
    || !Array.isArray(body.results) || body.results.length !== targets.length) return false;
  if (body.release !== null && (!body.release || !/^ADMISSION_RELEASE_2027_[A-Z0-9][A-Z0-9_-]{2,47}$/.test(body.release.dataReleaseId || '')
    || !digest(body.release.contentDigest) || !/^formula-\d+\.\d+\.\d+$/.test(body.release.formulaVersion || '')
    || !/^eligibility-\d+\.\d+\.\d+$/.test(body.release.eligibilityRuleVersion || ''))) return false;
  return body.results.every((row, index) => {
    const target = targets[index];
    if (!row || row.university !== target.university || row.major !== target.major || target.selection && row.selectionKey !== target.selection.key || !statuses.has(row.status)
      || !calculatorReasonCodes(row.reasonCodes)
      || row.selectionCampusName !== undefined && (!target.selection || !text(row.selectionCampusName))
      || !Array.isArray(row.choices) || row.choices.length > 12 || row.choices.some(value => !unit(value))
      || new Set(row.choices.map(value => value.admissionUnitId)).size !== row.choices.length
      || row.selected !== null && (!unit(row.selected) || !row.choices.some(value => ['admissionUnitId', 'campusName', 'unitName', 'trackName', 'admissionGroup'].every(key => value[key] === row.selected[key])))) return false;
    if (row.status === 'available') return body.release !== null && scores.basis === 'official' && row.selected !== null
      && (!target.admissionUnitId || row.selected.admissionUnitId === target.admissionUnitId)
      && (row.scoreScope === undefined ? row.precisionPolicy === undefined : row.scoreScope === 'csat_component' && ['published', 'exact_integer_domain'].includes(row.precisionPolicy))
      && Number.isFinite(row.convertedScore) && (row.maximumScore === null ? row.scoreScale === 'raw_points'
        : Number.isFinite(row.maximumScore) && row.maximumScore > 0 && row.scoreScale === undefined) && row.reasonCodes.length === 0;
    return row.convertedScore === null && row.maximumScore === null && row.reasonCodes.length > 0;
  });
}

export function sameCalculationBasis(responses) {
  const contexts = responses.map(({ basis, scoreDigest, release, execution, publishedScoreExecution }) =>
    JSON.stringify([basis, scoreDigest, release, execution, publishedScoreExecution]));
  const rows = responses.flatMap(response => response.results);
  const referenceBundles = rows.map(row => row.referenceComparison?.bundleDigest);
  const cutPublications = rows.map(row => row.possibility?.publicationDigest ?? row.previewCutoff?.publicationDigest);
  const set = responses[0]?.estimateSetDigest;
  if (responses.some(r => r.estimateSetDigest !== set) || set != null && !digest(set)) return false;
  const estimateModels = set ? [] : rows.map(row => row.previewCutoff?.modelDigest);
  return [contexts, referenceBundles, cutPublications, estimateModels].every(values => new Set(values.filter(Boolean)).size <= 1);
}

export async function requestCalculatorConversion(options) {
  const batchSize = 6;
  if (!Array.isArray(options.targets) || options.targets.length <= batchSize) return requestCalculatorConversionBatch(options);
  const batches = [];
  for (let offset = 0; offset < options.targets.length; offset += batchSize) {
    const response = await requestCalculatorConversionBatch({ ...options, targets: options.targets.slice(offset, offset + batchSize) });
    if (!response.ok) return response;
    batches.push(response);
  }
  const first = batches[0];
  const responses = batches.map(batch => batch.data);
  if (!sameCalculationBasis(responses)) return apiInvalidResponse(first, '계산 기준이 바뀌었습니다. 다시 계산해주세요.');
  return { ...first, data: { ...first.data, results: responses.flatMap(response => response.results) } };
}

async function requestCalculatorConversionBatch({ apiFetch, analysisApiUrl, scores, targets, applicantGender, signal }) {
  const response = await postJson({ apiFetch, url: analysisApiUrl, signal,
    payload: { type: 'get_calculator_conversion', data: { scores, targets, ...(applicantGender ? { applicantGender } : {}) } },
    fallbackError: '환산점수를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.' });
  if (!response.ok) {
    if (response.code === 'CALCULATOR_ACCESS_REQUIRED') return apiFailure('이용 권한이 변경되었습니다. 이용 정보를 다시 확인해주세요.', response);
    if (response.code === 'CALCULATOR_NOT_OPEN') return apiFailure('합격 계산기는 공개 후 이용할 수 있습니다.', response);
    if (response.code === 'INVALID_CALCULATOR_INPUT') return apiFailure('입력 성적과 선택한 후보를 다시 확인해주세요.', response);
    return response;
  }
  if (!validResponse(response.data, scores, targets)) return apiInvalidResponse(response, '환산 결과를 확인하지 못했습니다. 다시 조회해주세요.');
  const comparisonScores = calculatorComparisonScores(response.data, scores);
  if (!comparisonScores) return apiInvalidResponse(response, '계산에 사용한 성적 기준을 확인하지 못했습니다. 다시 조회해주세요.');
  return { ...response, data: { ...response.data, results: response.data.results.map((row, index) => {
    const target = targets[index];
    const { forecast, previewCutoff, offerEstimate, externalCutoff, carryoverReference, ...rest } = row;
    const preview = safePreviewCutoff(previewCutoff, row, response.data, target, comparisonScores);
    const possibility = safePossibility(row.possibility, row, response.data);
    const external = safeExternalCutoff(externalCutoff, row, target, preview, possibility);
    const ref = row.referenceComparison;
    const needsForeign = !preview && row.status === 'unavailable' && comparisonScores.basis === 'official'
      && !comparisonScores.exam?.foreign && target.selection?.recordId && ref?.recordId === target.selection.recordId
      && ref?.candidateAdmissionIdentity?.admissionUnitId === target.admissionUnitId
      && ((Array.isArray(ref.currentReasonCodes) && ref.currentReasonCodes.includes('SNU_FOREIGN_GRADE_REQUIRED'))
        || (Array.isArray(ref.reasonCodes) && ref.reasonCodes.includes('BASELINE_FOREIGN_METRICS_REQUIRED')));
    const carryover = validatedCarryover(carryoverReference, row, target);
    return { ...rest, possibility, ...(carryover && { carryoverReference: carryover }), ...(needsForeign ? { foreignGradeRequired: true } : {}),
      referenceComparison: safeCalculatorReference(row.referenceComparison, target, comparisonScores),
      ...(preview ? { previewCutoff: preview } : {}), ...(external ? { externalCutoff: external } : {}) };
  }) } };
}

export async function requestCalculatorAccess({ apiFetch, analysisApiUrl, signal }) {
  const response = await postJson({ apiFetch, url: analysisApiUrl, signal, payload: { type: 'get_calculator_access' }, fallbackError: '이용 상태를 확인하지 못했습니다. 잠시 후 다시 확인해주세요.' });
  if (!response.ok) return response;
  const value = response.data;
  if (!value || value.success !== true || value.contractVersion !== 'jungsi-calculator-access-v1' || value.admissionYear !== 2027
    || !value.access || typeof value.access.allowed !== 'boolean' || !['membership', 'manager', 'purchase', 'none'].includes(value.access.source)
    || value.access.allowed !== (value.access.source !== 'none') || !value.service || value.service.purchaseAvailable !== false
    || !['preparing', 'candidate_check_required'].includes(value.service.state)
    || value.service.workspaceVersion !== undefined && ![1, 2].includes(value.service.workspaceVersion)
    || value.service.selectionVersion !== undefined && value.service.selectionVersion !== 1
    || value.service.officialScoreboardAvailable !== undefined && typeof value.service.officialScoreboardAvailable !== 'boolean'
    || value.service.earlyAccess !== undefined && typeof value.service.earlyAccess !== 'boolean'
    || value.service.earlyAccess === true && (!value.access.allowed || value.access.source !== 'purchase')) return apiInvalidResponse(response, '이용 상태를 확인하지 못했습니다. 다시 확인해주세요.');
  const access = { allowed: value.access.allowed && value.access.source !== 'membership', source: value.access.source === 'membership' ? 'none' : value.access.source };
  const entitlement = value.entitlement ?? null;
  const mode = value.service.calculationMode ?? 'closed', enabled = value.service.calculationEnabled ?? false;
  const { openingAt, serverTime } = value.service;
  if (entitlement !== null && (!access.allowed || access.source !== 'purchase' || !/^APP_[0-9a-f-]{36}$/i.test(entitlement.applicationId || '')
    || typeof entitlement.accessEndsAt !== 'string' || !Number.isFinite(Date.parse(entitlement.accessEndsAt)))
    || access.source === 'purchase' && entitlement === null
    || !['development_preview', 'published', 'published_estimate', 'closed'].includes(mode) || typeof enabled !== 'boolean'
    || enabled !== (mode !== 'closed') || enabled && !access.allowed
    || access.allowed && (value.service.calculationEnabled === undefined || value.service.calculationMode === undefined)
    || value.service.earlyAccess === true && mode !== 'development_preview'
    || (openingAt !== undefined || serverTime !== undefined) && ![openingAt, serverTime].every(at => typeof at === 'string' && Number.isFinite(Date.parse(at)))) return apiInvalidResponse(response, '이용권 정보를 확인하지 못했습니다. 다시 시도해주세요.');
  return { ...response, data: { access, entitlement: entitlement ? { applicationId: entitlement.applicationId, accessEndsAt: entitlement.accessEndsAt } : null,
    service: { state: value.service.state, purchaseAvailable: false, ...(value.service.workspaceVersion === undefined ? {} : { workspaceVersion: value.service.workspaceVersion }),
      ...(value.service.selectionVersion === undefined ? {} : { selectionVersion: value.service.selectionVersion }),
      ...(value.service.recommendationVersion === 1 ? { recommendationVersion: 1 } : {}), ...(openingAt ? { openingAt, serverTime } : {}),
      ...(value.service.officialScoreboardAvailable ? { officialScoreboardAvailable: true } : {}),
      earlyAccess: value.service.earlyAccess === true, calculationEnabled: enabled, calculationMode: mode } } };
}
