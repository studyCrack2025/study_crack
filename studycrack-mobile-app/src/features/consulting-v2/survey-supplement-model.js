import { createEmptySurvey, isConsultingSurveyExam, isGradeOnlyArea, surveyScoreError } from './survey-model.js';
import { isPreliminaryScore } from './score-entry-model.js';

export function replacementSheet(scores) {
  const empty = createEmptySurvey().scores;
  if (!isConsultingSurveyExam(scores) || !Array.isArray(scores.records)) return empty;
  const inquiries = scores.records.filter(row => row.area === 'inquiry');
  return { ...empty, records: empty.records.map(row => {
    const saved = row.area === 'inquiry' ? inquiries.shift() : scores.records.find(item => item.area === row.area);
    if (!saved) return row;
    if (isPreliminaryScore(saved)) return { ...row, subject: saved.subject || row.subject, selection: saved.selection || '' };
    return { ...row, ...saved };
  }) };
}

export function replacementSheetError(scores) {
  const error = surveyScoreError(scores.records);
  if (error) return error;
  for (const row of scores.records) {
    if (row.area === 'foreign_language' && !row.subject) continue;
    if (isPreliminaryScore(row)) return '가채점 성적은 사용할 수 없어요. 수능 성적표를 확인해 주세요.';
    if (!isGradeOnlyArea(row.area)) {
      if (row.standardScore == null) return '국어·수학·탐구 두 과목의 표준점수를 모두 입력해 주세요.';
      if (row.percentile == null || row.grade == null) return '표준점수에 해당하는 백분위와 등급이 표시되어야 제출할 수 있어요.';
    } else if (row.grade == null) return `${row.subject} 등급을 선택해 주세요.`;
  }
  return '';
}

export function supplementAnswer(snapshot, field) {
  if (typeof field !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+){0,3}$/.test(field)
    || field.split('.').some(key => ['__proto__', 'prototype', 'constructor'].includes(key))) return undefined;
  if (field.startsWith('scores.')) {
    const area = field.slice(7), inquiry = /^inquiry([12])$/.exec(area);
    return inquiry ? snapshot.scores?.records?.filter(row => row.area === 'inquiry')[Number(inquiry[1]) - 1]
      : snapshot.scores?.records?.find(row => row.area === area);
  }
  return field.split('.').reduce((value, key) => value?.[key], snapshot);
}

export function supplementAnswerText(value) {
  if (value == null || value === '') return '입력 없음';
  if (typeof value === 'boolean') return value ? '예' : '아니요';
  if (Array.isArray(value)) return value.map(supplementAnswerText).join(' · ') || '입력 없음';
  if (typeof value === 'object') return [value.subject, value.selection,
    ...[['commonRawScore', '공통'], ['electiveRawScore', '선택'], ['rawScore', '원점수'], ['standardScore', '표준점수'], ['percentile', '백분위'], ['grade', '등급']]
      .filter(([key]) => value[key] != null).map(([key, label]) => `${label} ${value[key]}`)].filter(Boolean).join(' · ') || '입력 없음';
  return String(value);
}

export function supplementFieldChanged(field, before, after, beforeFiles, afterFiles) {
  if (field === 'scores') {
    const values = scores => replacementSheet(scores).records.map(row =>
      [row.subject, row.selection, row.standardScore, row.percentile, row.grade]);
    return after.scores.records.some(row => row.standardScore != null || row.grade != null)
      && JSON.stringify(values(before.scores)) !== JSON.stringify(values(after.scores));
  }
  const value = field === 'files' ? [[...beforeFiles].sort(), [...afterFiles].sort()]
    : [supplementAnswer(before, field) ?? null, supplementAnswer(after, field) ?? null];
  return JSON.stringify(value[0]) !== JSON.stringify(value[1]);
}
