const reportChoiceLegacySources = new WeakSet();

function reportChoiceUpdateMessage(source) {
    const stage = source?.stage === 'PROD' ? '운영 접수' : source?.stage === 'DEV' ? '개발 접수' : '이 접수';
    return stage + '의 보고서 기능 업데이트가 필요합니다. 적용 후 새로고침하고 조합을 확인해 주세요.';
}

function reportChoiceError(error, source) {
    const { code, status } = error || {};
    if (code === 'INVALID_REPORT_SOURCE_INPUT' && status === 400) return reportChoiceUpdateMessage(source);
    if (status === 403 || code === 'FORBIDDEN') return '이 접수의 후보 조회 권한을 확인해 주세요.';
    if (status === 401 || code === 'AUTH_EXPIRED') return '로그인을 확인한 뒤 다시 검색해 주세요.';
    if (code === 'AUTH_RETRY_REQUIRED') return '연결이 복구되었습니다. 다시 검색해 주세요.';
    if (code === 'REPORT_SOURCE_READ_ONLY') return '현재 단계에서는 상담 조합을 변경할 수 없습니다.';
    if (code === 'REPORT_ADMISSION_STATUS_UNAVAILABLE' || code === 'REPORT_DATA_RELEASE_NOT_READY'
        || code === 'REPORT_NUMERICAL_BACKEND_UPDATE_REQUIRED') return '입시자료 연결 상태를 확인한 후 다시 검색해 주세요.';
    if (status === 409 || code === 'REPORT_SOURCE_CONFLICT' || code === 'REPORT_SOURCE_STALE') {
        return '접수 자료가 변경되었습니다. 입력한 내용을 따로 보관한 뒤 새로고침해 주세요.';
    }
    if (code === 'INVALID_CHOICE_PAGE') return '검색 결과 형식을 확인할 수 없습니다. 보고서 기능의 적용 상태를 확인해 주세요.';
    if (status === 429 || code === 'TIMEOUT' || status >= 500) return '검색 서버의 응답이 지연되고 있습니다. 잠시 후 다시 검색해 주세요.';
    return '검색 요청에 실패했습니다. 연결을 확인한 뒤 다시 검색해 주세요.';
}

async function loadReportChoicePage(source, filters, signal, current) {
    const type = 'admin_list_report_portfolio_candidates';
    if (!reportChoiceLegacySources.has(source)) {
        try {
            const page = await requestConsultingAdmin(type, {
                caseId:source.caseId, expectedCaseRevision:source.caseRevision, mode:'strategy', ...filters
            }, signal);
            return { page, fromPortfolio:false };
        } catch (error) {
            if (!current() || filters.offset !== 0 || error.status !== 400 || error.code !== 'INVALID_REPORT_SOURCE_INPUT') throw error;
            reportChoiceLegacySources.add(source);
        }
    }
    const facts = source.reportFacts;
    if (facts?.status !== 'current' || facts.canEditPortfolio !== true || !facts.sourceDigest
        || !Number.isSafeInteger(facts.revision) || facts.revision <= 0 || !Number.isSafeInteger(facts.sourceRevision) || facts.sourceRevision <= 0) {
        throw Object.assign(new Error(), { status:400, code:'INVALID_REPORT_SOURCE_INPUT' });
    }
    const page = await requestConsultingAdmin(type, { ...reportPortfolioBasis(source, facts), plan:'A', ...filters }, signal);
    return { page, fromPortfolio:true };
}

function createReportChoiceSearch(row, group, apply) {
    const make = reportSourceElement;
    const name = strategyGroupNames[group];
    const root = make('div', undefined, 'consulting-choice-search consulting-report-source-wide');
    const bar = make('div', undefined, 'consulting-choice-bar');
    const input = reportSourceInput('', 80);
    input.type = 'search';
    input.autocomplete = 'off';
    input.placeholder = '대학·학과 검색';
    input.setAttribute('aria-label', name + ' 대학·학과 검색');
    const message = make('p', '', 'consulting-choice-feedback');
    message.setAttribute('role', 'status');
    const results = make('div', undefined, 'consulting-choice-results');
    results.setAttribute('role', 'region');
    results.setAttribute('aria-label', name + ' 후보 검색 결과');
    results.hidden = true;
    const list = make('div', undefined, 'consulting-choice-list');
    const action = (title, listener, css = 'consulting-btn consulting-btn-secondary') => {
        const button = make('button', title, css);
        button.type = 'button';
        button.addEventListener('click', listener);
        return button;
    };
    const find = action('검색', () => search(), 'consulting-btn consulting-btn-primary');
    const close = action('닫기', () => { reset(); input.focus(); });
    close.setAttribute('aria-label', '검색 결과 닫기');
    const more = action('검색 결과 더 보기', () => search(true));
    bar.append(input, find);
    const info = make('div', undefined, 'consulting-choice-info');
    info.append(message, close);
    results.append(info, list);
    root.append(bar, message, results);
    row.append(root);

    let timer, controller, composing = false, next = null, owner, revision;
    const schools = new Set();
    const ids = new Set();
    const editable = () => row.isConnected && !input.matches(':disabled') && !consultingReportSourceBusy
        && consultingReportSource?.canEdit && strategyField('reportType').value !== 'vocational';
    function reset() {
        clearTimeout(timer);
        controller?.abort();
        controller = null;
        owner = null;
        next = null;
        ids.clear();
        schools.clear();
        list.replaceChildren();
        results.hidden = true;
        root.insertBefore(message, results);
        root.removeAttribute('aria-busy');
        message.textContent = '';
    }
    row.closeChoiceSearch = reset;

    function choose(choice, fromPortfolio) {
        if (!editable() || owner !== consultingReportSource || owner.caseRevision !== revision) {
            reset();
            message.textContent = '상담 내용이 변경됐습니다. 다시 검색하세요.';
            return;
        }
        reset();
        input.value = '';
        apply(fromPortfolio ? { ...choice, unitId:'' } : choice);
        message.textContent = name + (choice.major ? ' 입력란에 후보 정보를 채웠습니다.' : ' 대학만 입력했습니다.')
            + (fromPortfolio ? ' 아직 저장되지 않았습니다. 조합 저장에는 보고서 기능 업데이트가 필요할 수 있습니다.'
                : ' 학생과 확인한 상태를 점검하세요.');
    }

    function appendItem(item, fromPortfolio) {
        const school = item.university;
        const campus = item.displayCampus || item.campus;
        if (!schools.has(school)) {
            schools.add(school);
            const heading = make('div', undefined, 'consulting-choice-school');
            const only = action('대학만 선택', () => choose({ school, campus:'', major:'', track:'', unitId:'' }, fromPortfolio));
            only.setAttribute('aria-label', school + ' 대학만 선택');
            heading.append(make('strong', school), only);
            list.append(heading);
        }
        const { major, track, unitId } = item;
        const option = action('', () => choose({ school, major, campus, track, unitId }, fromPortfolio), 'consulting-choice-option');
        option.setAttribute('aria-label', [school,major,campus,track,'선택'].filter(Boolean).join(' '));
        const description = make('span', undefined, 'consulting-choice-description');
        description.append(make('strong', school + ' · ' + major), make('span', [name,campus,track].filter(Boolean).join(' · ')));
        if (item.requirements?.length) description.append(make('small', item.requirements.join(' · ') + ' 확인 필요'));
        option.append(description, make('span', '선택', 'consulting-choice-pick'));
        list.append(option);
    }

    async function search(append = false) {
        if (!editable() || composing) return;
        if (!append) reset();
        else if (controller || next === null) return;
        else if (owner !== consultingReportSource || revision !== owner.caseRevision) {
            reset();
            message.textContent = '상담 내용이 변경됐습니다. 다시 검색하세요.';
            return;
        }
        const offset = next ?? 0;
        const query = input.value.trim();
        if (query.length > 80 || /[<>\p{Cc}]/u.test(query)) {
            message.textContent = '검색어를 80자 이내로 입력하고 꺾쇠와 제어 문자를 지워 주세요.';
            return;
        }
        owner = consultingReportSource;
        revision = owner.caseRevision;
        const request = controller = new AbortController();
        const current = () => request === controller && editable() && owner === consultingReportSource && owner.caseRevision === revision;
        root.setAttribute('aria-busy', 'true');
        more.disabled = true;
        message.textContent = name + ' 후보를 찾고 있습니다.';
        try {
            const { page, fromPortfolio } = await loadReportChoicePage(owner, { group, query, offset }, request.signal, current);
            if (!current()) return;
            const invalid = () => { throw Object.assign(new Error(), { code:'INVALID_CHOICE_PAGE' }); };
            const { items, nextOffset, total, otherGroups = [] } = page || {};
            const end = offset + (items?.length || 0);
            if (!Array.isArray(items) || items.length > 20 || !Number.isSafeInteger(total) || total < end
                || (nextOffset === null ? total !== end : nextOffset !== end || end >= total || end <= offset)
                || !Array.isArray(otherGroups) || !otherGroups.every(key => Object.hasOwn(strategyGroupNames, key) && key !== group))
                invalid();
            for (const item of items) {
                if (item?.group !== group || !/^UNIT_[A-Z0-9_-]{3,72}$/.test(item.unitId) || ids.has(item.unitId)
                    || !item.university || !item.major || ![item.university,item.major,item.displayCampus || item.campus,item.track]
                        .every(value => typeof value === 'string' && value.length <= 140)
                    || item.requirements != null && (!Array.isArray(item.requirements)
                        || !item.requirements.every(value => typeof value === 'string' && value.length <= 140))) invalid();
                ids.add(item.unitId);
            }
            more.remove();
            const before = list.children.length;
            for (const item of items) appendItem(item, fromPortfolio);
            next = nextOffset;
            if (next !== null) list.append(more);
            info.prepend(message);
            results.hidden = false;
            message.textContent = total ? name + ' 전형 ' + end + '개 표시 · 전체 ' + total + '개'
                : name + '에 일치하는 후보가 없습니다. ' + (otherGroups.length
                    ? otherGroups.map(key => strategyGroupNames[key]).join('·') + '에서 검색해 보세요.'
                    : fromPortfolio ? '대학명으로 다시 검색해 보세요.' : '검색어를 바꾸거나 아래에 직접 입력하세요.');
            if (fromPortfolio && total) message.textContent += ' · 후보를 선택하면 직접 입력란에 채워집니다.';
            if (append) {
                const start = list.children[before];
                (start?.querySelector('button') || start)?.focus();
            } else list.scrollTop = 0;
        } catch (error) {
            if (!current()) return;
            const notice = reportChoiceError(error, owner);
            reset();
            message.textContent = notice;
        } finally {
            if (request === controller) {
                if (!current()) reset();
                controller = null;
                root.removeAttribute('aria-busy');
                more.disabled = false;
            }
        }
    }

    function queueSearch() {
        reset();
        if (!composing && input.value.trim()) timer = setTimeout(search, 350);
    }
    input.addEventListener('compositionstart', () => { composing = true; reset(); });
    input.addEventListener('compositionend', () => { composing = false; queueSearch(); });
    input.addEventListener('input', queueSearch);
    root.addEventListener('keydown', event => {
        if (event.isComposing || composing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            reset();
            input.focus();
        } else if (event.target === input && event.key === 'Enter') {
            event.preventDefault();
            search();
        } else if (event.target === input && event.key === 'ArrowDown' && !results.hidden) {
            event.preventDefault();
            list.querySelector('button')?.focus();
        }
    });
    return input;
}
