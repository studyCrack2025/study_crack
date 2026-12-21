import React from 'react';
import { ConsultingBrand } from './ConsultingBrand.jsx';
import './styles/consulting-v2-shell.css';
import './styles/consulting-v2-home.css';
import { ConsultingStartScreen } from './screens/ConsultingStartScreen.jsx';
import { ConsultingHomeScreen } from './screens/ConsultingHomeScreen.jsx';
import { ConsultingSurveyScreen } from './screens/ConsultingSurveyScreen.jsx';
import { ConsultingMaterialsScreen } from './screens/ConsultingMaterialsScreen.jsx';
import { ConsultingScheduleScreen } from './screens/ConsultingScheduleScreen.jsx';
import { ConsultingWrittenSessionScreen } from './screens/ConsultingWrittenSessionScreen.jsx';
import { ConsultingFinalCallScreen } from './screens/ConsultingFinalCallScreen.jsx';
import { ConsultingReportScreen } from './screens/ConsultingReportScreen.jsx';
import './styles/consulting-v2-survey.css';
import './styles/consulting-v2-schedule.css';
import './styles/consulting-v2-session.css';
import './styles/consulting-v2-candidates.css';
import './styles/consulting-v2-report.css';
import { CONSULTING_ROUTES, navigateConsulting, resolveConsultingRoute } from './route-model.js';
import { getConsultingRuntimeContext } from '../../shared/browser/consulting-runtime.js';
import { readConsultingInvite } from './invite-model.js';

function LoginScreen({ returnPath }) {
  return <main className="consulting-v2-center"><section className="consulting-v2-card"><ConsultingBrand /><p className="consulting-v2-kicker">나의 컨설팅 이어가기</p><h1>계정으로 시작하기</h1><p className="consulting-v2-status">StudyCrack 계정으로 로그인하고<br />컨설팅 진행 현황을 확인하세요.</p><div className="consulting-v2-actions"><a className="consulting-v2-primary" href={`/login?returnUrl=${encodeURIComponent(returnPath)}`}>로그인</a><a className="consulting-v2-secondary" href={`/signup?returnUrl=${encodeURIComponent(returnPath)}`}>회원가입</a></div></section></main>;
}

function PendingScreen({ label }) {
  return <main className="consulting-v2-center"><section className="consulting-v2-card"><p className="consulting-v2-kicker">2027 정시 컨설팅</p><h1>{label}</h1><p className="consulting-v2-status">이 단계의 입력 화면은 다음 구현 순서에서 연결됩니다.</p><button className="consulting-v2-secondary consulting-v2-wide" type="button" onClick={() => navigateConsulting(CONSULTING_ROUTES.home)}>나의 컨설팅</button></section></main>;
}

const PENDING_LABELS = Object.freeze({ survey: '기초조사서', materials: '자료 확인', schedule: '상담 일정 선택', writtenSession: '서면 상담', report: '컨설팅 보고서', finalCall: '파이널 콜' });

export default function ConsultingApp() {
  const [pathname, setPathname] = React.useState(() => globalThis.location?.pathname || CONSULTING_ROUTES.home);
  const [sessionRevision, setSessionRevision] = React.useState(0);
  const [inviteRevision, setInviteRevision] = React.useState(0);
  const path = React.useRef(pathname);
  const surveyLeave = React.useRef(null);
  React.useEffect(() => {
    const routeChanged = () => {
      const next = globalThis.location?.pathname || CONSULTING_ROUTES.home;
      if (path.current === CONSULTING_ROUTES.survey && next !== path.current && surveyLeave.current && !surveyLeave.current()) {
        globalThis.history.pushState(null, '', path.current);
        return;
      }
      path.current = next;
      setPathname(next);
    };
    const sessionChanged = () => { surveyLeave.current = null; setSessionRevision(value => value + 1); };
    const inviteChanged = () => { setInviteRevision(value => value + 1); };
    const pageRestored = event => { if (event.persisted) { routeChanged(); sessionChanged(); } };
    globalThis.addEventListener?.('popstate', routeChanged);
    globalThis.addEventListener?.('studycrack:session-ended', sessionChanged);
    globalThis.addEventListener?.('studycrack:consulting-invite-changed', inviteChanged);
    globalThis.addEventListener?.('pageshow', pageRestored);
    return () => {
      globalThis.removeEventListener?.('popstate', routeChanged);
      globalThis.removeEventListener?.('studycrack:session-ended', sessionChanged);
      globalThis.removeEventListener?.('studycrack:consulting-invite-changed', inviteChanged);
      globalThis.removeEventListener?.('pageshow', pageRestored);
    };
  }, []);
  const route = resolveConsultingRoute(pathname);
  const runtime = React.useMemo(getConsultingRuntimeContext, [sessionRevision]);
  const hasSession = runtime.hasClientSession();
  const hasPendingInvite = Boolean(readConsultingInvite());
  const binding = runtime;

  React.useEffect(() => {
    if (hasSession && hasPendingInvite && route.screen !== 'start') navigateConsulting(CONSULTING_ROUTES.start, { replace: true });
    else if (hasSession && ['login', 'unknown'].includes(route.screen)) navigateConsulting(CONSULTING_ROUTES.home, { replace: true });
    else if (route.protected && !hasSession) navigateConsulting(CONSULTING_ROUTES.login, { replace: true });
  }, [hasSession, hasPendingInvite, route.protected, route.screen]);

  if (route.screen === 'start') return <ConsultingStartScreen key={`${sessionRevision}:${inviteRevision}`} binding={binding} hasSession={hasSession} />;
  if (hasSession && hasPendingInvite) return <main className="consulting-v2-center"><p className="consulting-v2-loading" role="status">받은 초대의 신청 정보를 확인하고 있습니다.</p></main>;
  if (route.screen === 'login' || (route.protected && !hasSession) || route.screen === 'unknown') {
    return hasSession
      ? <main className="consulting-v2-center"><p className="consulting-v2-loading" role="status">나의 컨설팅을 열고 있습니다.</p></main>
      : <LoginScreen returnPath={hasPendingInvite ? CONSULTING_ROUTES.start : CONSULTING_ROUTES.home} />;
  }
  if (route.screen === 'home') return <ConsultingHomeScreen binding={binding} />;
  if (route.screen === 'survey') return <ConsultingSurveyScreen binding={binding} leaveGuard={surveyLeave} />;
  if (route.screen === 'materials') return <ConsultingMaterialsScreen binding={binding} />;
  if (route.screen === 'schedule') return <ConsultingScheduleScreen binding={binding} />;
  if (route.screen === 'writtenSession') return <ConsultingWrittenSessionScreen binding={binding} />;
  if (route.screen === 'finalCall') return <ConsultingFinalCallScreen binding={binding} />;
  if (route.screen === 'report') return <ConsultingReportScreen binding={binding} />;
  return <PendingScreen label={PENDING_LABELS[route.screen] || '컨설팅'} />;
}
