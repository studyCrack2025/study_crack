import { inquirySubject, isConsultingSurveyExam, isGradeOnlyArea, SCORE_ROWS, SPLIT_SCORE_LIMITS, splitRawTotal } from './survey-model.js';

const SCORE_METRICS = [['standardScore', 0, 200], ['percentile', 0, 100], ['grade', 1, 9]];
export const EMPTY_SCORE_METRICS = Object.freeze({ standardScore: null, percentile: null, grade: null });

export function labelScoreRows(records) {
  let inquiryNumber = 0;
  return records.map(({ area }) => area === 'inquiry' ? `탐구 ${++inquiryNumber}` : SCORE_ROWS.find(([name]) => name === area)?.[1] || area);
}

export function clearConvertedScores(row) {
  return { ...EMPTY_SCORE_METRICS, convertedFromRaw: undefined, conversionAdmissionYear: undefined, conversionExamType: undefined, confirmed: false };
}

export function scoreConversionLabel(row) {
  if (!row.conversionAdmissionYear) return '';
  if (row.conversionExamType === 'csat_estimate') return `${row.conversionAdmissionYear}학년도 수능 추정치`;
  return row.conversionExamType === 'september_mock' ? `${row.conversionAdmissionYear - 1}년 9월 평가원 참고`
    : `${row.conversionAdmissionYear}학년도 수능${row.conversionAdmissionYear < 2027 ? ' 참고' : ' 기준'}`;
}

export function isPreliminaryScore(row) {
  return row.convertedFromRaw === true || (row.conversionExamType && row.conversionExamType !== 'csat') || row.conversionAdmissionYear === 2026
    || [row.rawScore, row.commonRawScore, row.electiveRawScore].some(Number.isInteger);
}

export function scoreConversionBatch(value, fields, autoConvert = true, editedFields = [], basis = 'raw') {
  if (!isConsultingSurveyExam(value)) return null;
  let inquiryNumber = 0;
  const entries = value.records.flatMap((row, index) => {
    const field = `scores.${row.area === 'inquiry' ? `inquiry${++inquiryNumber}` : row.area}`;
    if (isGradeOnlyArea(row.area) || row.convertedFromRaw || fields && !fields.includes(field) || !autoConvert && !editedFields.includes(field)) return [];
    const { area, subject, selection, commonRawScore, electiveRawScore } = row;
    const split = Object.hasOwn(SPLIT_SCORE_LIMITS, area);
    const rawScore = split ? splitRawTotal(commonRawScore, electiveRawScore) : row.rawScore;
    if ((split && !selection?.trim()) || (area === 'inquiry' && !inquirySubject(row))) return [];
    if (basis === 'official') {
      const { standardScore } = row;
      return !isPreliminaryScore(row)
        && Number.isInteger(standardScore) && (row.percentile == null || row.grade == null)
        ? [{ index, input: { area, subject, selection, standardScore } }] : [];
    }
    if (!Number.isInteger(rawScore)) return [];
    return [{ index, input: { area, subject, selection, rawScore, commonRawScore, electiveRawScore } }];
  });
  if (!entries.length) return null;
  return { examType: value.examType, examYear: value.examYear, entries };
}

export function applyScoreConversions(records, entries, results) {
  const updated = records.slice();
  entries.forEach(({ index, input }, order) => {
    const row = records[index];
    const result = results[order];
    if (row.convertedFromRaw || result?.status !== 'converted') return;
    const metrics = usableMetrics(result.metrics);
    if (metrics.grade == null || metrics.standardScore == null || metrics.percentile == null) return;
    if (input.standardScore != null && input.standardScore !== metrics.standardScore) return;
    const conversionAdmissionYear = [2026, 2027].includes(result.conversionAdmissionYear) ? result.conversionAdmissionYear : undefined;
    const conversionExamType = result.conversionExamType;
    if (conversionExamType != null && !['csat', 'september_mock', 'csat_estimate'].includes(conversionExamType)) return;
    if (conversionExamType === 'csat_estimate' && conversionAdmissionYear !== 2027) return;
    const official = input.standardScore != null;
    if (official && (conversionAdmissionYear !== 2027 || conversionExamType && conversionExamType !== 'csat')) return;
    updated[index] = { ...row, ...metrics, convertedFromRaw: official ? undefined : true, conversionAdmissionYear,
      conversionExamType: official ? 'csat' : conversionExamType, confirmed: false };
  });
  return updated.some((row, index) => row !== records[index]) ? updated : null;
}

function usableMetrics(metrics) {
  return Object.fromEntries(SCORE_METRICS.flatMap(([key, min, max]) => {
    const value = metrics?.[key];
    return Number.isInteger(value) && value >= min && value <= max ? [[key, value]] : [];
  }));
}
