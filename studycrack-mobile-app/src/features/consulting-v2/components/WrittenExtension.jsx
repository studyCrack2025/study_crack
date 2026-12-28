import React from 'react';
import { manageWrittenExtension } from '../written-session-api.js';
import { formatWrittenMessageTime as time } from '../message-model.js';

const failures = {
  SLOT_UNAVAILABLE: '다음 시간이 마감됐어요. 다시 조회해 주세요.',
  SLOT_CONFLICT: '다른 예약과 겹치거나 하루 상담 한도에 도달했어요.',
  WRITTEN_HANDOFF_CHANGED: '상담 시간이나 인계 상태가 바뀌었어요. 일정을 다시 확인해 주세요.',
  FORBIDDEN: '현재 담당자만 연장할 수 있어요.'
};

export function WrittenExtension({ binding, session, online, refresh }) {
  const dialog = React.useRef(null), operation = React.useRef(null);
  const [busy, setBusy] = React.useState(false), [options, setOptions] = React.useState(null);
  const [notice, setNotice] = React.useState('');
  const pending = session.extensionRequest?.status === 'pending';
  const label = pending ? session.extensionRequest.toRole + ' 수락 대기' :
    session.extensionRequest?.status === 'rejected' ? '인계 거절 · 다시 선택' : '30분 연장';
  React.useEffect(() => () => operation.current?.abort(), []);
  async function run(action, extra = {}) {
    if (operation.current || !online) return;
    const current = operation.current = new AbortController();
    setBusy(true);
    setNotice('');
    try {
      const result = await manageWrittenExtension(binding, {
        caseId: session.caseId, sessionId: session.sessionId, sessionRevision: session.revision, action, ...extra
      }, current.signal);
      if (current.signal.aborted) return;
      if (!result.ok) {
        setOptions(null);
        setNotice(failures[result.code] || '처리 결과를 확인하지 못했어요. 다시 조회해 주세요.');
        refresh();
      } else if (action === 'options') {
        setOptions(result.data);
      } else {
        setOptions(null);
        if (action === 'extend') setNotice(time(result.data.endAt) + '까지 같은 상담방에서 이어갑니다.');
        else if (action === 'cancel') setNotice('요청을 취소했어요. 원래 종료 시각은 그대로입니다.');
        else setNotice(extra.targetRole + '에게 요청했어요. 수락 전까지는 연장이 확정되지 않습니다.');
        refresh();
      }
    } catch {
      if (!current.signal.aborted) {
        setOptions(null);
        setNotice('연결을 확인한 뒤 다시 조회해 주세요.');
        refresh();
      }
    } finally {
      if (operation.current === current) { operation.current = null; setBusy(false); }
    }
  }
  function open() {
    setOptions(null);
    dialog.current.showModal();
    void run('options');
  }
  return <>
    <button type="button" disabled={!online || busy} aria-haspopup="dialog" onClick={open}>{label}</button>
    <dialog className="sc-extension-dialog" ref={dialog} aria-labelledby="extension-title">
      <h2 id="extension-title">서면상담 30분 연장</h2>
      <p role="status">{busy ? '다음 시간표를 확인하고 있어요.' : notice}</p>
      {options && <>
        <strong>{time(options.startAt)} – {time(options.endAt)} · 한국시간</strong>
        {options.pending ? <>
          <p>{options.pending.toRole} 수락 대기 중입니다. {time(options.startAt)} 전에 수락하지 않으면 이 요청은 만료됩니다.</p>
          <button type="button" disabled={!online || busy} onClick={() => run('cancel', { requestId: options.pending.requestId })}>인계 요청 취소</button>
        </> : <>
          {options.self ? <button type="button" className="sc-extension-primary" disabled={!online || busy} onClick={() => run('extend')}>내가 30분 더 상담하기</button>
            : <p>다음 시간에 직접 이어서 상담할 수 없습니다.</p>}
          {options.roles?.length > 0 ? <>
            <p>다른 상담사가 {time(options.startAt)} 전에 수락하면 그 시각부터 같은 상담방에서 이어갑니다.</p>
            {options.roles.map(role => <button type="button" key={role} disabled={!online || busy}
              onClick={() => run('requestExtension', { targetRole: role })}>{role}에게 연장 인계 요청</button>)}
          </> : <p>다음 시간에 인계할 수 있는 상담사가 없습니다.</p>}
        </>}
      </>}
      <footer>
        <button type="button" disabled={!online || busy} onClick={() => run('options')}>다시 조회</button>
        <button type="button" onClick={() => dialog.current.close()}>닫기</button>
      </footer>
    </dialog>
  </>;
}
