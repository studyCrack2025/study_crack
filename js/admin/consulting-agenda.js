window.consultingAgenda = (() => {
    const byId = id => document.getElementById(id);
    const root = byId('consultingAgenda');
    if (!root) return;
    const list = byId('agendaList'), status = byId('agendaStatus'), filters = byId('agendaFilters');
    const toggle = byId('agendaToggle'), refreshButton = byId('agendaRefresh');
    const inbox = byId('agendaInbox'), handoffStatus = byId('agendaHandoffStatus');
    let handoffRequest;
    const pageSize = 4;
    const phases = {
        scheduled: '예약 확정', upcoming: '시작 임박', entry_ready: '입장 가능', in_progress: '진행 중',
        wrap_up: '마무리 중', overdue: '완료 처리 필요', completed: '상담 완료', on_hold: '서비스 보류'
    };
    const emptyText = {
        today: '오늘 배정된 상담이 없습니다.', tomorrow: '내일 배정된 상담이 없습니다.',
        all: '배정된 서면상담이 없습니다.', attention: '미처리 상담이 없습니다.', changes: '학생의 일정 변경 요청이 없습니다.'
    };
    const clock = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
    const day = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short' });
    const time = iso => clock.format(new Date(iso));
    const date = iso => day.format(new Date(iso));
    const casePattern = /^CASE_[0-9a-f-]{36}$/i;
    let active = false, owner, request, wakeup, data, refreshDue = 0;
    let filter = 'today', page = null, collapsed = false, returningId = null;
    const names = new Map();
    const sourceLabel = item => item.environment === 'PROD' ? '운영' : item.environment === 'DEV' ? '개발' : '';
    const withSource = (item, text) => [sourceLabel(item), text].filter(Boolean).join(' · ');

    function make(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        node.textContent = text;
        return node;
    }
    function setupTeam() {
        const section = byId('agendaTeam'), rows = byId('agendaTeamList'), roles = byId('agendaRoles');
        const note = byId('agendaTeamStatus'), daySelect = byId('agendaTeamDay');
        const retry = byId('agendaTeamRefresh'), more = byId('agendaTeamMore');
        let result, pending, timer, role = '', limit = 6;
        const open = () => active && section.open && !collapsed;
        function clear() {
            result = null;
            note.textContent = '';
            roles.replaceChildren();
            rows.replaceChildren();
            more.hidden = true;
            daySelect.disabled = true;
        }
        function stop() {
            clearTimeout(timer);
            pending?.abort();
            pending = null;
            retry.disabled = false;
            clear();
        }
        function resetTeam() {
            stop();
            section.open = false;
            role = '';
            daySelect.value = 'today';
            limit = 6;
        }
        function validTeam(source) {
            return source?.readOnly === true && source.timeZone === 'Asia/Seoul' && Number.isFinite(Date.parse(source.serverTime))
                && [source.today, source.tomorrow].every(value => /^\d{4}-\d\d-\d\d$/.test(value))
                && Number.isSafeInteger(source.unavailableCount) && source.unavailableCount >= 0
                && Array.isArray(source.roles) && source.roles.length <= 3 && new Set(source.roles).size === source.roles.length
                && source.roles.every(r => ['CEO', 'CTO', 'CMO'].includes(r)) && Array.isArray(source.items)
                && source.items.every(item => source.roles.includes(item?.teamRole) && Object.hasOwn(phases, item.phase)
                    && /^\d{4}-\d\d-\d\d$/.test(item.dateKey) && Date.parse(item.startAt) < Date.parse(item.endAt));
        }
        function display() {
            if (!result) return;
            const period = daySelect.value;
            const matches = result.items.filter(item => (!role || item.teamRole === role)
                && (period === 'all' || item.dateKey === result[period]));
            for (const b of roles.children) b.setAttribute('aria-pressed', String(b.value === role));
            const summary = !result.roles.length ? '조회할 수 있는 다른 상담자가 없습니다.'
                : matches.length ? matches.length + '건' : result.unavailableCount ? '확인된 일정이 없습니다.' : '해당 기간에 예약이 없습니다.';
            note.dataset.warn = String(Boolean(result.unavailableCount));
            note.textContent = summary + ' · ' + time(result.serverTime) + ' 기준 · 한국시간'
                + (result.unavailableCount ? ' · 시간 확인 필요 ' + result.unavailableCount + '건' : '');
            rows.replaceChildren(...matches.slice(0, limit).map(item => {
                const line = make('li', 'agenda-team-row', '');
                line.dataset.phase = item.phase;
                const interval = make('time', 'agenda-team-time', date(item.startAt) + '  ' + time(item.startAt) + ' – ' + time(item.endAt));
                interval.dateTime = item.startAt;
                const label = ['entry_ready', 'scheduled'].includes(item.phase) ? '예약 확정'
                    : item.phase === 'overdue' ? '종료 미확정' : phases[item.phase];
                line.append(make('strong', '', item.teamRole), interval, make('span', '', withSource(item, label)));
                return line;
            }));
            more.hidden = matches.length <= limit;
        }
        async function load() {
            if (!open() || pending || document.hidden) return;
            if (owner !== consultingDirectoryOwner()) return reset();
            clearTimeout(timer);
            const current = pending = new AbortController();
            retry.disabled = true;
            if (!result) note.textContent = '팀 일정을 불러오고 있습니다.';
            try {
                const response = await requestConsultingAdmin('admin_list_written_team_agenda', {}, current.signal);
                if (current !== pending || !open()) return;
                if (owner !== consultingDirectoryOwner()) return reset();
                if (!validTeam(response)) throw new Error('Invalid team agenda');
                if (!response.roles.includes(role)) role = '';
                if (!result || result.roles.join() !== response.roles.join()) {
                    roles.replaceChildren(...['', ...response.roles].map(r => {
                        const b = make('button', '', r || '모두');
                        b.type = 'button';
                        b.value = r;
                        b.addEventListener('click', () => { role = r; limit = 6; display(); });
                        return b;
                    }));
                }
                result = response;
                daySelect.disabled = false;
                display();
                timer = setTimeout(load, 60000);
            } catch (error) {
                if (current !== pending) return;
                clear();
                note.dataset.warn = 'true';
                note.textContent = error.code === 'FORBIDDEN' ? '운영팀에 등록된 관리자만 팀 일정을 볼 수 있습니다.'
                    : '팀 일정을 불러오지 못했습니다. 팀 일정 갱신을 눌러주세요.';
            } finally {
                if (current === pending) {
                    retry.disabled = false;
                    pending = null;
                }
            }
        }
        section.addEventListener('toggle', () => open() ? load() : stop());
        daySelect.addEventListener('change', () => { limit = 6; display(); });
        more.addEventListener('click', () => { limit += 6; display(); });
        retry.addEventListener('click', load);
        return { reset: resetTeam, load, stop };
    }

    function showWarnings() {
        const panel = byId('agendaAlerts');
        const ready = data.items.find(item => item.phase === 'entry_ready' && item.entryAllowed && !item.readOnly);
        const unanswered = data.items.filter(item => item.attentionReason === 'no_counselor_reply').length;
        const overdue = data.items.filter(item => item.phase === 'overdue').length;
        const next = ready ? withSource(ready, time(ready.startAt) + ' 상담 · 지금 입장 가능') : '';
        const warning = [unanswered && '첫 답변 확인 ' + unanswered + '건', overdue && '완료 지연 ' + overdue + '건'].filter(Boolean).join(' · ');
        const actions = [];
        function action(text, className, key) {
            const button = make('button', className, text + ' →');
            button.type = 'button';
            button.addEventListener('click', () => {
                const index = key === 'all' ? data.items.findIndex(item => item.phase === 'entry_ready' && item.entryAllowed && !item.readOnly) : 0;
                if (index < 0) return;
                filter = key;
                page = Math.floor(index / pageSize);
                collapsed = false;
                onToggle();
                const row = list.children[index % pageSize];
                (row.querySelector('a') || row.querySelector('button')).focus();
            });
            actions.push(button);
        }
        if (next) action(next, 'agenda-ready', 'all');
        if (warning) action(warning, 'agenda-warning', 'attention');
        if (panel.textContent !== actions.map(node => node.textContent).join('')) panel.replaceChildren(...actions);
    }

    function setupNotices() {
        const settings = byId('agendaNoticeSettings'), options = byId('agendaNoticeOptions');
        const button = byId('agendaNoticeToggle'), message = byId('agendaNoticeStatus');
        const seen = new Set(), live = new Set();
        let enabled = false, generation = 0;
        const supported = () => typeof window.Notification === 'function' && typeof Notification.requestPermission === 'function';
        function setEnabled(value, reason = '') {
            enabled = value;
            settings.dataset.enabled = String(enabled);
            button.setAttribute('aria-pressed', String(enabled));
            button.textContent = enabled ? '브라우저 알림 끄기' : '브라우저 알림 켜기';
            button.disabled = !supported();
            message.textContent = reason || (!supported() ? '이 기기에서는 화면 알림만 사용할 수 있습니다.'
                : enabled ? '브라우저 알림이 켜졌습니다. 학생 정보는 표시하지 않습니다.' : '현재 화면 알림만 사용합니다.');
            if (!enabled) {
                for (const item of live) item.close();
                live.clear();
            }
        }
        function resetNotices() {
            generation++;
            seen.clear();
            options.hidden = true;
            settings.setAttribute('aria-expanded', 'false');
            setEnabled(false);
        }
        settings.addEventListener('click', () => {
            options.hidden = !options.hidden;
            settings.setAttribute('aria-expanded', String(!options.hidden));
        });
        button.addEventListener('click', async () => {
            const token = ++generation;
            if (enabled) return setEnabled(false);
            if (!owner || owner !== consultingDirectoryOwner() || !active) return;
            button.disabled = true;
            let permission;
            try {
                permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
            } catch { permission = 'denied'; }
            if (token !== generation) return;
            if (owner !== consultingDirectoryOwner()) return reset();
            if (!active || permission !== 'granted') return setEnabled(false, '브라우저 알림을 허용하지 않아 화면 알림만 사용합니다.');
            setEnabled(true);
            void refresh();
        });

        // Store only short-lived, opaque event fingerprints to suppress duplicates across tabs.
        const storageKey = 'sc.agenda.notified.v1';
        async function notify(snapshot) {
            if (!enabled || !owner) return;
            if (Notification.permission !== 'granted') return setEnabled(false, '브라우저 권한이 해제되어 화면 알림만 사용합니다.');
            const token = generation;
            const candidates = snapshot.items.filter(item => item.needsAttention
                || item.phase === 'entry_ready' && item.entryAllowed && !item.readOnly);
            for (const item of snapshot.incomingHandoffs || []) {
                if (item.extension) candidates.push({ ...item, attentionReason: 'extension' });
            }
            if (!candidates.length) return;
            const events = await Promise.all(candidates.map(async item => {
                const kind = item.attentionReason || 'entry';
                const key = JSON.stringify([owner, item.sessionId, item.startAt, kind, ...(item.extension ? [item.requestId] : [])]);
                const source = sourceLabel(item);
                if (!window.crypto?.subtle) return { kind, key, source };
                const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
                return { kind, source, key: Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('') };
            }));
            function send() {
                if (!enabled || token !== generation || snapshot !== data || owner !== consultingDirectoryOwner()) return;
                const at = Date.now();
                let recent = {};
                try {
                    const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
                    recent = Object.fromEntries(Object.entries(stored).filter(([k, t]) => /^[0-9a-f]{64}$/.test(k)
                        && Number.isFinite(t) && t <= at && at - t < 86400000));
                } catch { /* In-memory suppression remains available. */ }
                const fresh = events.filter(event => !seen.has(event.key) && !recent[event.key]);
                if (!fresh.length) return;
                const text = [];
                for (const [kind, message] of [['extension', '연장 인계 요청이 도착했습니다. 현재 회차 종료 전에 확인해주세요.'], ['entry', '10분 이내에 상담이 시작됩니다.'],
                    ['no_counselor_reply', '첫 답변을 확인해주세요.'], ['not_completed', '완료 처리가 필요한 상담이 있습니다.']]) {
                    const matching = fresh.filter(event => event.kind === kind);
                    if (!matching.length) continue;
                    const sources = [...new Set(matching.map(event => event.source).filter(Boolean))].join('·');
                    text.push(sources ? '[' + sources + '] ' + message : message);
                }
                if (!text.length) return;
                const notice = new Notification('StudyCrack · 서면상담', { body: text.join(' ') });
                live.add(notice);
                notice.onclose = () => live.delete(notice);
                notice.onclick = () => {
                    window.focus();
                    if (active && owner === consultingDirectoryOwner()) root.scrollIntoView({ block: 'start' });
                    notice.close();
                };
                for (const event of fresh) {
                    seen.add(event.key);
                    if (/^[0-9a-f]{64}$/.test(event.key)) recent[event.key] = at;
                }
                try { localStorage.setItem(storageKey, JSON.stringify(recent)); } catch { /* Session-only fallback. */ }
            }
            if (navigator.locks) await navigator.locks.request(storageKey, send);
            else send();
        }
        return { enabled: () => enabled, reset: resetNotices, notify: snapshot => notify(snapshot).catch(() => {
            if (snapshot === data) setEnabled(false, '이 환경에서는 화면 알림만 사용할 수 있습니다.');
        }) };
    }

    const team = setupTeam(), notices = setupNotices();

    function valid(response) {
        const stamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value));
        return response?.timeZone === 'Asia/Seoul' && stamp(response.serverTime)
            && [response.today, response.tomorrow].every(value => /^\d{4}-\d\d-\d\d$/.test(value))
            && Number.isSafeInteger(response.unavailableCount) && response.unavailableCount >= 0
            && Array.isArray(response.items) && response.items.length === response.counts?.total
            && ['today', 'attention', 'changeRequests'].every(key => Number.isSafeInteger(response.counts[key])
                && response.counts[key] >= 0 && response.counts[key] <= response.items.length)
            && response.items.every(item => casePattern.test(item?.caseId) && /^SESSION_[0-9a-f-]{36}$/i.test(item.sessionId)
                && /^APP_[0-9a-f-]{36}$/i.test(item.applicationId) && Object.hasOwn(phases, item.phase)
                && [item.startAt, item.endAt, item.entryAt, item.writeClosesAt].every(stamp)
                && /^\d{4}-\d\d-\d\d$/.test(item.dateKey) && typeof item.entryAllowed === 'boolean'
                && (item.needsAttention === (item.phase === 'overdue' || item.attentionReason === 'no_counselor_reply'))
                && typeof item.readOnly === 'boolean' && typeof item.needsAttention === 'boolean');
    }
    function setStudents(students) {
        names.clear();
        if (!active || owner !== consultingDirectoryOwner()) return;
        for (const row of students) {
            if (row.caseId && row.studentName && !row.readOnly) names.set(row.caseId, row);
        }
        // Keep focus in the agenda when the independent directory request finishes.
        for (const node of root.querySelectorAll('[data-agenda-name]')) {
            node.textContent = studentName(data.items.find(item => item.sessionId === node.dataset.agendaName));
        }
    }
    function studentName(item) {
        const row = names.get(item.caseId);
        return row?.applicationId === item.applicationId ? row.studentName : item.studentNameMask || '이름 확인 필요';
    }
    function nameNode(item) {
        const name = make('span', 'agenda-name', studentName(item));
        name.dataset.agendaName = item.sessionId;
        return name;
    }
    function selectRows(key) {
        if (key === 'all') return data.items;
        if (key === 'attention') return data.items.filter(item => item.needsAttention);
        if (key === 'changes') return data.items.filter(item => item.changeKind === 'student');
        return data.items.filter(item => item.dateKey === data[key]);
    }
    function handoffNotice(text, warn = false) {
        handoffStatus.hidden = !text;
        handoffStatus.dataset.warn = String(warn);
        handoffStatus.textContent = text;
    }
    async function manageHandoff(button, item, action, role) {
        if (!active || handoffRequest || !data || owner !== consultingDirectoryOwner()) return;
        const info = item.handoff || item;
        const when = withSource(item, date(item.startAt) + ' ' + time(item.startAt) + ' – ' + time(item.endAt));
        const questions = {
            request: role + '에게 인계를 요청할까요? 승인 전까지는 내가 담당합니다.',
            approve: item.extension ? info.fromRole + '의 다음 30분을 맡을까요? 위 시작 시각부터 같은 상담방에서 답변합니다.' : info.fromRole + '의 요청을 승인하고 이 상담을 맡을까요? 학생의 예약 시간은 그대로 유지됩니다.',
            reject: info.fromRole + '의 인계 요청을 거절할까요?',
            cancel: info.toRole + '에게 보낸 인계 요청을 취소할까요?'
        };
        if (!window.confirm(when + '\n' + questions[action])) return;
        const current = handoffRequest = new AbortController();
        button.disabled = true;
        handoffNotice('인계 요청을 처리하고 있습니다.');
        const payload = { caseId: item.caseId, sessionId: item.sessionId, sessionRevision: info.sessionRevision, action,
            ...(action === 'request' ? { targetRole: role } : { requestId: info.requestId }) };
        try {
            const result = await requestConsultingAdmin('admin_manage_written_handoff', payload, current.signal);
            if (current !== handoffRequest || owner !== consultingDirectoryOwner()) return;
            const messages = {
                pending: role + '에게 인계를 요청했습니다. 승인 전까지는 내가 담당합니다.',
                approved: item.extension ? '연장 인계를 수락했습니다. 위 시작 시각부터 담당합니다.' : '인계를 승인했습니다. 내 일정에서 상담을 확인하세요.',
                cancelled: '인계 요청을 취소했습니다. 기존 배정은 유지됩니다.',
                rejected: '인계 요청을 거절했습니다. 기존 배정은 유지됩니다.'
            };
            if (!Object.hasOwn(messages, result.status)) throw new Error();
            if (result.status === 'approved') {
                filter = 'all';
                page = null;
                returningId = item.sessionId;
            }
            handoffNotice(when + ' · ' + messages[result.status]);
        } catch (error) {
            if (current !== handoffRequest || owner !== consultingDirectoryOwner()) return;
            const errors = {
                SLOT_UNAVAILABLE: '상담이 불가능한 시간입니다. 담당자의 가능 시간을 확인해주세요.',
                SLOT_CONFLICT: '다른 상담과 겹치거나 하루 상담 한도에 도달했습니다.',
                WRITTEN_HANDOFF_CHANGED: '예약이나 인계 요청이 변경됐습니다. 최신 일정을 확인해주세요.',
                WRITTEN_CHANGE_PENDING: '학생과 진행 중인 시간 변경을 먼저 마무리해주세요.',
                FORBIDDEN: '현재 계정에서는 이 요청을 처리할 수 없습니다.'
            };
            handoffNotice(errors[error.code] || '인계 처리 결과를 확인할 수 없습니다. 최신 일정을 확인해주세요.', true);
        } finally {
            if (current === handoffRequest) {
                handoffRequest = null;
                button.disabled = false;
                request?.abort();
                request = null;
                await refreshDashboard();
            }
        }
    }
    function handoffButton(item, action, text, role) {
        const button = make('button', action === 'approve' ? 'agenda-accept' : '', text);
        button.type = 'button';
        button.addEventListener('click', () => void manageHandoff(button, item, action, role));
        return button;
    }
    function showInbox(items) {
        byId('agendaHandoffs').hidden = !items.length;
        inbox.replaceChildren(...items.map(item => {
            const row = make('li', '', '');
            const label = make('strong', '', withSource(item, item.fromRole + (item.extension ? ' 연장 인계 요청 · ' : ' 요청 · ') + date(item.startAt) + ' '));
            const range = make('time', '', time(item.startAt) + ' – ' + time(item.endAt));
            range.dateTime = item.startAt;
            label.append(range);
            if (item.extension) label.append(make('span', 'agenda-alert', ' · ' + time(item.startAt) + ' 전까지 수락'));
            const controls = make('div', 'agenda-handoff-actions', '');
            const approve = handoffButton(item, 'approve', item.extension ? '연장 인계 수락' : '승인');
            approve.disabled = item.blocked;
            if (item.blocked) controls.append(make('span', '', '불가 시간 또는 일정 변경 진행 중'));
            controls.append(approve, handoffButton(item, 'reject', '거절'));
            row.append(label, controls);
            return row;
        }));
    }
    function outgoing(item) {
        const info = item.handoff;
        const controls = make('div', 'agenda-handoff-actions', '');
        if (info.requestId) {
            controls.classList.add('agenda-handoff');
            controls.append(make('strong', '', info.toRole + ' 승인 대기 중'), handoffButton(item, 'cancel', '인계 요청 취소'));
            return controls;
        }
        const details = make('details', 'agenda-handoff', '');
        const label = info.rejectedBy ? info.rejectedBy + ' 거절 · 다시 요청' : '인계 요청';
        details.append(make('summary', '', label), controls);
        controls.append(make('span', '', info.roles.length ? '상대가 승인하면 담당자만 바뀝니다.' : '이 시간에 요청할 수 있는 다른 담당자가 없습니다.'));
        for (const role of info.roles) controls.append(handoffButton(item, 'request', role + '에게 요청', role));
        return details;
    }
    function rowFor(item) {
        const row = make('li', 'agenda-item', '');
        row.dataset.phase = item.phase;
        const moment = make('div', 'agenda-moment', '');
        const stamp = make('time', 'agenda-range', time(item.startAt) + ' – ' + time(item.endAt));
        stamp.dateTime = item.startAt;
        moment.append(make('span', 'agenda-date', date(item.startAt)), stamp);
        const detail = make('button', 'agenda-student', '');
        detail.type = 'button';
        detail.append(nameNode(item), make('span', 'consulting-admin-sr-only', ' 서면상담 관리'));
        detail.addEventListener('click', () => {
            returningId = item.sessionId;
            consultingWorkspaceNavigate({ caseId: item.caseId, tab: 'written' });
        });
        const badges = make('div', 'agenda-tags', '');
        if (sourceLabel(item)) badges.append(make('span', 'agenda-info', sourceLabel(item)));
        let label = phases[item.phase];
        if (data.nextSessionId === item.sessionId) label = '다음 · ' + label;
        badges.append(make('span', 'agenda-phase', label));
        if (item.attentionReason === 'no_counselor_reply') badges.append(make('span', 'agenda-alert', '첫 답변 확인 필요'));
        if (item.changeKind === 'student') badges.append(make('span', 'agenda-alert', '학생 변경 요청'));
        if (item.changeKind === 'admin') badges.append(make('span', 'agenda-info', '학생 응답 대기'));
        if (item.extension) badges.append(make('span', 'agenda-info', item.extension === 'outgoing' ? '종료 후 인계' : item.extension === 'incoming' ? '이어서 담당' : '30분 연장'));
        if (item.hasUnread) badges.append(make('span', 'agenda-info', '새 메시지'));
        row.append(moment, detail, badges);
        if (item.entryAllowed && !['on_hold', 'scheduled', 'upcoming'].includes(item.phase)) {
            const text = item.readOnly ? '대화 보기' : '상담방 입장';
            const link = make('a', item.readOnly ? 'agenda-chat' : 'agenda-chat agenda-enter', text);
            link.href = '/2027-jungsi-consulting/written-session?caseId=' + encodeURIComponent(item.caseId);
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            link.append(make('span', 'consulting-admin-sr-only', ' · ' + date(item.startAt) + ' ' + time(item.startAt) + ' (새 탭)'));
            row.append(link);
        } else {
            row.append(make('span', 'agenda-later', item.phase === 'on_hold' ? '입장 보류' : time(item.entryAt) + '부터 입장'));
        }
        if (item.handoff) row.append(outgoing(item));
        return row;
    }

    function showPage() {
        const rows = selectRows(filter);
        if (page === null) {
            const current = rows.findIndex(item => item.sessionId === data.currentSessionId);
            const next = rows.findIndex(item => item.sessionId === data.nextSessionId);
            page = Math.floor(Math.max(0, current < 0 ? next : current) / pageSize);
        }
        const pages = Math.ceil(rows.length / pageSize);
        page = Math.max(0, Math.min(page, pages - 1));
        const visible = rows.slice(page * pageSize, (page + 1) * pageSize);
        list.replaceChildren(...visible.map(rowFor));
        byId('agendaEmpty').textContent = rows.length ? '' : data.unavailableCount ? '확인된 일정이 없습니다.' : emptyText[filter];
        byId('agendaPages').hidden = pages < 2;
        byId('agendaPage').textContent = pages > 1 ? (page + 1) + ' / ' + pages : '';
        byId('agendaPrev').disabled = page === 0;
        byId('agendaNext').disabled = page + 1 >= pages;
        const highlights = byId('agendaHighlights');
        highlights.replaceChildren();
        for (const [id, title] of [[data.currentSessionId, '현재'], [data.nextSessionId, '다음']]) {
            const index = data.items.findIndex(item => item.sessionId === id);
            if (index < 0 || visible.includes(data.items[index])) continue;
            const item = data.items[index];
            const shortcut = make('button', 'agenda-jump', '');
            shortcut.type = 'button';
            shortcut.append(make('strong', '', title + ' 상담'), withSource(item, date(item.startAt) + ' ' + time(item.startAt)), nameNode(item), '→');
            shortcut.addEventListener('click', () => {
                filter = 'all';
                page = Math.floor(index / pageSize);
                render();
                list.children[index % pageSize].querySelector('button').focus();
            });
            highlights.append(shortcut);
        }
    }

    function render() {
        const counts = data.counts;
        const warning = data.unavailableCount ? '시간 확인이 필요한 예약 ' + data.unavailableCount + '건이 목록에서 제외됐습니다.' : '';
        const summary = collapsed ? '오늘 ' + counts.today + '건 · 미처리 ' + counts.attention + '건 · 변경 요청 ' + counts.changeRequests + '건' : '';
        const incoming = data.incomingHandoffs || [];
        showInbox(incoming);
        const urgent = incoming.find(item => item.extension);
        status.textContent = [summary, warning, data.handoffUnavailable && '인계 요청을 불러오지 못했습니다. 일정을 새로고침해주세요.',
            urgent ? '연장 인계 요청 · ' + time(urgent.startAt) + ' 전까지 수락' : collapsed && incoming.length && '받은 인계 요청 ' + incoming.length + '건'].filter(Boolean).join(' · ');
        status.dataset.warn = String(Boolean(urgent || warning || collapsed && counts.attention));
        byId('agendaTime').textContent = date(data.serverTime) + ' ' + time(data.serverTime) + ' 기준 · 한국시간';
        filters.hidden = !data.items.length;
        for (const button of filters.querySelectorAll('button')) {
            const key = button.dataset.agendaFilter;
            const count = selectRows(key).length;
            button.setAttribute('aria-pressed', String(key === filter));
            button.querySelector('span').textContent = count;
            button.classList.toggle('agenda-pending', Boolean(count && (key === 'attention' || key === 'changes')));
        }
        showWarnings();
        showPage();
    }

    function clearRows() {
        data = null;
        showInbox([]);
        list.replaceChildren();
        filters.hidden = byId('agendaPages').hidden = true;
        byId('agendaTime').textContent = byId('agendaEmpty').textContent = byId('agendaPage').textContent = '';
        for (const count of filters.querySelectorAll('span')) count.textContent = '';
        byId('agendaAlerts').replaceChildren();
        byId('agendaHighlights').replaceChildren();
    }
    function onToggle() {
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.textContent = collapsed ? '펼치기' : '접기';
        byId('agendaBody').hidden = collapsed;
        if (collapsed) team.stop();
        else void team.load();
        if (data) render();
    }
    function scheduleTransition() {
        const now = Date.parse(data.serverTime);
        let next = Date.parse(data.tomorrow + 'T00:00:00+09:00');
        for (const item of data.incomingHandoffs || []) {
            const start = Date.parse(item.startAt);
            if (start > now && start < next) next = start;
        }
        for (const item of data.items) {
            if (['completed', 'on_hold', 'overdue'].includes(item.phase)) continue;
            const start = Date.parse(item.startAt);
            for (const at of [start - 30 * 60000, Date.parse(item.entryAt), start, start + 5 * 60000,
                Date.parse(item.endAt), Date.parse(item.writeClosesAt) + 1]) {
                if (at > now && at < next) next = at;
            }
        }
        const delay = Math.min(data.incomingHandoffs?.length ? 15000 : 30000, Math.max(1000, next - now + 250));
        refreshDue = Date.now() + Math.min(30000, delay);
        wakeup = setTimeout(() => { if (!document.hidden || notices.enabled()) void refresh(); }, delay);
    }
    async function refresh() {
        if ((!active && !notices.enabled()) || request) return;
        if (owner !== consultingDirectoryOwner()) return reset();
        clearTimeout(wakeup);
        const current = request = new AbortController();
        root.setAttribute('aria-busy', 'true');
        refreshButton.disabled = true;
        if (!data) {
            status.textContent = '상담 일정을 불러오고 있습니다.';
            status.dataset.warn = 'false';
        }
        try {
            const result = await requestConsultingAdmin('counselor_list_written_agenda', {}, current.signal);
            if (current !== request) return;
            if (owner !== consultingDirectoryOwner()) return reset();
            if (!valid(result)) throw new Error('Invalid agenda');
            if (data && data.today !== result.today) page = null;
            const unchanged = data && data.today === result.today && data.unavailableCount === result.unavailableCount
                && data.handoffUnavailable === result.handoffUnavailable
                && JSON.stringify(data.incomingHandoffs) === JSON.stringify(result.incomingHandoffs)
                && JSON.stringify(data.items) === JSON.stringify(result.items);
            data = result;
            scheduleTransition();
            notices.notify(data);
            if (!active) return;
            if (unchanged) {
                byId('agendaTime').textContent = date(data.serverTime) + ' ' + time(data.serverTime) + ' 기준 · 한국시간';
                return;
            }
            const focus = document.activeElement;
            const focusedId = focus?.closest('#agendaList li')?.querySelector('[data-agenda-name]')?.dataset.agendaName;
            if (returningId && filter === 'all') {
                const index = data.items.findIndex(item => item.sessionId === returningId);
                if (index >= 0) page = Math.floor(index / pageSize);
            }
            render();
            if (focusedId) {
                const student = [...list.querySelectorAll('[data-agenda-name]')].find(node => node.dataset.agendaName === focusedId);
                const target = focus.tagName === 'A' && student?.closest('li')?.querySelector('a');
                (target || student?.closest('button'))?.focus({ preventScroll: true });
            }
            if (returningId) {
                [...list.querySelectorAll('[data-agenda-name]')].find(node => node.dataset.agendaName === returningId)?.closest('button').focus();
                returningId = null;
            }
        } catch (error) {
            if (current !== request) return;
            clearRows();
            refreshDue = Date.now() + 30000;
            if (error.code === 'FORBIDDEN') notices.reset();
            else wakeup = setTimeout(() => { if (!document.hidden || notices.enabled()) void refresh(); }, 60000);
            status.dataset.warn = 'true';
            status.textContent = error.code === 'FORBIDDEN' ? '이 계정에는 상담 일정 조회 권한이 없습니다.'
                : '일정을 불러오지 못했습니다. 일정 새로고침으로 다시 확인해주세요.';
        } finally {
            if (current === request) {
                request = null;
                refreshButton.disabled = false;
                root.setAttribute('aria-busy', 'false');
            }
        }
    }
    function leave() {
        active = false;
        handoffRequest?.abort();
        handoffRequest = null;
        handoffNotice('');
        team.reset();
        if (!notices.enabled()) clearTimeout(wakeup);
        else if (request) {
            clearTimeout(wakeup);
            wakeup = setTimeout(refresh, 1000);
        }
        request?.abort();
        request = null;
        root.hidden = true;
        names.clear();
        clearRows();
        status.textContent = '';
    }
    function reset() {
        notices.reset();
        leave();
        owner = returningId = page = null;
        filter = 'today';
        collapsed = false;
        onToggle();
    }
    function enter() {
        if (owner !== consultingDirectoryOwner()) reset();
        if (active) return;
        active = true;
        owner = consultingDirectoryOwner();
        data = null;
        root.hidden = false;
        void refresh();
    }
    function refreshDashboard() {
        void team.load();
        return refresh();
    }
    refreshButton.addEventListener('click', refreshDashboard);
    toggle.addEventListener('click', () => { collapsed = !collapsed; onToggle(); });
    filters.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (data && button) {
            filter = button.dataset.agendaFilter;
            page = null;
            render();
        }
    });
    byId('agendaPrev').addEventListener('click', () => { if (data) { page--; showPage(); } });
    byId('agendaNext').addEventListener('click', () => { if (data) { page++; showPage(); } });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) return;
        if (active) void team.load();
        if ((active || notices.enabled()) && Date.now() >= refreshDue) void refresh();
    });
    window.addEventListener('storage', event => {
        if (event.key === null || ['userId', 'userRole'].includes(event.key)) reset();
    });
    return { enter, leave, reset, refresh: refreshDashboard, setStudents };
})();
