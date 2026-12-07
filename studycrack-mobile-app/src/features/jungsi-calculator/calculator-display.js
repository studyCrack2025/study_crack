export function formatCalculatorScore(value, preservePrecision = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return '—';
  const [mantissa, exponent = '0'] = String(value).split('e'), [whole, fraction = ''] = mantissa.split('.');
  const digits = whole + fraction, index = whole.length + Number(exponent);
  const integer = index > 0 ? digits.slice(0, index).padEnd(index, '0') : '0';
  const decimal = index < 0 ? '0'.repeat(-index) + digits : digits.slice(index);
  const padded = decimal.padEnd(2, '0');
  return Number(integer).toLocaleString('ko-KR') + '.' + (preservePrecision ? padded : padded.slice(0, 2));
}
export const referenceScoreLabel = reference => reference.scoreScope === 'csat_component' ? '수능 반영점수'
  : reference.legacyScore ? '기존 산식 환산점수' : '예상 환산점수';

const trackLabels = new Map([
  ['curriculum_excellence', '교과우수전형'], ['regional_balanced', '지역균형전형'],
  ['general_contract', '일반전형'], ['christian', '기독교전형']
]);
export const calculatorTrackLabel = track => trackLabels.get(track) ?? track;

const isScore = value => Number.isFinite(value) && value >= 0;
const displayedCutoffs = possibility => ['available', 'reference_only'].includes(possibility?.status) ? possibility.cutoffs : null;

function comparableCutoffs(possibility) {
  const values = displayedCutoffs(possibility);
  const pass = isScore(values?.pass) ? values.pass : null;
  const registered70 = isScore(values?.registered70) ? values.registered70 : null;
  return pass !== null && registered70 !== null && pass > registered70 ? [null, null] : [pass, registered70];
}

export function calculatorOfferLine(possibility) {
  const estimate = displayedCutoffs(possibility) && possibility.offerEstimate;
  if (!estimate) return null;
  const csatComponent = estimate.scope === 'csat_component';
  const percent = `약 ${estimate.percent}%`;
  return {
    label: csatComponent ? '수능 반영분 추정 합격 가능성' : '추정 합격 가능성',
    value: `${percent} (${estimate.low}~${estimate.high}%)`,
    summary: csatComponent ? `수능 기준 ${percent}` : percent
  };
}

export const EXTERNAL_CUTOFF_LABEL = '외부 CSV 추정 합격 컷';
const cutoffGroups = { ga: '가군', na: '나군', da: '다군' };

export function externalCutoffNote(cutoff) {
  const source = cutoff.match === 'shared_unit' ? '세부 종목은 같은 학과의 외부 합산 추정치를 참고합니다.'
    : cutoff.match === 'different_group' ? `외부 CSV의 ${cutoffGroups[cutoff.sourceGroup]} 점수입니다. 현재 모집군에서는 참고용으로 표시합니다.`
    : cutoff.scale === 'source' ? '외부 CSV의 원래 점수입니다. 내 점수와 비교하려면 환산 기준 확인이 필요합니다.'
    : cutoff.pass === cutoff.sourcePass ? '외부 CSV에서 추정한 합격 컷입니다.'
    : `외부 CSV ${formatCalculatorScore(cutoff.sourcePass)}점을 계산기 척도로 환산한 추정 컷입니다.`;
  if (cutoff.reference70?.basis === 'historical') return `${source} ${HISTORICAL_CUTOFF_NOTE}`;
  return cutoff.reference70?.basis === 'peer_estimate' ? source + ' 같은 대학의 유사 전형 컷 간격을 반영해 70% 컷을 추정했습니다.' : source;
}

export function calculatorCutoffLines(reference, possibility, { showOffer = true, externalCutoff } = {}) {
  const [pass, registered] = comparableCutoffs(possibility);
  const prior = possibility?.historicalGuideComparison;
  const formatCutoff = score => formatCalculatorScore(score, possibility?.csvCalibrated === true);
  const lines = [pass === null && externalCutoff
    ? { label: EXTERNAL_CUTOFF_LABEL, value: `약 ${formatCalculatorScore(externalCutoff.pass)}점` }
    : { label: prior ? '과거 입결 기준 합격 참고선' : '예상 합격 컷', value: pass !== null ? `${formatCutoff(pass)}점` : '산출 보류' }];
  if (registered !== null) {
    const label = prior ? `${possibility.sourceYear}학년도 최종등록자 70% 컷` : possibility.modeled ? '예상 최종등록자 70% 컷' : '70% 참고선';
    lines.push({ label, value: `${formatCutoff(registered)}점` });
  }
  const external70 = pass === null ? externalCutoff?.reference70 : null;
  if (external70?.basis === 'peer_estimate') {
    lines.push({ label: '유사학과 기반 추정 70% 컷', value: `약 ${formatCalculatorScore(external70.score)}점` });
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

export function referenceCaution(reference) {
  if (reference?.scoreScope === 'csat_component') return '대학의 수능 반영분입니다. 학생부·면접 등은 전형에 따라 별도로 반영됩니다.';
  return reference?.legacyScore ? '기존 산식으로 계산한 참고 점수입니다. 적용 연도를 확인 중입니다.'
    : '예상 합격 컷과 지원 단계에는 검수를 마친 기준선을 사용합니다.';
}

export const HISTORICAL_CUTOFF_NOTE = '과거 입결은 해당 학년도 반영 기준으로 대학이 공개한 점수입니다.';
export const OFFER_ESTIMATE_NOTE = '환산점수, 예상 컷, 확인된 모집인원과 입결을 반영한 추정치입니다.';
export function previewScoreLabel(cutoff) {
  if (cutoff.scoreEstimateBasis === 'kosok_20261129_mixed_inquiry') return '고속 가채점 기준 예상 환산점수';
  if (cutoff.scoreScope === 'csat_component') return cutoff.inputBasis === 'official' ? '수능 반영점수' : '가채점 수능 반영점수';
  return cutoff.inputBasis === 'official' ? '예상 환산점수' : '가채점 환산점수';
}
export function previewScoreNote(cutoff) {
  if (cutoff.historicalGuideComparison) return '같은 전형의 과거 최종등록 자료로 비교합니다. 합격 참고선은 과거 등록성적에 근거한 값입니다.';
  if (!cutoff.modeled) return '가채점 성적을 반영한 예상 환산점수입니다.';
  const source = cutoff.peerEstimate ? '과거 입결과 유사 모집단위로 추정한 컷입니다.' : '과거 입결로 추정한 2027학년도 컷입니다.';
  const calibration = cutoff.csvCalibrated ? ' 외부 CSV 예상 컷을 기준으로 두 컷을 같은 폭으로 보정했습니다.' : '';
  const projection = cutoff.scoreEstimateBasis === 'kosok_20261129_mixed_inquiry'
    ? ' 11월 29일 고속 가채점 기준으로 과탐에 10%를 더한 뒤 높은 탐구 1과목을 반영했습니다. 명지대의 혼합탐구 적용 순서는 확인 중입니다.'
    : cutoff.projectedInputs ? ' 올해 환산에 필요한 일부 값도 추정치를 사용했습니다.' : '';
  return source + calibration + projection;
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
