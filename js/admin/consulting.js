const CONSULTING_API_URL = CONFIG.api.consulting;

async function requestConsultingAdmin(type, data = {}, signal) {
    const response = await apiFetch(CONSULTING_API_URL, { method: 'POST', body: JSON.stringify({ type, data }), ...(signal ? { signal } : {}) });
    const payload = await response.json();
    if (!payload || payload.success !== true || !payload.data) throw new Error('서버 응답을 확인할 수 없습니다.');
    return payload.data;
}

function consultingRequestKey(prefix) {
    if (typeof window.crypto?.randomUUID !== 'function') throw new Error('안전한 요청 식별자를 만들 수 없습니다.');
    return `${prefix}:${window.crypto.randomUUID()}`;
}

function setConsultingStatus(message, state = '') {
    const target = document.getElementById('consultingStatus');
    if (!target) return;
    target.textContent = message;
    target.dataset.state = state;
}

function formatConsultingDate(value) {
    if (!value) return '-';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '-' : new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function formatConsultingMoney(value) {
    return value != null && value !== '' && Number.isSafeInteger(Number(value)) ? `${Number(value).toLocaleString('ko-KR')}원` : '-';
}

function consultingOptionLabel(value, labels) {
    return Object.hasOwn(labels, value) ? labels[value] : value;
}

function createConsultingFacts(entries, decorate) {
    const list = document.createElement('dl');
    list.className = 'consulting-facts';
    for (const [label, value, field] of entries) {
        const row = document.createElement('div');
        const term = document.createElement('dt');
        const description = document.createElement('dd');
        term.textContent = label;
        description.textContent = value == null || value === '' ? '—' : String(value);
        decorate?.(description, field, label);
        row.append(term, description);
        list.appendChild(row);
    }
    return list;
}

function appendConsultingRecord(container, title, content) {
    const section = document.createElement('section');
    section.className = 'consulting-material-block';
    const heading = document.createElement('h3');
    heading.textContent = title;
    section.append(heading, content);
    container.appendChild(section);
}

function createConsultingReviewNoticeHistory(data, onResend) {
    const { reviewNotices: notices, holdNoticeResend: resend } = data;
    const list = document.createElement('ol');
    list.className = 'consulting-notice-history';
    const statuses = { pending: '발송 대기', processing: '발송 중', sent: '발송 접수', failed: '발송 실패', dead_letter: '발송 실패', skipped: '발송 생략', superseded: '발송 생략' };
    const errors = {
        NOTIFICATION_CONFIGURATION_ERROR: '발송 설정이 올바르지 않습니다. 알림톡은 템플릿과 채널 설정을 확인해 주세요.',
        NOTIFICATION_DELIVERY_UNCERTAIN: '발송 서비스에서 기존 발송 결과를 확인해 주세요. 재발송하면 중복 수신될 수 있습니다.',
        NOTIFICATION_RECIPIENT_UNAVAILABLE: '신청에 등록된 전화번호를 확인해 주세요.',
        NOTIFICATION_STAGE_MISMATCH: '신청과 발송 환경이 일치하는지 확인해 주세요.',
        EXTERNAL_NOTIFICATION_STAGE_UNBOUND: '신청과 발송 환경이 일치하는지 확인해 주세요.'
    };
    for (const notice of notices) {
        const row = document.createElement('li');
        const heading = document.createElement('div');
        const label = document.createElement('strong');
        const state = document.createElement('span');
        const time = document.createElement('time');
        const uncertain = notice.errorCode === 'NOTIFICATION_DELIVERY_UNCERTAIN';
        const failure = ['failed', 'dead_letter'].includes(notice.status);
        const retrying = notice.status === 'pending' && Boolean(notice.errorCode);
        const resendLabel = notice.resend === true ? (notice.noticeVariant === 'reminder' ? ' 재발송 · 재안내 문구' : ' 재발송 · 기존 문구') : '';
        label.textContent = (notice.decision === 'hold' ? '보류' : '거절') + (notice.channel === 'kakao' ? ' 알림톡' : ' 문자') + resendLabel;
        state.className = 'consulting-notice-status';
        state.dataset.state = uncertain || failure ? 'attention' : notice.status === 'sent' ? 'sent' : '';
        state.textContent = uncertain ? '결과 확인 필요' : retrying ? '재시도 대기' : Object.hasOwn(statuses, notice.status) ? statuses[notice.status] : '상태 확인 필요';
        const occurredAt = notice.acceptedAt || notice.createdAt;
        if (occurredAt && Number.isFinite(Date.parse(occurredAt))) time.dateTime = occurredAt;
        time.textContent = formatConsultingDate(occurredAt);
        heading.append(label, state);
        row.append(heading, time);
        if (failure || uncertain || retrying) {
            const reason = document.createElement('p');
            reason.textContent = Object.hasOwn(errors, notice.errorCode) ? errors[notice.errorCode]
                : /^NOTIFICATION_PROVIDER_REJECTED(?:_\d{4})?$/.test(notice.errorCode || '')
                    ? '발송 서비스에서 요청을 거절했습니다. 발송 내역을 확인해 주세요.'
                    : '발송 상태를 확인해 주세요.';
            row.appendChild(reason);
        }
        list.appendChild(row);
    }
    const content = document.createElement('div');
    content.appendChild(list);
    if (resend?.available !== true) {
        if (data.application?.applicationState !== 'PAYMENT_REVIEW' || !notices.some(notice => notice.decision === 'hold')) return list;
        const hint = document.createElement('p');
        hint.className = 'consulting-caption';
        hint.textContent = resend === undefined ? '재발송 기능을 사용할 수 없습니다. 최신 서버 적용 상태를 확인해 주세요.'
            : resend?.blockedReason === 'processing' ? '기존 알림톡이 처리 중입니다. 완료 후 새로고침하면 재발송할 수 있습니다.'
                : '이 신청의 현재 상태에서는 보류 알림톡을 재발송할 수 없습니다.';
        content.appendChild(hint);
        return content;
    }
    const actions = document.createElement('div');
    actions.className = 'consulting-notice-resend';
    const label = document.createElement('label');
    label.textContent = '보류 알림톡 문구';
    const select = document.createElement('select');
    for (const [value, text] of [['standard', '기존 보류 안내'], ['reminder', '보류 재안내 문구']]) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = text;
        select.appendChild(option);
    }
    select.value = 'standard';
    label.appendChild(select);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'consulting-btn consulting-btn-secondary';
    button.textContent = '보류 알림톡 재발송';
    button.addEventListener('click', () => onResend(select.value));
    actions.append(label, button);
    content.appendChild(actions);
    return content;
}

function formatConsultingHoldResendConfirmation(preview) {
    const duplicate = preview.mayHaveBeenDelivered ? '\n이전 안내가 이미 전달됐을 수 있어 중복으로 받을 수 있습니다.\n' : '';
    const label = preview.noticeVariant === 'reminder' ? '보류 재안내 문구' : '기존 보류 안내';
    return `보류 알림톡을 재발송할까요?\n\n문구 · ${label}\n알림톡 수신처 · ${preview.recipient}${duplicate}\n\n${preview.message}`;
}

function consultingHoldResendError(error) {
    if (error?.code === 'NOTICE_RECIPIENT_UNAVAILABLE') return '신청에 등록된 전화번호를 확인한 뒤 재발송해 주세요.';
    if (error?.status === 409) return '현재 재발송할 수 없습니다. 학생 상세를 새로고침하고 신청 안내 이력을 확인해 주세요.';
    return '재발송 안내를 확인하지 못했습니다. 잠시 후 다시 확인해 주세요.';
}
