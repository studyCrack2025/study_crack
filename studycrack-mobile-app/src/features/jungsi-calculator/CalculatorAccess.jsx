import React from 'react';
import { CalculatorButton, CalculatorLoading } from './CalculatorUi.jsx';

const expiry = value => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export default function CalculatorAccess({ resource, onRefresh }) {
  const { status, data, error } = resource;
  if (status === 'ready' && !data.access.allowed) return null;
  if (status === 'ready') return <section id="jcalc-access-status" className="jcalc-access jcalc-entitlement" aria-label="계산기 이용 상태">
    <p role="status">{data.access.source === 'manager' ? '운영자 미리 보기' : <><time dateTime={data.entitlement.accessEndsAt}>{expiry(data.entitlement.accessEndsAt)}</time>까지 이용 가능 <span>(한국시간)</span></>}</p>
    {data.service.calculationMode === 'development_preview' && data.access.source === 'purchase' && <span className="jcalc-badge">DEV 테스트</span>}
  </section>;
  return <section id="jcalc-access-status" className="jcalc-panel jcalc-access" aria-label="계산기 이용 상태">
    {status === 'loading' ? <CalculatorLoading>이용 정보를 확인하고 있습니다.</CalculatorLoading> : <>
      <h2>이용 정보를 확인하지 못했습니다.</h2><p className="jcalc-error" role="alert">{error}</p>
      <CalculatorButton onClick={onRefresh}>다시 시도</CalculatorButton>
    </>}
  </section>;
}
