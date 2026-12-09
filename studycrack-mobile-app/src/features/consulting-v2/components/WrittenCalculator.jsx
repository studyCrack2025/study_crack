import React from 'react';
import { getMobileApiBinding } from '../../../shared/browser/mobile-runtime.js';
import CalculatorScoreForm from '../../jungsi-calculator/CalculatorScoreForm.jsx';
import CalculatorPlanBoard from '../../jungsi-calculator/CalculatorPlanBoard.jsx';
import CalculatorRecommendationPreferences from '../../jungsi-calculator/CalculatorRecommendationPreferences.jsx';
import { CalculatorButton, CalculatorNote } from '../../jungsi-calculator/CalculatorUi.jsx';
import { editableScores, prepareCalculatorScores, scoresChanged } from '../../jungsi-calculator/calculator-model.js';
import { addCalculatorPlanCandidate, emptyRepresentatives, removeCalculatorPlanCandidate } from '../../jungsi-calculator/calculator-plan-model.js';
import { parseRecommendationPreferences, RECOMMENDATION_STRATEGIES } from '../../jungsi-calculator/calculator-recommendation-preferences.js';
import useCalculatorAccess from '../../jungsi-calculator/useCalculatorAccess.js';
import useCalculatorGroupConversion from '../../jungsi-calculator/useCalculatorGroupConversion.js';
import useCalculatorScoreConversion from '../../jungsi-calculator/useCalculatorScoreConversion.js';
import { writtenCalculatorScores } from '../written-calculator-scores.js';
import '../../jungsi-calculator/calculator.css';
import '../../jungsi-calculator/calculator-workspace.css';

export default function WrittenCalculator({ open, preparation }) {
  const binding = React.useMemo(() => getMobileApiBinding('analysis', 'analysisApiUrl'), []);
  const { resource: access, refresh, deny } = useCalculatorAccess();
  const [draft, setDraft] = React.useState(null), [errors, setErrors] = React.useState({});
  const [override, setOverride] = React.useState(null);
  const [plan, setPlan] = React.useState(() => ({ targets: [], representatives: emptyRepresentatives() }));
  const [preferences, setPreferences] = React.useState(() => ({ ...parseRecommendationPreferences(), strategy: 'safe' }));
  const [applicantGender, setApplicantGender] = React.useState('');
  const preferenceDetails = React.useRef(null);
  const saved = React.useMemo(() => writtenCalculatorScores(preparation.data), [preparation.data]);
  const profile = override ?? saved.profile;
  const scores = draft ?? saved.scores;
  const editing = draft !== null || !profile;
  const loadingScores = preparation.status === 'loading' && !draft && !override;
  const changed = editing && scoresChanged(scores, profile?.scores);
  const authorized = access.status === 'ready' && access.data.access.source === 'manager' && access.data.service.calculationEnabled;
  const ready = authorized && open && !editing && Boolean(profile);
  const estimates = useCalculatorScoreConversion(scores, authorized && open && editing && !loadingScores && scores.basis === 'raw', deny);
  const conversion = useCalculatorGroupConversion({ active: ready, mode: access.data?.service.calculationMode,
    profile, targets: plan.targets, binding, denyAccess: deny, applicantGender });
  const recommendation = profile && { ...profile, preferences, manualApplicantGender: applicantGender,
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
    if (changed) setOverride(previous => ({ scores: prepared.data, revision: (previous?.revision ?? 0) + 1 }));
    setDraft(null);
  }

  if (!authorized) return <div className="consulting-calculator-body">
    <p role="status">{access.status === 'loading' ? '합격 계산기 권한을 확인하고 있습니다…'
      : access.error || '상담사 계산기 이용 권한과 자료 공개 상태를 확인해주세요.'}</p>
    {access.status !== 'loading' && <CalculatorButton onClick={refresh}>다시 확인</CalculatorButton>}
  </div>;

  return <div className="consulting-calculator-body">
    {loadingScores ? <CalculatorNote role="status">저장된 성적을 불러오는 중…</CalculatorNote> : null}
    {preparation.status === 'error' && <div><CalculatorNote role="status">저장된 성적을 불러오지 못했어요.</CalculatorNote>
      <CalculatorButton text onClick={preparation.retry}>저장된 성적 다시 불러오기</CalculatorButton></div>}
    {!loadingScores && (editing ? <>
      {saved.label && !profile && <CalculatorNote>{saved.label}에서 성적을 불러왔어요. 계산에 필요한 빈 항목을 채워주세요.</CalculatorNote>}
      {profile && <CalculatorNote>수정한 성적은 이 계산기에만 적용됩니다.</CalculatorNote>}
      <label className="jcalc-field"><span>성적 입력 기준</span>
        <select value={scores.basis} onChange={event => { setDraft({ ...scores, basis: event.currentTarget.value }); setErrors({}); }}>
          <option value="raw">가채점 원점수</option><option value="official">성적표 (표준점수·백분위·등급)</option>
        </select>
      </label>
      <CalculatorScoreForm compact scores={scores} errors={errors} changed={changed}
        confirmed={profile?.scores} conversion={estimates} confirmLabel="이 성적으로 조회"
        onChange={setDraft} onConfirm={confirmScores}
        onCancel={profile ? () => { setDraft(null); setErrors({}); } : undefined} />
    </> : <div className="consulting-calculator-score-head">
      <strong>{override ? (profile.scores.basis === 'raw' ? '입력한 가채점' : '입력한 성적표') : saved.label}</strong>
      <CalculatorButton text onClick={() => setDraft(override ? editableScores(profile.scores) : saved.scores)}>성적 수정</CalculatorButton>
      {override && saved.label && <CalculatorButton text onClick={() => setOverride(null)}>저장된 성적 사용</CalculatorButton>}
    </div>)}
    {profile && <div hidden={editing}>
      <details ref={preferenceDetails} className="consulting-calculator-preferences">
        <summary>학과 추천 조건 <small>{RECOMMENDATION_STRATEGIES.find(([key]) => key === preferences.strategy)?.[1]}</small></summary>
        <label className="jcalc-field"><span>학생 성별</span>
          <select value={applicantGender} onChange={event => setApplicantGender(event.currentTarget.value)}>
            <option value="">미확인</option><option value="female">여성</option><option value="male">남성</option>
          </select>
        </label>
        <CalculatorRecommendationPreferences value={preferences} onChange={setPreferences} requireStrategy />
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
