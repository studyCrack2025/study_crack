import React from 'react';
import { INQUIRY_SUBJECT_GROUPS } from '../../../constants/options.js';
import { scoreChoiceLabel } from '../../analysis/score-model.js';
import { applyScoreConversions, clearConvertedScores, EMPTY_SCORE_METRICS, isPreliminaryScore, labelScoreRows, scoreConversionBatch, scoreConversionLabel } from '../score-entry-model.js';
import { convertV2SurveyScores } from '../survey-api.js';
import { FOREIGN_LANGUAGE_SUBJECTS, inquirySubject, isGradeOnlyArea } from '../survey-model.js';
import { SurveyFieldContext, SurveyFieldScope } from './SurveyFieldScope.jsx';

const optionGroups = {
  korean: [['', ['화법과작문', '언어와매체']]],
  math: [['', ['확률과통계', '미적분', '기하']]],
  inquiry: INQUIRY_SUBJECT_GROUPS
};
const customOption = '__custom__';

function Field({ label, children }) {
  return <label className="consulting-survey-field"><span>{label}</span>{children}</label>;
}

function NumberField({ label, max, value, onChange }) {
  return <Field label={label}><input type="number" inputMode="numeric" min="0" max={max} placeholder={`0–${max}`} value={value ?? ''} onChange={event => {
    const { value: text, valueAsNumber: number } = event.currentTarget;
    if (text === '') onChange(null);
    else if (Number.isInteger(number) && number >= 0 && number <= max) onChange(number);
  }} /></Field>;
}

function ChoiceField({ row, label, change }) {
  const inquiry = row.area === 'inquiry';
  const field = inquiry ? 'subject' : 'selection';
  const value = inquiry ? inquirySubject(row) : row.selection || '';
  const groups = optionGroups[row.area];
  const normalized = scoreChoiceLabel(value);
  const known = groups.some(([, choices]) => choices.includes(normalized));
  const [custom, setCustom] = React.useState(false);
  const showCustom = Boolean(value && !known) || (!value && custom);
  const changeChoice = next => {
    if (next === value) return;
    change({
      [field]: next || (inquiry ? label : ''),
      ...clearConvertedScores(row), rawScore: null, commonRawScore: null, electiveRawScore: null,
      ...(!value && !isPreliminaryScore(row) ? { standardScore: row.standardScore } : {})
    });
  };
  return <>
    <Field label={inquiry ? '탐구 과목' : '선택과목'}><select value={showCustom ? customOption : normalized} onChange={event => {
      const next = event.currentTarget.value;
      setCustom(next === customOption);
      changeChoice(next === customOption ? '' : next);
    }}>
      <option value="">선택해 주세요</option>
      {groups.map(([name, choices]) => name ? <optgroup key={name} label={name}>{choices.map(choice => <option key={choice}>{choice}</option>)}</optgroup> : choices.map(choice => <option key={choice}>{choice}</option>))}
      {inquiry && <option value={customOption}>기타 과목 직접 입력</option>}
      {!inquiry && showCustom && <option value={customOption}>{value}</option>}
    </select></Field>
    {inquiry && showCustom && <Field label="과목명 직접 입력"><input maxLength="40" value={value} onChange={event => changeChoice(event.currentTarget.value)} /></Field>}
  </>;
}

function ScoreCard({ row, label, field, change, lookup, pending }) {
  if (isGradeOnlyArea(row.area)) {
    const foreign = row.area === 'foreign_language';
    return <fieldset className="consulting-score-card" data-survey-field={field}>
      <legend>{label}</legend>
      {foreign && <Field label="응시 과목 (선택)"><select value={row.subject} onChange={event => change({ subject: event.currentTarget.value, grade: null })}>
        <option value="">선택하지 않음</option>
        {FOREIGN_LANGUAGE_SUBJECTS.map(subject => <option key={subject}>{subject}</option>)}
      </select></Field>}
      {(!foreign || row.subject) && <Field label="등급"><select value={row.grade ?? ''} onChange={event => change({ grade: event.currentTarget.value ? Number(event.currentTarget.value) : null })}>
        <option value="">선택해 주세요</option>
        {Array.from({ length: 9 }, (_, index) => <option key={index + 1} value={index + 1}>{index + 1}등급</option>)}
      </select></Field>}
    </fieldset>;
  }
  const fromRaw = isPreliminaryScore(row);
  const metrics = fromRaw ? EMPTY_SCORE_METRICS : row;
  return <fieldset className="consulting-score-card" data-survey-field={field}>
    <legend>{label}</legend>
    {optionGroups[row.area] && <ChoiceField row={row} label={label} change={change} />}
    <NumberField label="표준점수" max={row.area === 'inquiry' ? 100 : 200} value={metrics.standardScore} onChange={standardScore => change({
      ...clearConvertedScores(row), standardScore, rawScore: null, commonRawScore: null, electiveRawScore: null
    })} />
    <div className="consulting-score-results">{[['percentile', '백분위'], ['grade', '등급']].map(([metric, title]) =>
      <Field key={metric} label={title}><input type="text" readOnly value={metrics[metric] ?? '—'} /></Field>
    )}</div>
    <p className="consulting-score-note" role="status">{metrics.percentile != null && metrics.grade != null ? scoreConversionLabel(row) || '성적표 기준'
      : fromRaw ? '이전에 가채점으로 저장한 과목이에요. 성적표의 표준점수를 입력해 주세요.'
        : pending ? '성적표를 확인하고 있어요.' : lookup?.status === 'score_unavailable' ? '성적표의 과목과 표준점수를 확인해 주세요.' : '과목과 성적표 표준점수를 입력해 주세요.'}</p>
  </fieldset>;
}

export function ConsultingSurveyScores({ value, update, binding, actionBusy, previousExamScores, autoConvert = true, wholeSheet = false }) {
  const scope = React.useContext(SurveyFieldContext);
  const [lookup, setLookup] = React.useState(null);
  const [retry, setRetry] = React.useState(0);
  const [editedFields, setEditedFields] = React.useState([]);
  const batch = actionBusy ? null : scoreConversionBatch(value, scope, autoConvert, editedFields, 'official');
  const batchKey = batch && JSON.stringify(batch);
  React.useEffect(() => {
    if (!batchKey) return undefined;
    let active = true;
    const timer = setTimeout(async () => {
      setLookup({ key: batchKey, phase: 'pending' });
      const { examYear, examType, entries } = JSON.parse(batchKey);
      const response = await convertV2SurveyScores(binding, { examYear, examType, records: entries.map(entry => entry.input) });
      const results = response.data?.results;
      if (!active) return;
      if (!response.ok || !Array.isArray(results) || results.length !== entries.length) { setLookup({ key: batchKey, phase: 'error' }); return; }
      const checked = results.map((result, index) => entries[index].input.standardScore != null && result.status === 'converted'
        && (result.conversionAdmissionYear !== 2027 || result.conversionExamType && result.conversionExamType !== 'csat')
        ? { status: 'board_unavailable' } : result);
      setLookup({ key: batchKey, phase: 'done', results: checked });
      update(current => {
        if (JSON.stringify(scoreConversionBatch(current, scope, autoConvert, editedFields, 'official')) !== batchKey) return null;
        const records = applyScoreConversions(current.records, entries, checked);
        return records ? { records } : null;
      });
    }, 650);
    return () => { active = false; clearTimeout(timer); };
  }, [batchKey, binding, update, scope, autoConvert, editedFields, retry]);

  const labels = labelScoreRows(value.records);
  let inquiryNumber = 0;
  const changeRow = (index, patch, field) => {
    setEditedFields(current => current.includes(field) ? current : [...current, field]);
    update(current => ({ records: current.records.map((row, position) => position === index ? { ...row, ...patch } : row) }));
  };
  return <div className="consulting-score-entry">
    <div className="consulting-score-exam"><span>입력 대상</span><strong>2027학년도 수능</strong></div>
    {previousExamScores && <p className="consulting-score-note" role="status">이번 수능에 응시한 성적을 입력해 주세요. 이전에 다른 시험으로 저장한 점수는 가져오지 않았어요.</p>}
    {!scope && !wholeSheet && <div className="consulting-score-tools">
      <div className="consulting-score-subhead"><h2>과목별 성적</h2><span className="consulting-score-pill">선택 입력</span></div>
    </div>}
    <p className="consulting-score-note">실제 수능 성적표를 보고 그대로 입력해 주세요. 국어·수학·탐구는 표준점수를 입력하면 백분위와 등급이 표시돼요. 영어·한국사는 등급, 제2외국어·한문은 응시했다면 과목과 등급을 선택해 주세요.</p>
    {lookup?.key === batchKey && (lookup.phase === 'error' || lookup.results?.some(result => result.status !== 'converted')) && <div className="consulting-score-lookup" role="status"><p className="consulting-score-note">성적표 점수를 확인하지 못했어요. 입력한 표준점수는 유지됩니다.</p><button type="button" onClick={() => setRetry(value => value + 1)}>다시 확인</button></div>}
    <div className="consulting-score-list">{value.records.map((row, index) => {
      const field = `scores.${row.area === 'inquiry' ? `inquiry${++inquiryNumber}` : row.area}`;
      const position = batch?.entries.findIndex(entry => entry.index === index) ?? -1;
      const currentLookup = lookup?.key === batchKey && position >= 0;
      return <SurveyFieldScope key={labels[index]} field={field}><ScoreCard row={row} label={labels[index]} field={field} change={patch => changeRow(index, patch, field)}
        lookup={currentLookup ? lookup.results?.[position] : null} pending={currentLookup && lookup.phase === 'pending'} /></SurveyFieldScope>;
    })}</div>
  </div>;
}
