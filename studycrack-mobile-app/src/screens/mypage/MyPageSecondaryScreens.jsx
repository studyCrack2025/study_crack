import { DisclosureRegion } from '../../components/DisclosureRegion.jsx';
import { AnimatedDetails } from '../../components/AnimatedDetails.jsx';
import { ResourceFeedback } from '../../components/ResourceFeedback.jsx';
import { Modal } from '../../components/Modal.jsx';
import { SecondaryIntro, SecondaryScreenShell, SecondaryState } from '../../components/SecondaryScreen.jsx';

const NOTIFICATION_ROWS = [
  ['planner', '플래너 알림', '오늘 계획을 잊지 않도록 알려드려요'],
  ['report', '리포트 알림', '새 주간·PRO 리포트가 준비되면 알려드려요']
];
const NOTI_PAGE_SIZE = 7;
const FAQS = [
  ['faq1', '분석 결과는 어떻게 계산되나요?', '저장한 시험 성적과 목표 대학의 반영 기준으로 환산 결과를 계산합니다. 분석 결과는 참고 자료이며 합격을 보장하지 않습니다.'],
  ['faq2', '목표 대학을 중간에 변경할 수 있나요?', '네, 가능합니다. 목표 대학을 수정하면 즉시 새로운 분석 결과가 반영됩니다.'],
  ['faq3', '환불 규정이 궁금합니다.', '분석 착수 전 요청은 전액 환불됩니다. 착수 여부는 자료 검토·전략 설계·분석 작업이 실제 시작되었는지로 확인하며, 결제 완료 자체를 착수로 보지 않습니다. 착수 후 또는 자료 전달 후에는 환불 규정의 제한과 예외 사항을 적용합니다. 회사 귀책 사유 및 관계 법령에 따른 환불 권리는 유지됩니다. 약관의 환불규정 전문을 확인하거나 1:1 문의를 남겨주세요.'],
  ['faq4', '어떤 정보를 확인할 수 있나요?', '대학별 환산 결과와 저장한 학습 계획, 공부 기록, 이용 중인 플랜에서 제공하는 리포트를 한곳에서 확인할 수 있습니다.'],
  ['faq5', '지금부터 기록해도 되나요?', '네. 오늘 계획과 공부 시간을 기록하면 이후 학습 점검에서 실제 기록을 확인할 수 있습니다.'],
  ['faq6', '성적이 아직 완성되지 않았어요.', '입력할 수 있는 시험부터 저장하고 목표 대학을 선택해 현재 계산 가능한 결과를 확인해보세요.'],
  ['faq7', '혼자 이용할 수도 있나요?', '네. 플래너와 분석 기능은 직접 이용할 수 있고, 코칭과 리포트는 이용 중인 플랜의 제공 범위에서 확인할 수 있습니다.'],
  ['faq8', '어떤 플랜을 선택해야 할지 모르겠어요.', '플랜 선택 화면에서 가격과 제공 기능을 비교한 뒤 필요한 기능이 포함된 플랜을 선택해주세요.']
];

function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

function qnaStatusLabel(status = '') {
  if (String(status).toLowerCase() === 'done') return '답변 완료';
  if (String(status).toLowerCase() === 'read') return '확인 중';
  return '답변 대기';
}

function QnaComposerModal({ open, qnaDraftContent = '', qnaDraftTitle = '', qnaSubmitting = false }) {
  return (
    <Modal open={open} dismissAction="closeQnaComposer" panelClass="qna-modal" ariaLabel="1:1 문의 작성">
      <div className="qna-modal-head"><h4>1:1 문의 작성</h4><button type="button" className="qna-modal-close" data-action="closeQnaComposer" aria-label="닫기">✕</button></div>
      <div className="qna-modal-body"><label htmlFor="qna-title">문의 제목</label><input id="qna-title" className="planner-input" data-field="qnaDraftTitle" defaultValue={qnaDraftTitle} maxLength="80" placeholder="예: 결제 후 이용 권한이 궁금해요" /><label htmlFor="qna-content">문의 내용</label><textarea id="qna-content" className="planner-input qna-textarea" data-field="qnaDraftContent" defaultValue={qnaDraftContent} maxLength="1000" placeholder="현재 상황과 궁금한 점을 구체적으로 적어주세요." /><div className="qna-modal-actions"><button type="button" className="btn btn-secondary" data-action="closeQnaComposer">취소</button><button type="button" className="btn btn-primary" data-action="submitMobileQna" disabled={qnaSubmitting}>{qnaSubmitting ? '접수 중' : '문의 접수'}</button></div></div>
    </Modal>
  );
}

function QnaHistory({ qnaHistory = [], qnaStatus = 'idle', qnaError = '' }) {
  const feedback = <ResourceFeedback status={qnaStatus} error={qnaError} hasData={qnaHistory.length > 0} loadingTitle="문의 내역을 불러오는 중이에요" errorTitle="문의 내역을 불러오지 못했어요" retryAction="retryQnaHistory" />;
  if (!qnaHistory.length && !['ready', 'empty'].includes(qnaStatus)) return feedback;
  if (!qnaHistory.length) return <SecondaryState title="아직 남긴 문의가 없어요" description="궁금한 점이 생기면 1:1 문의를 남겨주세요." />;
  return <>{feedback}{qnaHistory.map((item, index) => {
    const done = String(item.status || '').toLowerCase() === 'done';
    const created = formatDate(item.createdAt);
    return <AnimatedDetails className="qna-list-row" key={item.qnaId || item.id || `${created}-${index}`}><summary className="qna-thread-summary"><b>{item.title || '제목 없는 문의'}</b><span className="qna-row-side"><em className={done ? 'done' : ''}>{qnaStatusLabel(item.status)}</em>{created ? <span>{created}</span> : null}</span></summary><div className="qna-thread-body"><p>{item.content || '문의 내용 없음'}</p>{done && item.answer ? <small>답변: {item.answer}</small> : null}</div></AnimatedDetails>;
  })}</>;
}

export function NotificationSettingsScreen({ notifications = {} }) {
  return (
    <SecondaryScreenShell screen="notificationSettings" title="알림 설정">
      <div className="sc-secondary-page notification-settings-page"><SecondaryIntro eyebrow="NOTIFICATIONS" title="알림 설정" description="실제로 발송되는 학습 알림만 선택할 수 있어요." /><section className="sc-secondary-section"><div className="sc-secondary-section-head"><div><h3>선택 알림</h3></div></div><div className="sc-secondary-list notify-card">{NOTIFICATION_ROWS.map(([key, title, description]) => <button type="button" className="sc-secondary-row notify-row" data-action="toggleNotification" data-notify-key={key} role="switch" aria-label={title} aria-checked={Boolean(notifications[key])} key={key}><span className="sc-secondary-row-main"><b>{title}</b><span className="notification-row-description">{description}</span></span><span className={`notify-switch ${notifications[key] ? 'on' : ''}`} aria-hidden="true"><i /></span></button>)}</div><p className="notification-required-note">결제·계정 보안처럼 서비스 이용에 꼭 필요한 안내는 이 설정과 별도로 발송될 수 있습니다.</p></section></div>
    </SecondaryScreenShell>
  );
}

function NotificationDetail({ item }) {
  if (!item) return null;
  const date = formatDate(item.createdAt);
  return (
    <Modal dismissAction="closeNotiDetail" ariaLabel="알림 상세" overlayClass="noti-detail-overlay" panelClass="noti-detail-modal">
      <div className="sc-modal-head noti-detail-head"><div><span>알림 상세</span><h4>{item.title || '알림'}</h4>{date ? <p>{date}</p> : null}</div><button type="button" className="sc-overlay-close qna-modal-close" data-action="closeNotiDetail" aria-label="닫기">✕</button></div>
      <div className="sc-modal-body noti-detail-body">
        {item.body || item.message || '내용이 없습니다.'}
        {item.type === 'consulting_report' && <a className="noti-detail-link" href="/2027-jungsi-consulting/report">공개 보고서 보기</a>}
        {item.type === 'consulting_final_call' && <a className="noti-detail-link" href="/2027-jungsi-consulting/final-call">파이널 콜 일정 확인</a>}
      </div>
    </Modal>
  );
}

export function NotificationListScreen({ notiDetailId = '', notiList = [], notiPage = 0, notiStatus = 'idle', notiError = '' }) {
  const list = Array.isArray(notiList) ? notiList : [];
  const totalPages = Math.max(1, Math.ceil(list.length / NOTI_PAGE_SIZE));
  const page = Math.min(Math.max(0, notiPage), totalPages - 1);
  const start = page * NOTI_PAGE_SIZE;
  const pageItems = list.slice(start, start + NOTI_PAGE_SIZE);
  const selected = notiDetailId ? list.find((item, index) => String(item.notiId || item.id || item.notificationId || index) === String(notiDetailId)) : null;
  const unreadCount = list.filter((item) => item?.isRead !== true).length;
  let content = null;
  if (!list.length) {
    if (['ready', 'empty'].includes(notiStatus)) content = <SecondaryState title="받은 알림이 없습니다." />;
  } else {
    content = <><div className="sc-secondary-list noti-list-card">{pageItems.map((item, index) => { const id = String(item.notiId || item.id || item.notificationId || `${start + index}`); const date = formatDate(item.createdAt); return <button type="button" className={`sc-secondary-row noti-list-row ${item.isRead ? '' : 'is-unread'}`} data-action="openNotiDetail" data-noti-id={id} key={id}><span className="noti-list-dot" aria-hidden="true" /><span className="sc-secondary-row-main noti-list-main"><b>{item.title || '알림'}</b><p className="noti-list-body">{item.body || item.message || '내용이 없습니다.'}</p>{date ? <span className="noti-list-date">{date}</span> : null}</span><span className="sc-secondary-row-meta noti-list-chev" aria-hidden="true">보기</span></button>; })}</div>{totalPages > 1 ? <div className="noti-pager" role="group" aria-label="알림 페이지"><button type="button" className="noti-pager-btn" data-action="notiPrevPage" disabled={page === 0}>이전</button><span className="noti-pager-count">{page + 1} / {totalPages}</span><button type="button" className="noti-pager-btn" data-action="notiNextPage" disabled={page >= totalPages - 1}>다음</button></div> : null}</>;
  }
  const overlays = <NotificationDetail item={selected} />;
  return (
    <SecondaryScreenShell screen="notificationList" title="알림" overlays={selected ? overlays : null}>
      <div className="sc-secondary-page notification-list-page"><SecondaryIntro eyebrow="INBOX" title="알림" aside={<div className="notification-intro-tools">{unreadCount ? <span>안 읽음 {unreadCount}</span> : null}<button type="button" className="notification-settings-link" data-action="goto" data-target="notificationSettings">설정</button></div>} /><ResourceFeedback status={notiStatus} error={notiError} hasData={list.length > 0} loadingTitle="알림을 불러오는 중..." errorTitle="알림을 불러오지 못했습니다." retryAction="retryNotifications" />{content}</div>
    </SecondaryScreenShell>
  );
}

export function CustomerSupportScreen(ctx) {
  const { openFaq = '', qnaComposerOpen = false, qnaDraftContent = '', qnaDraftTitle = '', qnaHistory = [], qnaStatus = 'idle', qnaError = '', qnaSubmitting = false } = ctx;
  const overlays = <QnaComposerModal open={qnaComposerOpen} qnaDraftContent={qnaDraftContent} qnaDraftTitle={qnaDraftTitle} qnaSubmitting={qnaSubmitting} />;
  return (
    <SecondaryScreenShell screen="customerSupport" title="고객센터" overlays={qnaComposerOpen ? overlays : null}>
      <div className="sc-secondary-page support-page">
        <SecondaryIntro eyebrow="HELP CENTER" title="무엇을 도와드릴까요?" description="문의 내역을 확인하거나 새로운 질문을 바로 남겨보세요." aside={<span className="sc-badge">온라인 문의 접수</span>} />
        <section className="sc-secondary-section"><div className="sc-secondary-section-head"><div><h3>안전한 상담 이용</h3><p>부적절한 상담·콘텐츠는 운영 담당자에게 신고할 수 있어요. 신고만으로 상대가 자동 차단되지는 않습니다.</p></div></div><button type="button" className="btn btn-secondary" data-action="openQnaComposer" data-qna-title="[안전 신고] " data-qna-content="신고 대상(상담 또는 콘텐츠):\n발생 시각 및 화면:\n신고 사유:\n원하는 조치(담당 변경·연락 중단 등):\n">상담·콘텐츠 신고하기</button><p>비밀번호나 다른 사람의 연락처는 적지 마세요. 접수 후 내 문의 내역에서 확인 상태와 답변을 볼 수 있어요. 긴급한 위험이 있으면 112 또는 119에 연락해주세요.</p></section>
        <section className="sc-secondary-section"><div className="sc-secondary-section-head"><div><h3>학습 코칭 담당 관리</h3><p>담당 튜터를 차단하면 배정이 해제되고 새 담당 배정을 요청합니다. 기존에 받은 자료나 별도 정시 컨설팅에는 적용되지 않아요.</p></div></div><button type="button" className="btn btn-secondary" data-action="blockAssignedTutor">담당 튜터 차단하기</button><p>별도 컨설팅의 담당 변경·연락 중단은 위 신고 또는 고객센터로 요청해주세요.</p></section>
        <section className="sc-secondary-section support-direct-card"><div className="sc-secondary-section-head"><div><h3>1:1 문의</h3><p>현재 상황을 구체적으로 적으면 더 빠르게 확인할 수 있어요.</p></div></div><div className="support-action-grid"><button type="button" className="support-action-card primary" data-action="openQnaComposer"><b>일반 문의</b><span>결제·계정·서비스 이용 질문</span></button><button type="button" className="support-action-card" data-action="openQnaComposer" data-qna-title="[데이터 오류 신고] " data-qna-content="오류가 발생한 화면:\n기준 시험:\n선택한 대학·학과:\n확인한 문제:\n"><b>데이터 오류 신고</b><span>성적·대학·환산 결과 문제</span></button></div><button type="button" className="support-kakao-link" data-action="openKakaoSupport">카카오톡으로 문의하기</button></section>
        <section className="sc-secondary-section support-qna-card"><div className="sc-secondary-section-head support-section-head"><div><h3>내 문의 내역</h3></div>{qnaHistory.length ? <span className="sc-badge">{qnaHistory.length}건</span> : null}</div><div className="sc-secondary-list qna-list compact"><QnaHistory qnaHistory={qnaHistory} qnaStatus={qnaStatus} qnaError={qnaError} /></div></section>
        <section className="sc-secondary-section faq-card"><div className="sc-secondary-section-head"><div><h3>자주 묻는 질문</h3></div></div><div className="sc-secondary-list">{FAQS.map(([id, question, answer]) => <button type="button" className={`sc-secondary-row faq-row ${openFaq === id ? 'active open' : ''}`} data-action="toggleFaq" data-faq-id={id} aria-expanded={openFaq === id ? 'true' : 'false'} key={id}><div className="sc-secondary-row-main"><b>{question}</b><DisclosureRegion open={openFaq === id}><p className="faq-answer">{answer}</p></DisclosureRegion></div><span aria-hidden="true">›</span></button>)}</div></section>
      </div>
    </SecondaryScreenShell>
  );
}
