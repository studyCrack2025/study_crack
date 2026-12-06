import React from 'react';
import { getMobileApiBinding } from '../../../shared/browser/mobile-runtime.js';
import CalculatorScoreForm from '../../jungsi-calculator/CalculatorScoreForm.jsx';
import CalculatorPlanBoard from '../../jungsi-calculator/CalculatorPlanBoard.jsx';
import CalculatorRecommendationPreferences from '../../jungsi-calculator/CalculatorRecommendationPreferences.jsx';
import { CalculatorButton, CalculatorNote } from '../../jungsi-calculator/CalculatorUi.jsx';
import { editableScores, emptyScores, prepareCalculatorScores, scoresChanged } from '../../jungsi-calculator/calculator-model.js';
import { addCalculatorPlanCandidate, emptyRepresentatives, removeCalculatorPlanCandidate } from '../../jungsi-calculator/calculator-plan-model.js';
import { parseRecommendationPreferences } from '../../jungsi-calculator/calculator-recommendation-preferences.js';
import useCalculatorAccess from '../../jungsi-calculator/useCalculatorAccess.js';
import useCalculatorGroupConversion from '../../jungsi-calculator/useCalculatorGroupConversion.js';
import useCalculatorScoreConversion from '../../jungsi-calculator/useCalculatorScoreConversion.js';
import '../../jungsi-calculator/calculator.css';
import '../../jungsi-calculator/calculator-workspace.css';

export default function WrittenCalculator({ open }) {
  const binding = React.useMemo(() => getMobileApiBinding('analysis', 'analysisApiUrl'), []);
  const { resource: access, refresh, deny } = useCalculatorAccess();
  const [scores, setScores] = React.useState(emptyScores), [errors, setErrors] = React.useState({});
  const [profile, setProfile] = React.useState(null), [editing, setEditing] = React.useState(true);
  const [plan, setPlan] = React.useState(() => ({ targets: [], representatives: emptyRepresentatives() }));
  const [preferences, setPreferences] = React.useState(() => parseRecommendationPreferences());
  const [applicantGender, setApplicantGender] = React.useState('');
  const preferenceDetails = React.useRef(null);
  const authorized = access.status === 'ready' && access.data.access.source === 'manager' && access.data.service.calculationEnabled;
  const ready = authorized && open && !editing && Boolean(profile);
  const estimates = useCalculatorScoreConversion(scores, authorized && open && editing && scores.basis === 'raw', deny);
  const conversion = useCalculatorGroupConversion({ active: ready, mode: access.data?.service.calculationMode,
    profile, targets: plan.targets, binding, denyAccess: deny, applicantGender });
  const recommendation = profile && { ...profile, preferences, applicantGender, manualApplicantGender: applicantGender,
    onEditPreferences: () => {
      if (preferenceDetails.current) {
        preferenceDetails.current.open = true;
        preferenceDetails.current.querySelector('select')?.focus();
      }
      return true;
    } };

  function confirmScores() {
    const prepared = prepareCalculatorScores(scores);
    setErrors(prepared.errors);
    if (!authorized || !prepared.ok) return;
    setProfile(previous => ({ scores: prepared.data, revision: (previous?.revision ?? 0) + 1 }));
    setEditing(false);
  }

  if (!authorized) return <div className="consulting-calculator-body">
    <p role="status">{access.status === 'loading' ? '합격 계산기 권한을 확인하고 있습니다…'
      : access.error || '상담사 계산기 이용 권한과 자료 공개 상태를 확인해주세요.'}</p>
    {access.status !== 'loading' && <CalculatorButton onClick={refresh}>다시 확인</CalculatorButton>}
  </div>;

  return <div className="consulting-calculator-body">
    <CalculatorNote>입력한 성적과 후보는 현재 상담 화면에서 확인할 수 있습니다.</CalculatorNote>
    {editing ? <>
      <label className="jcalc-field"><span>성적 입력 기준</span>
        <select value={scores.basis} onChange={event => { setScores(emptyScores(event.currentTarget.value)); setErrors({}); }}>
          <option value="raw">가채점 원점수</option><option value="official">성적표 (표준점수·백분위·등급)</option>
        </select>
      </label>
      <CalculatorScoreForm compact scores={scores} errors={errors} changed={scoresChanged(scores, profile?.scores)}
        confirmed={profile?.scores} conversion={estimates} confirmLabel="이 성적으로 조회"
        onChange={setScores} onConfirm={confirmScores}
        onCancel={profile ? () => { setScores(editableScores(profile.scores)); setErrors({}); setEditing(false); } : undefined} />
    </> : <div className="consulting-calculator-score-head">
      <strong>{profile.scores.basis === 'raw' ? '가채점 환산 기준' : '입력한 성적표 기준'}</strong>
      <CalculatorButton text onClick={() => setEditing(true)}>성적 수정</CalculatorButton>
    </div>}
    {profile && <div hidden={editing}>
      <details ref={preferenceDetails} className="consulting-calculator-preferences">
        <summary>학과 추천 조건</summary>
        <label className="jcalc-field"><span>학생 성별</span>
          <select value={applicantGender} onChange={event => setApplicantGender(event.currentTarget.value)}>
            <option value="">미확인</option><option value="female">여성</option><option value="male">남성</option>
          </select>
        </label>
        <CalculatorRecommendationPreferences value={preferences} onChange={setPreferences} />
      </details>
      <CalculatorPlanBoard numericOnly multiCandidate visible={ready} locked={!ready} targets={plan.targets} archivedTargets={[]}
        representatives={plan.representatives} conversions={conversion.byTarget} recommendation={recommendation} denyAccess={deny}
        onAdd={target => setPlan(value => addCalculatorPlanCandidate(value, target))}
        onRemove={key => setPlan(value => removeCalculatorPlanCandidate(value, key))}
        onRepresentative={({ selection }) => setPlan(value => ({ ...value, representatives: { ...value.representatives, [selection.admissionGroup]: selection.key } }))}
        onRetry={conversion.retry} />
    </div>}
  </div>;
}
