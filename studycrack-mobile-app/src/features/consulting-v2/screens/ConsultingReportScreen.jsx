import React from 'react';
import { StudentStepFrame } from '../components/StudentStepFrame.jsx';
import { AdminReport, CounselorReport } from './ConsultingReportWorkspaces.jsx';
import { downloadConsultingReport, getStudentConsultingReport, getStudentReportPdfVersions, isPublishedPdfReport, openPublishedConsultingPdf } from '../report-api.js';
import { CONSULTING_ROUTES, navigateConsulting } from '../route-model.js';
import { CandidateCards } from './ReportCandidateCards.jsx';
import { ReportAmendmentHistory } from './ReportAmendmentHistory.jsx';
import { useFinalCallResource } from '../use-final-call-resource.js';

function PublicationDate({ value }) {
  return <time dateTime={value}>{new Intl.DateTimeFormat('ko-KR', { dateStyle:'long' }).format(new Date(value))} 공개</time>;
}

function PublishedPdfReport({ binding, report: latest, resource }) {
  const [selected, setSelected] = React.useState(latest.version), [extra, setExtra] = React.useState([]), [cursor, setCursor] = React.useState(resource.data?.nextCursor ?? null);
  React.useEffect(() => { setSelected(latest.version); setExtra([]); setCursor(resource.data?.nextCursor ?? null); }, [latest.reportId]);
  const versions = [latest, ...(resource.data?.versions || []), ...extra].filter(isPublishedPdfReport).filter((r, i, all) => all.findIndex(v => v.version === r.version) === i).sort((a, b) => b.version - a.version);
  const report = versions.find(r => r.version === selected) || latest;
  const description = report.externalPdf ? ['최종 지원 보고서', '상담을 마친 뒤 검수한 PDF 원본입니다.'] : report.reportType === 'vocational'
    ? ['전문대 지원 전략', '학과를 고른 이유와 전형별 지원 조건, 원서 접수와 등록 일정을 정리했어요.']
    : report.reportType === 'mixed'
      ? ['4년제와 전문대 병행 지원 전략', '4년제 가·나·다군 두 가지 조합과 전문대 지원 우선순위, 함께 확인할 일정을 정리했어요.']
      : report.strategyVersion === 1
        ? ['성적과 상담을 반영한 지원 전략', '가·나·다군 지원 조합과 상담에서 확인한 내용을 정리했어요. 별도 검토 후보가 있다면 전형별 조건도 확인해 주세요.']
        : ['성적과 상담을 반영한 지원 전략', '성적 분석부터 가·나·다군 지원 플랜, 최종 확인 사항까지 PDF에 정리했습니다.'];
  const note = report.externalPdf ? '가장 최근에 공개된 파일의 지원 전략과 일정을 확인해 주세요.' : report.reportType === 'vocational'
    ? '원서 접수 전에 각 학교의 최종 모집요강과 일정을 확인해 주세요. 보고서는 합격을 보장하지 않습니다.'
    : report.reportType === 'mixed'
      ? '4년제 예상 컷과 합격률은 추정치이며 실제 합격을 보장하지 않습니다. 전문대는 학과별 지원 조건과 일정을 확인해 주세요.'
      : '보고서의 예상 컷과 합격률은 검토를 돕는 추정치이며 실제 합격을 보장하지 않습니다.';
  const more = () => resource.run(signal => getStudentReportPdfVersions(binding, cursor, signal), { reload: false, onSuccess: data => { setExtra(value => [...value, ...(data.versions || []).filter(isPublishedPdfReport)]); setCursor(data.nextCursor ?? null); } });
  const open = async inline => {
    if (resource.busy) return;
    const tab = inline ? globalThis.open('about:blank', '_blank') : null; if (tab) tab.opener = null;
    let opened = false;
    try {
      await resource.run(signal => openPublishedConsultingPdf(binding, report, inline, signal), { reload: false, onSuccess: data => { opened = true; if (tab) tab.location.replace(data.url); else globalThis.location.assign(data.url); } });
    } finally { if (!opened) tab?.close(); }
  };
  if (!isPublishedPdfReport(report)) return <main className="consulting-v2-center"><section className="consulting-v2-card"><h1>보고서를 확인하지 못했습니다</h1><p>새로고침하여 최신 보고서를 다시 불러와주세요.</p><button type="button" className="consulting-v2-secondary" onClick={resource.reload}>보고서 다시 불러오기</button></section></main>;
  const previous = report.version !== latest.version;
  const showHistory = versions.length > 1 || cursor || report.correction;
  return <StudentStepFrame title="나의 정시 지원 보고서" resource={resource}
    status={previous ? '이전 보고서' : '최종 검수 완료'} guide={<PublicationDate value={report.publishedAt} />}>
    {showHistory && <section className="consulting-report-published-history" aria-label="공개 보고서 버전">
      <div className="consulting-report-version">
        <label className="consulting-survey-field" htmlFor="consultingPublishedVersion">확인할 보고서
          <select id="consultingPublishedVersion" value={report.version} disabled={resource.busy} onChange={event => setSelected(Number(event.target.value))}>
            {versions.map(v => <option key={v.version} value={v.version}>{v.version}판 · {v.version === 1 ? '최초 원본' : v.version === latest.version ? '최신 정정본' : '이전 정정본'}</option>)}
          </select>
        </label>
        {cursor && <button type="button" className="consulting-v2-secondary" disabled={resource.busy} onClick={more}>이전 보고서 더 보기</button>}
      </div>
      {previous && <p role="note">이전 보고서를 보고 있습니다. 최신 보고서는 {latest.version}판입니다.
        <button type="button" className="consulting-step-link" disabled={resource.busy} onClick={() => setSelected(latest.version)}>최신 보고서 보기</button>
      </p>}
      {report.correction && <section className="consulting-report-published-correction">
        <h2>정정 사유와 변경 항목</h2>
        <p>{report.correction.reason}</p>
        <ul>{report.correction.changes.map(change => <li key={change.key}>{change.label}</li>)}</ul>
        <p>이전 {report.correction.baseVersion}판 PDF는 보존됩니다.</p>
      </section>}
    </section>}
    <div className="consulting-step-grid">
      <section className="consulting-report-published-file">
        <h2>{description[0]}</h2>
        <p>{description[1]}</p>
        <p className="consulting-report-published-meta">{report.pageCount}페이지 · 보고서 버전 {report.version} · 본문 {report.contentRevision}</p>
        <div className="consulting-report-published-actions">
          <button type="button" className="consulting-v2-primary" disabled={resource.busy} onClick={() => open(true)}>{resource.busy ? '파일 확인 중…' : 'PDF 보고서 열기'}</button>
          <button type="button" className="consulting-v2-secondary" disabled={resource.busy} onClick={() => open(false)}>PDF 다운로드</button>
        </div>
      </section>
      <section className="consulting-step-aside">
        <h2>{latest.version > 1 ? '상담 일정·완료 확인' : '다음은 파이널 콜입니다'}</h2>
        <p>{latest.version > 1 ? '정정본 공개 후에도 기존 파이널 콜 일정과 완료 기록은 유지됩니다. 궁금한 점은 공식 문의 채널로 남겨주세요.' : '보고서를 읽고 궁금한 점을 정리한 뒤 통화할 수 있는 시간을 선택해주세요.'}</p>
        <button className="consulting-v2-secondary" type="button" onClick={() => navigateConsulting(CONSULTING_ROUTES.finalCall)}>파이널 콜 일정·완료 확인</button>
      </section>
    </div>
    <p className="consulting-report-published-note">{note}</p>
  </StudentStepFrame>;
}

function StudentReport({ binding }) {
  const loader = React.useCallback(signal => getStudentConsultingReport(binding, signal), [binding]);
  const resource = useFinalCallResource(loader), [viewOriginal, setViewOriginal] = React.useState(false);
  const state = { status: resource.status, report: viewOriginal && resource.data?.originalReport ? resource.data.originalReport : resource.data?.report, error: resource.message };
  const pdf = () => resource.run(signal => downloadConsultingReport(binding, state.report.reportId, state.report.amendmentVersion || 0, signal), { reload: false, onSuccess: data => globalThis.location.assign(data.downloadUrl) });
  if (state.status === 'loading') return <main className="consulting-v2-center"><p className="consulting-v2-loading">보고서를 불러오고 있습니다.</p></main>;
  if (state.status === 'error' || !state.report) return <main className="consulting-v2-center"><section className="consulting-v2-card"><h1>{state.status === 'error' ? '보고서를 불러오지 못했습니다' : '보고서를 준비하고 있습니다'}</h1><p className="consulting-v2-status">{state.error || '승인과 공개가 완료되면 이곳에서 확인할 수 있습니다.'}</p><button className="consulting-v2-secondary consulting-v2-wide" onClick={() => navigateConsulting(CONSULTING_ROUTES.home)}>나의 컨설팅</button></section></main>;
  if (state.report.format === 'approved_pdf_v1') return <PublishedPdfReport binding={binding} report={state.report} resource={resource} />;
  const { content } = state.report;
  return <StudentStepFrame title={content.title} resource={resource} status="정시 컨설팅 보고서"
    guide={<PublicationDate value={state.report.publishedAt} />}
    action={<button type="button" className="consulting-step-link" disabled={resource.busy} onClick={pdf}>{resource.busy ? 'PDF 생성 중…' : 'PDF 받기'}</button>}>
    <div className="consulting-student-text">
      {resource.data?.originalReport ? <section><h2>{viewOriginal ? '최초 원본' : `정정 ${state.report.amendmentVersion}차 반영본`}</h2><p>{viewOriginal ? '이 원본 이후 공개된 정정본이 있습니다. 최신 판단은 정정본을 확인해주세요.' : '오류 정정 내용을 반영했습니다. 원본과 변경 전후 이력은 계속 확인할 수 있습니다.'}</p><button type="button" className="consulting-v2-secondary" disabled={resource.busy} onClick={() => setViewOriginal(value => !value)}>{viewOriginal ? '최신 정정본 보기' : '최초 원본 보기'}</button></section> : null}
      <ReportAmendmentHistory items={resource.data?.amendments} />
      <section><h2>핵심 요약</h2><p>{content.executiveSummary}</p></section>
      <section><h2>성적 판단</h2><p>{content.scoreAssessment}</p></section>
      <section><h2>지원 후보</h2><CandidateCards candidates={content.candidates} /></section>
      <section><h2>지원 전략</h2><p>{content.applicationStrategy}</p></section>
      <section><h2>위험 요소와 유의사항</h2><p>{content.risksAndCautions}</p></section>
      <section><h2>파이널 콜 확인 항목</h2><p>{content.finalCallChecklist}</p></section>
      <button className="consulting-v2-primary consulting-v2-wide" type="button" onClick={() => navigateConsulting(CONSULTING_ROUTES.finalCall)}>파이널 콜 일정·완료 확인</button>
    </div>
  </StudentStepFrame>;
}

export function ConsultingReportScreen({ binding }) {
  if (binding.userRole === 'tutor') return <CounselorReport binding={binding} />;
  if (binding.userRole === 'admin') return <AdminReport binding={binding} />;
  return <StudentReport binding={binding} />;
}
