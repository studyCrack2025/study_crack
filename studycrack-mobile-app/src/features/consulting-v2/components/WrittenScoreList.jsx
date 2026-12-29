import React from 'react';
import { bands } from '../written-candidates.js';

export function ScoreKey({ ungraded = 0 }) {
  return <div className="sc-score-key" aria-label="위험도 색상">
    {Object.entries(bands).map(([id,label]) => <span key={id} data-band={id}>{label}</span>)}
    {ungraded > 0 && <span data-band="unknown" aria-label={'점수 차이가 표시된 회색 전형 ' + ungraded + '개는 위험도 미판정'}>미판정 {ungraded}</span>}
  </div>;
}

export function ScoreRow({ title, band, delta, hint, children }) {
  const label = Object.hasOwn(bands, band) ? bands[band] : '';
  return <details className="sc-score-row" data-band={label ? band : 'unknown'}>
    <summary aria-label={[title, hint, delta, label || '위험도 미판정'].filter(Boolean).join(' · ')}>
      <span>{title}{hint && <small>{hint}</small>}</span>
      <b>{delta}</b>
    </summary>
    <div className="sc-score-detail">{children}</div>
  </details>;
}
