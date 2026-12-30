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

    function choose(choice) {
        if (!editable() || owner !== consultingReportSource || owner.caseRevision !== revision) {
            reset();
            message.textContent = '상담 내용이 변경됐습니다. 다시 검색하세요.';
            return;
        }
        reset();
        input.value = '';
        apply(choice);
        message.textContent = (choice.major ? '학과와 전형을 채웠습니다.' : '대학만 선택했습니다.') + ' 학생과 확인한 상태를 점검하세요.';
    }

    function appendItem(item) {
        const school = item.university;
        const campus = item.displayCampus || item.campus;
        if (!schools.has(school)) {
            schools.add(school);
            const heading = make('div', undefined, 'consulting-choice-school');
            const only = action('대학만 선택', () => choose({ school, campus:'', major:'', track:'', unitId:'' }));
            only.setAttribute('aria-label', school + ' 대학만 선택');
            heading.append(make('strong', school), only);
            list.append(heading);
        }
        const { major, track, unitId } = item;
        const option = action('', () => choose({ school, major, campus, track, unitId }), 'consulting-choice-option');
        option.setAttribute('aria-label', [school,major,campus,track,'선택'].filter(Boolean).join(' '));
        const description = make('span', undefined, 'consulting-choice-description');
        description.append(make('strong', school + ' · ' + major), make('span', [name,campus,track].filter(Boolean).join(' · ')));
        option.append(description);
        if (item.requirements?.length) option.append(make('small', item.requirements.join(' · ') + ' 확인 필요'));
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
        owner = consultingReportSource;
        revision = owner.caseRevision;
        const request = controller = new AbortController();
        const current = () => request === controller && editable() && owner === consultingReportSource && owner.caseRevision === revision;
        root.setAttribute('aria-busy', 'true');
        more.disabled = true;
        message.textContent = name + ' 후보를 찾고 있습니다.';
        try {
            const page = await requestConsultingAdmin('admin_list_report_portfolio_candidates', {
                caseId:owner.caseId, expectedCaseRevision:revision, mode:'strategy', group, query, offset
            }, request.signal);
            if (!current()) return;
            const { items, nextOffset, total, otherGroups = [] } = page;
            const end = offset + items.length;
            if (!Array.isArray(items) || items.length > 20 || !Number.isSafeInteger(total) || total < end
                || (nextOffset === null ? total !== end : nextOffset !== end || end >= total || end <= offset)
                || !Array.isArray(otherGroups) || !otherGroups.every(key => Object.hasOwn(strategyGroupNames, key) && key !== group))
                throw new Error();
            for (const item of items) {
                if (item.group !== group || !/^UNIT_[A-Z0-9_-]{3,72}$/.test(item.unitId) || ids.has(item.unitId)
                    || !item.university || !item.major || ![item.university,item.major,item.displayCampus || item.campus,item.track]
                        .every(value => typeof value === 'string' && value.length <= 140)
                    || item.requirements != null && !Array.isArray(item.requirements)) throw new Error();
                ids.add(item.unitId);
            }
            more.remove();
            const before = list.children.length;
            for (const item of items) appendItem(item);
            next = nextOffset;
            if (next !== null) list.append(more);
            info.prepend(message);
            results.hidden = false;
            message.textContent = total ? name + ' 전형 ' + end + '개 표시 · 전체 ' + total + '개'
                : name + '에 일치하는 후보가 없습니다. ' + (otherGroups.length
                    ? otherGroups.map(key => strategyGroupNames[key]).join('·') + '에서 검색해 보세요.'
                    : '검색어를 바꾸거나 아래에 직접 입력하세요.');
            if (append) {
                const start = list.children[before];
                (start?.querySelector('button') || start)?.focus();
            } else list.scrollTop = 0;
        } catch {
            if (!current()) return;
            reset();
            message.textContent = '후보를 불러오지 못했습니다. 다시 검색하거나 아래에 직접 입력하세요.';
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
