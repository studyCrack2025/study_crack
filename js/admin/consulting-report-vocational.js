const vocationalFields = [
    ['school','대학',80], ['major','학과',100], ['campus','캠퍼스 (선택)',60], ['track','전형',80],
    ['reason','추천 이유와 장점',240], ['eligibility','지원 자격 · 수시 합격 여부 · 복수지원',240],
    ['method','반영 방법 · 관련 성적 · 면접이나 실기',240], ['schedule','서류 · 면접 · 접수와 등록 일정',200],
    ['source','2027학년도 공식 모집요강 출처와 쪽',180], ['checkedAt','확인일',10],
    ['notes','통학 · 주의사항 · 다음 행동 (전문대 전용 1개면 대안 사유 필수)',240]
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
        card.append(grid,status,actions);
        area.append(card);
    });
    const add = button('전문대 후보 추가',() => redraw([...readVocationalChoices(),{}],rows.length));
    add.dataset.add = '';
    area.append(add);
    updateVocationalVisibility();
}
