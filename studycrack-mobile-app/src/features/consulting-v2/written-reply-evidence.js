import { CALCULATOR_RISK_BANDS } from '../jungsi-calculator/calculator-indicators.js';

const name = value => typeof value === 'string' && value.length > 0 && value.length <= 120 && !/[<>\u0000-\u001f\u007f]/.test(value);
const number = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1e12;
const questionKinds = ['admission_comparison', 'major_alternatives', 'application_portfolio', 'academic_transfer', 'curriculum_change', 'admission_policy', 'commute', 'general'];
const questionStatuses = ['comparable', 'partial', 'search_incomplete', 'score_confirmation_required', 'source_unavailable', 'outside_requested_scope', 'context_only'];
const questionFields = ['id', 'kind', 'status', 'sourceRefs', 'conditions', 'review', 'unitIds', 'catalogMatchIds', 'officialIndexes'];
const uniqueList = (values, max, test) => Array.isArray(values) && values.length <= max && new Set(values).size === values.length && values.every(test);
const equalSet = (array, set) => array.length === set.size && array.every(value => set.has(value));

function validQuestions(questions, unitIds, catalogIds, officialCount, uses) {
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > 6) return false;
  if (!questions.every((row, index) => row && typeof row === 'object' && !Array.isArray(row)
    && Object.keys(row).length === questionFields.length && questionFields.every(key => Object.hasOwn(row, key))
    && row.id === 'Q' + (index + 1) && questionKinds.includes(row.kind) && questionStatuses.includes(row.status)
    && uniqueList(row.sourceRefs, 30, ref => typeof ref === 'string' && /^M(?:0[1-9]|[12]\d|30)$/.test(ref)) && row.sourceRefs.length > 0
    && uniqueList(row.conditions, 9, name) && [null, 'draft_needed', 'partial_draft'].includes(row.review)
    && uniqueList(row.unitIds, 8, id => unitIds.has(id)) && uniqueList(row.catalogMatchIds, 8, id => catalogIds.has(id))
    && uniqueList(row.officialIndexes, officialCount, index => Number.isInteger(index) && index >= 0 && index < officialCount))) return false;
  const linkedUnits = new Set(questions.flatMap(row => row.unitIds)), linkedCatalog = new Set(questions.flatMap(row => row.catalogMatchIds));
  return linkedUnits.size === unitIds.size && linkedCatalog.size === catalogIds.size
    && new Set(questions.flatMap(row => row.officialIndexes)).size === officialCount
    && uses.every(use => use.claims.every(claim => claim.kind === 'cut_comparison') && equalSet(use.claims.map(claim => claim.admissionUnitId), linkedUnits)
      && equalSet(use.catalogMatchIds, linkedCatalog));
}

export const evidenceGroup = value => ({ ga: '가군', na: '나군', da: '다군', other: '기타군' })[value] || '';
export const evidenceBand = value => ({ stable: '안정', appropriate: '적정', neutral: '중립', challenge: '도전', risky: '위험', unknown: '판단 보류' })[value] || '';
export const assessmentLabel = row => row.reasonCodes.includes('FEMALE_APPLICANT_ELIGIBILITY_UNCONFIRMED') ? '여대 지원 자격 충족 가정'
  : row.reasonCodes.includes('CUT_DISTANCE_LARGE') ? '컷과 차이 큼'
  : row.role === 'reach' && row.reasonCodes.includes('NEAR_PASS_LINE') ? '컷 근처·상향'
    : ({ stable: '안정 검토', appropriate: '적정 검토', near: '컷 근처', reach: '상향', conditional: '조건부 검토' })[row.role] || '';
export const catalogReason = code => ({ AMBIGUOUS_ENTITY: '캠퍼스·모집단위 확인 필요', FORMULA_REVIEW_PENDING: '환산식 검수 중', CUT_UNAVAILABLE: '비교 가능한 컷 미확인',
  CAPACITY_PENDING: '이월 인원 확정 대기', INELIGIBLE: '지원 요건 미충족', ELIGIBILITY_REVIEW_REQUIRED: '지원 자격 확인 필요',
  SCORE_CONFIRMATION_REQUIRED: '성적표 확인 필요', PARTIAL_SEARCH: '검색 미완료' })[code] || '전형 자료 확인 필요';
const writtenPoints = { maximumFractionDigits: 2 };
const writtenScoreFormatter = new Intl.NumberFormat('ko-KR', writtenPoints);
const writtenDifferenceFormatter = new Intl.NumberFormat('ko-KR', { ...writtenPoints, signDisplay: 'exceptZero' });
const truncatedPoints = new Intl.NumberFormat('ko-KR', { ...writtenPoints, roundingMode: 'trunc', useGrouping: false });
const fullPoints = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 20 });
export const formatWrittenScore = (value, precision, kind) => {
  if (!precision) return writtenScoreFormatter.format(value) + '점';
  return (precision === kind ? fullPoints : truncatedPoints).format(value) + '점';
};
export const signedScore = value => writtenDifferenceFormatter.format(value) + '점';
const visiblePoints = new Intl.NumberFormat('ko-KR', { ...writtenPoints, useGrouping: false });
const hundredths = value => Math.round(Number(visiblePoints.format(value)) * 100);
export const signedVisibleDifference = (score, line, precision) => {
  if (!precision) return signedScore((hundredths(score) - hundredths(line)) / 100);
  const shown = (value, kind) => precision === kind ? value : Number(truncatedPoints.format(value));
  return signedScore(Number((shown(score, 'score') - shown(line, 'cut')).toFixed(9)));
};
export const passLineLabel = unit => unit.proof.cut?.passStatistic === 'final_admission_minimum' ? '최종 합격 최저선' : '합격권 추정선';
export const registeredLineLabel = unit => unit.proof.cut?.registered70Statistic === 'registered_70pct_estimate' ? '등록자 70% 추정선' : '등록자 70%선';
export function evidenceUrl(value) {
  if (typeof value !== 'string' || value.length > 1000 || /[<>\s\u0000-\u001f\u007f]/.test(value)) return null;
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    return url.protocol === 'https:' && !url.username && !url.password && (!url.port || url.port === '443') && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)
      && !/(?:^|\.)(?:localhost|local|internal)$/.test(host) && ![...url.searchParams.keys()].some(key => /token|signature|credential|authorization|x-amz-|secret/i.test(key)) ? url.href : null;
  } catch { return null; }
}
const scoreBand = n => n === null ? 'unknown' : n >= 80 ? 'stable' : n >= 65 ? 'appropriate' : n >= 45 ? 'neutral' : n >= 25 ? 'challenge' : 'risky';
export const calculatorStageLabel = view => view.band === null ? '점수 비교만 가능'
  : CALCULATOR_RISK_BANDS.find(([band]) => band === view.band)?.[1] + ' · 약 ' + view.percent + '% (' + view.low + '~' + view.high + '%)';

function validCalculatorStage(unit) {
  const view = unit.calculator;
  if (!view || unit.possibilityIndex !== null || !unit.referenceLines
      || (view.scope === 'assumed_total' ? unit.scoreScope !== 'csat_component' || ![100, 200].includes(view.assumed)
        : view.scope !== unit.scoreScope || view.assumed !== 0)) return false;
  const role = unit.assessment?.role;
  if (view.band === null) return role === 'conditional' && Object.keys(view).length === 3;
  const { percent, low, high, floor } = view;
  return [percent, low, high].every(n => Number.isInteger(n) && n >= 2 && n <= 98)
    && low <= percent && percent <= high && percent - low <= 3 && high - percent <= 3 && scoreBand(percent) === view.band
    && typeof floor === 'boolean' && (!floor || percent === 65 && unit.convertedScore >= unit.referenceLines.registered70Line
      && unit.referenceLines.registered70Line > unit.referenceLines.passLine)
    && (role === 'conditional' || role === ({ stable: 'stable', appropriate: 'appropriate', neutral: 'near', challenge: 'reach' })[view.band]);
}

export function validReplyEvidence(value) {
  const v2 = value?.version === 'written-reply-evidence-v2';
  const single = value?.draftPolicyVersion === 4;
  const options = value?.draftPolicyVersion === 5;
  const questions = value?.draftPolicyVersion === 3 || single || options;
  if (!value || !v2 && value.version !== 'written-reply-evidence-v1' || !['official_reviewed', 'historical_reference', 'student_reported', 'unavailable'].includes(value.scoreBasis)
      || ![null, 2026].includes(value.referenceYear) || !Array.isArray(value.units) || value.units.length > 12 || !Array.isArray(value.documents) || value.documents.length > 48
      || !Array.isArray(value.uses) || (options ? value.uses.length < 1 || value.uses.length > 3 : value.uses.length !== (single ? 1 : 2)) || JSON.stringify(value).length > 35000
      || value.draftPolicyVersion !== undefined && !(v2 && questions) || questions !== (value.questions !== undefined)) return false;
  if ([...value.units, ...value.documents, ...value.uses].some(row => !row || typeof row !== 'object' || Array.isArray(row))
      || value.uses.some(use => !Array.isArray(use.claims) || use.claims.some(claim => !claim || typeof claim !== 'object' || Array.isArray(claim)))) return false;
  if (value.release !== null && (!value.release || ![value.release.releaseId, value.release.formulaVersion, value.release.eligibilityRuleVersion].every(name)
      || !/^sha256:[a-f0-9]{64}$/.test(value.release.contentDigest))) return false;
  const ids = new Set(value.units.map(unit => unit.admissionUnitId)), docs = new Set(value.documents.map(doc => doc.sourceId));
  if (ids.size !== value.units.length || docs.size !== value.documents.length || value.documents.some(doc => !/^SOURCE_[A-Za-z0-9_-]{1,100}$/.test(doc.sourceId)
      || !name(doc.title) || !/^[a-f0-9]{64}$/.test(doc.checksum) || doc.url !== null && evidenceUrl(doc.url) !== doc.url
      || doc.page !== null && (!Number.isInteger(doc.page) || doc.page < 1 || doc.page > 10000)
      || doc.admissionYear !== null && (!Number.isInteger(doc.admissionYear) || doc.admissionYear < 2000 || doc.admissionYear > 2027))) return false;
  const sources = rows => Array.isArray(rows) && rows.length > 0 && rows.length <= 12 && rows.every(id => docs.has(id));
  const official = value.officialEvidence;
  if (official !== undefined && (!v2 || !Array.isArray(official) || official.length < 1 || official.length > 4 || official.some(row =>
    !row || !['scoring', 'history', 'schedule', 'policy'].includes(row.topic)
    || typeof row.target !== 'string' || row.target.length > 160 || !row.target.length || /[<>\u0000-\u001f\u007f]/.test(row.target)
    || !Number.isInteger(row.year) || row.year < 2000 || row.year > 2099 || !['verified', 'partial', 'unavailable'].includes(row.status)
    || typeof row.text !== 'string' || !row.text.length || row.text.length > 360 || /[<>\u0000-\u001f\u007f]/.test(row.text)
    || (row.status === 'unavailable' ? !Array.isArray(row.sourceIds) || row.sourceIds.length !== 0 : !sources(row.sourceIds))
  ))) return false;
  const catalog = new Set();
  if (v2 && (typeof value.searchIncomplete !== 'boolean' || !Array.isArray(value.catalogMatches) || value.catalogMatches.length > (questions ? 8 : 4) || value.catalogMatches.some(row => {
    if (!row || !/^UNIT_[A-Z0-9_-]{3,72}$/.test(row.id) || catalog.has(row.id) || ![row.universityName, row.campusName, row.unitName, row.trackName].every(name)
      || !evidenceGroup(row.admissionGroup) || !/^[A-Z][A-Z0-9_]{1,99}$/.test(row.reasonCode) || !sources(row.sourceIds)) return true;
    catalog.add(row.id);
    return false;
  }))) return false;
  for (const unit of value.units) {
    const proof = unit.proof, lines = unit.referenceLines, index = unit.possibilityIndex;
    const fromComparison = unit.admissionTrackName !== undefined;
    if (fromComparison && (!name(unit.admissionTrackName) || !['admission_score', 'csat_component'].includes(unit.scoreScope)
        || ![null, 1, 2, 3].includes(unit.preferenceRank) || ['projectedInputs', 'peerEstimate', 'scoreInputEstimated'].some(key => typeof unit[key] !== 'boolean'))) return false;
    if (!/^UNIT_[A-Z0-9_-]{3,72}$/.test(unit.admissionUnitId) || ![unit.universityName, unit.campusName, unit.admissionUnitName].every(name)
        || !evidenceGroup(unit.admissionGroup) || unit.admissionYear !== 2027 || !number(unit.convertedScore) || !(fromComparison && unit.maximumScore === null || number(unit.maximumScore) && unit.maximumScore > 0)
        || !proof || !/^FORMULA_[A-Z0-9_-]{3,100}$/.test(proof.formulaId) || !/^CANONICAL_[A-F0-9]{64}$/.test(proof.scaleId)
        || !/^sha256:[a-f0-9]{64}$/.test(proof.bindingDigest) || !sources(proof.scoreSourceIds)) return false;
    if (lines === null) { if (proof.cut !== null || index !== null || unit.riskBand !== 'unknown') return false; }
    else {
      const cut = proof.cut;
      if (!lines || !number(lines.passLine) || !number(lines.registered70Line) || (fromComparison ? lines.passLine > lines.registered70Line : lines.passLine >= lines.registered70Line) || lines.targetYear !== 2027
          || !Number.isInteger(lines.sourceYear) || lines.sourceYear < 2000 || lines.sourceYear > 2027 || !cut || cut.scaleId !== proof.scaleId
          || !['admission_line_estimate', 'final_admission_minimum'].includes(cut.passStatistic)
          || !['registered_70pct', 'registered_70pct_estimate'].includes(cut.registered70Statistic) || !sources(cut.passSourceIds) || !sources(cut.registered70SourceIds)) return false;
    }
    const expected = scoreBand(index);
    if (unit.calculator !== undefined && (!v2 || !fromComparison || !validCalculatorStage(unit))) return false;
    if (index !== null && (!Number.isInteger(index) || index < 1 || index > 99) || unit.riskBand !== expected) return false;
    if (v2) {
      const row = unit.assessment;
      if (!row || !lines || row.candidateRef !== unit.admissionUnitId || !['stable', 'appropriate', 'near', 'reach', 'conditional'].includes(row.role)
        || !Array.isArray(row.reasonCodes) || row.reasonCodes.length > 24 || !row.reasonCodes.every(code => /^[A-Z][A-Z0-9_]{1,99}$/.test(code))
        || row.passDelta !== Number((unit.convertedScore - lines.passLine).toFixed(6))
        || row.registered70Delta !== Number((unit.convertedScore - lines.registered70Line).toFixed(6))) return false;
    }
  }
  const styles = options && value.uses[1]?.style === 'strategy' ? ['core', 'strategy', 'empathic'] : ['core', 'empathic'];
  return value.uses.every((use, index) => use.style === styles[index] && Array.isArray(use.claims) && use.claims.length <= (v2 ? 8 : 3)
    && new Set(use.claims.map(claim => claim.admissionUnitId)).size === use.claims.length && use.claims.every(claim => ids.has(claim.admissionUnitId)
      && ['score', 'cut_comparison'].includes(claim.kind) && (claim.kind === 'score' || value.units.find(unit => unit.admissionUnitId === claim.admissionUnitId).referenceLines))
    && (!v2 || Array.isArray(use.catalogMatchIds) && new Set(use.catalogMatchIds).size === use.catalogMatchIds.length && use.catalogMatchIds.every(id => catalog.has(id))))
    && (!questions || validQuestions(value.questions, ids, catalog, official?.length ?? 0, value.uses));
}
export function unitEvidenceSources(value, unit, kind) {
  return value.documents.flatMap(doc => {
    const roles = [unit.proof.scoreSourceIds.includes(doc.sourceId) ? '환산점수 계산' : '',
      kind === 'cut_comparison' && unit.proof.cut?.passSourceIds.includes(doc.sourceId) ? passLineLabel(unit) : '',
      kind === 'cut_comparison' && unit.proof.cut?.registered70SourceIds.includes(doc.sourceId) ? registeredLineLabel(unit) : ''].filter(Boolean);
    return roles.length ? [{ ...doc, roles }] : [];
  });
}
