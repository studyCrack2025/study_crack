import React from 'react';
import { finalCallRequest, finalRequestKey, finalSessionTime, validateFinalSelection } from '../final-call-api.js';
import { useFinalCallResource } from '../use-final-call-resource.js';
import { groupWrittenSlots } from '../schedule-model.js';
import { FinalCallFrame } from './FinalCallFrame.jsx';
import { AdminFinalCall, CounselorFinalCall } from './ConsultingFinalCallWorkspaces.jsx';

const dayLabel = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'Asia/Seoul' });
const periods = [['오전', '00:00', '12:00'], ['오후', '12:00', '18:00'], ['저녁', '18:00', '24:00']];

function FinalTimePicker({ resource, binding }) {
  const { data, busy, setMessage } = resource;
  const { slots, minSlots, maxSlots, minDays } = data;
  const key = React.useRef(null);
  const groups = React.useMemo(() => groupWrittenSlots(slots), [slots]);
  const [date, setDate] = React.useState(groups[0]?.date);
  const [selected, setSelected] = React.useState(() => {
    const allowed = new Set(slots.map(slot => slot.slotId));
    return Object.fromEntries((data.selectedSlots || []).filter(slot => allowed.has(slot.slotId)).map(slot => [slot.slotId, slot.priority]));
  });
  const chosen = slots.filter(slot => selected[slot.slotId]);
  const dayCount = new Set(chosen.map(slot => slot.localDate)).size;
  const active = groups.find(group => group.date === date) || groups[0];
  const toggle = slotId => {
    if (!selected[slotId] && chosen.length >= maxSlots) return setMessage(`최대 ${maxSlots}개까지 선택할 수 있어요.`);
    setMessage('');
    const next = { ...selected };
    if (next[slotId]) delete next[slotId];
    else next[slotId] = 2;
    setSelected(next);
  };
  const submit = () => {
    const validation = validateFinalSelection(selected, data);
    if (validation.error) return setMessage(validation.error);
    const payload = finalRequestKey(key, { selectedSlots: validation.selectedSlots, expectedCaseRevision: data.caseRevision, expectedAvailabilityRevision: data.availabilityRevision });
    resource.run(signal => finalCallRequest(binding, 'student_submit_v2_final_call_availability', payload, signal));
  };
  if (!active) return <p className="consulting-call-note">선택할 수 있는 시간이 없습니다. 일정 조율이 필요하면 운영팀에 문의해주세요.</p>;
  return <div className="consulting-step-grid">
    <section className="consulting-call-picker" aria-label="통화 가능한 시간">
      <div className="consulting-call-section"><h2>통화 가능한 시간</h2><span>한국 시간 · 30분</span></div>
      <p className="consulting-call-help">{minDays > 1 ? `최소 ${minDays}일에 나눠 ` : '남은 시간 중 '}{minSlots}개 이상 선택해주세요. 1순위부터 배정합니다.</p>
      <div className="consulting-call-dates" role="group" aria-label="통화 날짜">
        {groups.map(group => {
          const count = group.slots.filter(slot => selected[slot.slotId]).length;
          const label = dayLabel.format(new Date(group.date + 'T00:00:00+09:00'));
          return <button key={group.date} type="button" aria-pressed={active.date === group.date} disabled={busy} onClick={() => setDate(group.date)}>
            <strong>{label}</strong><small>{count ? `${count}개 선택` : '선택 없음'}</small>
          </button>;
        })}
      </div>
      {periods.map(([name, start, end]) => {
        const times = active.slots.filter(slot => slot.localTime >= start && slot.localTime < end);
        return times.length ? <section className="consulting-call-period" key={name}>
          <h3>{name}</h3>
          <div>{times.map(slot => <button type="button" key={slot.slotId} disabled={busy}
            aria-label={`${active.date} ${slot.localTime}`} aria-pressed={Boolean(selected[slot.slotId])}
            onClick={() => toggle(slot.slotId)}>{slot.localTime}</button>)}</div>
        </section> : null;
      })}
    </section>
    <section className="consulting-step-aside consulting-call-summary" aria-label="선택한 시간과 우선순위">
      <div className="consulting-call-section"><h2>선택한 시간</h2><span aria-live="polite">{dayCount}일 · {chosen.length}/{maxSlots}개</span></div>
      <p className="consulting-call-help">{chosen.length ? '가장 편한 시간을 1순위로 바꿔주세요.' : '시간을 선택하면 여기서 우선순위를 정할 수 있어요.'}</p>
      {chosen.length > 0 && <ul>{chosen.map(({ slotId, localDate, localTime }) => <li key={slotId}>
        <time dateTime={localDate + 'T' + localTime + ':00+09:00'}>{Number(localDate.slice(5, 7))}월 {Number(localDate.slice(8))}일 <strong>{localTime}</strong></time>
        <select disabled={busy} aria-label={`${localDate} ${localTime} 우선순위`} value={selected[slotId]}
          onChange={event => setSelected({ ...selected, [slotId]: Number(event.target.value) })}>
          {[1, 2, 3].map(priority => <option value={priority} key={priority}>{priority}순위</option>)}
        </select>
        <button type="button" disabled={busy} aria-label={`${localDate} ${localTime} 선택 취소`} onClick={() => toggle(slotId)}>×</button>
      </li>)}</ul>}
      <button className="consulting-v2-primary" type="button" disabled={busy} onClick={submit}>{busy ? '저장 중…' : '가능 시간 제출·자동 배정'}</button>
      <p className="consulting-call-footnote">상담사 일정과 맞으면 자동으로 확정됩니다. 확정 전에는 다시 제출할 수 있어요.</p>
    </section>
  </div>;
}

function StudentFinalCall({ binding }) {
  const loader = React.useCallback(async signal => {
    const status = await finalCallRequest(binding, 'student_get_v2_final_call_status', {}, signal);
    if (!status.ok || !status.data.editable) return status;
    const response = await finalCallRequest(binding, 'student_list_v2_final_call_slots', {}, signal);
    if (!response.ok || !Array.isArray(response.data.slots)) return { ok: true, data: { ...status.data, slotsUnavailable: true } };
    const { slots, minSlots = 3, maxSlots = 20, minDays = 2 } = response.data;
    return { ok: true, data: { ...status.data, slots, minSlots, maxSlots, minDays } };
  }, [binding]);
  const resource = useFinalCallResource(loader), data = resource.data;
  const completed = data?.workflowState === 'SERVICE_COMPLETED';
  const booked = ['booked', 'review', 'completed'].includes(data?.session?.status);
  const guide = data && (completed ? '상담이 끝났어요. 공개된 보고서는 계속 확인할 수 있습니다.'
        : booked ? '예약 시간에 상담사가 등록된 전화번호로 연락드립니다. 일정 변경은 운영팀에 문의해주세요.'
          : data.availabilityRevision ? '가능 시간을 제출했어요. 확정 전까지 선택을 변경할 수 있습니다.'
            : '보고서를 읽고 지원 전략에 대해 궁금한 점을 상담사와 나눠보세요.');
  const status = data && (completed ? '상담 완료' : data.session?.status === 'review' ? '통화 결과 확인 중' : booked ? '예약 확인' : data.availabilityRevision ? '시간 제출 완료' : '일정 선택');
  return <FinalCallFrame resource={resource} binding={binding} student guide={guide} status={status}>
    {data && <>
      {booked && <div className="consulting-schedule-confirmed consulting-call-confirmed">
        <strong>{completed ? '파이널 콜 완료' : data.session.status === 'review' ? '통화 결과 확인 중' : '확정 일정'}</strong>
        <span>{finalSessionTime(data.session)}</span><small>한국 시간 · 30분</small>
      </div>}
      {data.slotsUnavailable ? <p role="alert">시간표를 불러오지 못했습니다. 새로 불러오기를 눌러주세요.</p>
        : data.editable && <FinalTimePicker resource={resource} binding={binding} />}
    </>}
  </FinalCallFrame>;
}

export function ConsultingFinalCallScreen({ binding }) {
  if (binding.userRole === 'admin') return <AdminFinalCall binding={binding} />;
  if (binding.userRole === 'tutor') return <CounselorFinalCall binding={binding} />;
  return <StudentFinalCall binding={binding} />;
}
