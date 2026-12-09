import React from 'react';
import { CalculatorCandidateDetails } from './CalculatorCandidate.jsx';
import { calculatorIndicator } from './calculator-indicators.js';
import '../../styles/foundation/tokens.css';
import './calculator.css';
import './calculator-plan-board.css';

const examples = [
  { universityName: '가천대학교', unitName: '경영학과', campusName: '글로벌캠퍼스(성남)', trackName: '수능(일반전형1)',
    convertedScore: 857, pass: 851.7, registered70: 854.7, percent: 70, riskBand: 'appropriate' },
  { universityName: '단국대학교', unitName: '미디어커뮤니케이션학부', campusName: '죽전', trackName: '수능(일반학생)',
    convertedScore: 859.5, pass: 878.835, registered70: 881.205, percent: 9, riskBand: 'risky' }
];

export default function CalculatorDemo() {
  return <section className="jcalc-demo-sample" aria-label="합격 계산기 결과 예시">
    <div className="jcalc-demo-heading"><h3>지원 조합</h3><span>예시 성적</span></div>
    <ul className="jcalc-group-candidates">{examples.map((example, index) => {
      const { convertedScore, pass, registered70, percent, riskBand, ...selection } = example;
      const result = { status: 'unavailable', reasonCodes: [], previewCutoff: {
        status: 'available', inputBasis: 'raw', modeled: true, convertedScore, cutoffs: { pass, registered70 }, riskBand,
        offerEstimate: { percent, low: percent - 3, high: percent + 3, scope: 'converted_score' }
      } };
      return <li key={selection.universityName} className="jcalc-basic-result-card" data-risk={riskBand}>
        <CalculatorCandidateDetails target={{ selection }} entry={{ result }} indicator={calculatorIndicator(result)} expanded={index === 0} />
      </li>;
    })}</ul>
  </section>;
}
