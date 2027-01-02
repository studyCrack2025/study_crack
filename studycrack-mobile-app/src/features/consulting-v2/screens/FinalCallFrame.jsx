import React from 'react';
import { StudentStepFrame } from '../components/StudentStepFrame.jsx';
import { CONSULTING_ROUTES, navigateConsulting } from '../route-model.js';

export function FinalCallFrame({ resource, children, binding, student = false, guide, status }) {
  const admin = binding?.userRole === 'admin', tutor = binding?.userRole === 'tutor';
  const back = () => admin ? globalThis.location.assign('/admin') : tutor ? globalThis.location.assign('/mypage/tutor') : navigateConsulting(CONSULTING_ROUTES.home);
  const body = resource.status === 'loading' ? <p role="status">일정을 불러오고 있습니다.</p>
      : resource.status === 'error' ? <p role="alert">일정을 불러오지 못했습니다. 로그인과 이용 단계를 확인하고 다시 불러와주세요.</p>
        : children;
  if (student) return <StudentStepFrame title="파이널 콜" resource={resource} guide={guide} status={status}
    action={resource.status === 'ready' && <button type="button" className="consulting-step-link" onClick={() => navigateConsulting(CONSULTING_ROUTES.report)}>공개 보고서 보기 <span aria-hidden="true">→</span></button>}>
    {body}
  </StudentStepFrame>;
  return <main className="consulting-report consulting-analysis">
    <header>
      <button type="button" onClick={back}>← {admin ? '관리자' : tutor ? '상담사 페이지' : '나의 컨설팅'}</button>
      <strong>파이널 콜</strong>
      <button type="button" disabled={resource.busy} onClick={resource.reload}>새로 불러오기</button>
    </header>
    <section className="consulting-report-workbench">
      <h1>파이널 콜</h1>
      {body}
      {resource.message ? <p className="consulting-survey-message" role="status">{resource.message}</p> : null}
    </section>
  </main>;
}
