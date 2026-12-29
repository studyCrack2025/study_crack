import React from 'react';
import { programDisplay } from '../../jungsi-calculator/calculator-program-info.js';
import { getWrittenAdmissionComparison } from '../written-session-api.js';
import { area, bands } from '../written-candidates.js';
import { comparisonKind, countComparisons, schoolGroups, schoolDisplayRow, evidenceGroup, formatWrittenScore, signedVisibleDifference } from '../written-school.js';
import { ScoreKey, ScoreRow } from './WrittenScoreList.jsx';

const basisLabels = {
  official_reviewed: '검수 성적 기준',
  student_reported: '학생 입력 성적 기준',
  estimated: '학생 입력 가채점 환산 기준',
  unavailable: '비교할 성적 확인 필요'
};
const reasons = {
  university_required: '대학을 확인하면 계열별 컷을 비교할 수 있어요.',
  university_unresolved: '선택한 대학을 기준 자료에서 찾지 못했어요.',
  comparison_reference_pending: '해당 대학의 2027학년도 정시 비교 자료를 확인 중이에요.',
  comparison_scope_excluded: '현재 정시 계산기의 비교 대상에서 제외된 대학이에요.',
  outside_regular_groups: '이 대학의 군외·전문대 전형은 별도 비교 자료가 필요해요.',
  university_ambiguous: '일치하는 대학이 여러 곳이에요. 대학명과 캠퍼스를 확인해주세요.',
  region_unverified: '해당 전형의 캠퍼스 위치 확인 필요',
  track_unresolved: '선택한 계열을 기준 자료에서 확인해주세요.',
  no_matching_units: '해당 대학·계열에서 비교할 수능위주 전형이 없어요.',
  score_unavailable: '선택 과목과 영어·한국사 등급 등 비교에 필요한 수능 성적을 확인해주세요.',
  ineligible: '지원 자격 또는 반영 과목 조건 미충족',
  eligibility_unverified: '대학의 전형별 지원 자격 확인 필요',
  eligibility_review: '전형별 지원 조건과 제출 서류 확인 필요',
  interview_review: '면접 성적과 반영 기준 확인 필요',
  non_csat: '수능 미반영',
  weight_conflict: '국어·영어 반영 비율 확인 필요',
  practical_review: '실기 성적과 반영 기준 확인 필요',
  school_record_review: '학생부 교과 성적과 반영 기준 확인 필요',
  formula_pending: '이 전형의 환산점수를 확인할 수 없어요.',
  external_reference_pending: '동일 전형의 입결 자료 확인 중',
  cut_unavailable: '같은 환산 기준의 합격선 자료가 없어요.',
  carryover: '수시 이월이 있을 때 모집'
};
const explain = status => reasons[status] || '비교 자료 확인 필요';
const reviewHint = { school_record_review: '학생부 확인', eligibility_review: '지원 조건 확인', interview_review: '면접 확인', practical_review: '실기 확인' };

function ComparisonUnit({ unit, duplicate }) {
  const kind = comparisonKind(unit);
  const compared = kind === 'both' || kind === 'pass';
  const gap = cut => signedVisibleDifference(unit.score, cut, unit.precision);
  const program = programDisplay(unit.programInfo);
  const delta = compared ? gap(unit.pass) : program?.label || (kind === 'score' ? '점수만' : '확인 필요');
  const assumed = unit.assumedSchoolRecordPoints;
  const review = unit.reviewStatus || (unit.eligibilityConditional && 'eligibility_review');
  const hint = [program?.pending && '수시 이월 확인', duplicate && unit.campusName, duplicate && unit.trackName,
    assumed ? '학생부 ' + assumed + '점 가정' : reviewHint[review],
    unit.assessmentScope === 'first_round' && '1단계'].filter(Boolean).join(' · ');
  return <ScoreRow title={unit.unitName} hint={hint} band={compared ? unit.riskBand : null} delta={delta}>
    <strong>{[unit.campusName, unit.trackName, evidenceGroup(unit.admissionGroup)].filter(Boolean).join(' · ')}</strong>
    {unit.entryMajors?.length > 0 && <small>입학 후 {unit.entryMajors.join('·')} 선택 가능</small>}
    {program && <p>{program.note}</p>}
    {kind === 'missing' ? (!program || program.title) && <p>{explain(unit.status)}</p> : <>
      {assumed ? <p>학생부 만점({assumed}점)을 가정해 점수와 합격선을 비교했어요. 실제 학생부 점수에 따라 차이가 달라져요.</p>
        : review && <p>{explain(review)} · {unit.assessmentScope === 'first_round' ? '1단계 수능 성적만 비교했어요.' : '지원 요건을 충족한다고 가정한 점수 비교예요.'}</p>}
      <dl>
        <div><dt>{assumed ? '학생부 만점 가정 총점' : program?.title ? program.title : unit.scoreScope === 'csat_component' ? '학생 수능 반영분' : '학생 환산점수'}</dt><dd><strong>{formatWrittenScore(unit.score, unit.precision, 'score')}</strong></dd></div>
        {compared && <div><dt>{unit.passStatistic === 'final_admission_minimum' ? '최종 합격 최저선' : '예상 합격 컷'}</dt><dd>{formatWrittenScore(unit.pass, unit.precision, 'cut')} ({delta})</dd></div>}
        {kind === 'both' && <div><dt>{unit.registered70Statistic === 'registered_70pct' ? '등록자 70% 컷' : '예상 등록자 70% 컷'}</dt><dd>{formatWrittenScore(unit.registered70, unit.precision, 'cut')} ({gap(unit.registered70)})</dd></div>}
      </dl>
      {kind === 'pass' && <small>70% 컷 자료가 없어 예상 합격선과만 비교했어요.</small>}
      {kind === 'score' && !program && <small>비교할 합격선이 없어 점수만 표시해요.</small>}
      <small>{[bands[unit.riskBand] || (compared && '위험도 미판정'), unit.comparisonOnly && '비교 전용', unit.assessmentScope === 'first_round' && '1단계 기준',
        unit.assessmentScope === 'academic' && '수능 기준',
        unit.sourceYear && unit.sourceYear + '학년도 기준', unit.projectedInputs && '일부 환산 입력 추정', unit.peerEstimate && '유사 모집단위 참고'].filter(Boolean).join(' · ')}</small>
    </>}
  </ScoreRow>;
}

function ComparisonSummary({ rows }) {
  const c = countComparisons(rows);
  const compared = c.both + c.pass + (c.conditional || 0);
  const brief = { ineligible: '자격·과목 미충족', eligibility_review: '지원 조건·서류 확인' };
  return <div className="sc-school-summary">
    <strong>{rows.length}개 전형 중 {compared ? compared + '개 비교' : '합격선과 비교 가능한 전형 없음'}</strong>
    {c.conditional > 0 && <small>조건부 비교 {c.conditional}개 · 아래 구간 집계와 위험도 판정에서 제외</small>}
    {c.both > 0 && (c.pass > 0 || c.conditional > 0) && <strong>합격선과 70% 컷 모두 비교 {c.both}개</strong>}
    {c.both > 0 && <dl>
      <div><dt>70% 컷 이상</dt><dd>{c.above}개</dd></div>
      <div><dt>합격 컷 이상 · 70% 컷 미만</dt><dd>{c.between}개</dd></div>
      <div><dt>합격 컷 미만</dt><dd>{c.below}개</dd></div>
    </dl>}
    {c.pass > 0 && <div className="sc-school-single"><strong>합격선만 비교 {c.pass}개 · 70% 컷 자료 없음</strong>
      <dl><div><dt>합격 컷 이상</dt><dd>{c.met}개</dd></div><div><dt>합격 컷 미만</dt><dd>{c.pass - c.met}개</dd></div></dl></div>}
    {c.score > 0 && <small>합격선 자료가 없어 점수만 표시한 전형 {c.score}개</small>}
    {c.reasons.length > 0 && <div className="sc-school-reasons">
      {c.reasons.map(([status, count]) => <small key={status}>{(c.both || c.pass) && brief[status] || explain(status)} · {count}개</small>)}
    </div>}
  </div>;
}

function RankComparison({ rank, onLookup }) {
  const [group, setGroup] = React.useState('');
  const sections = schoolGroups((rank.rows || []).map(schoolDisplayRow));
  const visible = sections.filter(s => !group || group === s.id);
  const rows = visible.flatMap(s => s.rows);
  const region = rank.region?.startsWith('REGION_') ? area(rank.region) : rank.region;
  const campusNames = new Set(rank.rows?.map(r => r.campusName).filter(Boolean));
  const campus = campusNames.size === 1 ? [...campusNames][0] : '';
  const location = campus && campus !== '본교' && !rank.university?.includes(campus.replace(/캠퍼스$/, '')) ? campus : region;
  const label = [rank.university, rank.track, location].filter(Boolean).join(' · ');
  const compared = rows.filter(r => ['both','pass'].includes(comparisonKind(r)));
  const ungraded = compared.filter(r => !bands[r.riskBand]).length;
  return <article className="sc-school-rank">
    <h3>{rank.query ? '' : rank.rank + '지망 · '}{label || '미정'}</h3>
    {rank.status !== 'available' || !rows.length ? <>
      <p role="status">{rank.options?.length ? '조회할 대학과 캠퍼스를 선택해 주세요.' : explain(rank.status)}</p>
      {rank.options?.map(name => <button type="button" key={name} onClick={() => onLookup(name)}>{name}</button>)}
      {rank.optionCount > rank.options?.length && <small>총 {rank.optionCount}곳 중 {rank.options.length}곳입니다. 대학명을 더 입력해 주세요.</small>}
    </> : <>
      {sections.length > 1 && <div className="sc-school-tabs" role="group" aria-label="모집군 선택">
        <button type="button" aria-pressed={!group} onClick={() => setGroup('')}>전체 {rank.rows.length}</button>
        {sections.map(s => <button type="button" key={s.id} aria-pressed={group === s.id} onClick={() => setGroup(s.id)}>{s.label} {s.rows.length}</button>)}
      </div>}
      <ComparisonSummary rows={rows} />
      {!group && !!rank.ranges?.length && <details className="sc-school-range"><summary>동일 환산 기준의 합격 컷 분포</summary>
        {rank.ranges.map((r, index) => <p key={index}>{r.count}개 전형 · {formatWrittenScore(r.minimum)}~{formatWrittenScore(r.maximum)} · 중앙값 {formatWrittenScore(r.median)}</p>)}
      </details>}
      {compared.length > 0 && <ScoreKey ungraded={ungraded} />}
      {visible.map(section => {
        const names = new Set(), duplicates = new Set();
        for (const r of section.rows) {
          if (names.has(r.unitName)) duplicates.add(r.unitName);
          names.add(r.unitName);
        }
        return <section key={section.id} className="sc-school-units" aria-label={section.label + ' 모집단위'}>
          <h4>{section.label} · {section.rows.length}개 <span>{compared.length ? '합격선 대비' : '전형별 상세'}</span></h4>
          {section.rows.map(row => <ComparisonUnit key={row.key} unit={row} duplicate={duplicates.has(row.unitName)} />)}
        </section>;
      })}
    </>}
  </article>;
}

export function WrittenAdmissionComparison({ binding, caseId, preparation, canSearch, initialQuery }) {
  const view = React.useRef(null);
  const [visible, setVisible] = React.useState(false);
  const initial = canSearch && initialQuery ? initialQuery.normalize('NFC') : '';
  const [text, setText] = React.useState(initial);
  const [request, setRequest] = React.useState({ school: initial, attempt: 0 });
  const [rankIndex, setRankIndex] = React.useState(0);
  const [resource, setResource] = React.useState(null);
  const choices = preparation.data?.preferences?.rankedChoices || [];
  const { school, attempt } = request;
  const ready = Boolean(visible && preparation.data && (school || choices.length));
  const active = resource?.request === request ? resource : null;
  const lookup = name => {
    const query = name.trim().normalize('NFC');
    setText(query);
    setRankIndex(0);
    setRequest({ school: query, attempt: attempt + 1 });
  };
  React.useEffect(() => {
    if (!globalThis.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    });
    observer.observe(view.current);
    return () => observer.disconnect();
  }, []);
  React.useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    getWrittenAdmissionComparison(binding, caseId, controller.signal, school).then(response => {
      if (controller.signal.aborted) return;
      const result = response.ok && response.data.comparison;
      const valid = result?.ranks?.length > 0 && (!school || result.ranks.length === 1 && result.ranks[0].query === school.normalize('NFKC'));
      setResource({ request, result: valid ? result : null, changed: result?.status === 'changed' });
    }).catch(() => { if (!controller.signal.aborted) setResource({ request }); });
    return () => controller.abort();
  }, [ready, binding, caseId, request, school]);
  const result = active?.result;
  return <section className="consulting-written-comparison" ref={view} aria-label="대학별 비교">
    <div className="sc-school-header"><h2>대학별 비교</h2>
      {result && <small>{basisLabels[result.scoreBasis]}</small>}
      {active && <button type="button" onClick={() => setRequest({ school, attempt: attempt + 1 })}>다시 조회</button>}
    </div>
    {preparation.status === 'error' ? <button type="button" onClick={preparation.retry}>상담 자료 다시 불러오기</button>
      : !preparation.data ? <p role="status">{preparation.status === 'loading' ? '기초조사서를 불러오는 중…' : '제출된 기초조사서가 없습니다.'}</p> : <>
      {canSearch && <form className="sc-school-search" onSubmit={event => { event.preventDefault(); if (text.trim()) lookup(text); }}>
        <input type="search" aria-label="비교할 대학명" placeholder="대학명 또는 대학명과 캠퍼스" value={text} maxLength={80} onChange={event => setText(event.target.value)} />
        <button type="submit" disabled={!text.trim()}>조회</button>
      </form>}
      {choices.length > 0 && <div className="sc-school-tabs" role="group" aria-label="학생 지망">
        {choices.map((item, i) => <button type="button" key={i} aria-pressed={!school && rankIndex === i}
          onClick={() => { if (school) lookup(''); else setText(''); setRankIndex(i); }}>
          {i+1}지망<span>{item.university || item.track || '미정'}</span>
        </button>)}
      </div>}
      {!school && !choices.length ? <p>등록한 지망 대학이 없어요.{canSearch && ' 대학명을 입력해 비교해 보세요.'}</p>
        : !active ? <p role="status">전형별 점수를 비교하고 있어요.</p> : !result?.ranks[rankIndex] ?
          <p role="alert">{active.changed ? '상담 자료가 갱신됐어요. 다시 조회해 주세요.' : '비교 결과를 불러오지 못했어요. 대학명과 연결 상태를 확인해 주세요.'}</p>
          : <RankComparison key={attempt + '-' + rankIndex} rank={result.ranks[rankIndex]} onLookup={lookup} />}
    </>}
  </section>;
}
