import React from 'react';
import { CONSULTING_ROUTES, navigateConsulting } from '../route-model.js';

export function StudentStepFrame({ title, status, guide, resource, action, children }) {
  const titleId = React.useId();
  return <main className="consulting-survey consulting-step">
    <header>
      <button type="button" onClick={() => navigateConsulting(CONSULTING_ROUTES.home)}>← 나의 컨설팅</button>
      <button type="button" disabled={resource.busy || resource.status === 'loading'} onClick={resource.reload}>새로 불러오기</button>
    </header>
    <article className="consulting-survey-card" aria-labelledby={titleId}>
      <div className="consulting-survey-intro">
        <div>
          <p className="consulting-survey-position">2027 정시 컨설팅{status && <span>{status}</span>}</p>
          <h1 id={titleId}>{title}</h1>
          {guide && <p className="consulting-survey-guide">{guide}</p>}
          {action}
        </div>
        <img className="consulting-survey-mascot" src="/assets/images/mascots/crack_showresult.png" width="1024" height="776" alt="" decoding="async" />
      </div>
      {children}
      {resource.message && <p className="consulting-survey-message" role="status">{resource.message}</p>}
    </article>
  </main>;
}
