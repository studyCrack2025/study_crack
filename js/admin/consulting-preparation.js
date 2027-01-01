(() => {
    'use strict';
    const groups = { ga:'가군', na:'나군', da:'다군' };
    const bands = { stable:'안정', appropriate:'적정', neutral:'소신', challenge:'상향', risky:'위험' };
    const buckets = { stable:'안정', appropriate:'적정', neutral:'소신', high:'상향·위험' };
    const areas = { SEOUL:'서울', GYEONGGI:'경기', INCHEON:'인천', BUSAN:'부산', DAEGU:'대구', GWANGJU:'광주', DAEJEON:'대전',
        ULSAN:'울산', SEJONG:'세종', GANGWON:'강원', CHUNGBUK:'충북', CHUNGNAM:'충남', JEONBUK:'전북', JEONNAM:'전남',
        GYEONGBUK:'경북', GYEONGNAM:'경남', JEJU:'제주' };
    const area = id => areas[id?.split('_')[1]] || '지역 미확인';
    const availability = {eligible:'추천 가능',review:'자격 확인',ineligible:'지원 요건 미충족',pending:'판정 대기'};
    const checks = {eligibility_review:'지원 자격',school_record_review:'학생부',interview_review:'면접',practical_review:'실기',track_review:'전형 요건'};
    const reason = {used_elsewhere:'다른 칸에 포함',pending:'판정·자격 확인 중',no_match:'조건 일치 없음',limited:'추가 후보 없음'};
    const num = n => Number.isFinite(n) ? n.toLocaleString('ko-KR',{maximumFractionDigits:4}) : '—';
    const chance = r => Number.isFinite(r.percent) ? num(r.percent)+'%' : '미산출';
    const personal = r => r.scoreDisplay ?? num(r.score);
    const lineScore = r => r.passDisplay ?? num(r.pass);
    const delta = r => (r.difference > 0 ? '+' : '')+num(r.difference);
    const seats = r => {
        const date = /^20\d\d-\d\d-\d\d$/.test(r.capacityAsOf) ? r.capacityAsOf+' ' : '';
        if (r.capacityStage === 'not_listed') return date+'공고 미표기';
        if (r.capacityStage === 'carryover_pending') return '모집인원 미확정';
        if (!Number.isInteger(r.capacity)) return '미확인';
        if (r.capacityStage === 'confirmed') return r.capacity+'명 · '+date+'공고 기준';
        return r.capacity+'명 · '+(r.capacityStage === 'guide_before_carryover' ? '이월 전' : '최종 공고 확인');
    };
    const title = c => [groups[c.group],c.track || '전체 계열',buckets[c.risk]].join(' · ');
    const list = (values,display = x=>x) => Object.fromEntries(values.map(x=>[x,display(x)]));
    const flex = new Set(['between','line','bar','foot','pager','done','query']);
    const node = (tag,cls,...children) => {
        const el = document.createElement(tag);
        if (cls) el.className = 'prep-'+cls;
        if (flex.has(cls)) el.classList.add('prep-flex');
        if (cls === 'done' || cls === 'alert') el.classList.add('prep-status');
        el.append(...children.filter(v=>v != null && v !== false));
        return el;
    };
    const box = (cls,...parts) => node('div',cls,...parts);
    const hint = text => node('small','hint',text);
    const bold = text => node('strong','name',text);
    function button(text, click, cls = 'btn', disabled = false) {
        const b = node('button',cls,text);
        b.type = 'button';
        b.disabled = disabled;
        b.addEventListener('click',click);
        return b;
    }
    function toggle(text,active,click) {
        const b = button(text,click,'switch');
        b.setAttribute('aria-pressed',String(active));
        return b;
    }
    function select(label,choices,value = '') {
        const el = node('select','input');
        el.setAttribute('aria-label',label);
        for (const [k,text] of Object.entries(choices)) el.add(new Option(text,k));
        el.value = String(value);
        return el;
    }
    function badge(r) {
        const el = node('span','band',bands[r.band] || availability[r.availability]);
        el.dataset.band = r.band || '';
        return el;
    }
    function facts(r) {
        const info = box('facts',box('line',badge(r),bold(r.university+' · '+r.unit),r.pinned && node('span','lock','고정')),
            hint([groups[r.group],r.campus,r.regions.map(area).join('·'),r.admission].filter(Boolean).join(' · ')));
        if (r.availability !== 'eligible') info.append(bold(availability[r.availability]+(checks[r.requirement] ? ' · '+checks[r.requirement]+' 확인 필요' : '')));
        const values = [['추정 가능성',chance(r)],[r.scoreScope==='csat_component'?'수능 반영점수':'환산점수',personal(r)],['예상 합격선',lineScore(r)],['점수 차이',delta(r)]];
        info.append(box('metrics',...values.map(([k,v])=>box('metric',hint(k),bold(v)))),hint('모집 인원 '+seats(r)));
        const notes = [r.kind === 'preview' && '미리보기',r.projectedInputs && '추정 환산 포함',
            r.excludedSchoolRecordPercent && '수능 환산점수만 표시, 학생부 '+r.excludedSchoolRecordPercent+'% 미포함',
            r.assumedSchoolRecordPoints != null && '학생부 가정 '+num(r.assumedSchoolRecordPoints)+'점',
            r.related && '연관 계열',r.entryNote].filter(Boolean);
        if (notes.length) info.append(hint(notes.join(' · ')));
        return info;
    }

    let active;
    function close() {
        active?.destroy();
        active = null;
    }
    function attach(data) {
        const root = document.getElementById('consultingPreparation');
        const session = data.session;
        if (!root || root.closest('[hidden][data-workspace-pane]') || !data.canPrepare || !session || data.caseId !== document.getElementById('consultingScheduleCaseId')?.value) return close();
        const scope = {caseId:data.caseId,sessionId:session.sessionId,sessionRevision:session.revision};
        const key = JSON.stringify(scope);
        if (active?.key === key) {
            if (!active.editing()) active.load();
            return;
        }
        close();
        active = workspace(root,key,scope);
        active.load();
    }
    window.consultingPreparation = {attach,close};
    window.addEventListener('pagehide',close);

    function workspace(root,key,scope) {
        let board, track = 1, group = 'ga', mode = 'grid', page = 0, filters = {}, request, poll, lastAuto = 0, disposed = false, saving = false;
        const dialog = node('dialog','dialog');
        dialog.classList.add('prep-ui');
        dialog.setAttribute('aria-labelledby','prepDialogTitle');
        document.body.append(dialog);
        dialog.addEventListener('cancel',e=>{ if (saving) e.preventDefault(); });
        dialog.addEventListener('close',()=>{ if (!dialog.open && !saving) { request?.abort(); dialog.replaceChildren(); } });
        root.hidden = false;
        function destroy() {
            disposed = true;
            request?.abort();
            clearTimeout(poll);
            dialog.close();
            dialog.remove();
            root.replaceChildren();
            root.hidden = true;
        }
        function sheet(label,back) {
            const heading = node('h3','title',label);
            heading.id = 'prepDialogTitle';
            const body = box('body');
            const bar = box('bar',back && button('이전',back),heading,button('닫기',()=>dialog.close()));
            dialog.replaceChildren(bar,body);
            if (!dialog.open) dialog.showModal();
            dialog.scrollTop = 0;
            heading.tabIndex = -1;
            heading.focus({preventScroll:true});
            return body;
        }
        function status(message,action) {
            const line = box('line',bold('상담 준비'),hint(message),action);
            line.setAttribute('role','status');
            root.replaceChildren(line);
        }
        async function send(op,payload,done) {
            request?.abort();
            const controller = request = new AbortController();
            const write = op === 'edit' || op === 'retry';
            saving = write;
            if (write) {
                root.inert = true;
                dialog.inert = true;
                (dialog.open ? dialog.querySelector('.prep-bar') : root).prepend(bold('저장 중…'));
            }
            const timer = setTimeout(()=>controller.abort(),27000);
            try {
                const result = await requestConsultingAdmin('counselor_'+op+'_preparation_board',
                    {...scope,...(op === 'get' || op === 'retry' ? {} : {revision:board.revision,resultId:board.resultId}),...payload},controller.signal);
                if (!disposed && request === controller && !controller.signal.aborted) done(result);
            } catch (error) {
                if (disposed || request !== controller || controller.signal.aborted && !write && op === 'search' && !dialog.open) return;
                if ([401,403,404].includes(error.status)) return close();
                if (['PREPARATION_PIN_CONFLICT','INVALID_PREPARATION_EDIT'].includes(error.code) && dialog.open) {
                    dialog.querySelector('.prep-bar strong')?.remove();
                    dialog.querySelector('.prep-alert')?.remove();
                    const notice = box('alert',error.message);
                    notice.setAttribute('role','alert');
                    dialog.querySelector('.prep-body').prepend(notice);
                    dialog.scrollTop = 0;
                    return;
                }
                dialog.close();
                if (error.code === 'PREPARATION_REVIEW') {
                    root.querySelector('.prep-alert')?.scrollIntoView({block:'center'});
                    return;
                }
                const changed = error.status === 409;
                const message = changed ? '다른 창이나 기초 자료에서 변경이 생겼어요. 최신 표를 확인하세요.'
                    : write ? '저장 여부를 확인하지 못했어요. 다시 불러와 확인하세요.' : '추천표를 불러오지 못했어요.';
                if (op === 'retry' && !changed) {
                    status('재계산 처리 상태를 다시 확인하고 있어요.',button('상태 새로고침',()=>load()));
                    poll = setTimeout(load,5000);
                    return;
                }
                status(message,button('다시 불러오기',()=>changed ? loadConsultingScheduleCandidates() : load()));
            } finally {
                clearTimeout(timer);
                if (request === controller) {
                    saving = false;
                    if (!disposed) root.inert = dialog.inert = false;
                }
            }
        }
        function recalculate(mode) {
            if (saving || disposed) return;
            clearTimeout(poll);
            status(mode==='auto'?'지연된 후보 계산을 자동으로 다시 시도하고 있어요.':'지원 후보를 다시 계산하고 있어요.');
            send('retry',{mode,...(board ? {resultId:board.resultId} : {})},()=>{
                poll=setTimeout(load,0);
            });
        }
        function load() {
            if (disposed || saving) return;
            clearTimeout(poll);
            if (document.hidden) { poll=setTimeout(load,15000); return; }
            status('추천표를 불러오고 있어요.');
            send('get',{},result=>{
                if (result.status === 'ready') { board = result; return render(); }
                board = null;
                const messages = {queued:'예약된 후보 계산을 기다리고 있어요.',working:'지원 후보를 계산하고 있어요.',
                    refreshing:'최신 성적과 전형 정보로 다시 계산해야 해요.',retry:'후보 계산을 다시 시도할 예정이에요.',
                    delayed:'여러 번 시도했지만 후보 계산이 끝나지 않았어요.',stalled:'후보 계산이 지연되고 있어요.',
                    missing:'이 상담의 후보 계산이 아직 등록되지 않았어요.',rebooked:'변경된 일정에 맞는 후보표가 없어요.',
                    damaged:'저장된 후보표를 확인할 수 없어요.',source_error:'기초조사서와 성적 검수 상태를 확인해 주세요.',
                    wrong_stage:'준비 자료의 운영 환경이 다릅니다. 운영 담당자에게 문의해 주세요.'};
                const step = {survey:'기초조사서 확인',catalog:'전형 목록 확인',calculator:'환산점수 계산',validation:'계산 결과 검증',storage:'후보표 저장'}[result.phase];
                const msg=[messages[result.status] || '준비 상태를 확인해주세요.',step && '중단 단계 · '+step,
                    result.attempts>0 && result.status!=='working' && '시도 '+result.attempts+'회',
                    result.retryIn>0 && '다음 시도까지 약 '+result.retryIn+'초'].filter(Boolean).join(' ');
                status(msg,box('line',button('상태 새로고침',load),
                    result.canRetry && button('후보 다시 계산',()=>recalculate('manual'))));
                if (result.autoRetry && Date.now()-lastAuto>=60000) {
                    lastAuto=Date.now();
                    return recalculate('auto');
                }
                if (result.status!=='wrong_stage') poll=setTimeout(load,15000);
            });
        }
        function save(action,reopen) {
            if (saving) return;
            send('edit',{action},result=>{
                board = result;
                if (action.type === 'criteria' || action.type === 'undo') { track = 1; filters = {}; page = 0; }
                const note = {pin:action.pinned?'고정했어요.':'고정을 풀었어요.',replace:'선택한 자리만 교체했어요.',undo:'직전 변경을 되돌렸어요.',
                    criteria:'조건을 저장하고 추천표를 다시 구성했어요.',acknowledge:'변경된 자료를 확인했어요.'}[action.type];
                render(note);
                if (reopen != null) { detail(reopen,note); }
                else { dialog.close(); root.querySelector('.prep-title')?.focus({preventScroll:true}); }
            });
        }
        function render(note) {
            const {profile:p,criteria:c,selected,locked} = board;
            if (track>c.tracks.length) track=1;
            const heading = node('h3','title','상담 준비',node('span','count',selected+'개 추천 · '+locked+'개 고정'));
            heading.tabIndex = -1;
            const tools = box('line',button('새로고침',load),button('후보 다시 계산',()=>recalculate('manual')),button('되돌리기',()=>save({type:'undo'}),'btn',!board.canUndo),
                button('추천 조건 변경',()=>conditions(),'primary'));
            const strategy = {safe:'안정 중심',balanced:'균형',challenge:'도전 중심'}[p.explicit.riskTolerance] || '전략 미확인';
            root.replaceChildren(box('between',heading,tools));
            if (note) { const done = box('done',note); done.setAttribute('role','status'); root.append(done); }
            if (board.outdated) root.append(box('alert',bold('자료 변경 · 고정 전형 확인'),
                ...board.rejected.map(r=>hint([r.university,r.unit,bands[r.band] || availability[r.availability]].filter(Boolean).join(' · '))),
                hint('현재 조건·판정에 맞는 고정만 유지했어요.'+(board.missing ? ' 제외 목록 중 '+board.missing+'개가 사라졌어요.' : '')),
                button('변경 확인',()=>save({type:'acknowledge'}))));
            const intake = p.explicit;
            root.append(hint([board.year+'학년도',board.verified?'성적 검수 완료':'성적 검수 전',board.preview && '미리보기',
                '계산 '+formatConsultingDate(board.createdAt),board.updatedAt && '수정 '+formatConsultingDate(board.updatedAt)].filter(Boolean).join(' · ')),
                box('line',bold(strategy),hint([p.stableChoiceInWishes === false && '지망 중 안정 없음',
                    intake.commuteLimit && ('통학 '+(intake.commuteLimit==='over_120'?'120분 초과':intake.commuteLimit+'분')),
                    intake.dormitoryAllowed != null && ('기숙사 '+(intake.dormitoryAllowed?'가능':'불가')),
                    intake.regionIds.length && '희망 '+intake.regionIds.map(area).join('·'),
                    p.inferredRegions.length && '지망 소재지 '+p.inferredRegions.map(area).join('·')].filter(Boolean).join('  ·  '))));
            const wishes = box('wishes');
            for (const w of p.wishes) {
                const dist = Object.entries(bands).filter(([b])=>w.eligibleBands[b]).map(([b,name])=>name+' '+w.eligibleBands[b]);
                const count = w.pending+w.review+w.ineligible;
                const b = button('',()=>search({rank:w.rank}),'wish');
                b.append(bold(w.rank+'지망  '+[w.university,w.track,w.region].filter(Boolean).join(' · ')+'  ›'),
                    hint([dist.join(' · '),count && '확인·보류·미충족 '+count].filter(Boolean).join(' · ') || '연결된 전형 없음'));
                wishes.append(b);
            }
            if (p.wishes.length) root.append(wishes);
            root.append(box('between',box('segment',toggle('추천표',mode==='grid',()=>{mode='grid';render();}),
                toggle('전체 목록',mode==='list',()=>{mode='list';render();})),button('전체 전형 검색',()=>search({}))),
                hint([c.order==='preference'?'선호 조건 우선':'합격 가능성 우선',c.regions.length?c.regions.map(area).join('·'):'전국',
                    c.exclude.length && c.exclude.length+'건 제외', '자격 확인 '+board.totals.review+'건'].filter(Boolean).join(' · ')));
            if (mode === 'list') return fullList();
            const tabs = box('tabs');
            (c.tracks.length ? c.tracks : [p.trackPreference==='unknown' && !board.revision ? '계열 미확인 · 전체' : '전체 계열'])
                .forEach((name,i)=>tabs.append(toggle((i+1)+'  '+name,track===i+1,()=>{track=i+1;render();})));
            const mobile = box('groups',...Object.keys(groups).map(k=>toggle(groups[k],group===k,()=>{group=k;render();})));
            const grid = box('grid',hint('모집군'),...Object.values(buckets).map(b=>bold(b)));
            for (const [id,label] of Object.entries(groups)) {
                grid.append(bold(label));
                board.cells.forEach((cell,i)=>{
                    if (cell.priority!==track || cell.group!==id) return;
                    const item = cell.rows[0], pinned = cell.rows.filter(r=>r.pinned).length;
                    const b = button('',()=>detail(i),'cell');
                    b.dataset.group = id === group ? 'shown':'other';
                    b.dataset.band = cell.risk;
                    b.setAttribute('aria-label',title(cell)+' 후보 '+cell.rows.length+'개');
                    b.append(box('between',node('span','risk',buckets[cell.risk]),hint((pinned?'고정 '+pinned+' · ':'')+cell.rows.length+' / 3  ›')));
                    if (item) b.append(bold(item.university),node('span','unit',item.unit),box('line',badge(item),bold(chance(item))));
                    else b.append(hint(reason[cell.reason] || '추천 없음'));
                    grid.append(b);
                });
            }
            const refs = board.references.filter(r=>r.track===(c.tracks[track-1] ?? null));
            root.append(tabs,mobile,grid);
            for (const ref of refs) {
                const card = box('ref',bold(groups[ref.group]+' · 적정 이상 없음'),hint('가까운 참고 후보'),
                    ...ref.rows.map(r=>hint(r.university+' · '+r.unit+'  '+bands[r.band]+'  '+chance(r)+'  '+delta(r)+'점')));
                card.dataset.group = ref.group === group?'shown':'other';
                root.append(card);
            }
        }

        function conditions(draft = structuredClone(board.criteria)) {
            const body = sheet('추천 조건 변경');
            body.append(hint('조사서 원본은 유지됩니다. 저장하면 고정한 후보를 남기고 나머지 자리를 다시 추천합니다.'));
            const order = select('추천 순서',{preference:'선호 조건 우선',probability:'추정 합격 가능성 우선'},draft.order);
            order.onchange = ()=>{draft.order=order.value;};
            const tracks = box('fields');
            for (let i=0;i<3;i++) {
                const name = (i+1)+'순위 계열';
                const el = select(name,{'':'선택 안 함',...list(board.options.tracks)},draft.tracks[i]);
                el.onchange = ()=>{draft.tracks[i]=el.value;};
                tracks.append(node('label','field',name,el));
            }
            body.append(node('label','field','추천 순서',order),bold('선호 계열'),hint('비워 두면 전체 계열에서 찾습니다.'),tracks,
                bold('대상 지역'),hint('여러 지역을 고를 수 있어요. 선택하지 않으면 전국입니다.'));
            const multi = box('areas');
            for (const id of board.options.regions) {
                const input = node('input');
                input.type = 'checkbox';
                input.checked = draft.regions.includes(id);
                input.onchange = ()=>{draft.regions=input.checked ? [...draft.regions,id] : draft.regions.filter(k=>k!==id);};
                multi.append(node('label','area',input,area(id)));
            }
            body.append(multi,bold('제외 조건 '+draft.exclude.length+'건'),hint('후보 상세에서 전형·모집단위·캠퍼스·대학을 구분해 제외할 수 있어요.'));
            const labels = {key:'전형',admissionUnitId:'모집단위',campusId:'캠퍼스',universityId:'대학'};
            for (const e of draft.exclude) {
                const idx = board.criteria.exclude.findIndex(r=>r.field===e.field && r.key===e.key);
                body.append(box('between',hint(labels[e.field]+' · '+board.excluded[idx]),button('제외 취소',()=>{
                    draft.exclude=draft.exclude.filter(item=>item!==e); conditions(draft);
                })));
            }
            const notice = box('warning');
            notice.setAttribute('role','alert');
            body.append(notice,box('foot',button('조사서 조건 복원',()=>conditions(structuredClone(board.defaults))),
                button('저장하고 재추천',()=>{
                    const choices = draft.tracks.filter(Boolean);
                    if (choices.length!==new Set(choices).size) { notice.textContent='계열은 중복 없이 선택해주세요.'; return; }
                    save({type:'criteria',criteria:{...draft,tracks:choices}});
                },'primary')));
        }
        function exclude(row,back) {
            const body = sheet('추천에서 제외',back);
            body.append(facts(row),hint('선택한 범위만 제외하고 고정하지 않은 자리를 다시 선정합니다.'));
            const field = select('제외 범위',{key:'이 전형만',admissionUnitId:'이 모집단위 전체',campusId:'이 캠퍼스 전체',universityId:'이 대학 전체'});
            body.append(node('label','field','제외 범위',field),box('foot',button('제외하고 재추천',()=>{
                const c = board.criteria;
                save({type:'criteria',criteria:{...c,exclude:[...c.exclude,{key:row.key,field:field.value}]}});
            },'primary')));
        }
        function detail(i,note,focusKey) {
            const c = board.cells[i];
            const body = sheet(title(c));
            if (note) {
                const done = box('done',note,board.canUndo && button('직전 변경 되돌리기',()=>save({type:'undo'},i)));
                done.setAttribute('role','status'); body.append(done);
            }
            body.append(hint('추천 '+c.rows.length+'개 · 교체 가능 '+c.remaining+'개'+(c.reason?' · '+reason[c.reason]:'')));
            if (c.explanation) body.append(node('details','reason',node('summary',null,'추천 근거'),hint(c.explanation.strategy),hint(c.explanation.score),hint(c.explanation.comparison)));
            c.rows.forEach((r,position)=>{
                const choice = {cell:i,key:r.key,position};
                const item = facts(r);
                item.append(box('line',button(r.pinned?'고정 해제':'고정',()=>save({type:'pin',...choice,pinned:!r.pinned},i),r.pinned?'switch':'btn'),
                    button('재추천',()=>search({cell:i},choice),'primary',r.pinned || !c.remaining),
                    button('직접 교체',()=>search({},choice),'btn',r.pinned),
                    button('제외',()=>exclude(r,()=>detail(i)),'btn',r.pinned)));
                if (r.key===focusKey) item.classList.add('prep-highlight');
                body.append(item);
            });
            if (focusKey) body.querySelector('.prep-highlight')?.scrollIntoView({block:'center'});
            if (!c.rows.length) body.append(box('alert','이 칸에 넣을 수 있는 전형이 없어요. 다른 조건으로 찾거나 전체 자료를 확인하세요.'));
            body.append(box('line',button('해당 군 전체 검색',()=>search({group:c.group},null,()=>detail(i))),button('추천 조건 변경',()=>conditions())));
        }
        function compare(row,choice,back) {
            const matching = row.targets.includes(choice?.cell);
            const body = sheet('전형 교체',back);
            if (!matching && choice) body.append(box('alert','기존 자리와 군·계열·판정이 달라요. 아래 칸으로 이동해 교체할 자리를 골라주세요.'));
            body.append(bold('새 후보'),facts(row));
            for (const i of (matching?[choice.cell]:row.targets)) {
                const c = board.cells[i];
                body.append(bold(title(c)));
                c.rows.forEach((r,position)=>{
                    if (matching && position !== choice.position) return;
                    if (!matching) {
                        body.append(button(r.university+' · '+r.unit+'  '+chance(r)+(r.pinned?'  고정됨':'  비교하기'),()=>
                            compare(row,{cell:i,key:r.key,position},back),'choice',r.pinned));
                        return;
                    }
                    body.append(bold('교체할 기존 후보'),facts(r),box('foot',button('취소',back),
                        button('이 자리만 교체',()=>save({type:'replace',...choice,candidate:row.key},i),'primary',r.pinned)));
                });
            }
        }
        function commonFilters(state,lookup) {
            const fields = {group:select('모집군',{'':'전체 군',...groups},state.group),band:select('판정',{'':'전체 판정',...bands},state.band),
                track:select('계열',{'':'전체 계열',...list(board.options.tracks)},state.track),
                region:select('지역',{'':'전국',...list(board.options.regions,area)},state.region)};
            const text = node('input','input');
            text.type='search'; text.maxLength=80; text.value=state.text || ''; text.placeholder='대학·학과·전형 검색';
            text.setAttribute('aria-label','대학·학과·전형 검색');
            const form = node('form','filters');
            const submit = button('검색',()=>{},'primary'); submit.type='submit';
            form.onsubmit = e=>{
                e.preventDefault();
                lookup({...Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el.value])),text:text.value});
            };
            return {fields,text,submit,form};
        }
        function pager(container,index,total,limit,navigate) {
            if (total<=limit) return;
            container.append(box('pager',button('이전 쪽',()=>navigate(index-1),'btn',!index),
                hint((index+1)+' / '+Math.ceil(total/limit)),button('다음 쪽',()=>navigate(index+1),'btn',(index+1)*limit>=total)));
        }
        function search(query,choice=null,back=null) {
            const targeted = query.cell != null;
            const body = sheet(targeted ? '같은 칸 재추천' : query.rank ? query.rank+'지망 전형' : '전체 전형 검색',back || (choice && (()=>detail(choice.cell))));
            const refresh = q=>search(q,choice,back);
            if (choice) {
                const old = board.cells[choice.cell].rows[choice.position];
                body.append(hint('교체 대상 · '+title(board.cells[choice.cell])+' · '+old.university+' '+old.unit));
            }
            if (!targeted) {
                const {fields,text,submit,form} = commonFilters(query,values=>refresh({...values,rank:query.rank || 0}));
                fields.availability = select('지원 자격',{'':'모든 자격',...availability},query.availability);
                form.append(...Object.values(fields),box('query',text,submit),button('검색 초기화',()=>refresh({})));
                body.append(form,hint('검색은 저장한 조건을 바꾸지 않아요. 현재 조건에 맞는 추천 가능 전형만 교체할 수 있어요.'));
            }
            const results = box('results',hint('후보를 찾고 있어요.'));
            body.append(results);
            send('search',{query},data=>{
                if (!dialog.open || !results.isConnected) return;
                results.replaceChildren(bold(data.total ? data.total+'개 전형'+(targeted?' · 추천 순서':' · 추정 합격 가능성 순'):'일치하는 전형이 없어요.'));
                for (const row of data.rows) {
                    const item = facts(row);
                    if (row.selected) item.append(hint('현재 추천표에 포함'));
                    else if (row.targets.length) {
                        const here = !choice || row.targets.includes(choice.cell);
                        item.append(button(here?(choice?'교체 전후 비교':'교체할 자리 선택'):'맞는 칸 보기',
                            ()=>compare(row,choice,()=>refresh(query)),'primary'),
                            button('제외 조건 추가',()=>exclude(row,()=>refresh(query))));
                    } else if (row.availability==='eligible') item.append(hint('저장한 조건 밖 · '+row.tracks.join(' / ')),button('추천 조건 변경',()=>conditions()));
                    results.append(item);
                }
                pager(results,data.page,data.total,data.limit,n=>refresh({...query,page:n}));
                if (targeted) results.append(button('전체에서 직접 찾기',()=>refresh({})));
            });
        }
        function fullList() {
            const {fields,text,submit,form} = commonFilters(filters,values=>{filters=values;page=0;render();});
            fields.fixed=select('고정 여부',{'':'고정 여부',yes:'고정만',no:'미고정만'},filters.fixed);
            const sorts = {default:'표 순서',percent:'합격 가능성 높은 순',low:'합격 가능성 낮은 순',university:'대학명',unit:'학과명',
                group:'모집군',track:'계열',region:'지역',band:'위험도',admission:'전형명',capacity:'모집 인원 많은 순',pinned:'고정 우선'};
            fields.order=select('정렬',sorts,filters.order || 'default');
            form.append(...Object.values(fields),box('query',text,submit),button('필터 초기화',()=>{filters={};page=0;render();}));
            const {order,region,fixed,band,track:field,group:g} = filters;
            const words = (filters.text || '').toLowerCase().trim().split(/\s+/);
            const rows = board.cells.flatMap((c,i)=>c.rows.map(r=>({...r,cell:i,track:c.track,region:r.regions.map(area).join('·')})))
                .filter(r=>(!g || g===r.group) && (!field || (r.track ? r.track===field : r.tracks.includes(field)))
                    && (!region || r.regions.includes(region)) && (!band || r.band===band) && (!fixed || r.pinned===(fixed==='yes'))
                    && words.every(w=>[r.university,r.campus,r.unit,r.admission].join(' ').toLowerCase().includes(w)));
            if (order && order!=='default') rows.sort((a,b)=>{
                if (['capacity','percent','pinned'].includes(order)) return (b[order]??-1)-(a[order]??-1);
                if (order==='low') return a.percent-b.percent;
                if (order==='band' || order==='group') {
                    const keys = Object.keys(order==='band'?bands:groups);
                    return keys.indexOf(a[order])-keys.indexOf(b[order]);
                }
                return String(a[order]).localeCompare(String(b[order]),'ko');
            });
            page = Math.max(0,Math.min(page,Math.ceil(rows.length/12)-1));
            root.append(form,hint('추천 '+rows.length+'개 · 전형을 선택해 고정하거나 교체하세요. 점수는 같은 전형의 예상선과 비교하세요.'));
            const table = node('table','table');
            table.setAttribute('aria-label','추천 전형 목록');
            const columns = ['군 · 계열','대학 · 모집단위','판정 · 추정 가능성','환산점수','예상선','차이','모집 인원'];
            table.append(node('thead',null,node('tr',null,...columns.map(k=>node('th',null,k)))));
            const body = node('tbody');
            for (const r of rows.slice(page*12,page*12+12)) {
                const contents = [groups[r.group]+' · '+(r.track || '전체'),
                    box('school',button((r.pinned?'고정 · ':'')+r.university+' · '+r.unit,()=>detail(r.cell,null,r.key),'link'),hint([r.region,r.campus,r.admission].filter(Boolean).join(' · '))),
                    box('line',badge(r),bold(chance(r))),personal(r),lineScore(r),delta(r),seats(r)];

                body.append(node('tr',null,...contents.map((v,i)=>{const el=node('td',null,v);el.dataset.label=columns[i];return el;})));
            }
            table.append(body);
            if (rows.length) root.append(table);
            pager(root,page,rows.length,12,n=>{page=n;render();root.querySelector('.prep-filters select').focus();});
        }
        return {key,load,destroy,editing:()=>dialog.open || saving};
    }
})();
