import React from 'react';
import { CalculatorButton, CalculatorNote } from './CalculatorUi.jsx';
import { FOREIGN_LANGUAGE_SUBJECTS, prepareCalculatorScores, SUBJECTS } from './calculator-model.js';

function ScoreField({ subject, metric, title, label, value, max, error, choices, onChange }) {
  const id = `jcalc-${subject}-${metric}`;
  const inputProps = { id, value: value ?? '', 'aria-label': `${title} ${label}`, 'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': error ? `${id}-error` : undefined, onChange: event => onChange(event.currentTarget.value) };
  return <label className="jcalc-field" htmlFor={id}>
    <span>{label}{max && <small>{metric === 'grd' ? '1~9등급' : `0~${max}점`}</small>}</span>
    {choices ? <select {...inputProps}>
      <option value="">{metric === 'grd' ? '선택' : '선택해주세요'}</option>{choices.map(choice => <option key={choice} value={choice}>{metric === 'grd' ? `${choice}등급` : choice}</option>)}
    </select> : <input {...inputProps} inputMode="numeric" type="text" pattern="[0-9]*" maxLength="3" autoComplete="off" placeholder="점수" />}
    {error && <span id={`${id}-error`} className="jcalc-error">{error}</span>}
  </label>;
}

export default function CalculatorScoreForm({ scores, errors, changed, confirmed, conversion, onChange, onConfirm, confirmLabel, confirmDisabled = false, onCancel, compact = false, children }) {
  const validation = prepareCalculatorScores(scores);
  const disabled = confirmDisabled || !validation.ok || !conversion?.ready;
  const setField = (subject, metric, value) => onChange({ ...scores, exam: { ...scores.exam, [subject]: { ...scores.exam[subject], [metric]: value } } });
  const field = (subject, title, metric, label, max, choices) => {
    const row = scores.exam[subject], key = `${subject}.${metric}`;
    const showError = row[metric] !== '' || Boolean(row.std) || Boolean(confirmed && confirmed.basis === 'official');
    return <ScoreField key={metric} subject={subject} metric={metric} title={title} label={label} max={max} choices={choices}
      value={row[metric]} error={errors[key] || (showError ? validation.errors[key] : undefined)} onChange={value => setField(subject, metric, value)} />;
  };
  const grades = Array.from({ length: 9 }, (_, index) => String(index + 1));
  return <section className="jcalc-panel" aria-labelledby="jcalc-score-title">
    <div className="jcalc-section-head"><div>{!compact && <p className="jcalc-eyebrow">01 · 내 성적</p>}<h2 id="jcalc-score-title">2027학년도 수능 성적표</h2></div>{!compact && <span className="jcalc-badge">성적표 기준</span>}</div>
    <form noValidate onSubmit={event => { event.preventDefault(); if (!disabled) onConfirm(); }}>
      <CalculatorNote>실제 수능 성적표를 보고 국어·수학·탐구의 선택과목과 표준점수를 입력해 주세요. 백분위와 등급은 자동으로 표시됩니다. 영어·한국사는 등급을 선택해 주세요.</CalculatorNote>
      {confirmed?.basis === 'raw' && <CalculatorNote>기존 가채점의 선택과목과 영어·한국사 등급을 불러왔어요. 성적표와 같은지 확인해 주세요.</CalculatorNote>}
      {errors.basis && <p className="jcalc-error" role="alert">{errors.basis}</p>}
      <div className="jcalc-subjects">{SUBJECTS.map(([key, title, options, limits]) => <fieldset key={key} className="jcalc-subject"><legend>{title}</legend>
        {field(key, title, limits ? 'opt' : 'name', '선택과목', null, options)}
        <div className="jcalc-metrics" aria-live="polite">
          {field(key, title, 'std', '표준점수', limits ? 200 : 100)}
          {[['pct', '백분위'], ['grd', '등급']].map(([metric, label]) => <label key={metric} className="jcalc-field">
            <span>{label}</span><input type="text" aria-label={`${title} ${label}`} readOnly value={scores.exam[key][metric]} placeholder="자동" />
          </label>)}
        </div>
        {conversion?.results[key]?.status === 'loading' && <p className="jcalc-estimate-note" role="status">성적표 확인 중…</p>}
        {['error', 'unavailable'].includes(conversion?.results[key]?.status) && <p className="jcalc-estimate-note" role="alert">
          {conversion.results[key].status === 'unavailable' ? '성적표의 선택과목과 표준점수를 확인해 주세요.' : '성적표를 조회하지 못했어요.'}
          <CalculatorButton text onClick={conversion.retry}>다시 확인</CalculatorButton>
        </p>}
      </fieldset>)}</div>
      <div className="jcalc-grades">{[['eng', '영어'], ['hist', '한국사']].map(([key, title]) => <fieldset className="jcalc-subject" key={key}><legend>{title}</legend>{field(key, title, 'grd', '등급', 9, grades)}</fieldset>)}</div>
      <fieldset className="jcalc-subject"><legend>제2외국어·한문 <small>선택 입력</small></legend>
        <div className="jcalc-grades"><label className="jcalc-field"><span>응시 과목</span><select aria-label="제2외국어·한문 응시 과목" value={scores.exam.foreign.name} onChange={event => onChange({ ...scores, exam: { ...scores.exam, foreign: { name: event.currentTarget.value, grd: '' } } })}><option value="">응시하지 않음</option>{FOREIGN_LANGUAGE_SUBJECTS.map(subject => <option key={subject}>{subject}</option>)}</select>{errors['foreign.name'] && <span className="jcalc-error">{errors['foreign.name']}</span>}</label>
          {scores.exam.foreign.name && field('foreign', '제2외국어·한문', 'grd', '등급', 9, grades)}</div>
      </fieldset>
      {Object.keys(errors).length > 0 && <p className="jcalc-error" role="alert">표시된 항목을 확인해주세요. 아직 입력 내용이 확정되지 않았습니다.</p>}
      {children}
      <div className="jcalc-confirm">
        <div className="jcalc-confirm-actions" data-editing={onCancel ? true : undefined}>
          <CalculatorButton primary type="submit" disabled={disabled}>{confirmLabel || (confirmed ? '입력 성적 확인' : '이 성적으로 시작하기')}</CalculatorButton>
          {onCancel && <CalculatorButton onClick={onCancel}>성적 수정 취소</CalculatorButton>}
        </div>
        <CalculatorNote role="status">{confirmed ? changed ? '성적이 바뀌었어요. 입력 성적을 다시 확인해주세요.' : '입력한 성적을 확인했습니다.'
          : '필수 성적을 입력하면 전형별 환산과 학과 추천을 이용할 수 있어요.'}</CalculatorNote>
      </div>
    </form>
  </section>;
}
