import { ScoreKey, ScoreRow } from './WrittenScoreList.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getChatBoard, retryChatBoard, searchChatBoard } from '../written-session-api.js';
import { area, bands, groups, availability, emptyFilters, quickSearch, eligible, comparisonOnly, recommended, conditions,
  targets, distribution, evidence, gap, confirmed, appendEvidence } from '../written-candidates.js';

const Button = ({children,...props}) => <button type="button" {...props}>{children}</button>;
const groupKeys=Object.keys(groups);
const statusText = {
  queued:'예약된 후보 계산을 기다리고 있어요.', working:'전형별 점수를 계산하고 있어요.',
  retry:'후보 계산을 마치지 못해 다시 시도할 예정이에요.', delayed:'여러 번 시도했지만 후보 계산이 끝나지 않았어요.',
  stalled:'후보 계산이 지연되고 있어요.', missing:'이 상담의 후보 계산이 아직 등록되지 않았어요.',
  rebooked:'변경된 상담 일정에 맞는 후보표가 없어요.', refreshing:'최신 성적과 전형 정보로 다시 계산해야 해요.',
  damaged:'저장된 후보표를 확인할 수 없어 재계산이 필요해요.', source_error:'기초조사서와 성적 검수 상태를 확인해 주세요.',
  wrong_stage:'상담과 준비 자료의 환경이 달라요. 운영 담당자에게 문의해 주세요.'
};
function progressText(data) {
  const step = {survey:'기초조사서 확인',catalog:'전형 목록 확인',calculator:'환산점수 계산',validation:'계산 결과 검증',storage:'후보표 저장'}[data.phase];
  return [statusText[data.status] || '준비 상태를 확인해 주세요.',step && '중단 단계 · '+step,
    data.attempts>0 && data.status!=='working' && '시도 '+data.attempts+'회',
    data.retryIn>0 && '다음 시도까지 약 '+data.retryIn+'초'].filter(Boolean).join(' ');
}
function Select({title,items,value,change,all}) {
  return <label>{title}<select value={value} onChange={e=>change(e.target.value)}>
    {all && <option value="">{all}</option>}
    {Object.entries(items).map(([id,name])=><option key={id} value={id}>{name}</option>)}
  </select></label>;
}

function QueryForm({board,full,filters,search,lookup,onSchool}) {
  const [values,setValues]=useState(filters);
  const field=(key,title,items,all)=><Select {...{items,title,all}} value={values[key]} change={v=>setValues({...values,[key]:v})}/>;
  return <form className="sc-picks-search" onSubmit={e=>{e.preventDefault();search({...values,page:0});}}>
    <div className="sc-picks-row">
      <input type="search" aria-label="대학·학과·전형 검색" placeholder="대학·학과·전형" maxLength={80} value={values.text} onChange={e=>setValues({...values,text:e.target.value})}/>
      <button type="submit" className="sc-picks-primary">검색</button>
      <Button aria-label="입력한 대학 비교" disabled={!values.text.trim()} onClick={()=>onSchool(values.text.trim())}>대학 비교</Button>
    </div>
    <details className="sc-picks-filter">
      <summary>조건 검색 · {[filters.rank?filters.rank+'지망':'',groups[filters.group],filters.track,filters.region && area(filters.region),bands[filters.band],
        full && ({women:'여대',regional:'지방 거점국립대'})[filters.schoolSet],full && (availability[filters.availability]||'전체 자격')].filter(Boolean).join(' · ') || '전체'}</summary>
      {!!board.profile.wishes.length && <div className="sc-picks-row">
        {board.profile.wishes.map(w=><Button key={w.rank} aria-pressed={full && filters.rank===w.rank}
          onClick={()=>lookup({rank:w.rank,availability:''})}>{w.rank}지망 {w.university || w.track || '확인'}</Button>)}
      </div>}
      <div className="sc-picks-quick">
        {quickSearch.map(([label,q])=><Button key={label} onClick={()=>lookup(q)}>{label}</Button>)}
      </div>
      {!full && <div className="sc-picks-row">{board.criteria.tracks.map((t,i)=>
        <Button key={t} aria-pressed={filters.track===t} onClick={()=>search({...filters,track:filters.track===t?'':t,page:0})}>{i+1} {t}</Button>)}</div>}
    <div className="sc-picks-fields">
      {field('group','모집군',groups,'전체 군')}
      {field('band','판정',bands,'전체 판정')}
      {field('track','계열',Object.fromEntries(board.options.tracks.map(t=>[t,t])),'전공 무관')}
      {field('region','지역',Object.fromEntries(board.options.regions.map(r=>[r,area(r)])),'전국')}
      {full && field('schoolSet','학교 범위',{women:'여대',regional:'지방 거점국립대'},'전체 대학')}
      {full && field('availability','지원 자격',availability,'전체 자격')}
    </div>
      <div className="sc-picks-row">
        <Button onClick={()=>{setValues(emptyFilters);search({...emptyFilters});}}>초기화</Button>
        <button type="submit" className="sc-picks-primary">조건 적용</button>
      </div>
    </details>
  </form>;
}

function Facts({row,sent,compact}) {
  const ok=eligible(row);
  const compare=comparisonOnly(row);
  const label=compare ? ['비교용',bands[row.band],row.percent+'%'].filter(Boolean).join(' · ') : availability[row.availability];
  return <>
    <div className="sc-picks-tags">
      <span>{groups[row.group]}</span>
      <span data-level={ok?row.band:'hold'}>{row.excluded?'제외 조건':ok?bands[row.band]+' · '+row.percent+'%':label || '확인 필요'}</span>
      {row.pinned && <span>고정</span>}{sent && <span>전송 확인</span>}
    </div>
    {!compact && <strong>{row.university} · {row.unit}</strong>}
    <small>{[row.campus,row.regions.map(area).join('·'),row.admission,row.slot || row.tracks.join('·')].filter(Boolean).join(' · ')}</small>
    {(ok || compare) && <div className="sc-picks-metrics">
      <span>{row.scoreScope==='csat_component'?'수능 반영점수':'환산점수'}<b>{row.scoreDisplay}</b></span>
      <span>예상 합격선<b>{row.passDisplay}</b></span><span>차이<b>{gap(row)}</b></span>
    </div>}
    {(ok || compare) && conditions(row).map(text=><small key={text}>{text}</small>)}
    {row.entryNote && <small>{row.entryNote}</small>}
    {compare && <small>{row.band?'추정 가능성은 비교용입니다. 지원 자격을 따로 확인해 주세요.':'비교 기준에 따라 지원 단계가 달라져 추정 가능성만 표시합니다.'}</small>}
    {!ok && !compare && <small>{row.excluded?'학생 상세에서 제외한 전형입니다.':'자격과 판정을 확인하기 전에는 조합에 넣을 수 없어요.'}</small>}
  </>;
}

function CandidateWorkspace({binding,scope,board,active,messages,draft,canCompose,onAppend,onSchool,onStale}) {
  const [view,setView]=useState('board'), [filters,setFilters]=useState(emptyFilters);
  const [result,setResult]=useState(null), [version,retry]=useState(0);
  const [combo,setCombo]=useState({}), [target,setTarget]=useState(targets[board.profile.explicit.riskTolerance]?board.profile.explicit.riskTolerance:'balanced');
  const [swap,setSwap]=useState(null), [preview,setPreview]=useState(null), [notice,setNotice]=useState('');
  const [checking,setChecking]=useState(false);
  const verification=useRef(null), top=useRef(null);
  const full=view==='all', comparing=view==='combo';
  const rows=useMemo(()=>recommended(board,filters),[board,filters]);
  const choices=groupKeys.map(g=>combo[g]?.row).filter(Boolean);
  const marked=r=>confirmed(messages,scope.sessionId,r);
  const outdated=board.rejected.length>0 || board.missing>0;
  const shown=full?result?.rows || []:rows.slice(filters.page*12,filters.page*12+12);
  const total=full?result?.total:rows.length;
  React.useLayoutEffect(()=>{
    if(!active) return;
    return ()=>{ verification.current?.abort(); verification.current=null; };
  },[active]);
  useEffect(()=>{
    if (!active) {setChecking(false);setPreview(null);setSwap(null);setNotice('');}
  },[active]);
  useEffect(()=>{
    if (!active || !full) return;
    const controller=new AbortController();
    setResult(null);
    searchChatBoard(binding,scope,board,filters,controller.signal).then(res=>{
      if(controller.signal.aborted) return;
      if (res.ok && Array.isArray(res.data.rows)) setResult(res.data);
      else if ([401,403,404,409].includes(res.status)) onStale(res.status);
      else setResult({error:true});
    }).catch(()=>{if(!controller.signal.aborted)setResult({error:true});});
    return ()=>controller.abort();
  },[binding,scope,board,full,filters,active,onStale,version]);
  function move(next,query) {
    verification.current?.abort();
    verification.current=null;
    setChecking(false);
    setPreview(null);setSwap(null);setNotice('');
    if (query) { setFilters(query); setResult(null); }
    setView(next);
    top.current?.scrollTo(0,0);
  }
  const lookup=values=>move('all',{...emptyFilters,...values});
  const current=view==='board';
  const unchecked=choices.filter(row=>!combo[row.group].intent).length;
  const goal=distribution(targets[target]), actual=distribution(choices.map(r=>r.band));
  const body=preview?.map(row=>evidence(row,board)).join('\n\n') || '';
  const next=appendEvidence(draft,body);
  const canUse=canCompose && !outdated;
  const openPreview=items=>{setPreview(items);setNotice('');top.current.scrollTop=0;};
  async function insert() {
    if(!next || !canUse || verification.current) return;
    const controller=verification.current=new AbortController();
    setChecking(true);setNotice('');
    try {
      const res=await searchChatBoard(binding,scope,board,{keys:preview.map(r=>r.key)},controller.signal);
      if(controller.signal.aborted) return;
      if(!res.ok) {
        if([401,403,404,409].includes(res.status)) onStale(res.status);
        else setNotice('전형을 확인하지 못했어요. 다시 시도해 주세요.');
        return;
      }
      const fresh=res.data.rows;
      if(fresh.length!==preview.length || fresh.some((r,i)=>r.key!==preview[i].key || !eligible(r) || evidence(r,board)!==evidence(preview[i],board))) return onStale(409);
      if(!onAppend(draft,body)) setNotice('입력 내용이 바뀌었어요. 확인 후 다시 넣어주세요.');
    } catch { if(!controller.signal.aborted)setNotice('확인 중 연결이 끊겼어요. 다시 시도해 주세요.'); }
    finally { if(!controller.signal.aborted){verification.current=null;setChecking(false);} }
  }
  function choose(row) {
    setCombo({...combo,[row.group]:{row,intent:''}});
    setSwap(null);setNotice(groups[row.group]+'에 담았어요. 다른 군은 그대로 유지됩니다.');
  }
  function candidate(row) {
    const old=combo[row.group]?.row;
    const ready=eligible(row) || comparisonOnly(row);
    const hint=[row.pinned && '고정',marked(row) && '전송 확인',old?.key===row.key && '담김',comparisonOnly(row) && '비교용'].filter(Boolean).join(' · ');
    return <article key={row.key}>
      <ScoreRow title={[groups[row.group], row.university, row.unit].filter(Boolean).join(' · ')}
        hint={hint} band={ready ? row.band : null} delta={ready ? gap(row) : row.excluded ? '제외 조건' : availability[row.availability] || '확인 필요'}>
      <Facts row={row} sent={marked(row)} compact />
      {eligible(row) && <div className="sc-picks-row">
        <Button onClick={()=>openPreview([row])}>근거 보기</Button>
        <Button className="sc-picks-primary" disabled={old?.key===row.key || outdated}
          onClick={()=>old?setSwap(row):choose(row)}>{old?.key===row.key?'담김':old?'교체 비교':groups[row.group]+'에 담기'}</Button>
      </div>}
      {swap?.key===row.key && <div className="sc-picks-replace">
        <b>현재 {groups[row.group]} 후보</b><Facts row={old}/>
        <div className="sc-picks-row"><Button onClick={()=>setSwap(null)}>취소</Button>
          <Button className="sc-picks-primary" onClick={()=>choose(row)}>이 군만 교체</Button></div>
      </div>}
      </ScoreRow>
    </article>;
  }
  return <>
    <nav aria-label="지원 후보 보기">
      <Button aria-pressed={current} onClick={()=>move('board',emptyFilters)}>추천표 {board.selected}</Button>
      <Button aria-pressed={full} onClick={()=>lookup({})}>전체 전형</Button>
      <Button aria-pressed={comparing} onClick={()=>move('combo')}>조합 {choices.length}/3</Button>
    </nav>
    <div className="sc-picks-body" ref={top}>
      <fieldset disabled={checking}>
        {outdated && <p role="alert">변경된 고정·제외 내역을 학생 상세에서 먼저 확인해 주세요.</p>}
        {notice && <p role="status">{notice}</p>}
        {preview ? <section className="sc-picks-proof">
          <Button onClick={()=>{setPreview(null);setNotice('');}}>← 돌아가기</Button>
          <h3>학생에게 보여줄 근거</h3>
          <p>{body}</p>
          <small>기존 입력문 뒤에 추가합니다. 검토 후 직접 전송하세요.</small>
          {!canCompose && <small>채팅 입력이 가능한 시간에 사용할 수 있어요.</small>}
          {!next && <small>{draft.includes(body)?'이미 입력창에 있는 문장입니다.':'추가하면 2,000자를 넘어요. 입력문을 줄여주세요.'}</small>}
          <Button className="sc-picks-primary" disabled={!canUse || !next} onClick={insert}>{checking?'자료 확인 중…':'입력창에 넣기'}</Button>
        </section> : comparing ? <>
          <Select title="목표 조합" items={Object.fromEntries(Object.entries(targets).map(([k,v])=>[k,distribution(v)]))} value={target} change={setTarget}/>
          <p className="sc-picks-summary">현재 {actual || '선택 없음'} · {choices.length<3?'미선택 '+(3-choices.length)+'군':goal===actual?'목표와 일치':'목표와 다름'}</p>
          <small>등록 의향 미확인 {unchecked}곳 · 조합은 이 상담창에만 유지됩니다.</small>
          {groupKeys.map(g=>{
            const row=combo[g]?.row;
            return <article key={g} className="sc-picks-card">
              {row ? <><Facts row={row} sent={marked(row)}/>
                <Select title={groups[g]+' 등록 의향'} items={{yes:'등록 의향 있음',maybe:'고민 중',no:'의향 없음'}} all="미확인" value={combo[g].intent}
                  change={intent=>setCombo({...combo,[g]:{row,intent}})}/>
                <div className="sc-picks-row"><Button onClick={()=>openPreview([row])}>근거 보기</Button>
                  <Button onClick={()=>lookup({group:g})}>다른 후보</Button><Button onClick={()=>setCombo({...combo,[g]:null})}>빼기</Button></div></>
                : <Button onClick={()=>lookup({group:g})}>+ {groups[g]} 후보 찾기</Button>}
            </article>;
          })}
          <Button className="sc-picks-primary" disabled={!choices.length} onClick={()=>openPreview(choices)}>조합 근거 보기</Button>
        </> : <>
          <QueryForm key={view+JSON.stringify(filters)} board={board} filters={filters} full={full} lookup={lookup} onSchool={onSchool} search={values=>move(view,values)}/>
          <div className="sc-picks-results">
            {full && !result ? <p role="status">전체 계산 결과를 검색하고 있어요.</p> : result?.error && full
              ? <Button onClick={()=>retry(v=>v+1)}>검색 다시 시도</Button>
              : <>
                <strong>{total}개 전형 · {full?'추정 가능성순':'고정·선호 계열 우선'} · 합격선 대비</strong>
                {!!shown.length && <ScoreKey />}
                {shown.map(candidate)}
                {!shown.length && <p>일치하는 전형이 없어요. <Button onClick={()=>lookup({availability:''})}>전체 조건으로 보기</Button></p>}
                {total>12 && <div className="sc-picks-row">
                  <Button disabled={!filters.page} onClick={()=>move(view,{...filters,page:filters.page-1})}>이전 쪽</Button>
                  <span>{filters.page+1} / {Math.ceil(total/12)}</span>
                  <Button disabled={(filters.page+1)*12>=total} onClick={()=>move(view,{...filters,page:filters.page+1})}>다음 쪽</Button>
                </div>}
              </>}
          </div>
        </>}
      </fieldset>
    </div>
  </>;
}

export default function WrittenCandidates({binding,session,active,close,...props}) {
  const {caseId,sessionId,revision}=session;
  const scope=useMemo(()=>({caseId,sessionId,sessionRevision:revision}),[caseId,sessionId,revision]);
  const [board,setBoard]=useState(null), [status,setStatus]=useState(''), [attempt,retry]=useState(0);
  const [canRetry,setCanRetry]=useState(false),[busy,setBusy]=useState(false);
  const command=useRef(null), lastAuto=useRef(0);
  const stale=React.useCallback(code=>{
    setCanRetry(false);setBoard(null);
    setStatus(code===409?'추천표나 상담 정보가 바뀌었어요. 최신 자료를 확인해 주세요.':'담당자 권한을 다시 확인해 주세요.');
  },[]);
  useEffect(()=>{
    if(!active) {setStatus('상담 준비표를 확인하고 있어요.');return;}
    const controller=new AbortController();
    const signal=controller.signal;
    let timer;
    const again=(ms=15000)=>{clearTimeout(timer);timer=setTimeout(()=>load(),ms);};
    async function load(mode,resultId) {
      clearTimeout(timer);
      if(signal.aborted) return;
      if(!mode && document.hidden) return again();
      try {
        if(mode) {
          setBusy(true);setCanRetry(false);
          setStatus(mode==='auto'?'지연된 후보 계산을 자동으로 다시 시도하고 있어요.':'지원 후보를 다시 계산하고 있어요.');
          const retryResult=await retryChatBoard(binding,scope,mode,resultId,signal);
          if(signal.aborted) return;
          setBusy(false);
          if(!retryResult.ok) {
            if([401,403,404,409].includes(retryResult.status)) return stale(retryResult.status);
            setStatus('재계산 요청 결과를 확인하지 못했어요. 처리 상태를 다시 확인하고 있어요.');
            return again(5000);
          }
        }
        const res=await getChatBoard(binding,scope,signal);
        if(signal.aborted) return;
        if(!res.ok) {
          if([401,403,404,409].includes(res.status)) return stale(res.status);
          throw new Error();
        }
        if(res.data.status!=='ready') {
          setBoard(null);setStatus(progressText(res.data));setCanRetry(res.data.canRetry===true);
          if(!mode && res.data.autoRetry && Date.now()-lastAuto.current>=60000) {
            lastAuto.current=Date.now();
            return load('auto');
          }
          if(res.data.status!=='wrong_stage') again();
          return;
        }
        if (!Array.isArray(res.data.cells) || !res.data.profile?.wishes || !res.data.resultId) throw new Error();
        setBoard(res.data);setStatus('');setCanRetry(true);
      } catch { if(!signal.aborted){setBusy(false);setStatus('추천표를 불러오지 못했어요. 잠시 후 다시 확인합니다.');again();} }
    }
    const manual=command.current;command.current=null;
    setBusy(false);setCanRetry(false);setStatus('상담 준비표를 확인하고 있어요.');
    void load(manual?'manual':undefined,manual?.resultId);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[scope,binding,active,attempt,stale]);
  function requestAgain() {
    if(busy || !canRetry) return;
    command.current={resultId:board?.resultId};
    setCanRetry(false);retry(n=>n+1);
  }
  return <aside className="sc-picks" aria-label="담당자 지원 후보" hidden={!active}>
    <header><div><h2>지원 후보</h2><small>{board && !status ? [board.year+'학년도',board.verified?'성적 검수 완료':'성적 검수 전',board.preview && '미리보기'].filter(Boolean).join(' · '):'담당자 전용'}</small></div>
      <Button disabled={busy} onClick={()=>retry(n=>n+1)}>새로고침</Button><Button onClick={close}>닫기</Button>
    </header>
    {status && <p role="status">{status}{canRetry && !busy && <><br/><Button onClick={requestAgain}>후보 다시 계산</Button></>}</p>}
    {board && <div className="sc-picks-workspace" hidden={!!status}>
      <CandidateWorkspace key={board.resultId+':'+board.revision} {...{binding,board,scope,...props}} active={active && !status} onStale={stale}/>
    </div>}
  </aside>;
}
