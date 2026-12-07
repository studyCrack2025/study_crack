import React from 'react';
import CalculatorForecast, { calculatorForecastNote } from './CalculatorForecast.jsx';
import { calculatorCardScoreComparison, calculatorOfferLine, calculatorTrackLabel, formatCalculatorScore, OFFER_ESTIMATE_NOTE, referenceScoreLabel } from './calculator-display.js';
import CalculatorReference, { CalculatorCautions, CalculatorCutoffLines, CARD_SCORE_COMPARISON_NOTE } from './CalculatorReference.jsx';
import { calculatorSelectionNotice } from './calculator-indicators.js';

const groups = { ga: '가군', na: '나군', da: '다군' };
const explanations = {
  DATA_RELEASE_NOT_READY: '2027학년도 환산 자료의 운영 승인을 기다리고 있습니다.',
  CROSSWALK_NOT_APPROVED: '이 자료 버전의 학과·전형 연결 검수가 아직 완료되지 않았습니다.',
  UNIT_NOT_REVIEWED: '선택한 학과는 아직 환산 검수가 완료되지 않았습니다.',
  UNIT_SELECTION_REQUIRED: '캠퍼스·전형·모집군을 선택한 뒤 다시 조회해주세요.',
  UNIT_SELECTION_CHANGED: '자료가 바뀌었습니다. 전형을 다시 선택해주세요.',
  RAW_SCOREBOARD_NOT_RELEASED: '2027학년도 가채점 변환 자료가 아직 없습니다. 성적표 기준으로 입력하면 환산을 조회할 수 있습니다.',
  DATA_RELEASE_CHANGED: '조회 중 자료가 갱신되었습니다. 다시 조회해주세요.',
  MATH_SELECTION_NOT_ALLOWED: '선택한 수학 과목이 이 모집단위의 응시 조건에 맞지 않습니다.',
  INQUIRY_TRACK_NOT_ALLOWED: '선택한 탐구 과목이 이 모집단위의 응시 조건에 맞지 않습니다.',
  INQUIRY_TIE_POLICY_REVIEW_REQUIRED: '탐구 백분위가 같아 어느 과목의 가산점을 반영할지 확인 중입니다.',
  INQUIRY_BONUS_ORDER_REVIEW_REQUIRED: '과탐 가산 전후에 상위 탐구 과목이 바뀌어 대학의 적용 순서를 확인 중입니다.',
  SPECIAL_REQUIREMENT_REVIEW_REQUIRED: '추가 지원 조건을 확인해야 하는 전형입니다.',
  SCORE_LOOKUP_NOT_FOUND: '환산에 필요한 등급표 또는 탐구 변환표가 아직 준비되지 않았습니다.',
  FORMULA_REQUIRES_MANUAL_REVIEW: '이 모집단위의 환산식 검수가 아직 완료되지 않았습니다.'
};
const formatted = formatCalculatorScore;

export default function CalculatorResult({ result, current, selectedId, onSelect, exactSelection = false, actions, offerInDetails = false, numericOnly = false }) {
  if (!result) return <small>환산점수 조회 후 자료 상태를 확인할 수 있습니다.</small>;
  const notice = current && calculatorSelectionNotice(result);
  const { referenceComparison: reference, previewCutoff, externalCutoff, possibility, selected, status } = result;
  const formal = status === 'available' && !previewCutoff;
  const hasReference = reference?.convertedScore != null;
  const offer = exactSelection && calculatorOfferLine(possibility);
  const explanation = notice?.note || explanations[result.reasonCodes.find(code => explanations[code])] || '이 모집단위의 산식·지원 조건을 더 확인해야 합니다. 현재는 점수를 제공하지 않습니다.';
  const maximumNote = formal && (result.scoreScale === 'raw_points' ? '별도 기준 만점이 없는 점수입니다.' : `기준 만점 ${formatted(result.maximumScore)}점 · 가산점에 따라 초과할 수 있습니다.`);
  return <div className="jcalc-result" data-card={exactSelection || undefined}>
    {!notice && !exactSelection && result.choices.length > 1 && <label className="jcalc-field"><span>캠퍼스·전형·모집군</span><select aria-label={`${result.university} ${result.major} 전형 선택`} value={selectedId || ''} onChange={event => onSelect(event.target.value)}><option value="">선택해주세요</option>{result.choices.map(option => <option key={option.admissionUnitId} value={option.admissionUnitId}>{option.campusName} · {option.unitName} · {calculatorTrackLabel(option.trackName)} · {groups[option.admissionGroup]}</option>)}</select></label>}
    {current && !notice && !exactSelection && selected && <p className="jcalc-result-context">{selected.campusName} · {selected.unitName}<br />{calculatorTrackLabel(selected.trackName)} · {groups[selected.admissionGroup]}</p>}
    {current ? formal ? <div className="jcalc-score"><span>{result.scoreScope === 'csat_component' ? '수능 반영점수' : '예상 환산점수'}</span><strong>{formatted(result.convertedScore)}<small>점</small></strong>{!exactSelection && <small>{maximumNote}</small>}</div>
      : (notice || !previewCutoff && !hasReference) && <p className="jcalc-result-message">{!notice && status === 'ineligible' && <b>응시 조건 확인 필요<br /></b>}{explanation}</p>
      : <p className="jcalc-result-message">입력 조건이 바뀌었습니다. 환산점수를 다시 조회해주세요.</p>}
    {current && !exactSelection && <CalculatorForecast result={result} />}
    {current && (formal ? <>
      <CalculatorCutoffLines reference={reference} possibility={possibility} externalCutoff={externalCutoff} score={result.convertedScore} compact={exactSelection} offerInDetails={offerInDetails} numericOnly={numericOnly} />
      <CalculatorCautions actions={actions}>
        {exactSelection && <p className="jcalc-forecast-note">{maximumNote}</p>}
        {exactSelection && !numericOnly && calculatorCardScoreComparison(result.convertedScore, possibility) && <p className="jcalc-forecast-note">{CARD_SCORE_COMPARISON_NOTE}</p>}
        {offer && <p className="jcalc-forecast-note">{offerInDetails && <>{offer.label} {offer.value}<br /></>}{OFFER_ESTIMATE_NOTE}</p>}
        {result.scoreScope === 'csat_component' && <p className="jcalc-forecast-note">{result.precisionPolicy === 'exact_integer_domain' ? '공개 수능식의 계산값입니다. 최종 소수점 처리와 학생부·면접·실기 반영은 별도 확인이 필요합니다.' : '수능 반영 점수입니다. 학생부·면접·실기 점수는 별도입니다.'}</p>}
        <p className="jcalc-forecast-note">{calculatorForecastNote(possibility)} 개인별 지원 자격과 학생부·면접·실기 반영은 별도 확인이 필요합니다.</p>
        {possibility?.status === 'available' && <p className="jcalc-forecast-note">자료 기준 · {possibility.publicationId} · {possibility.policyVersion}</p>}
        {hasReference && (exactSelection ? <>
          <p className="jcalc-forecast-note">{referenceScoreLabel(reference)} {formatted(reference.convertedScore)}점 · 별도 산식 참고값</p>
          {reference.recordId && <p className="jcalc-forecast-note">자료 출처 · {reference.recordId}<br />{reference.sourceIds.join(' · ')}</p>}
        </> : <><p className="jcalc-forecast-note">아래는 별도 산식의 참고 자료입니다. 위 환산점수와 다른 점수 척도일 수 있습니다.</p><CalculatorReference reference={reference} showCutoffs={false} /></>)}
      </CalculatorCautions>
    </> : !notice || hasReference || externalCutoff
      ? <CalculatorReference reference={reference} previewCutoff={previewCutoff} externalCutoff={externalCutoff} showCutoffs={!notice || Boolean(externalCutoff)} compact={exactSelection} actions={actions} offerInDetails={offerInDetails} numericOnly={numericOnly} />
      : <CalculatorCautions actions={actions} />)}
  </div>;
}
