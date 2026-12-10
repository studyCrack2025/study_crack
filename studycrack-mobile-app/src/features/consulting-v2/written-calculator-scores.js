import { scoreChoiceLabel } from '../analysis/score-model.js';
import { CALCULATOR_YEAR, editableScores, emptyScores, prepareCalculatorScores, SUBJECTS } from '../jungsi-calculator/calculator-model.js';
import { inquirySubject, isConsultingSurveyExam, normalizeSurveyDraft } from './survey-model.js';

function savedExam(scores) {
  if (!isConsultingSurveyExam(scores) || !Array.isArray(scores.records)) return null;
  const { records } = normalizeSurveyDraft({ scores }).scores;
  const find = area => records.find(row => row.area === area);
  const [inq1, inq2] = records.filter(row => row.area === 'inquiry');
  const rows = { kor: find('korean'), math: find('math'), inq1, inq2 };
  const exam = emptyScores().exam;
  for (const [key, , choices, limits] of SUBJECTS) {
    const row = rows[key];
    const subject = scoreChoiceLabel(limits ? row.selection || row.subject : inquirySubject(row) || row.selection);
    if (choices.includes(subject)) exam[key][limits ? 'opt' : 'name'] = subject;
    if (limits) Object.assign(exam[key], { common: row.commonRawScore, elective: row.electiveRawScore });
    else exam[key].raw = row.rawScore;
    const currentScoreboard = row.conversionAdmissionYear === CALCULATOR_YEAR && row.conversionExamType === 'csat';
    if (!row.convertedFromRaw && (currentScoreboard || !row.conversionAdmissionYear && !row.conversionExamType)) {
      Object.assign(exam[key], { std: row.standardScore, pct: row.percentile, grd: row.grade });
    }
  }
  exam.eng.grd = find('english')?.grade;
  exam.hist.grd = find('korean_history')?.grade;
  const foreign = find('foreign_language');
  exam.foreign = { name: foreign?.subject || '', grd: foreign?.grade };
  const editable = editableScores({ basis: 'raw', exam }).exam;
  return Object.values(editable).some(row => Object.values(row).some(value => value !== '')) ? editable : null;
}

function scoreSource(exam, basis, label) {
  return exam && { scores: { admissionYear: CALCULATOR_YEAR, basis, exam }, label };
}

export function writtenCalculatorScores(preparation) {
  const submitted = savedExam(preparation?.scores);
  const reviewed = scoreSource(savedExam(preparation?.verifiedScores), 'official', '검수한 성적표');
  const raw = scoreSource(submitted, 'raw', '기초조사서 가채점');
  const official = scoreSource(submitted, 'official', '기초조사서 성적표');
  for (const source of [reviewed, raw, official]) {
    if (!source) continue;
    const result = prepareCalculatorScores(source.scores);
    if (result.ok) return { ...source, profile: { scores: result.data, revision: 0 } };
  }

  if (reviewed) return { ...reviewed, profile: null };
  if (!submitted) return { scores: emptyScores(), profile: null, label: '' };

  const hasRaw = Object.values(submitted).some(row => row.common || row.elective || row.raw);
  const hasOfficial = SUBJECTS.some(([key]) => submitted[key].std || submitted[key].pct || submitted[key].grd);
  return { ...(!hasRaw && hasOfficial ? official : raw), profile: null };
}
