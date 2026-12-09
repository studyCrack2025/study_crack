import React from 'react';
import { calculatorOpeningTime } from './calculator-opening.js';

const openingTime = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function CalculatorButton({ primary = false, text = false, ...props }) {
  return <button type="button" className={primary ? 'jcalc-primary' : text ? 'jcalc-text-button' : 'jcalc-secondary'} {...props} />;
}

export function CalculatorNote(props) {
  return <p className="jcalc-note" {...props} />;
}

export function CalculatorLoading({ children, className = 'jcalc-note' }) {
  return <p className={`${className} jcalc-loading`} role="status">{children}</p>;
}

export function CalculatorLaunchWaiting({ service, scheduled, onRefresh }) {
  const openingAt = calculatorOpeningTime(service);
  const date = openingTime.format(openingAt).replace(/:(\d{2})$/, (_, minute) => minute === '00' ? '시' : `시 ${Number(minute)}분`);
  return <section className="jcalc-panel jcalc-launch" aria-labelledby="jcalc-launch-title">
    <h2 id="jcalc-launch-title">합격 계산기 출시 대기</h2>
    <p role="status">{scheduled ? <><strong><time dateTime={new Date(openingAt).toISOString()}>{date}</time> (한국시간)</strong>에 열립니다.</>
      : '합격 계산기 공개를 준비하고 있습니다.'}</p>
    <CalculatorNote>공개 후 성적 입력, 대학·학과 검색, 지원 조합 저장과 추천을 이용할 수 있습니다.</CalculatorNote>
    {onRefresh && <CalculatorButton onClick={onRefresh}>공개 상태 다시 확인</CalculatorButton>}
    <a className="jcalc-text-button" href="/2027-jungsi-consulting#calculator">서비스 안내 보기</a>
  </section>;
}

export function CalculatorTabs({ id, tabs, selected, onSelect, label, className }) {
  const onKeyDown = (event, index) => {
    let next;
    switch (event.key) {
      case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break;
      case 'ArrowRight': next = (index + 1) % tabs.length; break;
      case 'Home': next = 0; break;
      case 'End': next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    onSelect(tabs[next][0]);
    event.currentTarget.parentElement.children[next]?.focus({ preventScroll: true });
  };
  return <div role="tablist" aria-label={label} className={className}>{tabs.map(([key, title], index) =>
    <button key={key} type="button" role="tab" id={`${id}-tab-${key}`} aria-controls={`${id}-panel-${key}`}
      aria-selected={selected === key} tabIndex={selected === key ? 0 : -1} onClick={() => onSelect(key)} onKeyDown={event => onKeyDown(event, index)}>{title}</button>)}</div>;
}
