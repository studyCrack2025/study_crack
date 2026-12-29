import { programDisplay } from '../jungsi-calculator/calculator-program-info.js';
import { groups } from './written-candidates.js';

export const evidenceGroup = value => Object.hasOwn(groups, value) ? groups[value] : value === 'other' ? '기타군' : '';
const writtenPoints = { maximumFractionDigits: 2 };
const writtenScoreFormatter = new Intl.NumberFormat('ko-KR', writtenPoints);
const writtenDifferenceFormatter = new Intl.NumberFormat('ko-KR', { ...writtenPoints, signDisplay: 'exceptZero' });
const truncatedPoints = new Intl.NumberFormat('ko-KR', { ...writtenPoints, roundingMode: 'trunc', useGrouping: false });
const fullPoints = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 20 });
export const formatWrittenScore = (value, precision, kind) => {
  if (!precision) return writtenScoreFormatter.format(value) + '점';
  return (precision === 'both' || precision === kind ? fullPoints : truncatedPoints).format(value) + '점';
};
const signedScore = value => writtenDifferenceFormatter.format(value) + '점';
const visiblePoints = new Intl.NumberFormat('ko-KR', { ...writtenPoints, useGrouping: false });
const hundredths = value => Math.round(Number(visiblePoints.format(value)) * 100);
export const signedVisibleDifference = (score, line, precision) => {
  if (!precision) return signedScore((hundredths(score) - hundredths(line)) / 100);
  const shown = (value, kind) => precision === 'both' || precision === kind ? value : Number(truncatedPoints.format(value));
  return signedScore(Number((shown(score, 'score') - shown(line, 'cut')).toFixed(9)));
};

const score = n => Number.isFinite(n) && n >= 0;

export function comparisonKind(unit) {
  if (!score(unit.score)) return 'missing';
  if (unit.status === 'score_only') return 'score';
  if (!score(unit.pass)) return 'missing';
  if (unit.status === 'pass_only' && unit.registered70 == null) return 'pass';
  return unit.status === 'comparable' && score(unit.registered70) && unit.registered70 >= unit.pass ? 'both' : 'missing';
}

const reviewStates = new Set(['eligibility_review', 'school_record_review', 'interview_review', 'practical_review']);
export function schoolDisplayRow(unit) {
  const program = programDisplay(unit.programInfo);
  if (program && !unit.conditionalComparison) {
    if (program.conflict) return { ...unit, status: 'weight_conflict' };
    if (!program.title) return { ...unit, status: 'non_csat' };
  }
  const detail = unit.conditionalComparison;
  if (!reviewStates.has(unit.status) || detail?.comparisonOnly !== true
    || !['both', 'pass'].includes(comparisonKind(detail))) return unit;
  return { ...unit, ...detail, reviewStatus: unit.status, riskBand: null };
}

export function schoolGroups(rows) {
  const grouped = new Map();
  for (const unit of rows) {
    const group = Object.hasOwn(groups, unit.admissionGroup) ? unit.admissionGroup : 'other';
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push(unit);
  }
  return [...Object.keys(groups), 'other'].filter(g => grouped.has(g)).map(id => ({
    id, label: groups[id] || '기타', rows: grouped.get(id)
  }));
}

export function countComparisons(rows) {
  const counts = { both: 0, above: 0, between: 0, below: 0, pass: 0, met: 0, score: 0, missing: 0 };
  const reasons = new Map();
  for (const row of rows) {
    const kind = comparisonKind(row);
    if (row.reviewStatus && (kind === 'both' || kind === 'pass')) {
      counts.conditional = (counts.conditional || 0) + 1;
      continue;
    }
    counts[kind]++;
    if (kind === 'both') counts[row.score >= row.registered70 ? 'above' : row.score >= row.pass ? 'between' : 'below']++;
    if (kind === 'pass' && row.score >= row.pass) counts.met++;
    if (kind === 'missing') reasons.set(row.status, (reasons.get(row.status) || 0) + 1);
  }
  return { ...counts, reasons: [...reasons] };
}
