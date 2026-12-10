import React from 'react';
import { CalculatorButton, CalculatorLaunchWaiting, CalculatorLoading, CalculatorNote } from './CalculatorUi.jsx';
import { calculatorOpeningDelay, productionCalculator } from './calculator-opening.js';
import { getMobileAccountStorage, getMobileApiBinding, hasMobileClientSession } from '../../shared/browser/mobile-runtime.js';
import { fetchUniversityCatalog } from '../analysis/api.js';
import CalculatorScoreForm from './CalculatorScoreForm.jsx';
import CalculatorCatalog from './CalculatorCatalog.jsx';
import CalculatorResult from './CalculatorResult.jsx';
import CalculatorAccess from './CalculatorAccess.jsx';
import CalculatorApplicationPanel from './CalculatorApplicationPanel.jsx';
import CalculatorSavedInputs from './CalculatorSavedInputs.jsx';
import CalculatorWorkspace from './CalculatorWorkspace.jsx';
import useCalculatorAccess from './useCalculatorAccess.js';
import useCalculatorScoreConversion from './useCalculatorScoreConversion.js';
import { requestCalculatorConversion } from './calculator-api.js';
import { CALCULATOR_PATH, candidateKey, clearCalculatorDrafts, editableScores, emptyScores, prepareCalculatorScores, readCalculatorDraft, scoresChanged, uniqueCandidates, writeCalculatorDraft } from './calculator-model.js';
import './calculator.css';

function storage() { try { return globalThis.sessionStorage; } catch (_) { return null; } }
function session() {
  let owner = '';
  try { owner = getMobileAccountStorage()?.getItem('userId') || ''; } catch (_) {}
  return { active: hasMobileClientSession(), owner };
}

function Header({ active }) {
  return <header className="jcalc-header"><a className="jcalc-brand" href="/" aria-label="StudyCrack 홈"><img src="/assets/figma/figma-asset-04.svg" width="30" height="30" alt="" /><span>StudyCrack</span></a><nav aria-label="합격 계산기 메뉴"><a href="/2027-jungsi-consulting">서비스 안내</a>{active && <a href="/mypage">내 계정</a>}</nav></header>;
}

function Workspace({ owner, access, denyAccess, entitlement }) {
  const [restored] = React.useState(() => readCalculatorDraft(storage(), owner));
  const officialScoreboardAvailable = access.data?.service.officialScoreboardAvailable;
  const [scores, setScores] = React.useState(() => restored.confirmed ? editableScores(restored.confirmed) : emptyScores(officialScoreboardAvailable ? 'official' : 'raw'));
  const [confirmed, setConfirmed] = React.useState(restored.confirmed);
  const [candidates, setCandidates] = React.useState(restored.candidates);
  const [errors, setErrors] = React.useState({});
  const [saved, setSaved] = React.useState(true);
  const [resource, setResource] = React.useState({ status: 'loading', data: [], error: '' });
  const [attempt, setAttempt] = React.useState(0);
  const [unitSelections, setUnitSelections] = React.useState({});
  const [conversion, setConversion] = React.useState({ status: 'idle', data: null, error: '' });
  const pending = React.useRef(null);
  const sequence = React.useRef(0);
  const changed = scoresChanged(scores, confirmed);
  const allowed = access.status === 'ready' && access.data.access.allowed;
  const queriesOpen = allowed && access.data.service.calculationEnabled;
  const resultReady = queriesOpen && conversion.status === 'ready';
  const scoreConversion = useCalculatorScoreConversion(scores, allowed && scores.basis === 'raw', denyAccess);

  const invalidate = () => {
    sequence.current += 1;
    pending.current?.abort();
    pending.current = null;
    setConversion(previous => ({ ...previous, status: 'idle', error: '' }));
  };
  React.useEffect(() => () => { sequence.current += 1; pending.current?.abort(); }, []);
  React.useEffect(() => {
    if (!queriesOpen && (access.status === 'ready' || pending.current)) invalidate();
  }, [queriesOpen, access.status]);

  const calculate = async () => {
    if (!queriesOpen || !confirmed || changed || !candidates.length || pending.current || conversion.status === 'loading') return;
    pending.current?.abort();
    const controller = new AbortController(), requestId = ++sequence.current;
    pending.current = controller;
    setConversion(previous => ({ ...previous, status: 'loading', error: '' }));
    const result = await requestCalculatorConversion({ ...getMobileApiBinding('analysis', 'analysisApiUrl'), scores: confirmed,
      targets: candidates.map(candidate => ({ ...candidate, ...(unitSelections[candidateKey(candidate)] ? { admissionUnitId: unitSelections[candidateKey(candidate)] } : {}) })), signal: controller.signal });
    if (pending.current === controller) pending.current = null;
    if (controller.signal.aborted || requestId !== sequence.current) return;
    if (result.code === 'CALCULATOR_ACCESS_REQUIRED') denyAccess();
    setConversion(previous => result.ok ? { status: 'ready', data: result.data, error: '' } : { ...previous, status: 'error', error: result.error });
  };

  React.useEffect(() => {
    const controller = new AbortController();
    setResource({ status: 'loading', data: [], error: '' });
    fetchUniversityCatalog({ ...getMobileApiBinding('analysis', 'analysisApiUrl'), signal: controller.signal, catalogView: 'reviewed_calculator' }).then(result => {
      if (controller.signal.aborted) return;
      setResource(result.ok ? { status: 'ready', data: result.data, error: '' } : { status: 'error', data: [], error: [401, 403].includes(result.status) ? '로그인 상태를 다시 확인해주세요. 서비스 안내에서 로그인한 뒤 다시 이용할 수 있습니다.' : result.error });
    });
    return () => controller.abort();
  }, [attempt]);

  const persist = (nextConfirmed, nextCandidates) => setSaved(writeCalculatorDraft(storage(), owner, { confirmed: nextConfirmed, candidates: nextCandidates }));
  const confirm = () => {
    if (scores.basis === 'raw' && !scoreConversion.ready) return;
    const result = prepareCalculatorScores(scores);
    setErrors(result.errors);
    if (!result.ok) {
      requestAnimationFrame(() => document.querySelector('.jcalc-field [aria-invalid="true"]')?.focus());
      return;
    }
    setConfirmed(result.data);
    invalidate();
    persist(result.data, candidates);
  };
  const changeCandidates = next => { invalidate(); setCandidates(next); persist(confirmed, next); };
  return <div hidden={!allowed}><div className="jcalc-layout" data-score-first={!confirmed || undefined}>
    <div className="jcalc-inputs"><CalculatorScoreForm scores={scores} confirmed={confirmed} changed={changed} errors={errors} conversion={scoreConversion} officialScoreboardAvailable={officialScoreboardAvailable} onConfirm={confirm} onChange={value => { invalidate(); setScores(value); setErrors({}); }} />
      {confirmed && <CalculatorCatalog resource={resource} candidates={candidates} onRetry={() => setAttempt(value => value + 1)} onAdd={candidate => changeCandidates(uniqueCandidates([...candidates, candidate]))} />}</div>
    <aside hidden={!confirmed} className="jcalc-panel jcalc-summary" aria-labelledby="jcalc-summary-title"><p className="jcalc-eyebrow">나의 비교 후보</p><h2 id="jcalc-summary-title">지원 후보 {candidates.length}개</h2>
      <CalculatorNote role="status">{confirmed ? changed ? '성적 수정 중 · 입력 성적을 다시 확인해주세요.' : `${confirmed.basis === 'official' ? '성적표' : '가채점 원점수'} 기준 · 성적 입력 확인 완료` : '성적을 확인하고 비교할 후보를 담아보세요.'}</CalculatorNote>
      <button className="jcalc-primary jcalc-calculate" type="button" disabled={!queriesOpen || !confirmed || changed || !candidates.length || conversion.status === 'loading'} onClick={calculate}>{conversion.status === 'loading' ? '분석 자료 확인 중…' : '환산점수·가능성 조회'}</button>
      {conversion.status === 'loading' ? <CalculatorLoading>계산 결과를 불러오고 있습니다.</CalculatorLoading>
        : <CalculatorNote role="status">{!queriesOpen && allowed ? '합격 계산기는 공개 후 이용할 수 있습니다.' : !allowed ? access.status === 'loading' ? '이용 권한을 확인한 뒤 조회할 수 있습니다.' : access.status === 'error' ? '이용 상태를 확인하지 못했습니다. 이용 안내에서 다시 확인해주세요.' : '이용 정보를 확인하고 있습니다.' : '조회로 기존 저장 성적이나 변경 횟수가 바뀌지 않습니다.'}</CalculatorNote>}
      {!allowed && <a className="jcalc-text-button" href="#jcalc-access-status">이용 안내 확인하기</a>}
      {conversion.status === 'error' && <p className="jcalc-error" role="alert">{conversion.error}</p>}
      {resultReady && conversion.data?.execution?.scoreConversion.status === 'estimated' && <CalculatorNote role="status">가채점 결과는 확정 성적과 다를 수 있습니다.</CalculatorNote>}
      {resultReady && conversion.data?.execution?.scoreConversion.status === 'unavailable' && <p className="jcalc-error" role="alert">입력한 원점수에 맞는 2027학년도 변환 자료를 확인하지 못했습니다. 점수를 확인하고 다시 시도해주세요.</p>}
      {candidates.length ? <ul className="jcalc-candidates">{candidates.map(item => <li key={candidateKey(item)}><strong>{item.university}</strong><span>{item.major}</span>
        {resource.status === 'ready' && !resource.data.some(row => row.univName === item.university && row.majors.includes(item.major)) && <small>현재 검색 목록에서 확인할 수 없는 후보입니다.</small>}
        <CalculatorResult result={conversion.data?.results.find(row => candidateKey(row) === candidateKey(item))} current={resultReady && !changed} selectedId={unitSelections[candidateKey(item)]} onSelect={value => { invalidate(); setUnitSelections(previous => ({ ...previous, [candidateKey(item)]: value })); }} />
        <CalculatorButton text aria-label={`${item.university} ${item.major} 후보 삭제`} onClick={() => changeCandidates(candidates.filter(candidate => candidateKey(candidate) !== candidateKey(item)))}>후보 삭제</CalculatorButton></li>)}</ul> : <p className="jcalc-state">선택한 후보가 없습니다.<br />대학과 학과를 검색해 담아주세요.</p>}
      <CalculatorNote>{!owner || !saved ? '이 브라우저에서 초안을 보관할 수 없습니다. 현재 화면을 벗어나면 입력이 초기화될 수 있습니다.' : '현재 입력은 같은 계정·현재 탭의 초안입니다. 다른 기기에서 이어보려면 아래 서버 저장을 이용해주세요. 다른 화면의 저장 성적은 변경하지 않습니다.'}</CalculatorNote>
    </aside>
  </div>{entitlement && <CalculatorSavedInputs entitlement={entitlement} input={{ scores: confirmed, targets: candidates.map(item => ({ ...item, ...(unitSelections[candidateKey(item)] ? { admissionUnitId: unitSelections[candidateKey(item)] } : {}) })) }} changed={changed} onRestore={input => { invalidate(); setConfirmed(input.scores); setScores(editableScores(input.scores)); setCandidates(input.targets.map(({ university, major }) => ({ university, major }))); setUnitSelections(Object.fromEntries(input.targets.filter(item => item.admissionUnitId).map(item => [candidateKey(item), item.admissionUnitId]))); setErrors({}); persist(input.scores, input.targets); }} />}</div>;
}


function AccountCalculator({ owner }) {
  const { resource: access, refresh, deny } = useCalculatorAccess();
  const [home, setHome] = React.useState(null);
  const allowed = access.status === 'ready' && access.data.access.allowed;
  const entitlement = access.data?.entitlement;
  const service = access.data?.service;
  const scheduled = Boolean(service?.openingAt || productionCalculator(globalThis.location.hostname))
    && calculatorOpeningDelay(service) > 0;
  if (scheduled || allowed && !service.calculationEnabled) return <CalculatorLaunchWaiting service={service} scheduled={scheduled || calculatorOpeningDelay(service) > 0} onRefresh={access.status === 'error' || !scheduled ? refresh : undefined} />;
  return <><CalculatorAccess resource={access} onRefresh={refresh} />
    {access.status === 'ready' && !allowed && <CalculatorApplicationPanel onLoaded={setHome} accessDenied onRetry={refresh} /> }
    {access.data?.access.allowed && (entitlement && access.data.service.workspaceVersion === 2
      ? <CalculatorWorkspace key={entitlement.applicationId} entitlement={entitlement} enabled={allowed} service={access.data.service}
        denyAccess={deny} grouped={access.data.service.selectionVersion === 1} recommendations={access.data.service.recommendationVersion === 1} />
      : <Workspace key={entitlement?.applicationId || owner} owner={owner} access={access} denyAccess={deny} entitlement={entitlement} />)}
    {access.status === 'ready' && !allowed && home?.items.length > 0 && <CalculatorSavedInputs home={home} input={null} changed readOnly />}
  </>;
}

export default function JungsiCalculatorApp() {
  const [current, setCurrent] = React.useState(session);
  const [guestWaiting, setGuestWaiting] = React.useState(() => productionCalculator(globalThis.location.hostname) && calculatorOpeningDelay() > 0);
  React.useEffect(() => {
    if (!guestWaiting) return;
    const timer = globalThis.setTimeout(() => setGuestWaiting(false), Math.max(0, calculatorOpeningDelay()));
    return () => globalThis.clearTimeout(timer);
  }, [guestWaiting]);
  React.useEffect(() => {
    const update = () => setCurrent(previous => {
      const next = session();
      if (previous.active === next.active && previous.owner === next.owner) return previous;
      clearCalculatorDrafts(storage());
      return next;
    });
    for (const name of ['pageshow', 'storage', 'focus', 'studycrack:session-ended']) globalThis.addEventListener(name, update);
    return () => { for (const name of ['pageshow', 'storage', 'focus', 'studycrack:session-ended']) globalThis.removeEventListener(name, update); };
  }, []);
  return <><Header active={current.active} /><main className="jcalc-main"><section className="jcalc-intro" data-compact={current.active || guestWaiting || undefined}><p className="jcalc-eyebrow">2027 · 정시 합격 계산기</p>{current.active || guestWaiting ? <h1>합격 계산기</h1> : <><h1>내 성적에서,<br /><em>다음 지원 후보까지.</em></h1><p>성적을 입력하고 목표 대학·학과를 찾아보세요.<br />검수된 자료로 대학별 환산점수를 확인합니다.</p><span className="jcalc-badge">성적·후보 입력 · 검수 자료 환산 조회</span></>}</section>
    {current.active ? <AccountCalculator key={current.owner || 'current-session'} owner={current.owner} /> : guestWaiting ? <CalculatorLaunchWaiting scheduled /> : <section className="jcalc-panel jcalc-login" aria-labelledby="jcalc-login-title"><h2 id="jcalc-login-title">내 계정으로 준비해주세요.</h2><CalculatorNote>입금 승인 후 알림톡·문자로 받은 이용 링크에서 로그인하고, 이메일의 10자리 인증코드로 이용 인증을 완료해주세요.</CalculatorNote><div className="jcalc-login-actions"><a className="jcalc-primary" href={`/login?returnUrl=${encodeURIComponent(CALCULATOR_PATH)}`}>로그인하고 시작하기</a><a className="jcalc-secondary" href={`/signup?returnUrl=${encodeURIComponent(CALCULATOR_PATH)}`}>회원가입</a></div></section>}
  </main><footer className="jcalc-footer"><a href="/2027-jungsi-consulting">정시 서비스 안내</a><a href="/privacy">개인정보처리방침</a><a href="https://pf.kakao.com/_wxjxcgn" target="_blank" rel="noopener noreferrer">이용 문의</a></footer></>;
}
