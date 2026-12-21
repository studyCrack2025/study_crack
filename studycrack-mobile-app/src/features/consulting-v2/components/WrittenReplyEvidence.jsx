import React from 'react';
import { assessmentLabel, calculatorStageLabel, catalogReason, evidenceBand, evidenceGroup, evidenceUrl, formatWrittenScore, passLineLabel, registeredLineLabel, signedVisibleDifference, unitEvidenceSources, validReplyEvidence } from '../written-reply-evidence.js';

const questionNames = {
  admission_comparison: '지원 가능성', major_alternatives: '다른 학과', application_portfolio: '지원 조합', academic_transfer: '전과·복수전공',
  curriculum_change: '수능 개편', admission_policy: '모집 안내', commute: '통학', general: '상담 질문'
};
const questionNotes = {
  partial: '일부 근거만 확인했어요.', search_incomplete: '요청 범위의 검색이 끝나지 않았어요.',
  score_confirmation_required: '정정한 성적과 성적표를 대조해야 해요.', source_unavailable: '요청한 내용의 근거를 확인하지 못했어요.',
  outside_requested_scope: '말씀하신 지원 조건 안에서 비교할 근거를 찾지 못했어요.'
};

function EvidenceSource({ doc }) {
  const url = evidenceUrl(doc.url);
  return <li><strong>{doc.title}</strong><span>{doc.roles.join(' · ')}{doc.page ? ' · ' + doc.page + '쪽' : ''}</span>
    {url ? <a href={url} target="_blank" rel="noopener noreferrer">원문 확인 ↗</a> : <small>원문 링크 미등록</small>}
    <details><summary>자료 식별 정보</summary><small>출처 번호: {doc.sourceId}<br />원본 지문: {doc.checksum}</small></details>
  </li>;
}

function EvidenceRows({ evidence, claims, catalog, official, emptyText }) {
  return <>
    {official.map((row, index) => <article key={`${row.year}-${row.topic}-${row.target}-${index}`} className="consulting-reply-unit">
      <h4>{row.target}</h4><p>{row.text}</p>
      {row.sourceIds.length > 0 && <><h5>공식 자료 출처</h5><ol>{evidence.documents.filter(doc => row.sourceIds.includes(doc.sourceId))
        .map(doc => <EvidenceSource key={doc.sourceId} doc={{ ...doc, roles: ['공식 자료'] }} />)}</ol></>}
    </article>)}
    {!claims.length && !catalog.length && !official.length && emptyText ? <p>{emptyText}</p> : claims.map(claim => {
      const unit = evidence.units.find(row => row.admissionUnitId === claim.admissionUnitId), lines = claim.kind === 'cut_comparison' ? unit.referenceLines : null;
      return <article key={unit.admissionUnitId} className="consulting-reply-unit"><h4>{unit.universityName}</h4><p>{unit.campusName} · {unit.admissionUnitName}</p><small>{unit.admissionYear}학년도 · {evidenceGroup(unit.admissionGroup)}{unit.admissionTrackName ? ' · ' + unit.admissionTrackName : ''}{unit.assessment && !unit.calculator ? ' · ' + assessmentLabel(unit.assessment) : ''}</small>
        <dl><div><dt>{unit.scoreScope === 'csat_component' ? '학생 수능 반영분' : '학생 환산점수'}</dt><dd>{formatWrittenScore(unit.convertedScore, lines?.precision, 'score')} {unit.maximumScore !== null && <small>/ {formatWrittenScore(unit.maximumScore)}</small>}</dd></div>
          {lines ? <><div><dt>{passLineLabel(unit)}</dt><dd>{formatWrittenScore(lines.passLine, lines.precision, 'cut')}</dd></div><div><dt>{registeredLineLabel(unit)}</dt><dd>{formatWrittenScore(lines.registered70Line, lines.precision, 'cut')}</dd></div>
            <div><dt>{unit.assessment ? '합격 컷 대비 차이' : '추정선 대비 차이'}</dt><dd>{signedVisibleDifference(unit.convertedScore, lines.passLine, lines.precision)}</dd></div>
            {unit.assessment && <div><dt>등록자 70%선 대비 차이</dt><dd>{signedVisibleDifference(unit.convertedScore, lines.registered70Line, lines.precision)}</dd></div>}
            {unit.calculator && <>
              {unit.calculator.assumed > 0 && <div><dt>학생부 {unit.calculator.assumed}점 가정 총점</dt><dd>{formatWrittenScore(unit.convertedScore + unit.calculator.assumed)}</dd></div>}
              <div><dt>계산기 지원 단계</dt><dd>{calculatorStageLabel(unit.calculator)}{unit.calculator.floor && <small>등록자 70% 컷 도달로 적정 하한 적용</small>}</dd></div>
              <div><dt>원서 조합</dt><dd>{assessmentLabel(unit.assessment)}</dd></div>
            </>}
            {unit.possibilityIndex !== null ? <div><dt>가능성 지수 · {evidenceBand(unit.riskBand)}</dt><dd>{unit.possibilityIndex} <small>확률이 아닌 참고 지수</small></dd></div> : null}</> : <div><dt>컷 비교</dt><dd>이 답변에서 사용하지 않음</dd></div>}
        </dl>
        {(unit.scoreInputEstimated || unit.projectedInputs || unit.peerEstimate) && <p className="consulting-reply-evidence-note">{[unit.scoreInputEstimated && '가채점 환산', unit.projectedInputs && '일부 환산 입력 추정', unit.peerEstimate && '유사 모집단위 참고'].filter(Boolean).join(' · ')}</p>}
        {lines ? <p className="consulting-reply-evidence-note">{lines.sourceYear}학년도 자료를 {lines.targetYear}학년도 환산 척도에 맞춘 참고선입니다. 올해 확정 컷이나 합격 보장을 뜻하지 않습니다.</p> : null}
        <h5>수치에 연결된 출처</h5><ol>{unitEvidenceSources(evidence, unit, claim.kind).map(doc => <EvidenceSource key={doc.sourceId} doc={doc} />)}</ol>
      </article>;
    })}
    {catalog.map(row => <article key={row.id} className="consulting-reply-unit"><h4>{row.universityName}</h4><p>{row.campusName} · {row.unitName}</p>
      <small>{evidenceGroup(row.admissionGroup)} · {row.trackName}</small><p>{catalogReason(row.reasonCode)}</p>
      <h5>모집 정보 출처</h5><ol>{evidence.documents.filter(doc => row.sourceIds.includes(doc.sourceId)).map(doc => <EvidenceSource key={doc.sourceId} doc={{ ...doc, roles: ['모집 정보'] }} />)}</ol>
    </article>)}
  </>;
}

export function WrittenReplyEvidence({ evidence, style }) {
  if (!evidence) return <small>이전 추천에는 상세 근거가 저장되지 않았어요. 새로 추천하면 확인할 수 있어요.</small>;
  if (!validReplyEvidence(evidence)) return <p role="status">수치 근거를 확인하지 못했습니다. 새로 추천해주세요.</p>;
  const use = evidence.uses.find(use => use.style === style), { claims } = use;
  const catalog = use.catalogMatchIds?.map(id => evidence.catalogMatches.find(row => row.id === id)) ?? [];
  const official = evidence.officialEvidence ?? [];
  const basis = { official_reviewed: '검수 성적 기준', historical_reference: '2026학년도 수능 참고 성적 기준', student_reported: '학생 입력 성적 기준', unavailable: '성적 근거 확인 필요' }[evidence.scoreBasis];
  const cover = evidence.questions;
  const sources = official.filter(row => row.sourceIds.length).length;
  const counts = cover ? [
    claims.length && `컷 비교 ${claims.length}건`,
    catalog.length && `모집단위 확인 ${catalog.length}건`,
    sources && `공식 근거 ${sources}건`
  ].filter(Boolean).join(' · ') || '상담 내용 확인'
    : official.length ? `${claims.length + catalog.length + official.length}개 근거` : `${claims.length + catalog.length}개 학과`;
  return <details className="consulting-reply-evidence"><summary>이 답변의 수치·출처 보기 <span>{counts}</span></summary>
    <p>추천 생성 당시의 자료입니다. {claims.length ? basis : ''}</p>
    {evidence.searchIncomplete && <p>선택 범위에 아직 확인하지 못한 모집단위가 있어요.</p>}
    {cover ? cover.map(({ id, kind, status, conditions, review, unitIds, catalogMatchIds, officialIndexes }) => <section key={id} className="consulting-reply-unit">
      <h4>질문 {id.slice(1)} · {questionNames[kind]}</h4>
      {conditions.length > 0 && <p>적용한 조건 · {conditions.join(' / ')}</p>}
      {questionNotes[status] && <p>{questionNotes[status]}</p>}
      {review && <p>{review === 'partial_draft' ? '한 가지 답변의 문장을 검토해 주세요.' : '이 질문의 답변 문장을 검토해 주세요.'}</p>}
      <EvidenceRows evidence={evidence} claims={claims.filter(row => unitIds.includes(row.admissionUnitId))}
        catalog={catalog.filter(row => catalogMatchIds.includes(row.id))} official={officialIndexes.map(index => official[index])}
        emptyText={status === 'context_only' ? '선택한 대화와 상담 조건을 바탕으로 정리했어요.' : null} />
    </section>) : <EvidenceRows evidence={evidence} claims={claims} catalog={catalog} official={official} emptyText="이 초안에는 대학·학과별 수치를 사용하지 않았습니다." />}
    {evidence.release ? <details className="consulting-reply-evidence-version"><summary>사용한 자료 버전</summary><small>{evidence.release.releaseId}<br />환산식 {evidence.release.formulaVersion} · 응시 조건 {evidence.release.eligibilityRuleVersion}<br />{evidence.release.contentDigest}</small></details> : null}
  </details>;
}
