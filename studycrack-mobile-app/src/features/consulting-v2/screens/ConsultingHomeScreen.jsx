import React from 'react';
import { ReportReferenceId } from '../components/ReportReferenceId.jsx';
import { ConsultingBrand } from '../ConsultingBrand.jsx';
import { useConsultingHome } from '../use-consulting-home.js';
import { actionPathForState, formatConsultingDueAt, HOME_GUIDANCE } from '../progress-model.js';
import { calculatorApplicationLabels } from '../../jungsi-calculator/calculator-application-api.js';
import { CONSULTING_ROUTES, navigateConsulting } from '../route-model.js';
import { formatWrittenSessionStart } from '../schedule-model.js';

function HomeFrame({ children, calculator }) {
  const application = calculator?.items?.find(item => item.accessActive) || calculator?.items?.[0];
  const label = application ? calculatorApplicationLabels[application.state] : calculator?.unavailable ? '계산기 신청 상태 다시 확인' : '계산기를 신청하셨나요?';
  return <main className="consulting-v2-home"><header className="consulting-v2-home-header"><ConsultingBrand /><a className="consulting-v2-home-guide-link" href={CONSULTING_ROUTES.landing}>서비스 안내 <span aria-hidden="true">↗</span></a></header><section className="consulting-v2-home-help" aria-label="합격 계산기 신청 현황"><a href="/2027-jungsi-consulting/calculator"><span><strong>{label}</strong><small>합격 계산기 신청·입금·이용 인증 상태 보기</small></span><span aria-hidden="true">→</span></a></section>{children}<footer className="consulting-v2-home-footer">StudyCrack · 선택에 근거를 더하는 정시 컨설팅</footer></main>;
}

export function ConsultingHomeScreen({ binding }) {
  const resource = useConsultingHome(binding);
  if (resource.status === 'loading') return <HomeFrame calculator={resource.data?.calculator}><section className="consulting-v2-home-empty" aria-busy="true"><p className="consulting-v2-kicker">나의 컨설팅</p><h1>진행 현황을 확인하고 있어요</h1><p role="status">잠시만 기다려주세요.</p></section></HomeFrame>;
  if (resource.status === 'error') return <HomeFrame calculator={resource.data?.calculator}><section className="consulting-v2-home-empty"><p className="consulting-v2-kicker">나의 컨설팅</p><h1>진행 현황을 불러오지 못했습니다</h1><p role="alert">연결 상태를 확인하고 다시 시도해주세요.</p><button className="consulting-v2-primary" type="button" onClick={resource.retry}>다시 시도</button></section></HomeFrame>;
  if (!resource.data.available) return <HomeFrame calculator={resource.data?.calculator}>
    <section className="consulting-v2-home-empty">
      <p className="consulting-v2-kicker">현재 로그인한 계정</p>
      <h1>등록된 컨설팅이 없습니다</h1>
      <p>이미 기초조사서를 작성하거나 상담을 받으셨나요?<br />처음 컨설팅을 이용한 계정으로 다시 로그인해 주세요.</p>
      <a className="consulting-v2-primary" href={'/login?returnUrl=' + encodeURIComponent(CONSULTING_ROUTES.home)}>다른 계정으로 로그인</a>
      <p>처음 이용한다면 알림톡이나 문자로 받은 초대 링크에서 이메일 인증을 완료해 주세요.</p>
      <a className="consulting-v2-secondary" href={CONSULTING_ROUTES.landing}>서비스 안내 보기</a>
    </section>
  </HomeFrame>;
  const { alerts, nextAction, nextDueAt, serviceHold, workflowState, writtenSessionStartAt } = resource.data;
  const held = serviceHold === true;
  const completed = workflowState === 'SERVICE_COMPLETED';
  const finalCall = ['FINAL_CALL_SCHEDULING', 'FINAL_CALL_BOOKED'].includes(workflowState);
  const writtenEnded = !held && workflowState === 'WRITTEN_SESSION_BOOKED' && resource.data.writtenSessionEnded;
  const preparingReport = writtenEnded || ['WRITTEN_SESSION_COMPLETED', 'REPORT_GENERATING', 'REPORT_REVIEW', 'REPORT_SCHEDULED'].includes(workflowState);
  const writtenBooked = !held && workflowState === 'WRITTEN_SESSION_BOOKED' && !writtenEnded;
  const writtenStart = writtenBooked ? formatWrittenSessionStart(writtenSessionStartAt) : '';
  const actionPath = held ? '' : actionPathForState(workflowState);
  const current = Object.hasOwn(HOME_GUIDANCE, nextAction) ? HOME_GUIDANCE[nextAction] : null;
  const guidance = held
    ? { title: '서비스가 일시 보류되었습니다.', description: '입력과 처리가 잠시 멈춰 있어요. 운영팀에서 확인을 마치면 진행을 재개합니다.' }
    : writtenEnded
      ? { title: '서면 상담 시간이 끝났어요.', description: '상담사가 대화를 확인하고 있어요. 다음 단계가 준비되면 이 화면에서 확인할 수 있어요.', button: '상담 대화 내역 보기' }
    : completed
      ? { title: '모든 컨설팅 과정이 완료되었습니다.', description: '함께 정리한 지원 전략과 공개 보고서를 다시 확인할 수 있어요.' }
      : current || { title: '진행 상황을 확인해주세요.', description: '상담 준비나 제출 자료의 현재 상태를 확인할 수 있어요.', button: '내 진행 내용 보기' };
  const due = held || completed || writtenEnded ? '' : formatConsultingDueAt(nextDueAt);
  return <HomeFrame calculator={resource.data?.calculator}>
    <section className="consulting-v2-home-hero">
      <p>2027학년도 정시</p>
      <h1>나의 정시 컨설팅</h1>
      <p>성적과 희망 조건을 바탕으로 나에게 맞는 지원 전략을 정리합니다.</p>
    </section>
    <section className="consulting-v2-next" aria-labelledby="nextTitle" data-held={held || undefined}>
      <div className="consulting-v2-next-copy">
        <p className="consulting-v2-next-label">{held ? '운영팀 확인 중' : completed ? '컨설팅 완료' : finalCall ? '보고서 공개 완료' : '크랙이의 안내'}</p>
        <h2 id="nextTitle">{guidance.title}</h2>
        <p className="consulting-v2-next-description">{guidance.description}</p>
        {writtenStart ? <p className="consulting-v2-next-due"><span>확정 상담 일정</span> <strong><time dateTime={writtenSessionStartAt}>{writtenStart}</time> 시작</strong> <span>한국시간</span></p> : null}
        {due ? <p className="consulting-v2-next-due"><span>기한</span> <strong>{due}</strong></p> : null}
      </div>
      {!held ? <div className="consulting-v2-next-art" aria-hidden="true">
        <img src="/assets/images/mascots/crack_hi.png" width="1024" height="776" alt="" decoding="async" />
      </div> : null}
      {actionPath && !finalCall ? <div className="consulting-v2-next-actions">
        <button className="consulting-v2-primary" type="button" onClick={() => navigateConsulting(actionPath)}>{guidance.button}<span aria-hidden="true">→</span></button>
      </div> : null}
      {(completed || finalCall) && !held ? <div className="consulting-v2-next-actions">
        <button className="consulting-v2-primary" type="button" onClick={() => navigateConsulting(CONSULTING_ROUTES.report)}>공개 보고서 보기<span aria-hidden="true">→</span></button>
        <button className="consulting-v2-secondary" type="button" onClick={() => navigateConsulting(CONSULTING_ROUTES.finalCall)}>{completed ? '통화 완료 확인' : guidance.button || '통화 일정 확인하기'}</button>
      </div> : null}
    </section>
    {!held && (preparingReport || resource.data.writtenHistoryAvailable && ['FINAL_CALL_SCHEDULING', 'FINAL_CALL_BOOKED', 'SERVICE_COMPLETED'].includes(workflowState)) &&
      <section className="consulting-reference-card" aria-label="진학사 계정 관리">
        <div><h2>진학사 계정 <small>선택</small></h2>
          <p>{preparingReport ? '보고서 준비에 참고할 수 있도록 진학사 계정을 남길 수 있어요. 입력하시면 더 정확한 보고서를 받을 수 있어요.' : '이전에 등록한 진학사 계정을 확인할 수 있어요.'}</p>
        </div>
        <ReportReferenceId binding={binding} />
      </section>}
    {!held && !writtenEnded && (resource.data.writtenUnread || (resource.data.writtenHistoryAvailable && !writtenBooked)) ? <section className="consulting-v2-home-help" aria-label="서면상담 대화">
      <a href={CONSULTING_ROUTES.writtenSession} onClick={event => { event.preventDefault(); navigateConsulting(CONSULTING_ROUTES.writtenSession); }}><span><strong>{resource.data.writtenUnread ? '새 상담 메시지가 도착했어요' : '상담 대화 내역 보기'}</strong><small>서면상담에서 나눈 대화를 확인할 수 있어요.</small></span><span aria-hidden="true">→</span></a>
    </section> : null}
    {alerts.length ? <section className="consulting-v2-alerts" aria-label="알림">{alerts.map(alert => <p key={alert}>{alert}</p>)}</section> : null}
    {writtenBooked && <section className="consulting-v2-home-help" aria-label="서면상담 일정">
      <a href={CONSULTING_ROUTES.schedule} onClick={event => { event.preventDefault(); navigateConsulting(CONSULTING_ROUTES.schedule); }}><span><strong>{resource.data.writtenChangePending ? '새 상담 시간 제안이 도착했어요' : '상담 일정 확인·변경'}</strong><small>{resource.data.writtenChangePending ? '제안된 시간을 확인하고 답해주세요.' : '확정 일정을 확인하거나 시작 2시간 전까지 변경을 요청할 수 있어요.'}</small></span><span aria-hidden="true">→</span></a>
    </section>}
    {!['ONBOARDING', 'SURVEY_DRAFT'].includes(workflowState) && <section className="consulting-v2-home-help" aria-label="내 기초조사서">
      <a href={CONSULTING_ROUTES.survey} onClick={event => { event.preventDefault(); navigateConsulting(CONSULTING_ROUTES.survey); }}><span><strong>내 답변 보기</strong><small>제출한 기초조사서를 확인할 수 있어요.</small></span><span aria-hidden="true">→</span></a>
    </section>}
    <section className="consulting-v2-home-help" aria-label="이용 안내">
      <a href="https://pf.kakao.com/_wxjxcgn" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"><span><strong>진행 중 궁금한 점이 있나요?</strong><small>스터디크랙 공식 카카오톡 채널</small></span><span aria-hidden="true">↗</span></a>
    </section>
  </HomeFrame>;
}
