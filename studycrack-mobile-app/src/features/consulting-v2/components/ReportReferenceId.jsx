import React from 'react';
import { getStudentReportReference, changeStudentReportReference } from '../written-session-api.js';

export function ReportReferenceId({ binding, caseId }) {
  const dialog = React.useRef(null);
  const active = React.useRef(null);
  const [state, setState] = React.useState('idle');
  const [record, setRecord] = React.useState(null);
  const [value, setValue] = React.useState('');
  const [consent, setConsent] = React.useState(false);
  const [error, setError] = React.useState('');
  const [notice, setNotice] = React.useState('');
  const saving = state === 'saving';
  const updated = Boolean(record?.version);
  React.useEffect(() => () => active.current?.abort(), []);
  const reset = () => {
    active.current?.abort();
    setValue(''); setRecord(null); setConsent(false); setError(''); setState('idle');
  };
  const start = () => {
    active.current?.abort();
    active.current = new AbortController();
    return active.current.signal;
  };
  const open = async () => {
    const signal = start();
    setNotice(''); setError(''); setState('loading');
    if (!dialog.current.open) dialog.current.showModal();
    const result = await getStudentReportReference(binding, signal);
    if (signal.aborted) return;
    const data = result.data;
    if (!result.ok || !data?.caseId || (caseId && data.caseId !== caseId) ||
        !(data.version === null && data.loginId === null || typeof data.version === 'string' && typeof data.loginId === 'string')) {
      setState('failed'); setError('등록 정보를 불러오지 못했어요. 나중에 다시 시도해 주세요.'); return;
    }
    setRecord({ caseId:data.caseId, version:data.version, reentryRequested:data.reentryRequested === true });
    setValue(data.loginId || ''); setConsent(false); setState('ready');
  };
  const change = async remove => {
    if (state !== 'ready' || !record || (remove && !updated)) return;
    if (remove && !globalThis.confirm('저장한 진학사 계정을 삭제할까요? 보고서의 정확도에 영향이 갈 수 있어요.')) return;
    const loginId = value.trim();
    if (!remove && (!consent || !loginId || loginId.length > 128 || /[\u0000-\u001f\u007f]/.test(loginId))) {
      setError('계정을 확인하고 선택 동의에 체크해 주세요.'); return;
    }
    const signal = start();
    setError(''); setState('saving');
    const result = await changeStudentReportReference(binding, { caseId:record.caseId, version:record.version, ...(remove ? { action:'remove' } :
      { action:'save', loginId, consent:'jinhak-id-v1' }) }, signal);
    if (signal.aborted) return;
    if (result.ok && result.data?.caseId === record.caseId &&
        (remove ? result.data.version === null : typeof result.data.version === 'string' && result.data.version !== record.version)) {
      setNotice(remove ? '진학사 계정을 삭제했어요.' : '진학사 계정을 저장했어요.');
      dialog.current.close();
    } else if (result.status === 409 || result.status === 403) {
      setValue(''); setRecord(null); setState('failed'); setError('등록 정보나 상담 상태가 바뀌었어요. 다시 확인해 주세요.');
    } else {
      setState('ready'); setError('저장 결과를 확인하지 못했어요. 다시 열어 등록 상태를 확인해 주세요.');
    }
  };
  return <>
    <button type="button" className="consulting-v2-secondary" onClick={open} aria-haspopup="dialog">진학사 계정 등록·수정</button>
    {notice && <span role="status">{notice}</span>}
    <dialog ref={dialog} className="consulting-reference-id" aria-labelledby="reference-id-title" onClose={reset}
      onCancel={event => { if (saving) event.preventDefault(); }}>
      <div className="consulting-reference-head">
        <h2 id="reference-id-title">진학사 계정 <small>선택</small></h2>
        <button className="consulting-v2-secondary" type="button" disabled={saving} onClick={() => dialog.current.close()}>닫기</button>
      </div>
      {state === 'loading' && <p role="status">등록 정보를 확인하고 있어요.</p>}
      {record && <form autoComplete="off" onSubmit={event => { event.preventDefault(); void change(false); }}>
        {record.reentryRequested && <p role="status">{updated
          ? '담당자가 계정을 다시 확인해 달라고 요청했어요. 진학사에서 실제로 사용하는 계정을 확인하고 수정 저장해 주세요.'
          : '담당자가 진학사 계정 입력을 요청했어요. 보고서 준비에 참고할 수 있도록 계정을 입력해 주세요.'}</p>}
        <p>담당자가 보고서를 준비할 때 참고할 수 있도록 진학사 계정을 남겨 주세요. 입력하시면 더 정확한 보고서를 받을 수 있어요.</p>
        <label htmlFor="reference-id-input">진학사 계정</label>
        <input id="reference-id-input" type="text" value={value} onChange={event => setValue(event.target.value)}
          autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={128}
          aria-describedby="reference-id-hint" required disabled={saving} />
        <p id="reference-id-hint">비밀번호나 인증번호는 입력하지 마세요. 진학사에 자동으로 로그인하거나 연동하지 않아요.</p>
        <label className="consulting-reference-consent"><input type="checkbox" checked={consent} disabled={saving}
          onChange={event => setConsent(event.target.checked)} />
          <span>보고서 준비를 위해 진학사 계정을 수집·이용하는 데 동의합니다. 마지막 저장일부터 30일간 보관하며, 언제든 직접 삭제할 수 있습니다.</span>
        </label>
        <div className="consulting-reference-actions">
          {updated && <button type="button" className="consulting-v2-secondary" disabled={saving} onClick={() => change(true)}>계정 삭제</button>}
          <button type="submit" className="consulting-v2-primary" disabled={saving || !value.trim() || !consent}>{saving ? '처리 중…' : updated ? '수정 저장' : '계정 저장'}</button>
        </div>
      </form>}
      {error && <p role="alert">{error}</p>}
      {state === 'failed' && <button type="button" className="consulting-v2-secondary" onClick={open}>다시 확인</button>}
    </dialog>
  </>;
}
