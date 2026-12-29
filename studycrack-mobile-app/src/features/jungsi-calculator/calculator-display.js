export function formatCalculatorScore(value, preservePrecision = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—';
  const [mantissa, exponent = '0'] = String(value).split('e'), [whole, fraction = ''] = mantissa.split('.');
  const digits = whole + fraction, index = whole.length + Number(exponent);
  const integer = index > 0 ? digits.slice(0, index).padEnd(index, '0') : '0';
  const decimal = index < 0 ? '0'.repeat(-index) + digits : digits.slice(index);
  const padded = decimal.padEnd(2, '0');
  return Number(integer).toLocaleString('ko-KR') + '.' + (preservePrecision ? padded : padded.slice(0, 2));
}
export function personalScoreDisplay(university, preview, reference) {
  const score = preview ?? reference;
  const precise = university === '연세대학교' && score?.scoreScope === 'csat_component'
    && (preview ? preview.projectedInputs === false : reference.status === 'academic_score_without_cut');
  return { value: formatCalculatorScore(score?.convertedScore, precise),
    note: preview?.excludedSchoolRecordPercent === 10 ? '수능 환산점수만 표시 · 학생부 10% 미포함' : null };
}
export const referenceScoreLabel = reference => reference.scoreScope === 'csat_component' ? '수능 반영점수'
  : reference.legacyScore ? '참고 환산점수' : '예상 환산점수';

const trackLabels = new Map([
  ['curriculum_excellence', '교과우수전형'], ['regional_balanced', '지역균형전형'],
  ['practical', '실기전형'], ['music', '실용음악 실기전형'],
  ['general_contract', '일반전형'], ['christian', '기독교전형']
]);
export const calculatorTrackLabel = track => trackLabels.get(track) ?? track;

const isScore = value => Number.isFinite(value) && value >= 0;
const displayedCutoffs = possibility => ['available', 'reference_only'].includes(possibility?.status) ? possibility.cutoffs : null;

function comparableCutoffs(possibility) {
  const values = displayedCutoffs(possibility);
  const pass = isScore(values?.pass) ? values.pass : null;
  const registered70 = !possibility?.singleAnchor && isScore(values?.registered70) ? values.registered70 : null;
  return pass !== null && registered70 !== null && pass > registered70 ? [null, null] : [pass, registered70];
}

export function calculatorOfferLine(possibility) {
  const estimate = displayedCutoffs(possibility) && possibility.offerEstimate;
  if (!estimate) return null;
  const percent = `약 ${estimate.percent}%`;
  return {
    label: possibility.assessmentScope === 'first_round' ? '1단계 수능 기준 추정 가능성'
      : possibility.assessmentScope === 'academic' ? '수능 기준 추정 가능성' : '추정 합격 가능성',
    value: `${percent} (${estimate.low}~${estimate.high}%)`,
    summary: possibility.assessmentScope === 'first_round' ? '1단계 ' + percent
      : possibility.assessmentScope === 'academic' ? '수능 ' + percent : percent
  };
}

const cutoffGroups = { ga: '가군', na: '나군', da: '다군' };

export function calculatorCutoffLines(reference, possibility, { showOffer = true, externalCutoff } = {}) {
  const [pass, registered] = comparableCutoffs(possibility);
  const prior = possibility?.historicalGuideComparison;
  const formatCutoff = score => formatCalculatorScore(score, possibility?.cutoffPrecision === 'full' || possibility?.csvCalibrated === true);
  const lines = [pass === null && externalCutoff
    ? { label: '합격 참고선', value: `약 ${formatCalculatorScore(externalCutoff.pass)}점` }
    : { label: prior ? '과거 합격 참고선' : '예상 합격 컷', value: pass !== null ? `${formatCutoff(pass)}점` : '산출 보류' }];
  if (registered !== null) {
    const label = prior ? `${possibility.sourceYear}학년도 최종등록자 70% 컷` : possibility.modeled ? '예상 최종등록자 70% 컷' : '70% 참고선';
    lines.push({ label, value: `${formatCutoff(registered)}점` });
  }
  const external70 = pass === null ? externalCutoff?.reference70 : null;
  if (external70?.basis === 'peer_estimate') {
    lines.push({ label: '70% 참고선', value: `약 ${formatCalculatorScore(external70.score)}점` });
  }
  const offer = showOffer && calculatorOfferLine(possibility);
  if (offer) lines.push(offer);
  const historical = reference?.historical70 ?? (external70?.basis === 'historical' ? external70 : null);
  if (historical) {
    const { year, score, group, institution, combinedUnit, scoreKind } = historical;
    const cohort = [cutoffGroups[group], institution, combinedUnit && `${combinedUnit} 통합`].filter(Boolean).join(' ');
    const scope = scoreKind === 'selection_total' ? ' (선발총점)' : '';
    const label = `${year}학년도 ${cohort ? cohort + ' ' : ''}최종등록자 70% 컷${scope}`;
    lines.push({ label, value: `${score.toLocaleString('ko-KR', { maximumFractionDigits: 10 })}점` });
  }
  return lines;
}

export function previewScoreLabel(cutoff) {
  if (cutoff.assumedSchoolRecordPoints) return cutoff.inputBasis === 'official' ? '예상 환산점수' : '가채점 환산점수';
  if (cutoff.scoreEstimateBasis === 'preliminary_mixed_inquiry') return '혼합탐구 예상 환산점수';
  if (cutoff.scoreScope === 'csat_component') return cutoff.inputBasis === 'official' ? '수능 반영점수' : '가채점 수능 반영점수';
  return cutoff.inputBasis === 'official' ? '예상 환산점수' : '가채점 환산점수';
}
export function previewScoreNote(cutoff) {
  if (cutoff.assessmentScope === 'first_round') return '1단계 수능 점수만 비교한 추정치입니다. 최종 선발에는 별도 평가가 반영됩니다.';
  if (cutoff.assessmentScope === 'academic') return '지원 자격 충족 시 수능 성적만 비교한 추정치입니다. 학생부·실기·면접 등은 별도로 확인해 주세요.';
  if (cutoff.conditional) return '지원 자격을 충족한 경우의 수능 성적 기준 추정치입니다. 면접 등 별도 평가와 지원 요건을 확인해 주세요.';
  if (cutoff.registrationProjection) return '70% 컷은 비교용 추정치입니다. 합격 가능성은 예상 합격 컷을 기준으로 계산했습니다.';
  if (cutoff.singleAnchor && cutoff.projectedInputs) return '수능 반영점수와 합격 가능성은 추정치입니다. 실제 반영점수에 따라 달라질 수 있습니다.';
  if (cutoff.singleAnchor) return cutoff.scoreScope === 'csat_component'
    ? '수능 반영점수와 예상 합격 컷을 비교한 추정치입니다.'
    : '예상 합격 컷 한 가지를 기준으로 추정했습니다.';
  if (cutoff.assumedSchoolRecordPoints) return `학생부 만점(${cutoff.assumedSchoolRecordPoints}점)을 가정해 내 점수와 두 컷을 같은 척도로 비교합니다. 실제 학생부 점수에 따라 결과가 달라질 수 있습니다.`;
  if (cutoff.scoreEstimateBasis === 'preliminary_mixed_inquiry') return '혼합탐구 환산점수는 확정 결과와 다를 수 있습니다.';
  return cutoff.projectedInputs ? '예상 환산점수는 확정 결과와 다를 수 있습니다.' : null;
}
export const CALCULATOR_STAGE_NOTE = '지원 단계는 실제 합격 확률이 아닙니다. 개인별 지원 자격과 학생부·면접·실기 반영은 별도 확인이 필요합니다.';

const differenceFormat = new Intl.NumberFormat('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function cutoffDifference(score, cutoff) {
  if (cutoff === null) return null;
  const delta = score - cutoff;
  if (Math.abs(delta) < 0.005) return '0점';
  return `${delta > 0 ? '+' : '−'}${differenceFormat.format(Math.abs(delta))}점`;
}

export function calculatorScorePosition(score, possibility) {
  const [pass, registered] = comparableCutoffs(possibility);
  if (!isScore(score) || pass === null || registered === null) return null;
  const values = [score, pass, registered];
  const min = Math.min(...values), max = Math.max(...values);
  const padding = Math.max((max - min) * 0.12, 0.05);
  const position = value => 100 * (value - min + padding) / (max - min + 2 * padding);
  return { points: values.map(position), differences: [cutoffDifference(score, pass), cutoffDifference(score, registered)] };
}

export function calculatorCardScoreComparison(score, possibility) {
  const [pass, registered] = comparableCutoffs(possibility);
  const anchor = pass ?? registered;
  if (!isScore(score) || anchor === null) return null;
  const differences = [cutoffDifference(score, pass), cutoffDifference(score, registered)];
  if (pass === null || registered === null || pass === registered) {
    return { points: [score === anchor ? 50 : null, pass === null ? null : 50, registered === null ? null : 50], differences, offscale: null };
  }
  const ratio = (score - pass) / (registered - pass);
  const own = 36 + 28 * Math.max(-1, Math.min(2, ratio));
  const offscale = ratio < -1 ? 'left' : ratio > 2 ? 'right' : null;
  return { points: [own, 36, 64], differences, offscale };
}
