const vocationalFields = [
    ['school','대학',80], ['major','학과',100], ['campus','캠퍼스 (선택)',60], ['track','전형',80],
    ['reason','추천 이유와 장점',240], ['eligibility','지원 자격 · 수시 합격 여부 · 복수지원',240],
    ['method','반영 방법 · 관련 성적 · 면접이나 실기',240], ['schedule','서류 · 면접 · 접수와 등록 일정',200],
    ['source','2027학년도 공식 모집요강 출처와 쪽',180], ['checkedAt','확인일',10],
    ['notes','통학 · 주의사항 · 다음 행동 (선택)',240]
];
function vocationalMode() {
    return document.querySelector('#consultingReportStrategyBoard [name="reportType"]')?.value || 'regular';
}
function readVocationalChoices() {
    return Array.from(document.querySelectorAll('#consultingVocationalChoices [data-vocational]'), card => ({
        ...Object.fromEntries(vocationalFields.map(([key]) => [key,card.querySelector('[data-key="' + key + '"]').value.trim()])),
        confirmed: card.querySelector('[type="checkbox"]').checked
    }));
}
function updateVocationalVisibility() {
    const area = document.getElementById('consultingVocationalChoices');
    const mode = vocationalMode();
    area.hidden = mode === 'regular';
    const add = area.querySelector('button[data-add]');
    if (!add) return;
    const max = mode === 'mixed' ? 2 : 4;
    const count = area.querySelectorAll('[data-vocational]').length;
    add.disabled = count >= max;
    area.querySelector('[data-help]').textContent = (count > max ? '병행 보고서에는 두 곳까지 넣을 수 있습니다. 우선순위를 정한 뒤 나머지 후보를 삭제해주세요.' :
        '위에서부터 지원 우선순위입니다. 최대 ' + max + '곳까지 작성할 수 있습니다.') + ' 대학·학과만으로 초안을 저장하고, 작성 기준을 고정하기 전에 나머지 항목을 검토하세요. 입력한 내용은 학생에게 공개됩니다. 개인 연락처와 추정 합격확률은 제외하세요.';
}
function renderVocationalChoices(strategy) {
    const area = document.getElementById('consultingVocationalChoices');
    const create = (tag, text, className) => {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        if (className) node.className = className;
        return node;
    };
    const button = (text,run) => {
        const btn = create('button',text,'consulting-btn consulting-btn-secondary');
        btn.type = 'button';
        btn.addEventListener('click',run);
        return btn;
    };
    const rows = strategy?.vocational || [];
    function redraw(next,index) {
        renderVocationalChoices({vocational:next});
        area.dispatchEvent(new Event('input',{bubbles:true}));
        (area.querySelectorAll('[data-key="school"]')[index] || area.querySelector('[data-add]')).focus();
    }
    const help = create('p');
    help.dataset.help = '';
    area.replaceChildren(create('h4','전문대 지원 후보'), help);
    const directory = consultingReportSource?.collegeDirectory;
    function searchPanel(index) {
        const panel = create('div',null,'consulting-college-search');
        if (!directory?.schools?.length) {
            if (index == null) panel.append(create('p','전문대 목록을 불러오지 못했습니다. 직접 입력할 수 있습니다.','consulting-caption'));
            return panel;
        }
        const key = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
        const input = create('input');
        input.type = 'search';
        input.maxLength = 100;
        input.placeholder = '예) 인하공전 컴퓨터';
        input.setAttribute('aria-label',index == null ? '전문대·학과 검색' : (index+1)+'순위 전문대·학과 검색');
        const status = create('p',null,'consulting-caption');
        status.setAttribute('role','status');
        const results = create('div',null,'consulting-college-options');
        results.setAttribute('role','group');
        results.setAttribute('aria-label','전문대 학과 검색 결과');
        const canonical = name => directory.schools.find(row=>row.aliases.some(alias=>key(alias)===key(name)))?.school || name;
        function choose(school,major) {
            if (!major) {
                input.value = school;
                search();
                input.focus();
                return;
            }
            const next = readVocationalChoices();
            const blank = next.findIndex(row=>vocationalFields.every(([id])=>!row[id]));
            const target = index ?? (blank < 0 ? next.length : blank);
            if (next.some((row,i)=>i !== target && canonical(row.school) === school && key(row.major) === key(major))) {
                status.textContent = '이미 추가한 학과입니다. 지원 순위에서 확인하세요.';
                return;
            }
            if (target >= (vocationalMode() === 'mixed' ? 2 : 4)) {
                status.textContent = '추가할 수 있는 대학 수를 채웠습니다. 바꿀 순위에서 다시 검색하세요.';
                return;
            }
            const old = next[target];
            const change = old && (old.school && canonical(old.school) !== school || old.major && key(old.major) !== key(major));
            if (change && !window.confirm('선택한 대학·학과로 바꾸고 이전 전형의 입력 내용을 지울까요?')) return;
            next[target] = {...(change ? {} : old),school,major,confirmed:false};
            redraw(next,target);
        }
        function search(limit = 12) {
            const words = input.value.trim().split(/\s+/u).map(key).filter(Boolean);
            results.replaceChildren();
            status.textContent = '';
            if (!words.length) return;
            const matches = [];
            for (const {school,aliases,region,majors} of directory.schools) {
                const names = aliases.map(key);
                for (const major of majors) {
                    const text = key(region)+' '+key(major);
                    if (words.every(word=>text.includes(word) || names.some(name=>(name+key(major)).includes(word)))) matches.push({school,major,region});
                }
            }
            status.textContent = matches.length ? matches.length+'개 학과 · 선택하면 대학과 학과가 입력됩니다.' : '일치하는 학과가 없습니다. 직접 입력하거나 검색어를 줄여보세요.';
            const list = matches.slice(0,limit).map(({school,major,region})=>button([school,major,region].join(' · '),()=>choose(school,major)));
            results.append(...list);
            if (matches.length>limit) results.append(button('학과 더 보기',()=>{search(limit+12);results.children[limit]?.focus();}));
        }
        input.addEventListener('input',event=>{event.stopPropagation();search();});
        input.addEventListener('change',event=>event.stopPropagation());
        input.addEventListener('keydown',event=>{
            if (event.key !== 'Enter' || event.isComposing) return;
            event.preventDefault();
            search();
            results.firstElementChild?.focus();
        });
        panel.append(input,button('검색',()=>search()),status,results);
        if (index == null) {
            panel.prepend(create('strong','전문대·학과 검색'),create('span','2025년 학과 목록입니다. 지원 연도의 모집 여부와 전형은 모집요강에서 확인하세요.','consulting-caption'));
            if (directory.suggestions?.length) {
                const hints = create('div',null,'consulting-college-options');
                for (const suggestion of directory.suggestions) {
                    const {school,major,sources}=suggestion;
                    hints.append(button([sources.join(' · '),school,major || '학과 찾기'].join(' · '),()=>choose(school,major)));
                }
                panel.prepend(create('strong','조사서·상담에서 나온 전문대'),hints);
            }
        }
        return panel;
    }
    area.append(searchPanel(null));
    rows.forEach((entry,index) => {
        const card = create('fieldset',null,'consulting-vocational-card');
        card.dataset.vocational = '';
        card.append(create('legend','지원 순위 ' + (index + 1)));
        const grid = create('div',null,'consulting-vocational-grid');
        const check = create('input');
        check.type = 'checkbox';
        check.checked = entry.confirmed === true;
        for (const [key,label,max] of vocationalFields) {
            const field = create('label',label);
            const input = create(max > 180 ? 'textarea' : 'input');
            if (key === 'checkedAt') input.type = 'date';
            input.dataset.key = key;
            input.maxLength = max;
            input.value = entry[key] || '';
            input.addEventListener('input',() => { check.checked = false; });
            field.append(input);
            grid.append(field);
        }
        const status = create('label',null,'consulting-vocational-confirm');
        status.append(check,'공식 요강과 지원 자격, 복수지원 제한과 일정 충돌을 확인했습니다.');
        const actions = create('div',null,'consulting-vocational-actions');
        for (const delta of [-1,1]) {
            const to = index + delta;
            if (to < 0 || to >= rows.length) continue;
            actions.append(button(delta < 0 ? '위로' : '아래로', () => {
                const next = readVocationalChoices();
                [next[index],next[to]] = [next[to],next[index]];
                redraw(next,to);
            }));
        }
        actions.append(button('후보 삭제', () => {
            const next = readVocationalChoices();
            if (next[index].school && !window.confirm('전문대 후보를 삭제할까요?')) return;
            next.splice(index,1);
            redraw(next,Math.max(0,index-1));
        }));
        if (directory?.schools?.length) {
            const replace = create('details');
            replace.append(create('summary','대학·학과 다시 검색'),searchPanel(index));
            card.append(replace);
        }
        card.append(grid,status,actions);
        area.append(card);
    });
    const add = button('전문대 후보 추가',() => redraw([...readVocationalChoices(),{}],rows.length));
    add.dataset.add = '';
    area.append(add);
    updateVocationalVisibility();
}
