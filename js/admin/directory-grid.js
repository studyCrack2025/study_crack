// 명단의 검색어와 필터는 현재 관리자 화면의 메모리에만 보관한다.
const directoryGrid = (() => {
    const views = new Map();
    const collator = new Intl.Collator('ko', { numeric: true });
    const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
    const day = value => Number.isFinite(Date.parse(value)) ? calendar.format(new Date(value)) : '';
    const columns = {
        consulting: ['name','created','payment','activation','survey','schedule','report','next','channel','application','current','scores','team','change','written','final','owner','exception'],
        calculator: ['name','created','payment','approved','activation','access','saved','next','application','owner','exception']
    };
    const labels = { name:'학생', created:'신청일', channel:'신청 경로', application:'신청', payment:'입금', activation:'인증', survey:'조사서',
        schedule:'서면 일정', report:'보고서', next:'다음 할 일', current:'현재 상태', scores:'성적 검수', team:'담당', change:'일정 변경',
        written:'상담 진행', final:'파이널 콜', owner:'처리 주체', exception:'예외', approved:'승인일', access:'이용권', saved:'저장 자료' };
    const order = {
        application:'received review rejected', payment:'pending held verified closed unknown', activation:'not_invited invited terms claimed revoked',
        survey:'waiting draft submitted supplement resubmitted review approved unknown', scores:'pending reviewed',
        schedule:'awaiting_student submitted reassign booked check', change:'student_request admin_proposal',
        written:'scheduled entry open closing completed', team:'CMO CEO CTO',
        report:'waiting preparing writing content_review revision content_approved rendering pdf_review pdf_approved scheduled held published correcting stale',
        final:'pending booked completed', access:'input_review pending_payment held activation_required active expired revoked rejected check_required',
        saved:'empty saved'
    };
    const presets = { admin:'운영팀 처리 대기', student:'학생 응답 대기', today:'오늘 상담', attention:'보류·확인 필요' };
    const rank = (key, value) => {
        const at = order[key]?.split(' ').indexOf(value);
        return at == null || at < 0 ? 99 : at;
    };
    const dateKey = key => key === 'created' || key === 'approved';
    const title = (v, key) => key === 'name' && v.calc ? '이용자' : labels[key];
    const byId = (v, id) => document.getElementById(v.product + 'Grid' + id);
    const text = (tag, content, className = '') => {
        const el = document.createElement(tag);
        if (className) el.className = className;
        el.textContent = content;
        return el;
    };
    function button(label, action, className = '') {
        const node = text('button', label, className);
        node.type = 'button';
        node.addEventListener('click', action);
        return node;
    }
    function field(v, key) {
        const item = v.item, progress = item.progress, steps = progress?.steps;
        const value = (label, code = label, stamp) => ({ label: label || '—', code: code || '', stamp });
        if (key === 'name') return value(item.studentName || item.studentNameMask || '이름 확인 필요');
        if (dateKey(key)) {
            const stamp = key === 'approved' ? item.approvedAt : progress?.submittedAt || item.submittedAt || item.createdAt;
            const kst = day(stamp);
            return value(kst ? (v.calc ? calculatorListDate(stamp) : progressDate(stamp)) : '—', kst, kst ? Date.parse(stamp) : undefined);
        }
        if (key === 'current') return value((progress?.current || item.stateLabel || '확인 필요') + (item.held && !progress ? ' · 보류' : ''));
        if (key === 'owner') return value(progress?.owner);
        if (key === 'next') return value(progressAction(progress, item.nextAction));
        if (key === 'team') return value(steps?.schedule?.teamRole);
        if (key === 'exception') {
            if (item.deleting) return value('삭제 중');
            if (item.readOnly) return value(item.managementAvailable ? '다른 환경' : '조회 전용');
            if (item.rejected || item.inviteRevoked || item.held || item.inputReviewRequired || item.phase === 'attention'
                || Object.values(steps || {}).some(s => ['unknown','check','review','check_required'].includes(s.code))) return value('보류·확인 필요');
            return value('');
        }
        if (key === 'channel') return value(progress?.channel);
        const step = steps?.[key];
        if (key === 'access' && !step) return value(item.stateLabel, item.calculatorState || item.stateLabel);
        if (!step?.code) return value('');
        return value(step.label, step.code, key === 'schedule' ? Date.parse(step.startAt) : undefined);
    }
    function compare(key, a, b, direction = 1) {
        if (!a.code || !b.code) return Number(!a.code) - Number(!b.code);
        if (key === 'grade') return (a.stamp - b.stamp) * direction;
        const result = rank(key, a.code) - rank(key, b.code)
            || (Number.isFinite(a.stamp) && Number.isFinite(b.stamp) ? a.stamp - b.stamp : 0)
            || collator.compare(a.label, b.label);
        return result * direction;
    }
    const normalize = s => s.normalize('NFC').replace(/\s+/g, '').toLocaleLowerCase('ko');
    const filtering = v => Boolean(v.filters.size || v.search || v.preset);
    const filterValue = entry => entry.code && entry.label;
    function matches(v, row) {
        if (v.search && !normalize(row.name.label).includes(normalize(v.search))) return false;
        if (v.preset === 'admin' && !['운영팀','담당자'].includes(row.owner.code)) return false;
        if (v.preset === 'student' && !['학생','이용자'].includes(row.owner.code)) return false;
        if (v.preset === 'today' && (!Number.isFinite(row.schedule.stamp) || day(new Date(row.schedule.stamp).toISOString()) !== day(new Date().toISOString()))) return false;
        if (v.preset === 'attention' && row.exception.code !== '보류·확인 필요') return false;
        for (const [key, rule] of v.filters) {
            const { code } = row[key];
            if (dateKey(key) ? !code || rule.from && code < rule.from || rule.to && code > rule.to : !rule.has(filterValue(row[key]))) return false;
        }
        return true;
    }
    function gradeField(item) {
        const grade = item.gradeSummary;
        const average = grade?.average;
        if (item.readOnly || !Number.isFinite(average) || average < 1 || average > 9) {
            return { code:'', label:item.readOnly ? '등급 조회 제한' : '평균 미산출' };
        }
        const exam = { csat:'수능', june_mock:'6월 모평', september_mock:'9월 모평' }[grade.exam] || '기타 시험';
        const source = grade.source === 'verified' ? '검수' : grade.source === 'converted' ? '환산' : '학생 입력';
        return { code:String(average), stamp:average, label:`평균 ${average.toFixed(1)}등급 · ${exam} ${source}` };
    }
    function select(v, items, sort) {
        v.sort = sort;
        const [key, direction] = sort.split('-');
        const rows = items.map(item => {
            const row = { item };
            if (!v.calc && key === 'grade') row.grade = gradeField(item);
            for (const column of v.columns) row[column] = field({ item, calc:v.calc }, column);
            return row;
        });
        v.options.clear();
        for (const column of v.columns) {
            if (column === 'name' || dateKey(column)) continue;
            const values = new Map();
            for (const row of rows) {
                const entry = row[column];
                const value = filterValue(entry);
                if (!values.has(value)) values.set(value, { ...entry, count:0 });
                values.get(value).count++;
            }
            const rule = v.filters.get(column);
            if (rule) for (const [code,label] of rule) if (!values.has(code)) values.set(code, {code,label,count:0});
            v.options.set(column, [...values.values()].sort((a,b) => compare(column,a,b)));
        }
        const matched = rows.filter(row => matches(v,row));
        matched.sort((a,b) => compare(key,a[key],b[key],direction === 'asc' ? 1 : -1)
            || compare('created',a.created,b.created,-1) || collator.compare(a.item.applicationId,b.item.applicationId)
            || collator.compare(a.item.sourceResponseId,b.item.sourceResponseId));
        return matched.map(row => row.item);
    }
    function reset(product) {
        const v = views.get(product);
        if (!v) return;
        v.dialog.close();
        v.dialog.replaceChildren();
        v.searchBox.value = '';
        byId(v,'Chips').replaceChildren();
        byId(v,'Head').replaceChildren();
        views.delete(product);
    }
    function view(product) {
        const owner = consultingDirectoryOwner();
        if (views.has(product) && views.get(product).owner !== owner) reset(product);
        if (views.has(product)) return views.get(product);
        const calc = product === 'calculator';
        const v = { product, owner, calc, columns:columns[product], filters:new Map(), options:new Map(), search:'', preset:'', sort:'created-desc' };
        v.visible = new Set(v.columns.slice(0,8));
        v.dialog = byId(v,'Dialog');
        v.searchBox = byId(v,'Search');
        v.sortBox = document.getElementById(product + 'DirectorySort');
        v.searchBox.oninput = () => {
            v.search = v.searchBox.value.trim();
            if (!calc && consultingDirectoryRequest && !consultingDirectoryResults) return;
            apply(v);
        };
        byId(v,'Filter').onclick = () => editor(v,'filters');
        byId(v,'Columns').onclick = () => editor(v,'columns');
        v.sortBox.replaceChildren();
        for (const key of v.columns) {
            if (!calc && key === 'created') {
                const option = text('option', '평균등급순 (1등급부터)');
                option.value = 'grade-asc';
                v.sortBox.append(option);
            }
            for (const dir of dateKey(key) ? ['desc','asc'] : ['asc','desc']) {
                const asc = dir === 'asc';
                const suffix = dateKey(key) ? (asc ? '오래된순' : '최신순') : key === 'name' ? (asc ? '가나다순' : '역순') : (asc ? '오름차순' : '내림차순');
                const option = text('option', title(v,key) + ' ' + suffix);
                option.value = key + '-' + dir;
                v.sortBox.append(option);
            }
        }
        v.sortBox.value = v.sort;
        v.sortBox.onchange = () => changeSort(v,v.sortBox.value);
        views.set(product,v);
        return v;
    }
    function changeSort(v,sort) {
        v.sort = sort;
        if (v.calc) apply(v);
        else selectConsultingSort(sort);
    }
    function apply(v, resetAll = false) {
        if (v.calc) {
            calculatorAdminState.offset = 0;
            if (resetAll && calculatorAdminState.phase !== 'all') return selectCalculatorAdminPhase('all');
            return showCalculatorGrid();
        }
        consultingDirectoryCursor = null;
        consultingDirectoryPreviousCursors = [];
        if (resetAll && consultingWorkspacePhase !== 'all') return selectConsultingPhase('all');
        return loadConsultingDirectory('navigate');
    }
    function chips(v) {
        const host = byId(v,'Chips');
        host.replaceChildren();
        const chip = (label,remove) => {
            const node = button(label, () => { remove(); apply(v); byId(v,'Filter').focus(); }, 'directory-chip');
            node.setAttribute('aria-label', label + ' 필터 해제');
            host.append(node);
        };
        if (v.search) chip('이름 검색', () => { v.search = ''; v.searchBox.value = ''; });
        if (v.preset) chip(v.calc && v.preset === 'student' ? '이용자 응답 대기' : presets[v.preset], () => { v.preset = ''; });
        for (const [key,rule] of v.filters) {
            const value = dateKey(key) ? (rule.from || '처음') + ' ~ ' + (rule.to || '끝') : [...rule.values()].join(', ');
            chip(title(v,key) + ' · ' + value, () => v.filters.delete(key));
        }
        if (host.children.length || (v.calc ? calculatorAdminState.phase : consultingWorkspacePhase) !== 'all') {
            host.append(button('필터 초기화', () => {
                v.filters.clear(); v.search = ''; v.searchBox.value = ''; v.preset = '';
                apply(v,true); byId(v,'Filter').focus();
            },'directory-clear'));
        }
    }
    function editor(v,mode,initial) {
        if (initial === 'name') { v.searchBox.focus(); return; }
        const dialog = v.dialog, choosing = mode === 'columns';
        const heading = text('h2',choosing ? '표시 열' : '필터');
        const content = text('div','','directory-fields');
        const close = () => dialog.close();
        const actions = text('div','','directory-actions');
        dialog.replaceChildren(heading,content,actions);
        const selected = new Set(v.visible);
        const drafts = new Map();
        const warn = text('p','','directory-error');
        warn.setAttribute('role','alert');
        function choice(host,label,active,update) {
            const line = text('label',''), input = document.createElement('input');
            input.type = 'checkbox'; input.checked = active;
            input.addEventListener('change', () => update(input.checked));
            line.append(input,text('span',label)); host.append(line);
            return input;
        }
        let preset;
        if (choosing) {
            const picks = new Map();
            for (const key of v.columns) {
                const input = choice(content,title(v,key),selected.has(key), yes => yes ? selected.add(key) : selected.delete(key));
                input.disabled = key === 'name';
                picks.set(key,input);
            }
            content.append(button('기본 열 복원', () => {
                selected.clear();
                for (const [key,input] of picks) {
                    input.checked = v.columns.indexOf(key) < 8;
                    if (input.checked) selected.add(key);
                }
            }, 'directory-clear'));
        } else {
            const group = text('label','빠른 선택');
            preset = document.createElement('select');
            for (const [code, label] of Object.entries({ all:'전체', ...presets })) {
                if (v.calc && code === 'today') continue;
                const option = text('option',v.calc && code === 'student' ? '이용자 응답 대기' : label);
                option.value = code; preset.append(option);
            }
            preset.value = v.preset || 'all'; group.append(preset); content.append(group);
            const keys = v.columns.filter(key => key !== 'name');
            if (initial) keys.unshift(...keys.splice(keys.indexOf(initial),1));
            for (const key of keys) {
                const section = document.createElement('details'), current = v.filters.get(key);
                section.open = key === initial || !initial && (key === 'created' || Boolean(current));
                section.append(text('summary',title(v,key) + (current ? ' · 적용 중' : '')));
                const body = text('div','','directory-options');
                section.append(body); content.append(section);
                if (dateKey(key)) {
                    const dates = {};
                    for (const [side,label] of [['from','시작일'],['to','종료일']]) {
                        const wrap = text('label',label), input = document.createElement('input');
                        input.type = 'date'; input.value = current?.[side] || '';
                        input.setAttribute('aria-label',title(v,key) + ' ' + label);
                        dates[side] = input; wrap.append(input); body.append(wrap);
                    }
                    drafts.set(key,dates);
                } else {
                    const chosen = new Map(current || []);
                    const options = v.options.get(key) || [];
                    if (!options.length) body.append(text('p','선택할 항목이 없습니다.'));
                    for (const option of options) {
                        const {label,count} = option;
                        const code = filterValue(option);
                        const line = code ? label : '해당 정보 없음';
                        const input = choice(body,line + ' (' + count + ')',chosen.has(code), yes => yes ? chosen.set(code,line) : chosen.delete(code));
                        input.setAttribute('aria-label',line);
                    }
                    drafts.set(key,chosen);
                }
            }
        }
        actions.append(warn,button('취소',close,'consulting-btn consulting-btn-secondary'),button('적용',() => {
            if (choosing) {
                v.visible = selected;
            } else {
                const filters = new Map();
                for (const [key,rule] of drafts) {
                    if (dateKey(key)) {
                        const from = rule.from.value, to = rule.to.value;
                        if (from && to && from > to || !rule.from.validity.valid || !rule.to.validity.valid) {
                            warn.textContent = title(v,key) + ' 범위를 확인해주세요.';
                            rule.from.closest('details').open = true;
                            rule.from.focus();
                            return;
                        }
                        if (from || to) filters.set(key,{from,to});
                    } else if (rule.size) filters.set(key,rule);
                }
                v.preset = preset.value === 'all' ? '' : preset.value;
                v.filters = filters;
            }
            close(); apply(v);
        },'consulting-btn consulting-btn-primary'));
        dialog.showModal(); content.scrollTop = 0;
    }
    function renderHead(v,keys) {
        const head = byId(v,'Head');
        const active = document.activeElement;
        const restore = head.contains?.(active) && active.dataset.control;
        head.replaceChildren(); v.sortBox.value = v.sort;
        for (const key of keys) {
            const th = text('th','');
            th.scope = 'col'; th.dataset.column = key;
            const group = text('div','','directory-header');
            const label = title(v,key);
            const current = v.sort.startsWith(key + '-');
            const direction = current ? (v.sort.endsWith('-desc') ? 'asc' : 'desc') : dateKey(key) ? 'desc' : 'asc';
            if (current) th.setAttribute('aria-sort', direction === 'asc' ? 'descending' : 'ascending');
            const sort = button(label, () => changeSort(v, key + '-' + direction), 'directory-heading');
            sort.dataset.control = key;
            sort.setAttribute('aria-label',label + ' ' + (direction === 'asc' ? '오름차순' : '내림차순') + ' 정렬');
            if (!v.calc && key === 'created') sort.id = 'consultingDirectoryDate';
            const filter = button('', () => editor(v,'filters',key), 'directory-funnel');
            filter.dataset.control = key + '-filter';
            filter.setAttribute('aria-label',label + ' 필터');
            filter.setAttribute('aria-pressed',String(v.filters.has(key) || key === 'name' && Boolean(v.search)));
            group.append(sort,filter); th.append(group); head.append(th);
            if (restore === key) sort.focus({preventScroll:true});
            if (restore === filter.dataset.control) filter.focus({preventScroll:true});
        }
        chips(v);
    }
    function remember(v,item) {
        const wrap = byId(v,'Wrap');
        v.position = { id:item.applicationId, record:item.sourceResponseId, top:wrap.scrollTop, left:wrap.scrollLeft,
            main:wrap.closest('.main-content')?.scrollTop, y:window.scrollY };
    }
    function restore(v, body) {
        if (!v.position) return;
        const p = v.position, wrap = byId(v,'Wrap');
        const target = [...body.children].find(row => row.dataset.key === p.id && row.dataset.record === p.record);
        if (!target) return;
        wrap.scrollTop = p.top; wrap.scrollLeft = p.left;
        const main = wrap.closest('.main-content');
        if (main && p.main != null) main.scrollTop = p.main;
        window.scrollTo(0,p.y);
        const link = target.querySelector('.directory-person');
        if (!p.restored || !document.activeElement || document.activeElement === document.body) link?.focus({preventScroll:true});
        p.restored = true;
        if (target.getBoundingClientRect().bottom < 40 || target.getBoundingClientRect().top > innerHeight) target.scrollIntoView({block:'nearest'});
    }
    function firstRow(v) {
        const wrap = byId(v,'Wrap');
        wrap.scrollTop = 0;
        if (wrap.getBoundingClientRect?.().top < 0) wrap.scrollIntoView({block:'start'});
    }
    function person(v, item, cell, open, checkbox, description) {
        const name = item.studentName || item.studentNameMask || '이름 확인 필요';
        const group = text('div','','directory-identity');
        if (checkbox) {
            const label = text('label','','consulting-export-person');
            label.append(checkbox); group.append(label);
        }
        const link = button('',() => { remember(v,item); open(item); },'directory-person');
        link.setAttribute('aria-label',v.calc ? '계산기 신청 상세' : '학생 상세');
        link.title = name + ' 상세 보기';
        const displayName = text('strong',name);
        displayName.id = description;
        link.setAttribute('aria-describedby', description);
        link.append(displayName,text('span',item.phoneMask || '연락처 확인 필요','directory-phone'));
        if (!v.calc && v.sort === 'grade-asc') {
            const grade = gradeField(item);
            const badge = text('span', grade.label, 'directory-value');
            badge.dataset.tone = grade.code ? 'active' : 'empty';
            link.append(badge);
        }
        if (!v.calc && ['DEV','PROD'].includes(item.recordStage)) {
            const env = text('span', item.recordStage === 'DEV' ? '개발 접수 · DEV' : '운영 접수 · PROD', 'directory-environment');
            env.dataset.stage = item.recordStage;
            link.append(env);
        }
        if (!v.calc && !item.readOnly && item.referenceStatus) {
            const badge = text('span','','directory-reference');
            displayConsultingReferenceStatus(badge,item.referenceStatus,'진학사 · ');
            link.append(badge);
        }
        group.append(link); cell.append(group);
    }
    function render(v,body,items,empty,issues,open,checkbox) {
        const keys = v.columns.filter(key => v.visible.has(key));
        renderHead(v,keys);
        body.replaceChildren();
        if (!items.length && !issues.length) {
            const row = text('tr',''), cell = text('td',empty,'empty-msg');
            cell.colSpan = keys.length; row.append(cell); body.append(row);
        }
        for (const item of items) {
            const row = text('tr','');
            const description = v.product + 'GridRow' + body.children.length;
            row.dataset.key = item.applicationId; row.dataset.record = item.sourceResponseId;
            const entry = { item, calc:v.calc };
            for (const key of keys) {
                const cell = text('td',''), display = field(entry,key);
                cell.dataset.column = key; cell.dataset.label = title(v,key);
                if (key === 'name') person(v,item,cell,open,checkbox?.(item),description);
                else {
                    const label = text('span',display.label,'directory-value');
                    const code = display.code;
                    if (!code) label.dataset.tone = 'empty';
                    else if (['approved','verified','booked','completed','active','claimed','published','pdf_approved','reviewed','saved'].includes(code)) label.dataset.tone = 'done';
                    else if (['held','review','check','unknown','revoked','expired','check_required','rejected','supplement','reassign'].includes(code)) label.dataset.tone = 'attention';
                    else if (['submitted','resubmitted','invited','open','entry','pdf_review','content_review'].includes(code)) label.dataset.tone = 'active';
                    cell.append(label);
                    if (key === 'schedule' && code === 'booked') cell.append(text('small',progressSchedule(item.progress.steps.schedule)));
                    if (key === 'saved' && item.inputSummary?.status === 'saved' && Number.isInteger(item.inputSummary.candidateCount)) {
                        cell.append(text('small','후보 ' + item.inputSummary.candidateCount + '개'));
                    }
                }
                row.append(cell);
            }
            const current = field(entry,'current').label;
            const state = text('span',current,'directory-now');
            state.dataset.phase = item.held ? 'attention' : item.phase || '';
            const top = text('div','','directory-brief');
            top.append(state,text('span',field(entry,'next').label,'directory-task'));
            const toggle = button('',() => {
                const expanded = row.dataset.expanded !== 'true';
                row.dataset.expanded = String(expanded);
                toggle.setAttribute('aria-expanded',String(expanded));
            },'directory-expand');
            toggle.setAttribute('aria-describedby',description);
            toggle.setAttribute('aria-label','단계별 정보'); toggle.setAttribute('aria-expanded','false');
            const first = row.children[0];
            first.append(top,toggle);
            const date = field(entry,'created').label;
            first.append(text('span',date,'directory-mobile-date'));
            if (item.readOnly && !item.managementAvailable) first.append(text('small','조회 전용','directory-readonly'));
            if (!v.visible.has('current') && !v.calc || !item.progress && !v.visible.has('access')) {
                const host = [...row.children].find(td => td.dataset.column === 'next') || first;
                host.append(text('small',current,'directory-context'));
            }
            body.append(row);
        }
        appendConsultingDirectoryIssues(body,issues,keys.length);
    }
    return { view, reset, select, render, restore, filtering, firstRow };
})();
