let consultingReportFacts = null;
let consultingReportFactsBusy = false;
let consultingReportFactsGeneration = 0;
const reportFactsNode = id => document.getElementById(id);
const reportFactNumber = n => Number.isFinite(n) ? n.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) : '—';
const reportCalculationNumber = (r, kind, value) => {
    if (!Number.isFinite(value) || r.status !== 'calculator_estimate'
        || !['standard', 'score', 'cut', 'both'].includes(r.displayPrecision)) return reportFactNumber(value);
    const full = r.displayPrecision === kind || r.displayPrecision === 'both';
    return value.toLocaleString('ko-KR', { minimumFractionDigits: 2, maximumFractionDigits: full ? 20 : 2, roundingMode: 'trunc' });
};
const reportFactDelta = n => `${n >= 0.005 ? '+' : ''}${reportFactNumber(Math.abs(n) < 0.005 ? 0 : n)}점`;
const reportFactBandLabels = { stable: '안정', appropriate: '적정', neutral: '중립', challenge: '도전', risky: '위험' };
function reportFactIndexReady(fact) {
    const p = fact.possibility, lines = fact.referenceLines;
    return p?.contractVersion === 'cut-reference-public-v1' && p.policyVersion === 'cut-reference-possibility-1.0.0'
        && p.status === 'available' && p.validationState === 'passed' && p.basis === 'cut_reference_heuristic'
        && p.empiricallyCalibrated === false && p.probability === null && p.reasonCodes?.length === 0
        && p.admissionUnitId === fact.admissionUnitId && Number.isInteger(p.index?.points) && p.index.points >= 1 && p.index.points <= 99
        && Number.isFinite(fact.possibilityPoint) && p.index.points === Math.floor(fact.possibilityPoint)
        && reportFactBandLabels[p.riskBand] && p.riskBand === fact.reportRisk?.band
        && /^sha256:[a-f0-9]{64}$/.test(p.publicationDigest || '') && /^sha256:[a-f0-9]{64}$/.test(p.referenceDigest || '')
        && Number.isFinite(lines?.passLine) && Number.isFinite(lines?.registered70Line) && lines.passLine < lines.registered70Line
        && lines.sourceYear === p.sourceYear && lines.targetYear === p.targetYear && p.targetYear === 2027
        && Number.isInteger(p.sourceYear) && p.sourceYear >= 2000 && p.sourceYear <= p.targetYear;
}
function reportFactPossibility(fact) {
    return reportFactIndexReady(fact) ? `약 ${fact.possibility.index.points}점 / 100` : '판단 보류';
}
function reportFactProbability(fact) {
    if (!Object.hasOwn(fact, 'forecast')) return fact.probability ? reportFactNumber(fact.probability.point) + '%' : '판단 보류';
    const f = fact.forecast, p = f?.probability;
    if (!fact.probability || f?.status !== 'available' || f.validationState !== 'passed' || f.riskBand !== fact.reportRisk?.band || !p || !Number.isInteger(p.percent) || p.percent < 1 || p.percent > 99) return '판단 보류';
    return p.qualifier === 'less_than' && p.percent === 1 ? '1% 미만' : p.qualifier === 'more_than' && p.percent === 99 ? '99% 초과' : p.qualifier === 'approximate' ? `약 ${p.percent}%` : '판단 보류';
}
const reportFactGroups = { ga: '가군', na: '나군', da: '다군', other: '별도 지원 제도' };
const reportFactsDataMessages = {
    REPORT_ADMISSION_STATUS_UNAVAILABLE: '입시자료 상태를 확인하지 못했습니다.',
    REPORT_DATA_RELEASE_NOT_READY: '승인된 입시자료가 아직 연결되지 않아 계산을 기다리고 있습니다. 상담 정리는 계속 저장할 수 있습니다.',
    REPORT_NUMERICAL_BACKEND_UPDATE_REQUIRED: '보고서 공통 계산 기준을 확인하지 못했습니다. 기능 적용 상태를 확인해주세요.'
};
const reportFactsWaitingCodes = workspace => Array.isArray(workspace?.calculationBlockers) ? workspace.calculationBlockers.filter(code => Object.hasOwn(reportFactsDataMessages, code)) : [];
const reportAdmissionUnavailable = workspace => reportFactsWaitingCodes(workspace).includes('REPORT_ADMISSION_STATUS_UNAVAILABLE');
const reportFactReasons = {
    ADMISSION_DATA_NOT_CONFIGURED: '활성 입시자료 연결이 필요합니다.', ACTIVE_DATA_RELEASE_NOT_FOUND: '해당 학년도의 승인된 입시자료가 없습니다.',
    KOREAN_HISTORY_GRADE_REQUIRED: '한국사 등급 검수가 필요합니다.', OFFICIAL_GRADE_MISSING: '영어·한국사·선택 외국어 등급을 확인해주세요.',
    ELIGIBILITY_UNCONFIRMED_OR_NOT_MET: '응시 자격이 맞지 않거나 추가 검수가 필요한 후보', CONVERSION_OR_IDENTITY_UNAVAILABLE: '환산식·공식 점수·대학 정보를 확인해야 하는 후보',
    EXCLUDED_BY_CONFIRMED_CONDITION: '확인된 지원 제외 조건에 해당하는 후보', EDUCATION_REGIME_UNCONFIRMED: '4년제·전문대 지원 제도 구분이 필요한 후보',
    MEDICAL_PATH_REQUIRES_CONSENT: '의료계열 검토 의향이 미확인되어 A/B에서 제외한 후보',
    HARD_EXCLUSION_UNRESOLVED: '필수 제외 후보를 자료와 정확히 연결하지 못했습니다. 조건을 먼저 확인해주세요.',
    PREFERRED_UNIVERSITY_UNRESOLVED: '희망 대학명 또는 캠퍼스 표기를 확인해주세요.', PREFERRED_TRACK_UNRESOLVED: '희망 계열 입력을 확인해주세요.',
    PREFERRED_REGION_UNRESOLVED: '희망 지역 이름을 확인해주세요.', PREFERRED_UNIT_UNAVAILABLE: '이 대학·지역·계열 조합의 모집단위가 현재 입시자료에 없습니다.',
    ELIGIBILITY_NOT_MET: '응시 자격을 충족하지 않는 전형입니다.', ELIGIBILITY_REVIEW_REQUIRED: '전형별 응시 자격을 확인해주세요.',
    REFERENCE_CANONICAL_BINDING_REQUIRED: '올해 동일한 학과·전형을 확인하지 못했습니다.', REFERENCE_CAMPUS_BINDING_REQUIRED: '해당 전형의 캠퍼스를 확인하지 못했습니다.',
    OUTSIDE_REGULAR_PLAN_GROUPS: '가·나·다군 모집 대상이 아닙니다.',
    COMMUTE_AND_HOUSING_REVIEW_REQUIRED: '실제 통학 시간과 기숙사 이용 가능 여부는 별도로 확인해야 합니다.',
    ADDITIONAL_HARD_CONDITIONS_REVIEW_REQUIRED: '자유롭게 적은 추가 필수 조건과 상담 내용을 각 후보에 대조해주세요.',
    PRESTIGE_EMPLOYMENT_DATA_NOT_INFERRED: '검수 자료가 없는 대학 평판·취업률은 순위 점수로 추정하지 않았습니다.',
    CUTOFF_OR_PROBABILITY_NOT_AVAILABLE: '일부 후보의 입결 기준선·가능성 판단은 자료 검수가 필요합니다.',
    CUT_REFERENCE_INDEX_NOT_EMPIRICAL_PROBABILITY: '가능성 지수는 입결 기준선에 따른 100점 척도입니다. 실제 합격률이 아니며 합격을 보장하지 않습니다.',
    RISK_ALLOCATION_NOT_SATISFIED: '현재 후보만으로는 확인된 위험 배분을 충족하지 못했습니다.', ADMISSION_GROUP_CANDIDATE_MISSING: '일부 모집군에 유효한 후보가 없습니다.',
    PREFERRED_SCOPE_GROUP_UNAVAILABLE: '이 군에서 희망 대학·계열·지역과 연결되는 후보를 찾지 못했습니다.',
    AGREED_CHOICE_UNAVAILABLE: '이 군에서 합의한 후보의 지원 자격과 계산 자료를 확인해주세요.',
    PREFERRED_SCHOOL_GROUP_UNAVAILABLE: '이 군에서 자동 반영할 수 있는 지망 대학 전형이 없습니다. 지망별 확인 내역을 보거나 후보를 직접 선택해주세요.',
    UNIVERSITY_LIMIT_PREVENTS_COMPLETE_PLAN: '대학별 지원 한도 안에서 이 군에 넣을 다른 대학이 없습니다.',
    TWO_DIFFERENT_ALTERNATIVES_UNAVAILABLE: '현재 조건에서 A안과 두 자리 이상 다른 조합을 찾지 못했습니다.',
    PLAN_C_RATIONALE_REQUIRED: '상담 정리에 다른 진학 경로를 검토한 근거를 남겨주세요.',
    VOCATIONAL_VERIFIED_ALTERNATIVE_UNAVAILABLE: '검토 가능한 전문대 모집단위가 없습니다.', MEDICAL_VERIFIED_ALTERNATIVE_UNAVAILABLE: '검토 가능한 의약학 모집단위가 없습니다.',
    DIFFERENTTRACK_VERIFIED_ALTERNATIVE_UNAVAILABLE: '검토 가능한 다른 계열 후보가 없습니다.', DIFFERENTREGION_VERIFIED_ALTERNATIVE_UNAVAILABLE: '검토 가능한 다른 지역 후보가 없습니다.'
};
const reportFactReason = code => reportFactReasons[code] || '작성 자료를 새로고침해 이 항목의 검수 상태를 확인해주세요.';
function reportFactElement(tag, text, className) { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; }
function reportFactStatus(text, state = '') { consultingWorkspaceStatus('consultingReportFactsStatus', text, state); }
function resetConsultingReportFacts() {
    consultingReportFactsGeneration++; consultingReportFacts = null; consultingReportFactsBusy = false;
    resetConsultingReportPortfolio();
    reportFactsNode('consultingReportFactsResult').replaceChildren(); reportFactsNode('consultingReportFactsPanel').setAttribute('aria-busy', 'false');
    reportFactsNode('consultingReportScoreRange').hidden = true;
    reportFactsNode('consultingReportScoreRange').replaceChildren();
    renderReportUniversityPolicy(null);
    reportFactStatus(''); updateConsultingReportFactsButton();
}
function updateConsultingReportFactsButton() {
    const disabled = (typeof consultingReportApprovalBusy !== 'undefined' && consultingReportApprovalBusy) || consultingReportPortfolioBusy || consultingReportFactsBusy || consultingReportSourceBusy || consultingReportSourceDirty || consultingReportFacts?.canCalculate !== true || reportFactsWaitingCodes(consultingReportFacts).length > 0;
    reportFactsNode('consultingReportCalculateFacts').disabled = disabled;
    reportFactsNode('consultingReportDuplicateUniversity').disabled = disabled;
    reportFactsNode('consultingReportApplyUniversityPolicy').disabled = disabled;
    const regenerate = reportFactsNode('consultingReportRegeneratePlans');
    regenerate.hidden = consultingReportFacts?.canRegenerate !== true || Boolean(consultingReportFacts?.record?.result?.conditionalChoices?.length);
    regenerate.disabled = disabled || regenerate.hidden;
    if (typeof consultingReportContentBusy !== 'undefined' && consultingReportContentBusy) regenerate.disabled = true;
}
function reportFactCard(fact, prefix, comparing = false) {
    const card = reportFactElement('article', undefined, 'consulting-report-fact-card');
    const head = reportFactElement('div', undefined, 'consulting-report-fact-head');
    head.append(reportFactElement('p', prefix || reportFactGroups[fact.admissionGroup], 'consulting-eyebrow'),
        reportFactElement('h4', fact.universityName), reportFactElement('p', fact.admissionUnitName, 'consulting-report-fact-major'),
        reportFactElement('p', [fact.referenceComparison?.manual ? fact.referenceComparison.manual.campus : fact.campusName, fact.trackName].filter(Boolean).join(' · '), 'consulting-caption'));
    card.append(head);
    if (fact.referenceComparison) return reportFactReviewedCard(card, head, fact, comparing);
    const indexMode = Object.hasOwn(fact, 'possibility'), indexReady = indexMode && reportFactIndexReady(fact);
    const riskLabel = indexMode ? indexReady ? reportFactBandLabels[fact.possibility.riskBand] : '판단 보류' : fact.reportRisk?.label || '판단 보류';
    const risk = reportFactElement('p', `${riskLabel}${!indexMode && fact.reportRisk?.wide ? ' · 변동 폭 큼' : ''}`, 'consulting-report-fact-risk'); risk.dataset.band = indexMode ? indexReady ? fact.possibility.riskBand : 'unknown' : fact.reportRisk?.band || 'unknown'; head.append(risk);
    const rows = [['예상 환산점수', reportFactNumber(fact.convertedScore) + ' / ' + reportFactNumber(fact.maximumScore)],
        ...(indexMode ? [['합격권 기준선', indexReady ? reportFactNumber(fact.referenceLines.passLine) : '판단 보류'],
            ...(!comparing ? [['등록자 기준선', indexReady ? reportFactNumber(fact.referenceLines.registered70Line) : '판단 보류']] : []), ['가능성 지수', reportFactPossibility(fact)]] : [
            [fact.cutoffStatistic === 'registered_70pct' ? '등록자 기준선' : fact.cutoffStatistic === 'final_admitted' ? '예상 합격선' : '예상컷 · 종류 미확인', reportFactNumber(fact.expectedCutoff?.point)],
            ['예상 합격률', reportFactProbability(fact)]])];
    const notes = [];
    if (indexReady) notes.push(`${fact.possibility.sourceYear}학년도 입결 · ${fact.possibility.targetYear}학년도 반영 기준`, '가능성 지수는 입결과의 비교 점수입니다. 실제 합격률이 아닙니다.');
    if (!indexMode && fact.expectedCutoff) notes.push(`예상 컷 범위 ${reportFactNumber(fact.expectedCutoff.low)}~${reportFactNumber(fact.expectedCutoff.high)}점`);
    if (!indexMode && fact.probability) notes.push(`합격 가능성 범위 ${reportFactNumber(fact.probability.low)}~${reportFactNumber(fact.probability.high)}%입니다. 통계적 신뢰구간이 아닙니다.`);
    appendReportFactValues(card, rows, '', comparing ? [] : notes);
    return card;
}
function appendReportFactValues(card, rows, message = '', notes = []) {
    const table = reportFactElement('dl', undefined, 'consulting-report-fact-metrics');
    for (const [label, value] of rows) {
        const row = document.createElement('div');
        row.append(reportFactElement('dt', label), reportFactElement('dd', value)); table.append(row);
    }
    const foot = reportFactElement('div', undefined, 'consulting-report-fact-footer');
    if (message) foot.append(reportFactElement('p', message, 'consulting-caption'));
    if (notes.length) {
        const details = reportFactElement('details', undefined, 'consulting-report-fact-basis');
        details.append(reportFactElement('summary', '계산 근거'), ...notes.map(note => reportFactElement('p', note, 'consulting-caption')));
        foot.append(details);
    }
    card.append(table, foot);
}
function reportFactReviewedCard(card, head, fact, comparing) {
    const r=fact.referenceComparison,states={calculator_estimate:"올해 예상 합격선",current_two_references:'올해 환산식 기준',prior_data_two_estimates:'기존 입결 기준',historical70_only:'과거 입결',academic_score_without_cut:'비교할 입결 자료 없음'};
    const finite=n=>typeof n==='number'&&Number.isFinite(n),two=['calculator_estimate','current_two_references','prior_data_two_estimates'].includes(r?.status);
    const estimate=r?.offerEstimate;
    const current = r?.status === 'calculator_estimate';
    const estimateValid=(!current && !Object.hasOwn(r||{},'offerEstimate'))||(two&&estimate&&Object.keys(estimate).length===5
        &&(estimate.scope==='csat_component'||current&&estimate.scope==='converted_score')
        &&(!current||estimate.policy==='consulting-offer-estimate-1.1.0'&&r.referenceIndex===estimate.percent&&fact.scoreScope===estimate.scope)
        &&[estimate.low,estimate.percent,estimate.high].every(n=>Number.isInteger(n)&&n>=2&&n<=98)
        &&estimate.low<=estimate.percent&&estimate.percent<=estimate.high
        &&(estimate.policy==='consulting-offer-estimate-1.0.0'||estimate.policy==='consulting-offer-estimate-1.1.0'
            &&estimate.low>=estimate.percent-3&&estimate.high<=estimate.percent+3));
    const manual = r?.identityScope === 'manual_report' && r.manual;
    const originalPass=r?.originalPass ?? r?.passReference;
    const adjusted=!Object.hasOwn(r||{},'originalPass') || current && finite(originalPass) && originalPass>0 && r.passReference>0 && r.passReference<=1e6;
    const valid=adjusted && (manual ? current && r.contractVersion === 'manual-report-reference-v1' && /^MAN_[a-f0-9]{32}$/.test(r.recordId)
        && manual.school === fact.universityName && manual.group === fact.admissionGroup && manual.major === fact.admissionUnitName
        && manual.pass === originalPass && manual.registered70 === r.registered70Reference && manual.score === r.convertedScore
        : r?.contractVersion==='reviewed-admission-reference-v1'&&Object.hasOwn(states,r.status)
        &&/^(?:U|SG27|R(?:0[1-9]|1[0-9]|20))_[a-f0-9]{16}$/.test(r.recordId||''))&&fact.admissionUnitId==='UNIT_REF_'+r.recordId.toUpperCase()
        &&/^sha256:[a-f0-9]{64}$/.test(r.bundleDigest||'')&&r.convertedScore===fact.convertedScore&&r.major===(fact.sourceMajor??fact.admissionUnitName)
        &&r.probability===null&&fact.probability===null&&fact.expectedCutoff===null&&r.empiricallyCalibrated===false&&r.personalEligibilityApproved===false&&r.publicationReady===false
        &&finite(r.convertedScore)&&r.targetYear===2027&&(r.status==='current_two_references'?Number.isInteger(r.referenceYear)&&r.referenceYear>=2000&&r.referenceYear<=2027:r.status==='historical70_only'?r.referenceYear===2026:r.referenceYear===null)
        &&(two?finite(r.passReference)&&finite(r.registered70Reference)&&originalPass<r.registered70Reference&&Number.isInteger(r.referenceIndex)&&r.referenceIndex>=1&&r.referenceIndex<=99:r.passReference===null&&r.referenceIndex===null&&(r.status==='historical70_only'?finite(r.registered70Reference):r.registered70Reference===null));
    const b=r?.referenceBounds,i=r?.indexRange,range=v=>v&&finite(v.low)&&finite(v.high)&&v.low<=v.high;
    const boundsValid=r?.status==='current_two_references'?b?.kind==='cut_assumption_range'&&range(b.pass)&&range(b.registered70)
        &&b.pass.low<=r.passReference+1e-7&&b.pass.high>=r.passReference-1e-7&&b.registered70.low<=r.registered70Reference+1e-7&&b.registered70.high>=r.registered70Reference-1e-7
        &&i?.kind==='cut_assumption_range'&&range(i)&&i.low>=1&&i.high<=99:b===null&&i===null;
    if(!valid||!boundsValid||!estimateValid){appendReportFactValues(card, [], '전형과 입결 자료의 일치 여부를 다시 확인해주세요.');return card;}
    const band=r.referenceIndex===null?'unknown':r.referenceIndex>=80?'stable':r.referenceIndex>=60?'appropriate':r.referenceIndex>=45?'neutral':r.referenceIndex>=25?'challenge':'risky';
    const label = current ? ({neutral:'소신',challenge:'상향'})[band] : null;
    const risk=reportFactElement('p',label||reportFactBandLabels[band]||'판단 보류','consulting-report-fact-risk');risk.dataset.band=band;head.append(risk);
    const rows = [['환산점수', reportCalculationNumber(r, 'score', r.convertedScore)], ['예상 합격선', reportCalculationNumber(r, 'cut', r.passReference)],
        ['예상 합격선 대비', r.passReference === null ? '—' : reportFactDelta(r.convertedScore - r.passReference)]];
    const notes = [states[r.status]];
    if (fact.cutoffEdit) notes.push('합격선 조정 전 '+r.originalPass+'점 · '+fact.cutoffEdit.estimate.percent+'%');
    if (manual) {
        head.firstElementChild.append(document.createTextNode(' · 직접 입력'));
        notes.push(manual.capacity ? '최초 모집인원 ' + manual.capacity + '명' : '모집인원 미반영');
    }
    if (r.targetYear === 2027 && fact.universityName === '한양대학교' && fact.campusName === '서울'
        && /^수능\([가나다]군 일반(?:·정원외)?\)$/.test(fact.trackName)) {
        notes.push('수능 환산점수만 표시 · 학생부 10% 미포함. 이수 과목·학점, 출결, 학교폭력 사항을 정성평가합니다. 비교평가에는 같은 모집단위·계열 지원자의 점수가 필요합니다.');
    }
    if (r.referenceYear !== null) notes.push(`${r.referenceYear}학년도 입결 참고`);
    if (Number.isFinite(fact.maximumScore)) notes.push(`환산 만점 ${reportFactNumber(fact.maximumScore)}점`);
    for (const [label, bounds] of [['예상 합격선', r.referenceBounds?.pass], ['등록자 기준선', r.referenceBounds?.registered70]]) {
        if (bounds && bounds.low !== bounds.high) notes.push(`${label} 범위 ${reportFactNumber(bounds.low)}~${reportFactNumber(bounds.high)}점`);
    }
    if (estimate) {
        rows.push(['합격 가능성', `약 ${estimate.percent}%`]);
        const low = Math.max(estimate.low, estimate.percent - 3), high = Math.min(estimate.high, estimate.percent + 3);
        if (low !== high) notes.push(`${estimate.scope === 'csat_component' ? '수능 반영분' : '환산점수'} 범위 ${low}~${high}%`);
    } else {
        rows.push(['참고 지수', r.referenceIndex === null ? '—' : `${r.referenceIndex} / 100`]);
        if (r.referenceIndex !== null) notes.push('참고 지수는 입결과의 비교 점수입니다. 실제 합격률이 아닙니다.');
    }
    appendReportFactValues(card, rows, two ? '' : states[r.status], comparing ? [] : notes);
    return card;
}
function reportFactsWarnings(parent, codes) {
    if (!codes?.length) return;
    const list = reportFactElement('ul', undefined, 'consulting-report-facts-notes');
    for (const message of new Set(codes.map(reportFactReason))) list.append(reportFactElement('li', message));
    parent.append(list);
}
function consultationSource(key) {
    return ({A:'상담안 A',B:'상담안 B',C:'상담안 C',chat:'상담 대화',external:'외부 상담',review:'검토 중'})[key] || '상담 대안';
}

function renderPlanComparison(parent, result) {
    const context = result.recommendationContext;
    if (!context) return;
    const el = reportFactElement, box = el('div',undefined,'consulting-report-comparison');
    const plan = result.planB.consultation;
    const names = groups => groups.map(g=>reportFactGroups[g]).join('·');
    if (plan) {
        const text = [consultationSource(plan.key), names(plan.changed) + (plan.partial ? ' 부분 반영' : ' 반영')];
        if (plan.adjusted?.length) text.push(names(plan.adjusted)+'은 대학 중복·위험 배분을 고려한 추가 제안');
        box.append(el('strong',text.join(' · ')));
    } else box.append(el('strong','저장한 선택과 지원 조건에 따른 비교안'));
    const labels = {selected:'B에 반영',otherPlan:'다른 조합을 우선 반영',unavailable:'자격·지역·제외 조건 또는 점수 자료 확인',
        retained:'기존 배치 유지',riskOrLimit:'중복·위험 배분 등 조합 조건 확인',majorNeeded:'관련 학과를 직접 확인하세요'};
    for (const [key,name] of Object.entries(reportFactGroups)) {
        const rows = (context.attempts || []).filter(x=>x.group === key);
        if (!rows.length) continue;
        const group = el('div',undefined,'consulting-report-comparison-group');
        group.append(el('strong',name));
        for (const row of rows) {
            const line = el('div');
            line.append(el('span',[consultationSource(row.key),row.school,row.major].filter(Boolean).join(' · ')),
                el('small',[labels[row.reason] || '조건 확인',row.riskOnly && '모두 위험 구간',row.schoolOnly && '대학만 언급'].filter(Boolean).join(' · ')));
            group.append(line);
        }
        box.append(group);
    }
    if (context.unclear) box.append(el('p','제외 범위가 모호하거나 합의와 충돌하는 조건이 있습니다. 상담과 전략에서 확인하세요.'));
    parent.append(box);
}

function reportFactsPlan(parent, plan, planName, title, description, facts) {
    const section = reportFactElement('section', undefined, 'consulting-report-source-section'); section.append(reportFactElement('h3', title), reportFactElement('p', description, 'consulting-caption'));
    if (!consultingReportFacts?.record?.result?.conditionalChoices?.some(c=>c.plan===planName)) reportFactsWarnings(section, plan.reasonCodes);
    const cards = reportFactElement('div', undefined, 'consulting-report-plan-rows');
    for (const group of ['ga', 'na', 'da']) {
        const slot = plan.slots.find(s => s.group === group), fact = facts.get(slot?.factId);
        const review = consultingReportFacts?.record?.result?.conditionalChoices?.find(c => c.plan === planName && c.group === group);
        const basis = { consulted:'상담 대안', agreed:'상담 합의', rankedSchool:'조사서·상담 지망 대학', trackOrRegion:'희망 계열·지역 반영', retained:'직접 선택·유지한 후보', score:'성적 기준 추가 제안' }[plan.selectionBasis?.[group]];
        const card = fact ? reportFactCard(fact, [reportFactGroups[group], basis || '선정 근거 미기록'].join(' · ')) : reportFactElement('article', undefined, 'consulting-report-fact-card');
        if (!fact) {
            const cleared = consultingReportFacts?.clearedUniversitySlots?.find(slot => slot.plan === planName && slot.group === group);
            const reason = cleared ? `${cleared.universityName} 중복으로 비운 자리${cleared.wasLocked ? ' · 이전 고정 제외' : ''}`
                : plan.missingGroupReasons?.[group] ? reportFactReason(plan.missingGroupReasons[group]) : '지원 후보 확인 필요';
            card.append(reportFactElement('h4', reportFactGroups[group]));
            appendReportFactValues(card, [], reason);
        }
        const active = review ? reportPortfolioReviewCard(review, reportFactGroups[group] + ' · 직접 선택') : card;
        active.dataset.portfolioSlot = `${planName}.${group}`;
        if(!review) attachReportCutoff(active,fact,planName+'안 '+reportFactGroups[group]);
        reportPortfolioSlotActions(active.lastElementChild, planName, group, fact, review);
        cards.append(active);
    }
    section.append(cards); parent.append(section);
}
function renderReportUniversityPolicy(workspace) {
    const policy = workspace?.record?.result?.universityPolicy;
    const source = workspace ? consultingReportSource : null;
    const wishes = (source?.appliedSurvey || source?.survey)?.preferences?.rankedChoices || [];
    const select = reportFactsNode('consultingReportDuplicateUniversity');
    const choices = wishes.flatMap((wish, index) => wish?.university ? [new Option(`${index + 1}지망 · ${wish.university}`, String(index + 1))] : []);
    select.replaceChildren(new Option('허용 안 함 · 대학별 한 장', ''), ...choices);
    select.value = String(policy?.duplicatePreferenceRank ?? '');
    const details = reportFactsNode('consultingReportUniversityPolicy');
    details.hidden = !workspace?.canCalculate || !choices.length;
    details.open = false;
    reportFactsNode('consultingReportUniversityRule').textContent = workspace ? policy?.preferredUniversityName
        ? `플랜별 ${policy.preferredUniversityName} 최대 2장 · 그 외 대학 1장` : '플랜별 같은 대학에 최대 1장씩 배정합니다.' : '';
}

function reportPortfolioSelections(result, facts) {
    return ['A', 'B'].flatMap(plan => ['ga', 'na', 'da'].map(group => {
        const direct = result.conditionalChoices?.find(row => row.plan === plan && row.group === group);
        const fact = direct ? {universityId:direct.universityId, universityName:direct.university, direct:true, admissionUnitName:direct.major}
            : facts.get(result['plan'+plan].slots.find(slot => slot.group === group)?.factId);
        return { label:plan+'안 '+reportFactGroups[group], fact };
    }));
}
function renderReportPortfolioChecks(root, result, facts, cleared) {
    const section = reportFactElement('section', undefined, 'consulting-report-review-summary');
    const passed = reportFactElement('dl', undefined, 'consulting-report-review-checks');
    const checks = reportFactElement('dl', undefined, 'consulting-report-review-checks');
    const add = (label, ready, message) => {
        const row = document.createElement('div'), heading = reportFactElement('dt', label), content = reportFactElement('dd', message);
        row.dataset.ready = String(ready);
        row.append(heading, content);
        (ready ? passed : checks).append(row);
    };
    const selected = reportPortfolioSelections(result, facts);
    const empty = selected.filter(row => !row.fact).map(row => row.label);
    const incompleteNumbers = selected.filter(({ fact }) => fact && (fact.direct || fact.reportRisk?.band === 'unknown')).map(({ label, fact }) => `${label} ${fact.universityName} ${fact.admissionUnitName}`);
    add('가·나·다군 구성', !empty.length, empty.length ? `${empty.join(', ')}에 넣을 후보를 확인해주세요.` : 'A·B안의 모집군 6자리가 채워졌습니다.');
    const overlaps = ['A', 'B'].flatMap(plan => {
        const universities = new Map();
        for (const { fact } of selected.filter(row => row.label.startsWith(plan) && row.fact)) {
            const id = fact.universityId || fact.universityName, item = universities.get(id) || { name: fact.universityName, count: 0 };
            item.count++; universities.set(id, item);
        }
        return [...universities].filter(([id, item]) => item.count > (id === result.universityPolicy?.preferredUniversityId ? 2 : 1))
            .map(([, item]) => `${plan}안 ${item.name} ${item.count}장`);
    });
    const clearedLabels = cleared.map(slot => `${slot.plan}안 ${reportFactGroups[slot.group]}`);
    add('대학별 지원 한도', !overlaps.length && !cleared.length, cleared.length ? `${clearedLabels.join(', ')}을 중복 때문에 비웠습니다. 각 자리에서 후보를 선택하거나 빈 자리를 다시 계산하세요.`
        : overlaps.length ? `${overlaps.join(', ')}. 지원 플랜을 다시 계산해주세요.` : '각 플랜의 대학별 지원 한도를 확인했습니다.');
    add('입결 기준선', !incompleteNumbers.length && selected.some(row => row.fact), incompleteNumbers.length
        ? `${incompleteNumbers.join(', ')}의 입결 자료를 확인해주세요.` : selected.some(row => row.fact) ? '선택한 후보의 입결 기준선을 확인했습니다.' : '추천 후보를 확보한 뒤 확인할 수 있습니다.');
    const checksNeeded = ['HARD_EXCLUSION_UNRESOLVED', 'COMMUTE_AND_HOUSING_REVIEW_REQUIRED', 'ADDITIONAL_HARD_CONDITIONS_REVIEW_REQUIRED'];
    const personal = checksNeeded.filter(code => result.warnings.includes(code));
    if (selected.some(row => row.fact?.referenceComparison)) add('개인 지원 자격', false, '선택한 모집단위별 지원 자격과 제출 서류를 확인해주세요.');
    for (const code of personal) add({ HARD_EXCLUSION_UNRESOLVED: '필수 제외 대상', COMMUTE_AND_HOUSING_REVIEW_REQUIRED: '통학·기숙사', ADDITIONAL_HARD_CONDITIONS_REVIEW_REQUIRED: '상담에서 정한 조건' }[code], false, reportFactReason(code));
    for (const code of result.scoreAnalysis?.issues || []) add('공식 성적', false, reportFactReason(code));
    if (checks.childElementCount) section.append(reportFactElement('h4','확정 전 직접 확인'),checks);
    if (passed.childElementCount) {
        const details = reportFactElement('details',undefined,'consulting-allocation-agreement');
        details.append(reportFactElement('summary','자동 확인 완료 · ' + [...passed.querySelectorAll('dt')].map(n => n.textContent).join(' / ')),passed);
        section.append(details);
    }
    const wishes = (consultingReportSource?.appliedSurvey || consultingReportSource?.survey)?.preferences?.rankedChoices || [];
    if (result.preferenceGaps?.length) {
        const grades = reportFactElement('dl', undefined, 'consulting-report-review-checks');
        section.append(reportFactElement('h4', '희망 지원 확인'));
        for (const gap of result.preferenceGaps) {
            const wish = wishes[gap.priority - 1], choice = [wish?.university, wish?.track, wish?.region].filter(Boolean).join(' · ');
            const row = document.createElement('div'); row.dataset.ready = String(gap.matchingEligibleCount > 0);
            const note = gap.matchingEligibleCount ? `계산 가능한 후보 ${reportFactNumber(gap.matchingEligibleCount)}개` : gap.reasonCodes?.length
                ? [...new Set(gap.reasonCodes.map(reportFactReason))].join(' ') : '이전 계산에 빠진 이유가 기록되지 않았습니다. 새 기준으로 계산해주세요.';
            row.append(reportFactElement('dt', `${gap.priority}지망${choice ? ` · ${choice}` : ''}`), reportFactElement('dd', note)); grades.append(row);
        }
        section.append(grades);
    }
    root.append(section);
}
function renderScoreExamples(section, summary, workspace, facts) {
    const el = reportFactElement, control = workspace.baseline;
    const current = workspace.status === 'current';
    const badge = !current || !control ? '최신 작성 기준을 불러와 반영 여부를 확인하세요.'
        : control.included ? '학생 PDF 3쪽 반영' : '관리자 참고용 · 현재 PDF 서식에서 제외';
    const heading = el('div', undefined, 'consulting-heading-row');
    heading.append(el('h3', '성적 기준 지원 범위'), el('strong', badge, 'consulting-baseline-badge'));
    section.setAttribute('aria-label', '지원 범위 사례');
    section.append(heading, el('p', '성적과 지원 조건으로 고른 비교 사례입니다. 실제 합격생 분포를 뜻하지 않습니다. 사례를 바꿔도 지원 플랜은 그대로 유지됩니다.', 'consulting-caption'));
    const context = workspace.record.result.recommendationContext;
    if (context) {
        const limits = [context.strictHome && '기숙사 없이 30분 이내 희망 · 같은 거주 권역에서 선별',
            context.commuteReview && (context.homeKnown ? '실제 통학 시간은 경로 확인 필요' : '출발 권역 확인 필요'),
            context.excluded && '제외 조건 '+context.excluded+'건',context.withdrawn && '철회 '+context.withdrawn+'건'].filter(Boolean);
        if (limits.length) section.append(el('p',limits.join(' · '),'consulting-caption'));
    }
    const ids = workspace.record.result.baseline.factIds;
    const counts = {ga:0,na:0,da:0};
    for (const [index,id] of ids.entries()) {
        const fact = facts.get(id);
        if (!fact) continue;
        const group = fact.admissionGroup, position = counts[group]++;
        const row = control?.rows?.[index], edited = row && row.currentId !== row.originalId;
        const name = reportFactGroups[group] + ' 사례 ' + (position + 1);
        const card = reportFactCard(fact, name + (edited ? ' · 직접 선택' : ' · 자동 선정'));
        const reasons = {discussion:'상담 후보',major:'희망 계열',primaryMajor:'같은 군 주전공과 유사',relatedMajor:'플랜과 유사한 계열',
            planSchool:'플랜 내 대학',school:'지망 대학',region:'희망 지역',home:'거주 권역',district:'같은 자치구',lifeArea:'같은 생활권',
            score:'점수대 기준 · 관련성 확인 필요',wide:'목표 점수대와 차이 있음'};
        const why = !edited && context?.basis?.[id]?.map(k=>reasons[k]).filter(Boolean);
        if (why?.length) card.append(el('p',why.join(' · '),'consulting-caption'));
        attachReportCutoff(card,fact,name);
        card.dataset.example = group + position;
        card.setAttribute('aria-label', name);
        if (edited) card.append(el('p', [row.changedAt && new Date(row.changedAt).toLocaleString('ko-KR'),row.reason].filter(Boolean).join(' · '),'consulting-caption'));
        if (control?.canEdit && current && row?.currentId === id) {
            const actions = el('div', undefined, 'consulting-baseline-actions');
            const open = restore => openScoreExample({workspace,section,group,position,name,fact,row,restore});
            actions.append(reportPortfolioButton('사례 바꾸기',()=>open(false),name+' 바꾸기'));
            if (edited) actions.append(reportPortfolioButton('자동 선정으로 복원',()=>open(true),name+' 자동 선정으로 복원'));
            card.append(actions);
        }
        section.append(card);
    }
    for (const [group,count] of Object.entries(counts)) if (count<3) {
        section.append(el('p',reportFactGroups[group]+' · 비교 가능한 사례 '+count+'개입니다. 나머지는 지원 조건 또는 산출 가능한 점수 자료가 부족합니다.','consulting-caption'));
    }
    if (current && ids.length) {
        summary.hidden = false;
        summary.append(el('h4','성적 기준 지원 범위'), el('p',badge,'consulting-caption'));
        const list = el('dl',undefined,'consulting-report-range-list');
        for (const group of Object.keys(counts)) {
            const rows = ids.map(id=>facts.get(id)).filter(f=>f?.admissionGroup===group);
            if (rows.length) list.append(el('dt',reportFactGroups[group]),el('dd',rows.map(f=>f.reportRisk.label+' · '+f.universityName+' '+f.admissionUnitName).join(' / ')));
        }
        summary.append(list);
    }
}

function attachReportCutoff(card,fact,name) {
    const r=fact?.referenceComparison,workspace=consultingReportFacts;
    if (r?.status!=='calculator_estimate' || !r.offerEstimate || !workspace?.canEditCutoffs) return;
    const term=card.querySelector('.consulting-report-fact-metrics > div:nth-child(2) dt');
    if (!term) return;
    const button=reportPortfolioButton(fact.cutoffEdit?'예상 합격선 · 조정됨':'예상 합격선 수정',
        ()=>openReportCutoff(fact,workspace),name+' 예상 합격선 수정');
    button.className='consulting-cutoff-trigger';
    button.setAttribute('aria-haspopup','dialog');
    term.replaceChildren(button);
}

function openReportCutoff(fact,workspace) {
    if (!reportPortfolioWritable() || workspace!==consultingReportFacts || !workspace.canEditCutoffs) return;
    const source=consultingReportSource, r=fact.referenceComparison, el=reportFactElement;
    const basis={...reportPortfolioBasis(source,workspace),unitId:fact.admissionUnitId};
    const dialog=el('dialog',undefined,'consulting-baseline-dialog consulting-cutoff-dialog');
    dialog.setAttribute('aria-label','예상 합격선 수정');
    const body=el('div',undefined,'consulting-baseline-body');
    const heading=el('div',undefined,'consulting-heading-row');
    const button=(label,action,primary=false)=>{
        const b=el('button',label,'consulting-btn '+(primary?'consulting-btn-primary':'consulting-btn-secondary'));
        b.type='button';b.addEventListener('click',action);
        return b;
    };
    const cancel=button('취소',()=>dialog.close());
    heading.append(el('strong','예상 합격선 수정'),cancel);
    const title=el('h4',fact.universityName+' · '+fact.admissionUnitName);
    const note=el('p','이 학생의 같은 전형에만 적용됩니다. 환산점수와 원본 입결은 유지됩니다.','consulting-caption');
    const field=el('label','새 예상 합격선 (점)');
    const input=el('input');
    input.type='text';input.inputMode='decimal';input.autocomplete='off';
    input.value=String(r.passReference);
    field.append(input);
    const status=el('p','','consulting-status');
    status.setAttribute('role','status');
    const compare=el('div',undefined,'consulting-cutoff-comparison');
    const actions=el('div',undefined,'consulting-baseline-actions');
    const current=r.offerEstimate.percent+'% · '+(fact.reportRisk.label || reportFactBandLabels[fact.reportRisk.band]);
    let timer,version=0,preview=null,saving=false;
    const owns=()=>dialog.open && dialog.isConnected && workspace===consultingReportFacts && source===consultingReportSource &&
        basis.expectedCaseRevision===source.caseRevision && basis.expectedFactsRevision===workspace.revision;
    const message=(value,error=false)=>{status.textContent=value;status.dataset.state=error?'error':'';};
    const reset=button('원래 값으로 복원',()=>{
        input.value=String(r.originalPass);
        schedule(true);
    });
    const save=button('합격선 저장',async()=>{
        if (!owns() || !preview || saving || !reportPortfolioWritable()) return;
        saving=true;consultingReportPortfolioBusy=true;updateConsultingReportSourceButtons();
        input.disabled=save.disabled=reset.disabled=cancel.disabled=true;
        message('저장하고 있습니다.');
        try {
            await requestConsultingAdmin('admin_edit_report_portfolio',{...basis,action:'cutoffApply',line:preview.line,
                previewDigest:preview.token,reviewSession:consultingReportReviewSession()});
            if (!owns()) return;
            workspace.canEditPortfolio=false;
            dialog.close();
            const loaded=await loadConsultingReportSource(source.caseId,undefined,'예상 합격선을 저장했습니다. 기존 본문과 PDF는 다시 생성하고 검수해주세요.',true);
            if (!loaded && source.caseId===consultingReportSource?.caseId) reportFactStatus('저장했습니다. 최신 계산 결과를 다시 불러와주세요.','error');
        } catch(error) {
            if (owns()) message(error.message||'합격선을 저장할 수 없습니다.',true);
        } finally {
            saving=false;
            if (dialog.open) input.disabled=save.disabled=reset.disabled=cancel.disabled=false;
            if (source.caseId===consultingReportSource?.caseId) {consultingReportPortfolioBusy=false;updateConsultingReportSourceButtons();}
        }
    },true);
    function schedule(restore=false) {
        const seq=++version;
        clearTimeout(timer);preview=null;save.disabled=true;compare.replaceChildren();
        const text=input.value.trim(),value=Number(text);
        if (!restore && (!/^\d+(?:\.\d{1,6})?$/.test(text) || value<=0 || value>(fact.maximumScore??1e6))) {
            message('0보다 큰 점수를 환산 만점 이내에서 소수점 여섯 자리까지 입력하세요.',true);
            return;
        }
        if(value===r.passReference) {message('합격선을 바꾸면 점수 차이와 예상 확률이 표시됩니다.');return;}
        const line=restore?null:value;
        message('변경 결과를 계산하고 있습니다.');
        timer=setTimeout(async()=>{
            try {
                const data=await requestConsultingAdmin('admin_edit_report_portfolio',{...basis,action:'cutoffPreview',line});
                if(!owns() || seq!==version) return;
                if(!data?.previewDigest || data.line!==value || data.score!==fact.convertedScore || !Number.isInteger(data.percent)) throw new Error('계산 결과를 확인할 수 없습니다.');
                compare.append(el('span','예상 합격선 대비'),el('strong',reportFactDelta(data.score-data.line)),
                    el('span','변경 전'),el('strong',current),el('span','변경 후'),el('strong',data.percent+'% · '+data.label));
                const targets=[...data.plans.map(p=>p+'안'),data.example?'지원 범위 사례':''].filter(Boolean);
                message(targets.join(' · ')+'에 반영됩니다.'+(data.needsReview?' 지원 조합 검토가 필요합니다.':''));
                preview={line,token:data.previewDigest};save.disabled=false;
            } catch(error) {
                if(owns() && seq===version) message(error.message||'합격선 변경 결과를 계산하지 못했습니다.',true);
            }
        },restore?0:320);
    }
    input.addEventListener('input',()=>schedule());
    save.disabled=true;
    if(fact.cutoffEdit) actions.append(reset);
    actions.append(save);
    body.append(title,note,el('p','환산점수 '+reportCalculationNumber(r,'score',fact.convertedScore)+'점 · 현재 합격선 '+r.passReference+'점'+
        (fact.cutoffEdit?' · 원래 값 '+r.originalPass+'점':''),'consulting-caption'),field,compare,status,actions);
    dialog.append(heading,body);
    dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
    dialog.addEventListener('close',()=>{clearTimeout(timer);dialog.remove();},{once:true});
    reportFactsNode('consultingReportFactsResult').append(dialog);
    dialog.showModal();input.focus();input.select();
}

function openScoreExample({workspace,section,group,position,name,fact,row,restore}) {
    if (!reportPortfolioWritable() || workspace!==consultingReportFacts || !workspace.baseline?.canEdit) return;
    const el = reportFactElement, source = consultingReportSource, basis = reportPortfolioBasis(source,workspace);
    const dialog = el('dialog',undefined,'consulting-baseline-dialog');
    const header = el('div',undefined,'consulting-heading-row');
    const title = name+(restore?' 복원':' 바꾸기');
    dialog.setAttribute('aria-label',title);
    const button = (label,fn)=>{
        const node=el('button',label,'consulting-btn consulting-btn-secondary');
        node.type='button'; node.addEventListener('click',fn);
        return node;
    };
    let serial=0, saving=false;
    const cancel=button('취소',()=>dialog.close());
    header.append(el('strong',title),cancel);
    const status=el('p','','consulting-status');
    status.setAttribute('role','status');
    const body=el('div',undefined,'consulting-baseline-body');
    dialog.append(header,status,body);
    section.append(dialog);
    dialog.addEventListener('cancel',event=>{if(saving) event.preventDefault();});
    dialog.addEventListener('close',()=>{serial++;dialog.remove();},{once:true});
    const owns=()=>dialog.open && dialog.isConnected && consultingReportSource===source && consultingReportFacts===workspace
        && basis.expectedFactsRevision===workspace.revision && basis.expectedCaseRevision===source.caseRevision;
    const request=async (action,fields,done)=>{
        if (!owns() || saving || !reportPortfolioWritable()) return;
        const id=++serial;
        saving=['baselineApply','baselineRestore'].includes(action);
        status.textContent=saving?'선택한 사례를 저장하고 있습니다.':'검수 성적으로 비교하고 있습니다.';
        status.dataset.state='loading';
        cancel.disabled=saving;
        body.inert=true;
        if (saving) {consultingReportPortfolioBusy=true;updateConsultingReportSourceButtons();}
        try {
            const data=await requestConsultingAdmin('admin_edit_report_portfolio',{
                ...basis,action,group,position,currentId:row.currentId,...fields
            });
            if (id!==serial || !owns()) return;
            status.textContent=''; status.dataset.state='';
            body.inert=false;
            await done(data);
        } catch (error) {
            if (id!==serial || !owns()) return;
            status.dataset.state='error';
            status.textContent=error.message || '최신 지원 범위를 확인하고 다시 시도해주세요.';
        } finally {
            if (saving && consultingReportSource?.caseId===source.caseId) {
                consultingReportPortfolioBusy=false;
                updateConsultingReportSourceButtons();
            }
            saving=false;
            if (id===serial) {body.inert=false;cancel.disabled=false;}
        }
    };
    const save=async (data,reason)=>{
        if (!data.restore && data.changedBand && !reason.value.trim()) {
            status.textContent='위험도가 달라지는 이유를 적어주세요.'; reason.focus(); return;
        }
        await request(data.restore?'baselineRestore':'baselineApply',{
            unitId:data.candidate.admissionUnitId,previewDigest:data.previewDigest,reason:reason.value.trim(),
            reviewSession:consultingReportReviewSession()
        },async ()=>{
            dialog.close();
            workspace.canEditPortfolio=false;
            const message=name+(data.restore?'를 자동 선정으로 복원했습니다.':'를 교체했습니다.')+' 본문과 PDF를 다시 생성하고 검수해주세요.';
            const loaded=await loadConsultingReportSource(source.caseId,undefined,message,true);
            if (consultingReportSource?.caseId!==source.caseId) return;
            if (!loaded) {reportFactStatus('저장했습니다. 최신 지원 범위를 다시 불러와주세요.','error');return;}
            const card=reportFactsNode('consultingReportFactsResult').querySelector('[data-example="'+group+position+'"]');
            if (card && consultingReportStage==='portfolio') {
                card.prepend(el('p',message,'consulting-caption'));
                card.tabIndex=-1; card.focus({preventScroll:true}); card.scrollIntoView({block:'center'});
            }
        });
    };
    const preview=unitId=>request('baselinePreview',{unitId},data=>{
        if (!data?.candidate || data.candidate.admissionUnitId!==unitId || data.candidate.admissionGroup!==group || !data.previewDigest) throw Error('비교할 사례를 다시 선택해주세요.');
        const pair=el('div',undefined,'consulting-baseline-pair');
        function exampleCard(item,label) {
            const details = el('details');
            const risk=el('span',item.reportRisk.label,'consulting-report-fact-risk');
            risk.dataset.band=item.reportRisk.band;
            const heading=el('div',undefined,'consulting-heading-row');
            heading.append(el('strong',label),risk);
            const card=el('article',undefined,'consulting-baseline-example');
            const ref=item.referenceComparison;
            const pass=ref?.passReference ?? item.expectedCutoff?.point;
            const score=reportCalculationNumber(ref || {},'score',item.convertedScore);
            const margin=Number.isFinite(pass) ? ' · 합격선 대비 '+reportFactDelta(item.convertedScore-pass) : '';
            details.append(el('summary','상세 점수와 계산 근거'),reportFactCard(item,label));
            card.append(heading,el('strong',item.universityName+' · '+item.admissionUnitName),
                el('small',[item.campusName,item.trackName].filter(Boolean).join(' · ')),
                el('span','환산 '+score+'점'+margin),details);
            return card;
        }
        pair.append(exampleCard(fact,'현재 사례'),exampleCard(data.candidate,data.restore?'자동 선정 원본':'변경할 사례'));
        const caption=el('p',data.changedBand ? reportFactGroups[group]+' · '+fact.reportRisk.label+' 1개 감소 · '+data.candidate.reportRisk.label+' 1개 증가' : '같은 위험 구간입니다.','consulting-caption');
        const reason=el('input');
        reason.maxLength=160; reason.type='text'; reason.autocomplete='off';
        const label=el('label',data.changedBand?'변경 사유 (담당자용 · 필수)':'변경 사유 (담당자용 · 선택)');
        label.append(reason);
        const actions=el('div',undefined,'consulting-baseline-actions');
        const apply=button(data.restore?'원본으로 복원':'사례 교체 저장',()=>save(data,reason));
        apply.className='consulting-btn consulting-btn-primary';
        if (!data.restore) actions.append(button('검색 결과로 돌아가기',()=>{body.replaceChildren(searchPane);body.scrollTop=0;query.focus();}));
        actions.append(apply);
        body.replaceChildren(pair,caption,...(data.restore?[]:[label]),el('p','저장하면 이전 본문과 PDF 승인이 만료됩니다. 새로 생성한 뒤 다시 승인해주세요.','consulting-caption'),actions);
        body.scrollTop=0;
    });
    const query=el('input'), searchPane=el('div',undefined,'consulting-baseline-search');
    query.type='search'; query.maxLength=80; query.placeholder='대학명, 캠퍼스 또는 학과명';
    query.setAttribute('aria-label','사례 검색어');
    const form=el('form',undefined,'consulting-baseline-actions');
    const results=el('div',undefined,'consulting-baseline-results');
    results.setAttribute('role','group');results.setAttribute('aria-label','같은 군 사례 검색 결과');
    const find=el('button','검색','consulting-btn consulting-btn-primary');
    find.type='submit';form.append(query,find);
    const note=el('p','자동 선정 사례와 위험도가 같은 전형부터 표시합니다.','consulting-caption');
    searchPane.append(el('strong','현재 · '+fact.universityName+' '+fact.admissionUnitName),form,note,results);
    const holds={duplicate:'현재 사례 또는 복원용 원본',score:'점수·합격선 자료 부족',subjects:'반영 과목 미충족',carryover:'이월 확인 필요',
        practical_review:'실기 확인 필요',interview_review:'면접 확인 필요',school_record_review:'학생부 확인 필요',pending:'자료 확인 필요',
        EXCLUDED_BY_CONFIRMED_CONDITION:'상담에서 제외',MEDICAL_PATH_REQUIRES_CONSENT:'학생 의향 확인 필요'};
    const search=offset=>request('baselineSearch',{query:query.value.trim(),offset},page=>{
        if (!Array.isArray(page.items)) throw Error('사례 검색 결과를 다시 확인해주세요.');
        if (!offset) results.replaceChildren();
        else results.querySelector('[data-more]')?.remove();
        for (const item of page.items) {
            const line=item.hold ? el('div') : button('',()=>preview(item.unitId));
            line.className='consulting-baseline-result';
            const info=el('span',item.university+' · '+item.major);
            info.append(el('small',[item.campus,item.track].filter(Boolean).join(' · ')));
            line.append(info,el('strong',item.hold ? holds[item.hold] || '지원 자격 확인 필요'
                : item.risk+' · '+reportFactNumber(item.score)+'점'+(Number.isFinite(item.delta)?' ('+reportFactDelta(item.delta)+')':'')));
            results.append(line);
        }
        note.textContent=page.total ? page.total+'개 중 '+(offset+page.items.length)+'개 표시 · 자동 선정 사례와 같은 위험도 우선 · 괄호 안은 합격선 대비 차이'
            : page.otherGroups?.length ? '이 군에는 없습니다. '+page.otherGroups.map(g=>reportFactGroups[g]).join('·')+'에서 확인하세요.' : '해당 모집군에서 일치하는 전형을 찾지 못했습니다.';
        if (page.nextOffset!=null) {
            const more=button('사례 더 보기',()=>search(page.nextOffset));more.dataset.more='';results.append(more);
        }
    });
    form.addEventListener('submit',event=>{event.preventDefault(); search(0);});
    query.addEventListener('input',()=>{results.replaceChildren();note.textContent='검색을 눌러 같은 군에서 찾아보세요.';});
    if (!restore) body.append(searchPane);
    dialog.showModal();
    if (restore) preview(row.originalId); else query.focus();
}

function renderConsultingReportFacts(workspace) {
    consultingReportFacts = workspace || null;
    const root = reportFactsNode('consultingReportFactsResult');
    const editor = reportFactsNode('consultingReportPortfolioEditor');
    root.replaceChildren();
    const scoreRange = reportFactsNode('consultingReportScoreRange'); scoreRange.hidden = true; scoreRange.replaceChildren();
    renderReportUniversityPolicy(workspace);
    if (workspace?.reportType === 'vocational') reportFactsNode('consultingReportUniversityPolicy').hidden = true;
    if (!workspace) { closeConsultingReportPortfolio(); reportFactStatus('작성 기준을 고정하고 최신 계산 기능이 적용됐는지 확인해주세요.'); updateConsultingReportFactsButton(); return; }
    const waiting = reportFactsWaitingCodes(workspace), waitingText = waiting.map(code => reportFactsDataMessages[code]).join(' ');
    const cleared = workspace.clearedUniversitySlots || [];
    const result = workspace.record?.result;
    const hasVacancies = result?.facts.length && ['A','B'].some(plan => result['plan'+plan].slots.some(slot =>
        !slot.factId && !result.conditionalChoices?.some(c=>c.plan===plan && c.group===slot.group)));
    reportFactsNode('consultingReportCalculateFacts').textContent = workspace.reportType === 'vocational' ? '전문대 지원 순서 확인' : hasVacancies ? '빈 자리 다시 계산' : '점수·지원 플랜 계산';
    const unavailable = reportAdmissionUnavailable(workspace);
    const stateText = unavailable ? (workspace.record ? '이전 기준으로 계산한 결과를 참고용으로 표시합니다.' : '')
        : workspace.status === 'running' ? '계산이 진행 중입니다. 잠시 후 작성 자료를 새로고침해주세요.' : workspace.status === 'stale' ? '이전 기준의 계산 결과입니다. 현재 자료로 작성 기준을 다시 고정하고 계산해주세요.'
        : cleared.length ? '이전 조합의 중복을 정리했습니다. 빈 자리에서 후보를 고르거나 한 번에 다시 계산하세요.'
        : workspace.selectionReviewNeeded ? '이전 방식으로 고른 조합입니다. 상담 합의와 지망을 적용하려면 지원 플랜을 다시 계산하세요.'
        : workspace.universityPolicyUpdateNeeded ? '현재 조합에 대학별 지원 한도를 적용하려면 지원 플랜을 다시 계산해주세요.'
        : workspace.record ? `계산 결과 ${workspace.revision} · 기준 ${workspace.record.sourceRevision} · ${formatConsultingDate(workspace.record.calculatedAt)}` : waitingText ? '' : workspace.canCalculate ? '고정한 기준으로 계산할 수 있습니다. 계산은 학생에게 전송되지 않습니다.' : '현재 작성 기준과 계산 실행 권한을 확인해주세요.';
    const needsCorrection = !unavailable && (workspace.status === 'stale' || waiting.includes('REPORT_NUMERICAL_BACKEND_UPDATE_REQUIRED'));
    reportFactStatus([stateText, waitingText].filter(Boolean).join(' '), needsCorrection ? 'error' : '');
    if (workspace.reportType === 'vocational' && workspace.status !== 'stale') {
        closeConsultingReportPortfolio();
        if (!waiting.length) reportFactStatus(result?.qualitativeReady ? '전문대 검토 완료 · 학생에게 보일 지원 순서를 확인해주세요.' : '확인한 지원 자격과 전형 일정을 바탕으로 전문대 지원 순서를 저장합니다.');
        updateConsultingReportFactsButton();
        renderReviewedReportStrategy(root,workspace);
        return;
    }
    updateConsultingReportFactsButton(); if (!result) { closeConsultingReportPortfolio(); return; }
    const facts = new Map(result.facts.map(f => [f.admissionUnitId, f]));
    renderReviewedReportStrategy(root,workspace);
    renderReportPortfolioChecks(root, result, facts, cleared);
    const coverage = reportFactElement('details', undefined, 'consulting-original');
    coverage.append(reportFactElement('summary', '계산 대상과 제외 내역'), reportFactElement('p', `전체 평가 ${reportFactNumber(result.coverage.evaluated)}개 · 자격·환산 확인 ${reportFactNumber(result.coverage.eligibleConverted)}개 · 가·나·다군 추천 대상 ${reportFactNumber(result.coverage.regularPlanPool)}개`, 'consulting-caption'));
    for (const e of result.coverage.exclusions) coverage.append(reportFactElement('p', `${reportFactReason(e.code)} · ${reportFactNumber(e.count)}개`, 'consulting-caption'));
    reportFactsWarnings(coverage, result.warnings.filter(code => ['ADMISSION_DATA_NOT_CONFIGURED', 'ACTIVE_DATA_RELEASE_NOT_FOUND', 'PRESTIGE_EMPLOYMENT_DATA_NOT_INFERRED'].includes(code)));
    root.append(coverage);
    const scores = reportFactElement('section', undefined, 'consulting-report-source-section'); scores.append(reportFactElement('h3', '검수 성적과 반영 기준'));
    const wrap = reportFactElement('div', undefined, 'consulting-report-facts-table-wrap'), table = reportFactElement('table', undefined, 'consulting-report-facts-table');
    const head = document.createElement('thead'), hr = document.createElement('tr');
    for (const label of ['과목·선택', '표준점수', '백분위', '등급']) { const th = reportFactElement('th', label); th.scope = 'col'; hr.append(th); }
    head.append(hr); table.append(head); const body = document.createElement('tbody');
    for (const s of result.scoreAnalysis?.records || []) {
        const gradeOnly = ['english', 'korean_history', 'second_foreign'].includes(s.area), tr = document.createElement('tr');
        const values = [`${s.subject}${s.selection ? ' · ' + s.selection : ''}`, gradeOnly ? '—' : reportFactNumber(s.standardScore), gradeOnly ? '—' : reportFactNumber(s.percentile), reportFactNumber(s.grade)];
        for (const value of values) tr.append(reportFactElement('td', value)); body.append(tr);
    }
    table.append(body); wrap.append(table); scores.append(wrap);
    const baseline = reportFactElement('section', undefined, 'consulting-report-source-section consulting-baseline');
    renderScoreExamples(baseline,scoreRange,workspace,facts);
    reportFactsPlan(root, result.planA, 'A', '플랜 A · 상담 전략과 지망', '모집군별로 상담 합의와 지망을 확인하세요. 학교까지 합의한 경우에도 학과는 계산으로 제안될 수 있습니다.', facts);
    reportFactsPlan(root, result.planB, 'B', '플랜 B · 추가 비교 제안', '합의와 구분해 검토하는 대안입니다. 대학만 언급했다면 학과는 계산으로 제안합니다.', facts);
    renderPlanComparison(root, result);
    const c = reportFactElement('section', undefined, 'consulting-report-source-section');
    c.append(reportFactElement('h3', '플랜 C · 조건부 다른 경로'), reportFactElement('p', '학생의 진학 동의로 간주하지 않습니다. 별도 지원 제도·교육 과정·상담 근거를 확인한 뒤 논의할 대안입니다.', 'consulting-caption'));
    const alternatives = reportFactElement('div', undefined, 'consulting-report-alternatives');
    for (const option of result.planC.alternatives) {
        const fact = facts.get(option.factId);
        if (!fact) continue;
        const status = option.status === 'discussion_required' ? '학생 의향 추가 확인 필요' : '허용 범위 안의 조건부 검토';
        const source = option.type === 'consultation' ? consultationSource(option.source) + (option.schoolOnly ? ' · 학과 제안' : ' · 상담 후보') : '';
        alternatives.append(reportFactCard(fact, [reportFactGroups[fact.admissionGroup], source, status].filter(Boolean).join(' · ')));
    }
    c.append(alternatives.childElementCount ? alternatives : reportFactElement('p', '현재 기준에서 제안할 검수된 대안이 없습니다.'));
    reportFactsWarnings(c, result.planC.reasonCodes);
    root.append(c, scores, baseline);
    if (!editor.hidden && !attachReportPortfolioEditor(consultingReportPortfolioSlot)) closeConsultingReportPortfolio();
}
async function calculateConsultingReportFacts(regenerate = false, applyUniversityPolicy = false) {
    if (regenerate && reportFactsNode('consultingReportRegeneratePlans').disabled) return;
    if ((typeof consultingReportApprovalBusy !== 'undefined' && consultingReportApprovalBusy) || consultingReportPortfolioBusy || consultingReportFactsBusy || consultingReportSourceBusy || consultingReportSourceDirty || consultingReportFacts?.canCalculate !== true || reportFactsWaitingCodes(consultingReportFacts).length) return;
    const generation = consultingReportFactsGeneration, source = consultingReportSource;
    const choice = applyUniversityPolicy ? reportFactsNode('consultingReportDuplicateUniversity').value : '';
    const replaceManual = (regenerate || applyUniversityPolicy) && consultingReportFacts.record?.result?.facts?.some(f => f.referenceComparison?.manual);
    if (replaceManual && !window.confirm('전체 재계산 시 직접 입력한 후보도 교체됩니다. 기존 후보를 유지하려면 취소하세요.')) return;
    consultingReportFactsBusy = true; updateConsultingReportSourceButtons(); reportFactsNode('consultingReportFactsPanel').setAttribute('aria-busy', 'true'); reportFactStatus('전체 후보를 평가하고 점수·지원 플랜을 계산하고 있습니다.');
    try {
        const result = await requestConsultingAdmin('admin_calculate_report_facts', { caseId: source.caseId, expectedCaseRevision: source.caseRevision, expectedSourceRevision: consultingReportFacts.sourceRevision, expectedSourceDigest: consultingReportFacts.sourceDigest,
            ...(replaceManual ? { replaceManual: true } : {}),
            ...(regenerate ? { regenerate: true, expectedFactsRevision: consultingReportFacts.revision } : {}),
            ...(applyUniversityPolicy ? { duplicatePreferenceRank: choice ? Number(choice) : null } : {}) });
        if (generation !== consultingReportFactsGeneration) return;
        const loaded = await loadConsultingReportSource(source.caseId, undefined, result.unchanged ? '같은 기준의 기존 계산 결과를 확인했습니다.' : regenerate ? '다른 플랜 A·B를 계산했습니다. 두 조합을 확인해주세요.' : '점수 분석과 지원 플랜을 저장했습니다.', true);
        if (!loaded && generation === consultingReportFactsGeneration) { consultingReportFacts.canCalculate = false; reportFactStatus('계산 응답은 받았지만 최신 자료를 다시 읽지 못했습니다. 작성 자료를 새로고침해주세요.', 'error'); }
    } catch (error) { if (generation === consultingReportFactsGeneration) reportFactStatus(error.message || '계산하지 못했습니다. 최신 작성 기준과 자료 연결을 확인해주세요.', 'error'); }
    finally { if (generation === consultingReportFactsGeneration) { consultingReportFactsBusy = false; reportFactsNode('consultingReportFactsPanel').setAttribute('aria-busy', 'false'); updateConsultingReportSourceButtons(); } }
}

let consultingReportPortfolioSlot = null;
let consultingReportPortfolioBusy = false;
let consultingReportPortfolioRequest = 0;

function reportPortfolioButton(label, action, accessibleLabel = label) {
    const button = reportFactElement('button', label, 'consulting-btn consulting-btn-secondary');
    button.type = 'button';
    button.dataset.portfolioAction = '';
    button.setAttribute('aria-label', accessibleLabel);
    button.addEventListener('click', action);
    return button;
}

function reportPortfolioState() {
    return consultingReportFacts?.portfolio || { locks: [], exclusions: [] };
}

function reportPortfolioStatus(text, state = '') {
    consultingWorkspaceStatus('consultingReportPortfolioStatus', text, state);
}

function reportPortfolioWritable() {
    return consultingReportFacts?.canEditPortfolio === true && !consultingReportPortfolioBusy && !consultingReportSourceBusy
        && !consultingReportSourceDirty && !consultingReportFactsBusy && !consultingReportContentBusy
        && !consultingReportApprovalBusy && !consultingReportRevisionBusy && !consultingReportPdfBusy && !reportFactsNode('consultingReportSummaryVersion').value;
}

function updateConsultingReportPortfolioButtons() {
    const node = reportFactsNode('consultingWorkspaceReport');
    for (const button of node.querySelectorAll('[data-portfolio-action]')) button.disabled = !reportPortfolioWritable();
    const editor = reportFactsNode('consultingReportPortfolioEditor');
    editor.setAttribute('aria-busy', String(consultingReportPortfolioBusy));
    for (const field of editor.querySelectorAll('.consulting-manual-form input, .consulting-manual-check input')) field.disabled = !reportPortfolioWritable();
    editor.querySelector('button[onclick="closeConsultingReportPortfolio(true)"]').disabled = consultingReportPortfolioBusy;
    reportFactsNode('consultingReportCandidateQuery').disabled = !reportPortfolioWritable();
    const next = reportFactsNode('consultingReportCandidateMore');
    next.disabled = !reportPortfolioWritable();
    const generate = reportFactsNode('consultingReportGenerateFromPortfolio');
    const mode = reportGenerationMode(consultingReportContent), sharedReview = mode === 'review';
    const action = sharedReview ? reportReviewGeneration(consultingReportContent) : null;
    if (consultingReportContent?.canAttachPdf) {
        generate.hidden = false;
        generate.textContent = consultingReportContent.pdf?.current ? '보고서 교체' : '보고서 준비';
        generate.disabled = consultingReportPortfolioBusy || consultingReportContentBusy || consultingReportSourceBusy || consultingReportSourceDirty
            || consultingReportFactsBusy || reportAdmissionUnavailable(consultingReportSource?.reportFacts) || Boolean(reportFactsNode('consultingReportSummaryVersion')?.value);
        return;
    }
    generate.hidden = !(sharedReview ? action.canPrepare : consultingReportContent?.canGenerate);
    generate.textContent = mode === 'draft' ? '이 포트폴리오로 본문 초안 생성' : !sharedReview ? '이 포트폴리오로 보고서 생성' : action.mode === 'existing' ? '플랜 C 변경'
        : action.mode === 'initial' ? '첫 검수용 PDF 준비' : action.mode === 'recovery' ? '기존 플랜 복구 확인' : action.mode === 'retry' ? '본문 재시도 준비' : '변경한 기준 확인';
    generate.disabled = sharedReview ? consultingReportPortfolioBusy || consultingReportContentBusy || consultingReportSourceBusy
        || consultingReportSourceDirty || consultingReportFactsBusy || reportAdmissionUnavailable(consultingReportSource?.reportFacts)
        || Boolean(reportFactsNode('consultingReportSummaryVersion')?.value) : consultingReportPortfolioBusy || reportFactsNode('consultingReportGenerateContent').disabled;
}

function reportPortfolioSlotActions(container, plan, group, fact, review) {
    if (!consultingReportFacts?.canEditPortfolio) return;
    const actions = reportFactElement('div', undefined, 'consulting-actions');
    const label = `${plan}안 ${reportFactGroups[group]}`;
    const locked = reportPortfolioState().locks.includes(`${plan}.${group}`);
    if (locked) actions.append(reportFactElement('span', '고정됨', 'consulting-caption'));
    if (!locked) {
        const button = reportPortfolioButton(fact || review ? '후보 바꾸기' : '후보 선택', () => openConsultingReportPortfolio(plan, group), `${label} 후보 ${fact || review ? '바꾸기' : '선택'}`);
        button.setAttribute('aria-controls', 'consultingReportPortfolioEditor');
        button.setAttribute('aria-expanded', 'false');
        button.setAttribute('aria-haspopup', 'dialog');
        actions.append(button);
    }
    if (review) actions.append(reportPortfolioButton(fact ? '이전 선택 복원' : '선택 취소', () => {
        openConsultingReportPortfolio(plan, group, false);
        editConsultingReportPortfolio('removeConditional', review.unitId);
    }, `${label} ${fact ? '이전 선택 복원' : '선택 취소'}`));
    else if (fact) actions.append(reportPortfolioButton(locked ? '고정 해제' : '고정', () => {
        openConsultingReportPortfolio(plan, group, false);
        editConsultingReportPortfolio(locked ? 'unlock' : 'lock');
    }, `${label} ${locked ? '고정 해제' : '고정'}`));
    container.append(actions);
}

function reportPortfolioCard(slot) {
    return slot && reportFactsNode('consultingReportFactsResult').querySelector(`[data-portfolio-slot="${slot.plan}.${slot.group}"]`);
}

function reportPortfolioOpener(card) {
    return card?.querySelector('[aria-controls="consultingReportPortfolioEditor"]');
}

function attachReportPortfolioEditor(slot) {
    const card = reportPortfolioCard(slot), opener = reportPortfolioOpener(card);
    if (!opener) return false;
    opener.setAttribute('aria-expanded', 'true');
    return true;
}

function focusReportPortfolioCard(slot, message) {
    const card = reportPortfolioCard(slot), opener = reportPortfolioOpener(card);
    if (!card) return;
    if (message) {
        const status = reportFactElement('p', message, 'consulting-caption');
        status.setAttribute('role', 'status');
        card.lastElementChild.append(status);
    }
    const target = opener || card.querySelector('h4');
    if (!target) return;
    if (!opener) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
}

function closeConsultingReportPortfolio(focus = false) {
    const slot = consultingReportPortfolioSlot;
    consultingReportPortfolioSlot = null;
    const editor = reportFactsNode('consultingReportPortfolioEditor');
    if (editor.open) editor.close();
    editor.removeAttribute('data-entry');
    const form = reportFactsNode('consultingReportManualForm');
    if (form) {
        form.reset();
        form.querySelector('details').open = false;
        form.closest('section').hidden = true;
        editor.querySelectorAll('.consulting-portfolio-mode button').forEach((b,i)=>b.setAttribute('aria-pressed', String(i === 0)));
    }
    editor.hidden = true;
    reportFactsNode('consultingReportSchoolList').replaceChildren();
    reportPortfolioOpener(reportPortfolioCard(slot))?.setAttribute('aria-expanded', 'false');
    reportFactsNode('consultingReportCandidateResults').replaceChildren();
    reportFactsNode('consultingReportPortfolioComparison').replaceChildren();
    reportFactsNode('consultingReportPortfolioComparison').hidden = true;
    reportFactsNode('consultingReportCandidateMore').hidden = true;
    reportFactsNode('consultingReportExcludedCandidates').hidden = true;
    reportFactsNode('consultingReportExcludedCandidates').open = false;
    reportPortfolioStatus('');
    if (focus) focusReportPortfolioCard(slot);
}

function resetConsultingReportPortfolio() {
    consultingReportPortfolioRequest++;
    consultingReportPortfolioBusy = false;
    closeConsultingReportPortfolio();
}

function isReportProductionFromDev(source) {
    return source?.stage === 'PROD' && (source.fromDevelopment === true || (typeof IS_DEV !== 'undefined' && IS_DEV));
}

function openConsultingReportPortfolio(plan, group, show = true) {
    if (!reportPortfolioWritable()) return;
    closeConsultingReportPortfolio();
    const production = isReportProductionFromDev(consultingReportSource);
    const trialOnly = production && consultingReportSource.manualEntryMode === 'trial';
    consultingReportPortfolioSlot = { plan, group, items: [], query: '', nextOffset: null, candidate: null, trialOnly };
    reportFactsNode('consultingReportCandidateQuery').value = '';
    reportFactsNode('consultingReportPortfolioTitle').textContent = plan + '안 ' + reportFactGroups[group] + ' 후보 비교' +
        (production ? ' · 운영 접수' : consultingReportSource.stage === 'DEV' ? ' · 개발 접수' : '');
    const editor = reportFactsNode('consultingReportPortfolioEditor');
    if (show) {
        if (!attachReportPortfolioEditor(consultingReportPortfolioSlot)) return closeConsultingReportPortfolio();
        editor.hidden = false;
        showPortfolioPane('schools');
        editor.showModal();
        searchConsultingReportPortfolio(false, '', true);
        reportFactsNode('consultingReportPortfolioTitle').focus({ preventScroll: true });
    }
}

function reportPortfolioBasis(source, workspace) {
    return { caseId: source.caseId, expectedCaseRevision: source.caseRevision, expectedSourceRevision: workspace.sourceRevision,
        expectedSourceDigest: workspace.sourceDigest, expectedFactsRevision: workspace.revision };
}

function reportPortfolioOwns(slot, source) {
    return consultingReportPortfolioSlot === slot && consultingReportSource === source;
}

function reportCandidateRequirements(item) {
    return (item.requirements || []).filter(name => name !== '자료 확인' && name !== '점수 기준').join('·');
}

function appendPortfolioSummary(info, summary, blocked) {
    if (!summary) return;
    const n = (kind, value) => reportCalculationNumber({ status:'calculator_estimate', displayPrecision:summary.displayPrecision }, kind, value);
    const metrics = [];
    if (Number.isFinite(summary.score)) metrics.push((summary.scope === 'csat_component' ? '수능 반영분 ' : '환산 ') + n('score', summary.score));
    if (Number.isFinite(summary.pass)) metrics.push('예상 합격선 ' + n('cut', summary.pass));
    const values = reportFactElement('span', undefined, 'consulting-candidate-metrics');
    if (summary.status === 'estimated' && Number.isInteger(summary.percent)) {
        const label = { ...reportFactBandLabels, neutral:'소신', challenge:'상향' }[summary.band];
        const tag = reportFactElement('strong', '약 ' + summary.percent + '% · ' + label, 'consulting-candidate-band');
        tag.dataset.band = summary.band;
        values.append(tag);
    } else {
        if (Number.isInteger(summary.comparisonPercent)) {
            values.append(reportFactElement('strong', '비교용 약 ' + summary.comparisonPercent + '%', 'consulting-candidate-band'));
        }
        const reason = {
            conditional:'전형 조건 확인', comparable:'전형 조건 확인',
            score_only:'환산만 가능 · 합격선 미확인', subjects:'필수 응시 과목 미충족',
            ineligible:'지원 요건 미충족', eligibility:'지원 자격 확인 필요',
            carryover:'수시 이월 인원 확인 필요', unavailable:'비교 자료 부족'
        }[summary.status];
        values.append(reportFactElement('span', blocked ? '지원 조건 확인' : reason || '전형 조건 확인', 'consulting-caption'));
    }
    for (const text of metrics) values.append(reportFactElement('span', text));
    info.append(values);
}

function renderConsultingReportPortfolioCandidates() {
    const slot = consultingReportPortfolioSlot;
    if (!slot) return;
    const excluded = reportPortfolioState().exclusions.filter(row => row.plan === slot.plan && row.group === slot.group);
    const excludedIds = new Set(excluded.map(row => row.unitId));
    const rows = slot.items.map(item => {
        const row = reportFactElement('li');
        const name = [item.university, item.major, item.displayCampus || item.campus, item.track].filter(Boolean);
        const info = reportFactElement('span', name.join(' · '));
        const requirements = reportCandidateRequirements(item);
        if (requirements) info.append(reportFactElement('p', requirements + ' 확인 필요', 'consulting-caption'));
        appendPortfolioSummary(info, item.summary, item.universityLimitReached || excludedIds.has(item.unitId));
        if (item.universityLimitReached && item.hold) info.append(reportFactElement('p', '이 대학의 지원 한도를 채웠습니다.', 'consulting-caption'));
        row.append(info);
        if (excludedIds.has(item.unitId)) row.append(reportFactElement('span', '추천 제외', 'consulting-caption'));
        else if (item.universityLimitReached && !item.hold) row.append(reportFactElement('span', `${slot.plan}안에서 이 대학의 지원 한도를 채웠습니다.`, 'consulting-caption'));
        else if (item.hold) {
            const label = item.hold === 'directory' ? '학과 선택' : item.hold === 'carryover' ? '조건 확인' : '점수 비교';
            row.append(reportPortfolioButton(label, () => editConsultingReportPortfolio('preview', item.unitId), name.join(' ') + ' ' + label));
        }
        else row.append(reportPortfolioButton('점수 비교', () => editConsultingReportPortfolio('preview', item.unitId), `${name.join(' ')} 점수 비교`));
        return row;
    });
    reportFactsNode('consultingReportCandidateResults').replaceChildren(...rows);
    reportFactsNode('consultingReportCandidateMore').hidden = slot.nextOffset === null;
    reportFactsNode('consultingReportExcludedCandidates').hidden = !excluded.length;
    reportFactsNode('consultingReportExcludedList').replaceChildren(...excluded.map(item => {
        const row = reportFactElement('div', undefined, 'consulting-report-exclusion');
        row.append(reportFactElement('span', item.label), reportPortfolioButton('복원', () => editConsultingReportPortfolio('restore', item.unitId), `${item.label} 복원`));
        return row;
    }));
    updateConsultingReportPortfolioButtons();
}

function setReportEntryMode(manual) {
    const slot = consultingReportPortfolioSlot;
    if (!slot || !reportPortfolioWritable()) return;
    const editor = reportFactsNode('consultingReportPortfolioEditor');
    const form = reportFactsNode('consultingReportManualForm');
    if ((editor.dataset.entry === 'manual') === manual) return;
    clearPortfolioPreview(slot);
    editor.dataset.entry = manual ? 'manual' : 'search';
    editor.querySelectorAll('.consulting-portfolio-mode button').forEach((b,i)=>b.setAttribute('aria-pressed', String(i === Number(manual))));
    form.closest('section').hidden = !manual;
    reportPortfolioStatus('');
    if (!manual) {
        showPortfolioPane(slot.query || slot.school ? 'units' : 'schools');
        reportFactsNode('consultingReportCandidateQuery').focus();
        return;
    }
    const formHint = form.querySelector('.consulting-caption');
    formHint.textContent = slot.trialOnly
        ? '운영 접수입니다. 직접 입력한 점수만 시험 계산하며 후보는 저장되지 않습니다. 교체와 보고서 생성은 개발 접수에서 시험하세요.'
        : isReportProductionFromDev(consultingReportSource)
            ? '운영 접수입니다. 이 후보를 채택하면 실제 운영 보고서에 반영됩니다.'
            : '목록에 없는 모집단위를 입력하세요. 세 점수는 같은 전형의 환산 기준으로 입력해 주세요.';
    form.querySelector('[type="submit"]').textContent = slot.trialOnly ? '점수만 시험 계산' : '합격 가능성 계산';
    const result = consultingReportFacts.record.result;
    const currentId = result['plan'+slot.plan].slots.find(row => row.group === slot.group)?.factId;
    const previous = result.facts.find(row => row.admissionUnitId === currentId)?.referenceComparison?.manual;
    if (!slot.hasManualDraft) {
        if (previous) {
            for (const [key,value] of Object.entries(previous)) {
                if (key !== 'group' && form.elements.namedItem(key)) form.elements.namedItem(key).value = value ?? '';
            }
            form.querySelector('details').open = Boolean(previous.campus || previous.track || previous.capacity || previous.maximumScore);
        } else if (slot.query?.length <= 60) form.elements.school.value = slot.query;
        slot.hasManualDraft = true;
    }
    reportFactsNode('consultingManualTitle').textContent = slot.plan + '안 ' + reportFactGroups[slot.group] + ' · ' + (previous ? '입력값 수정' : '후보 직접 입력');
    showPortfolioPane('manual');
    form.closest('section').scrollTop = 0;
    form.elements.school.focus();
}

function resetManualComparison() {
    const slot = consultingReportPortfolioSlot;
    if (!slot || consultingReportPortfolioBusy) return;
    clearPortfolioPreview(slot);
    reportPortfolioStatus('');
}

function previewManualCandidate() {
    const slot = consultingReportPortfolioSlot;
    if (!slot || !reportPortfolioWritable()) return;
    const form = reportFactsNode('consultingReportManualForm');
    const data = Object.fromEntries(new FormData(form));
    const fail = (key, message) => {
        const field = form.elements.namedItem(key);
        const extra = field.closest('details');
        if (extra) extra.open = true;
        reportPortfolioStatus(message, 'error');
        field.focus();
    };
    for (const key of ['school','major','campus','track']) {
        data[key] = data[key].trim().replace(/\s+/g,' ');
        if ((key === 'school' || key === 'major') && !data[key]) return fail(key, '대학교와 모집단위를 입력해주세요.');
    }
    for (const key of ['score','pass','registered70','maximumScore','capacity']) {
        const value = data[key].trim();
        if (!value && ['maximumScore','capacity'].includes(key)) { data[key] = null; continue; }
        const n = Number(value.replaceAll(',',''));
        if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,6})?$/.test(value) || n > 1000000) return fail(key, '숫자를 확인해주세요. 점수는 소수점 여섯 자리까지 입력할 수 있습니다.');
        data[key] = n;
    }
    if (data.pass <= 0) return fail('pass', '예상 합격선은 0보다 커야 합니다.');
    if (data.registered70 <= data.pass) return fail('registered70','등록자 기준선은 예상 합격선보다 높아야 합니다.');
    if (data.maximumScore !== null && data.maximumScore < Math.max(data.score,data.registered70)) return fail('maximumScore','학생 점수나 예상 컷이 만점을 넘습니다. 가산점을 포함한 만점을 확인해주세요.');
    if (data.capacity !== null && (!Number.isInteger(data.capacity) || data.capacity < 1 || data.capacity > 100000)) return fail('capacity','최초 모집인원은 1~100,000 사이의 정수로 입력해주세요.');
    if (slot.trialOnly) return trialReportScores(slot, data);
    return editConsultingReportPortfolio('preview', null, false, {...data, group:slot.group});
}

function manualEntryBackButton() {
    return reportPortfolioButton('입력값 수정', () => {
        showPortfolioPane('manual');
        reportFactsNode('consultingReportManualForm').elements.school.focus();
    });
}

async function trialReportScores(slot, input) {
    const {score, pass, registered70, maximumScore, capacity} = input;
    const source = consultingReportSource;
    const request = ++consultingReportPortfolioRequest;
    clearPortfolioPreview(slot);
    consultingReportPortfolioBusy = true;
    updateConsultingReportSourceButtons();
    reportPortfolioStatus('입력한 점수만 시험 계산하고 있습니다.', 'loading');
    try {
        const result = await requestConsultingAdmin('admin_edit_report_portfolio', {
            action: 'trial', scores: {score, pass, registered70, maximumScore, capacity}
        });
        if (request !== consultingReportPortfolioRequest || !reportPortfolioOwns(slot, source)) return;
        const bands = { ...reportFactBandLabels, neutral:'소신', challenge:'상향' };
        if (result?.trialOnly !== true || !Number.isInteger(result.percent) || result.percent < 2 || result.percent > 98 ||
            !Object.hasOwn(bands, result.riskBand)) throw new Error('시험 계산 결과를 확인할 수 없습니다.');
        const pane = reportFactsNode('consultingReportPortfolioComparison');
        const card = reportFactElement('article', undefined, 'consulting-report-fact-card');
        const head = reportFactElement('div', undefined, 'consulting-report-fact-head');
        head.append(reportFactElement('h4', input.school), reportFactElement('p', input.major, 'consulting-report-fact-major'));
        card.append(head);
        appendReportFactValues(card, [
            ['학생 환산점수', reportFactNumber(score) + '점'],
            ['예상 합격선', reportFactNumber(pass) + '점'],
            ['합격선 대비', reportFactDelta(score - pass)],
            ['등록자 기준선', reportFactNumber(registered70) + '점'],
            ['등록자 기준선 대비', reportFactDelta(score - registered70)]
        ], '입력한 점수만으로 계산했습니다. 지원 자격과 조합은 검토하지 않았습니다.');
        const warning = manualScoreWarning(input);
        if (warning) card.append(reportFactElement('p', warning, 'consulting-report-source-notice'));
        pane.replaceChildren(manualEntryBackButton(), card);
        pane.hidden = false;
        showPortfolioPane('compare');
        pane.parentElement.scrollTop = 0;
        reportPortfolioStatus('시험 계산 약 ' + result.percent + '% · ' + bands[result.riskBand] + ' · 저장 안 됨', 'success');
    } catch (error) {
        if (request === consultingReportPortfolioRequest && reportPortfolioOwns(slot, source)) {
            reportPortfolioStatus(error.code === 'INVALID_REPORT_SOURCE_INPUT' ? '개발 환경에 시험 계산 기능이 적용됐는지 확인해주세요.'
                : error.message || '시험 계산을 완료하지 못했습니다.', 'error');
        }
    } finally {
        if (request === consultingReportPortfolioRequest) {
            consultingReportPortfolioBusy = false;
            updateConsultingReportSourceButtons();
        }
    }
}

function manualScoreWarning({score, pass, registered70}) {
    return Math.max(score, registered70) > pass * 1.25 || score < pass * 0.75
        ? '점수 차이가 큽니다. 세 점수의 단위와 가산점을 확인해주세요.' : '';
}

function showPortfolioPane(name) {
    const editor = reportFactsNode('consultingReportPortfolioEditor');
    editor.dataset.view = name;
    editor.querySelectorAll('.consulting-report-switches button').forEach((button, i) =>
        button.setAttribute('aria-pressed', String(['schools', 'units', 'compare'][i] === name)));
}

function clearPortfolioPreview(slot) {
    slot.candidate = null;
    slot.reviewUnitId = null;
    slot.previewDigest = null;
    const pane = reportFactsNode('consultingReportPortfolioComparison');
    pane.replaceChildren();
    pane.hidden = true;
}

function resetReportCandidateSearch() {
    const slot = consultingReportPortfolioSlot;
    if (!slot) return;
    clearPortfolioPreview(slot);
    slot.items = [];
    slot.nextOffset = null;
    slot.school = '';
    renderConsultingReportPortfolioCandidates();
    reportFactsNode('consultingReportUnitTitle').textContent = '학과·전형';
    for (const button of reportFactsNode('consultingReportSchoolList').querySelectorAll('button')) button.setAttribute('aria-pressed','false');
    reportPortfolioStatus('검색을 누르거나 목록에서 대학을 선택하세요.');
    showPortfolioPane('schools');
}

function renderPortfolioSchools(schools) {
    const query = reportFactsNode('consultingReportCandidateQuery');
    reportFactsNode('consultingReportSchoolList').replaceChildren(...schools.map(school => {
        const item = reportFactElement('li');
        const button = reportPortfolioButton(school.name, () => {
            query.value = '';
            searchConsultingReportPortfolio(false, school.key);
        });
        button.dataset.school = school.key;
        button.append(reportFactElement('span', school.count + '개'));
        item.append(button);
        return item;
    }));
}

async function searchConsultingReportPortfolio(more = false, school = '', index = false) {
    const slot = consultingReportPortfolioSlot, source = consultingReportSource;
    if (!slot || !reportPortfolioWritable() || more && slot.nextOffset === null) return;
    if (!more) {
        resetReportCandidateSearch();
        slot.school = school;
        for (const button of reportFactsNode('consultingReportSchoolList').querySelectorAll('button')) {
            button.setAttribute('aria-pressed', String(button.dataset.school === school));
        }
    }
    const query = more ? slot.query : reportFactsNode('consultingReportCandidateQuery').value.trim();
    const request = ++consultingReportPortfolioRequest;
    consultingReportPortfolioBusy = true;
    updateConsultingReportSourceButtons();
    reportPortfolioStatus('모집단위를 검색하고 있습니다.', 'loading');
    try {
        const data = await requestConsultingAdmin('admin_list_report_portfolio_candidates', {
            ...reportPortfolioBasis(source, consultingReportFacts), plan: slot.plan, group: slot.group, query, offset: more ? slot.nextOffset : 0,
            ...(slot.school ? { school: slot.school } : {}), ...(index ? { index: true } : {})
        });
        if (!reportPortfolioOwns(slot, source)) return;
        if (index) renderPortfolioSchools(data.schools || []);
        if (!more && !index) showPortfolioPane('units');
        slot.query = query;
        slot.items = more ? [...slot.items, ...data.items] : data.items;
        slot.nextOffset = data.nextOffset;
        renderConsultingReportPortfolioCandidates();
        const total = data.total ?? slot.items.length;
        const label = slot.school && slot.items.length ? slot.items[0].university : '학과·전형';
        const heading = reportFactsNode('consultingReportUnitTitle');
        heading.textContent = label + ' · ' + total + '개';
        if (!more) heading.parentElement.scrollTop = 0;
        const other = data.otherGroups?.map(g => reportFactGroups[g]).join('·');
        reportPortfolioStatus(index && data.schools?.length ? reportFactGroups[slot.group] + ' 대학 ' + data.schools.length + '곳 · 전형 ' + total + '개'
            : total ? total + '개 중 ' + slot.items.length + '개 표시' : other ? other + '에서 찾았습니다. 이 자리에는 넣을 수 없습니다.' : '이 모집군에서 일치하는 대학·학과를 찾지 못했습니다.');
        if (!total && !other && !index) {
            const row = reportFactElement('li');
            row.append(reportPortfolioButton('목록에 없는 후보 직접 입력', () => setReportEntryMode(true)));
            reportFactsNode('consultingReportCandidateResults').append(row);
        }
    } catch (error) {
        if (reportPortfolioOwns(slot, source)) reportPortfolioRequestError(slot, error, '검색을 완료하지 못했습니다.');
    }
    finally { if (request === consultingReportPortfolioRequest) { consultingReportPortfolioBusy = false; updateConsultingReportSourceButtons(); } }
}

function reportPortfolioScoreCard(item, score) {
    const card = reportFactElement('article', undefined, 'consulting-report-fact-card');
    const head = reportFactElement('div', undefined, 'consulting-report-fact-head');
    head.append(reportFactElement('p', '수능 점수 참고', 'consulting-eyebrow'),
        reportFactElement('h4', item.university), reportFactElement('p', item.major, 'consulting-report-fact-major'),
        reportFactElement('p', [item.displayCampus || item.campus, item.track].filter(Boolean).join(' · '), 'consulting-caption'));
    const metrics = reportFactElement('dl', undefined, 'consulting-report-fact-metrics');
    const row = document.createElement('div');
    row.append(reportFactElement('dt', '수능 환산점수'), reportFactElement('dd', reportFactNumber(score) + '점'));
    metrics.append(row);
    card.append(head, metrics, reportFactElement('p', '이전 서버에서 점수만 받았습니다. 보고서 서버 업데이트 후 작성 기준을 새로고침하세요.', 'consulting-report-source-notice'));
    return card;
}

function reportPortfolioReviewCard(review, title) {
    const card = reportFactElement('article', undefined, 'consulting-report-fact-card');
    const head = reportFactElement('div', undefined, 'consulting-report-fact-head');
    head.append(reportFactElement('p', title, 'consulting-eyebrow'), reportFactElement('h4', review.university),
        reportFactElement('p', review.major, 'consulting-report-fact-major'),
        reportFactElement('p', [review.campus, review.track].filter(Boolean).join(' · '), 'consulting-caption'));
    card.append(head);
    const rows = [];
    if (Number.isFinite(review.score)) rows.push([review.scope === 'csat_component' ? '수능 반영분' : '환산점수', reportFactNumber(review.score) + '점']);
    if (Number.isFinite(review.pass)) {
        rows.push(['예상 합격선', reportFactNumber(review.pass) + '점']);
        if (Number.isFinite(review.score)) rows.push(['합격선 대비', reportFactDelta(review.score - review.pass)]);
    }
    const messages = {
        directory:'해당 학년도 모집군과 전형을 확인하세요.', subjects:'필수 응시 과목 조건을 충족하지 않습니다.', ineligible:'이 전형의 지원 자격을 충족하지 않습니다.',
        eligibility:'학생의 지원 자격을 확인할 자료가 부족합니다.', score_only:'같은 기준으로 비교할 합격선이 없어 점수만 표시합니다.',
        unavailable:'검증된 환산점수를 확인할 수 없습니다.', carryover:'이월 인원 확인 전입니다.'
    };
    const requirements = reportCandidateRequirements(review);
    appendReportFactValues(card, rows, review.note || messages[review.selectionStatus || review.status] || (requirements ? requirements + ' 확인 필요' : ''));
    return card;
}

function reportPortfolioReloadButton(slot) {
    return reportPortfolioButton('작성 기준 새로고침', async () => {
        if (slot !== consultingReportPortfolioSlot || !reportPortfolioWritable()) return;
        const caseId = consultingReportSource.caseId;
        closeConsultingReportPortfolio();
        if (await reloadConsultingReportSource() && consultingReportSource?.caseId === caseId) {
            const title = reportFactsNode('consultingReportNextTitle');
            title.focus({ preventScroll: true });
            title.scrollIntoView({ block: 'center' });
        }
    });
}

function reportPortfolioRequestError(slot, error, fallback) {
    if (!['REPORT_SOURCE_STALE', 'REPORT_SOURCE_CONFLICT'].includes(error.code)) {
        reportPortfolioStatus(error.message || fallback, 'error');
        return;
    }
    clearPortfolioPreview(slot);
    reportPortfolioStatus('작성 자료가 바뀌었습니다. 최신 자료를 불러와주세요.', 'error');
    reportFactsNode('consultingReportPortfolioStatus').append(reportPortfolioReloadButton(slot));
}

function finishReportComparison(pane, actions) {
    const body = reportFactElement('div',undefined,'consulting-comparison-body');
    body.append(...pane.childNodes);
    pane.append(body,actions);
    updateConsultingReportPortfolioButtons();
}

function reportReviewDecision(pane, slot, item, data) {
    if (item.universityLimitReached || data.reviewBlocker === 'REPORT_PORTFOLIO_UNIVERSITY_LIMIT') {
        pane.append(reportFactElement('p', `${slot.plan}안의 대학별 지원 한도를 채워 점수만 비교할 수 있습니다.`, 'consulting-caption'));
        return;
    }
    if (data.reviewBlocker === 'REPORT_PORTFOLIO_CANDIDATE_EXCLUDED') {
        pane.append(reportFactElement('p', '지원 지역이나 제외 조건과 충돌합니다. 상담과 전략에서 희망 조건을 확인하세요.', 'consulting-report-source-notice'));
        return;
    }
    const review = data.scorePreview.review;
    const summary = item.summary;
    if (summary && Number.isInteger(summary.comparisonPercent) && summary.score === review.score && summary.pass === review.pass) {
        pane.append(reportFactElement('p', '비교용 약 ' + summary.comparisonPercent + '% · 전형 조건 확인 전', 'consulting-caption'));
    }
    if (!review.canKeep || !data.previewDigest) {
        if (review.status === 'comparable') {
            const legacy = item.hold === 'pending' && item.requirements?.includes('자료 확인') && !review.requirements?.length;
            pane.append(reportFactElement('p', legacy ? '이 후보를 저장하려면 보고서 서버 업데이트가 필요합니다.'
                : '이 전형은 현재 저장할 수 없습니다. 지원 조건을 확인해주세요.', 'consulting-report-source-notice'));
            if (legacy) pane.append(reportPortfolioReloadButton(slot));
        }
        return;
    }
    slot.reviewUnitId = item.unitId;
    slot.previewDigest = data.previewDigest;
    const button = reportPortfolioButton('이 후보 저장', () => editConsultingReportPortfolio('keepConditional', item.unitId));
    button.classList.replace('consulting-btn-secondary', 'consulting-btn-primary');
    const actions = reportFactElement('div', undefined, 'consulting-actions');
    actions.append(button);
    finishReportComparison(pane, actions);
}

function renderConsultingReportPortfolioComparison(data, unitId) {
    const slot = consultingReportPortfolioSlot, candidate = data.candidate;
    const pane = reportFactsNode('consultingReportPortfolioComparison');
    const result = consultingReportFacts.record.result;
    const previousId = result[`plan${slot.plan}`].slots.find(row => row.group === slot.group)?.factId;
    const previous = result.facts.find(item => item.admissionUnitId === previousId);
    const active = result.conditionalChoices?.find(c => c.plan === slot.plan && c.group === slot.group);
    const score = data.scorePreview;
    const item = score && slot.items.find(row => row.unitId === unitId);
    if (score && (!item || score.unitId !== unitId || score.group !== slot.group
        || !(score.review?.score === null && score.convertedScore === null) && (!Number.isFinite(score.convertedScore) || score.convertedScore < 0)
        || score.review && (score.review.score !== score.convertedScore || score.review.university !== item.university || score.review.major !== item.major))) {
        throw new Error('후보 정보를 다시 확인해주세요.');
    }
    slot.candidate = score ? null : candidate;
    const grid = reportFactElement('div', undefined, 'consulting-report-candidate-compare');
    if (active) grid.append(reportPortfolioReviewCard(active, '현재 후보'));
    else if (previous) grid.append(reportFactCard(previous, '현재 후보', true));
    const title = active || previous ? '비교 후보' : slot.plan + '안 ' + reportFactGroups[slot.group] + ' 후보';
    grid.append(score?.review ? reportPortfolioReviewCard(score.review, title) : score ? reportPortfolioScoreCard(item, score.convertedScore)
        : reportFactCard(candidate, candidate.admissionUnitId === previousId ? active ? '이전 선택' : '현재 선택' : title, true));
    pane.replaceChildren(grid);
    const impact = reportSelectionImpact(data, slot, consultingReportFacts);
    if (impact) pane.prepend(impact);
    pane.hidden = false;
    showPortfolioPane('compare');
    pane.parentElement.scrollTop = 0;
    if (score?.review) {
        if (active?.unitId !== unitId) return reportReviewDecision(pane, slot, item, data);
        pane.append(reportFactElement('p', '이미 이 자리에 저장된 후보입니다.', 'consulting-caption'));
        return;
    }
    if (score) {
        pane.append(reportPortfolioReloadButton(slot));
        return;
    }
    const manual = candidate.referenceComparison?.manual;
    if (manual) {
        slot.previewDigest = data.previewDigest;
        pane.prepend(manualEntryBackButton());
        const missing = [!manual.maximumScore && '만점', !manual.capacity && '모집인원'].filter(Boolean);
        if (missing.length) pane.append(reportFactElement('p', missing.join('·') + ' 정보 없이 계산했습니다.', 'consulting-caption'));
        const warning = manualScoreWarning(manual);
        if (warning) pane.append(reportFactElement('p', warning, 'consulting-report-source-notice'));
    }
    if (candidate.admissionUnitId === previousId) {
        if (active) pane.append(reportPortfolioButton('이전 선택 복원', () => editConsultingReportPortfolio('removeConditional', active.unitId)));
        else pane.append(reportFactElement('p', '이미 이 자리에 저장된 후보입니다.', 'consulting-caption'));
        return;
    }
    const actions = reportFactElement('div', undefined, 'consulting-actions');
    const excludePrevious = document.createElement('input');
    excludePrevious.type = 'checkbox';
    if (!active && previous && !previous.referenceComparison?.manual) {
        const label = reportFactElement('label', undefined, 'consulting-report-exclude-previous');
        label.append(excludePrevious, document.createTextNode('현재 후보를 이 자리의 추천에서 제외'));
        pane.append(label);
    }
    if (manual) {
        const label = reportFactElement('label', undefined, 'consulting-manual-check');
        const reviewed = document.createElement('input');
        reviewed.type = 'checkbox';
        label.append(reviewed, document.createTextNode('모집군과 지원 자격, 환산점수 및 두 컷의 기준을 확인했습니다.'));
        pane.append(label);
        actions.append(reportPortfolioButton('이 후보 저장', () => {
            if (!reviewed.checked) {
                reportPortfolioStatus('채택 전에 모집군과 지원 조건 확인란을 선택해주세요.', 'error');
                reviewed.focus();
                return;
            }
            editConsultingReportPortfolio('select', candidate.admissionUnitId, excludePrevious.checked, manual);
        }));
    } else {
        actions.append(reportPortfolioButton('이 후보 저장', () => editConsultingReportPortfolio('select', candidate.admissionUnitId, excludePrevious.checked)),
            reportPortfolioButton('추천에서 제외', () => editConsultingReportPortfolio('exclude', candidate.admissionUnitId), '이 후보 추천에서 제외'));
    }
    actions.firstElementChild.classList.replace('consulting-btn-secondary', 'consulting-btn-primary');
    finishReportComparison(pane, actions);
}

async function editConsultingReportPortfolio(action, unitId, excludePrevious = false, manual = null) {
    const slot = consultingReportPortfolioSlot, source = consultingReportSource;
    if (!slot || !reportPortfolioWritable()) return;
    if (['select','exclude'].includes(action) && slot.candidate?.admissionUnitId !== unitId) return;
    if (action === 'keepConditional' && (slot.reviewUnitId !== unitId || !slot.previewDigest)) return;
    const numeric = ['preview', 'recommend', 'select'].includes(action);
    if (action === 'preview' || action === 'recommend') {
        clearPortfolioPreview(slot);
    }
    const request = ++consultingReportPortfolioRequest;
    let savedInPortfolio = false;
    consultingReportPortfolioBusy = true;
    updateConsultingReportSourceButtons();
    reportPortfolioStatus(manual ? (action === 'select' ? '직접 입력한 후보를 저장하고 있습니다.' : '입력한 점수로 합격 가능성을 계산하고 있습니다.') : numeric ? '검수 성적으로 이 자리의 후보를 계산하고 있습니다.' : '후보 선택 조건을 저장하고 있습니다.', 'loading');
    try {
        const data = await requestConsultingAdmin('admin_edit_report_portfolio', {
            ...reportPortfolioBasis(source, consultingReportFacts), plan: slot.plan, group: slot.group, action,
            ...(action === 'keepConditional' ? { confirmed:true, previewDigest:slot.previewDigest } : {}),
            ...(manual ? { manual, ...(action === 'select' ? { confirmed: true, previewDigest: slot.previewDigest } : {}) }
                : { ...(action === 'preview' ? { includeScoreOnly: true } : {}), ...(unitId ? { unitId } : {}) }), ...(excludePrevious ? { excludePrevious } : {})
        });
        if (!reportPortfolioOwns(slot, source)) return;
        if (['select', 'keepConditional', 'removeConditional'].includes(action)) {
            closeConsultingReportPortfolio();
            const status = (action === 'removeConditional' ? '선택을 취소했습니다.' : '후보를 저장했습니다.') +
                (data.result?.strategyReview?.pending ? ' 보고서 생성 전에 상담 합의를 확인하세요.' : '');
            const loaded = await loadConsultingReportSource(source.caseId, undefined, `${slot.plan}안 ${reportFactGroups[slot.group]} ${status}`, true);
            savedInPortfolio = loaded && consultingReportSource?.caseId === source.caseId && consultingReportStage === 'portfolio';
            if (!loaded && consultingReportSource?.caseId === source.caseId) {
                consultingReportFacts.canEditPortfolio = false;
                reportFactStatus('후보를 저장했습니다. 최신 포트폴리오를 다시 불러와주세요.', 'error');
            }
            return;
        }
        if (numeric) {
            if (request !== consultingReportPortfolioRequest) return;
            if (manual && (!data.candidate?.referenceComparison?.manual ||
                Object.entries(manual).some(([key,value]) => data.candidate.referenceComparison.manual[key] !== value))) throw new Error('중간에 자료가 바뀌었습니다. 다시 계산해주세요.');
            renderConsultingReportPortfolioComparison(data, unitId);
            const summary = manual && data.candidate.referenceComparison.offerEstimate;
            reportPortfolioStatus(summary ? '약 ' + summary.percent + '% · ' + data.candidate.reportRisk.label +
                (data.unchanged ? ' · 현재 후보와 같습니다.' : ' · 아래에서 지원 조건을 확인하고 채택하세요.')
                : data.scorePreview && !data.scorePreview.review ? '환산점수 비교 전용' : '', 'success');
        } else {
            source.caseRevision = data.caseRevision;
            renderConsultingReportFacts({ ...consultingReportFacts, portfolio: data.portfolio });
            if (action === 'exclude') { clearPortfolioPreview(slot); showPortfolioPane('units'); }
            if (['lock', 'unlock'].includes(action)) {
                closeConsultingReportPortfolio();
                reportFactStatus(`${slot.plan}안 ${reportFactGroups[slot.group]} ${action === 'lock' ? '후보를 고정했습니다.' : '고정을 해제했습니다.'}`, 'success');
            } else {
                renderConsultingReportPortfolioCandidates();
                reportPortfolioStatus(action === 'exclude' ? '이 자리의 추천에서 제외했습니다.' : '추천 후보로 복원했습니다.', 'success');
            }
        }
    } catch (error) {
        if (reportPortfolioOwns(slot, source)) {
            const target = reportFactsNode('consultingReportPortfolioEditor');
            if (target.hidden) reportFactStatus(error.message || '후보 선택 조건을 저장하지 못했습니다.', 'error');
            else if (error.code === 'REPORT_STRATEGY_CONFLICT') {
                reportPortfolioStatus('서버에서 기존 합의 또는 안정 개수 조건으로 교체를 거절했습니다. 저장되지 않았습니다. 보고서 서버의 적용 버전을 확인해주세요.', 'error');
            } else if (manual && error.code === 'INVALID_REPORT_SOURCE_INPUT') {
                reportPortfolioStatus(isReportProductionFromDev(source)
                    ? '운영 접수에서 직접 입력 요청을 처리하지 못했습니다. 운영 버전의 지원 여부를 확인하거나 개발 접수에서 시험해주세요.'
                    : '직접 입력 요청을 처리하지 못했습니다. 작성 자료를 새로고침하고 이 접수 환경의 직접 입력 기능 적용 여부를 확인해주세요.', 'error');
            } else if (manual && error.code === 'REPORT_PORTFOLIO_ALREADY_LISTED') {
                reportPortfolioStatus('기존 자료에 같은 대학·학과가 있어 직접 입력할 수 없습니다. ', 'error');
                reportFactsNode('consultingReportPortfolioStatus').append(reportPortfolioButton('기존 후보 찾기', () => {
                    if (!reportPortfolioWritable() || !reportPortfolioOwns(slot, source)) return;
                    setReportEntryMode(false);
                    const query = reportFactsNode('consultingReportCandidateQuery');
                    const label = manual.school + ' ' + manual.major;
                    query.value = label.length <= query.maxLength ? label : manual.school;
                    searchConsultingReportPortfolio();
                }));
            } else reportPortfolioRequestError(slot, error, '요청을 완료하지 못했습니다.');
        }
    } finally {
        if (request === consultingReportPortfolioRequest) {
            consultingReportPortfolioBusy = false;
            updateConsultingReportSourceButtons();
            if (savedInPortfolio) focusReportPortfolioCard(slot, '이 자리에 후보를 저장했습니다.');
        }
    }
}

async function generateConsultingReportFromPortfolio() {
    if (consultingReportContent?.canAttachPdf) {
        if (!reportFactsNode('consultingReportGenerateFromPortfolio').disabled) {
            chooseConsultingReportMethod(false);
            selectConsultingReportStage('preview',true);
        }
        return;
    }
    const sharedReview = reportGenerationMode(consultingReportContent) === 'review';
    if (reportFactsNode('consultingReportGenerateFromPortfolio').disabled || !(sharedReview ? reportReviewGeneration(consultingReportContent).canPrepare : consultingReportContent?.canGenerate)) return;
    selectConsultingReportStage('preview', true);
    if (!sharedReview) await queueConsultingReportContent();
}

function reportAllocationRule(allocation) {
    const { basis, floor, required, unit } = allocation;
    const type = { safe:'안정형', balanced:'균형형', challenge:'도전형', noRepeat:'재도전 불가 · 안정형 적용' }[basis];
    const minimum = floor ? '세 군 모두 ' + floor + unit + ' 이상, ' : '세 군 모두 수치가 있고 ';
    return type + ' · 각 안에서 ' + minimum + '한 군 이상 ' + required + unit + ' 이상';
}

function reportStableGoal(strategy) {
    const mode = {exact:'정확히',min:'최소',max:'최대'}[strategy?.stableMode];
    return mode ? '각 안에 안정 지원 ' + mode + ' ' + strategy.stableCount + '개' : '안정 개수 지정 없음';
}

function reportAllocationValue(slot, unit) {
    const missing = {direct:'산출 제외',empty:'미선택',unknown:'자료 미확인'}[slot.unavailable];
    if (missing) return missing;
    const label = unit === '%' ? ({neutral:'소신',challenge:'상향'})[slot.band] : null;
    return Math.floor(slot.point) + unit + ' ' + (label || reportFactBandLabels[slot.band] || '판단 보류');
}

function reportAllocationCard(allocation, plan, review, {previous, result} = {}) {
    const el = reportFactElement, card = el('div',undefined,'consulting-allocation-card');
    const row = review?.plans.find(p => p.plan === plan.plan);
    const heading = el('div',undefined,'consulting-allocation-head');
    const status = plan.met == null ? '판정 보류' : plan.met ? '충족' : '미충족';
    const stable = (previous ? previous.stable + '개 → ' : '') + plan.stable + '개';
    heading.append(el('strong',plan.plan + '안 · 위험 배분 ' + status),el('span','안정 ' + stable));
    card.dataset.met = String(plan.met === true);
    const slots = el('div',undefined,result ? 'consulting-allocation-list' : 'consulting-allocation-slots');
    const failures = [];
    for (const slot of plan.slots) {
        const cell = el('div'), name = reportFactGroups[slot.group];
        const text = reportAllocationValue(slot,allocation.unit);
        const value = el('span', text, 'consulting-report-fact-risk');
        value.dataset.band = slot.band;
        cell.append(el('span',name));
        if (result) {
            const choice = result.conditionalChoices?.find(c => c.plan === plan.plan && c.group === slot.group);
            const id = result['plan' + plan.plan].slots.find(s => s.group === slot.group)?.factId;
            const fact = result.facts.find(f => f.admissionUnitId === id);
            const line = el('div');
            const [school,major] = choice ? [choice.university,choice.major] : [fact?.universityName,fact?.admissionUnitName];
            line.append(el('strong',school || '—'));
            if (major) line.append(el('span',major));
            cell.append(line);
        }
        cell.append(value);
        slots.append(cell);
        if (slot.unavailable) failures.push(name + ' ' + text);
        else if (slot.point < allocation.floor) failures.push(name + ' ' + allocation.floor + allocation.unit + ' 미만');
    }
    if (plan.met === false && !plan.slots.some(s => s.point >= allocation.required)) failures.push(allocation.required + allocation.unit + ' 이상인 군 없음');
    if (row?.stableMet === false) failures.push('상담에서 정한 안정 개수와 다름');
    card.append(heading,slots);
    if (failures.length) card.append(el('strong',failures.join(' · '),'consulting-allocation-warning'));
    return card;
}

function reportSelectionImpact(data, slot, workspace) {
    const el = reportFactElement, allocation = data.allocation, review = data.strategyReview;
    const plan = allocation?.plans.find(p => p.plan === slot.plan);
    if (!plan) {
        if (data.plan?.complete && data.plan.riskSatisfied === false) {
            return el('p','위험 배분 미충족 · 교체 후 다른 군을 조정할 수 있습니다. 보고서 초안에서 생성 조건을 확인하세요.','consulting-report-source-notice');
        }
        return null;
    }
    const before = workspace.allocation?.plans.find(p => p.plan === slot.plan);
    const box = el('section',undefined,'consulting-allocation-preview');
    const change = data.candidate || data.scorePreview?.review;
    const nextName = [change?.universityName || change?.university, change?.admissionUnitName || change?.major].filter(Boolean).join(' · ');
    const from = before?.slots.find(s => s.group === slot.group), to = plan.slots.find(s => s.group === slot.group);
    box.append(el('strong',slot.plan + '안 ' + reportFactGroups[slot.group] + ' → ' + nextName));
    const track = [change?.campusName || change?.campus,change?.trackName || change?.track].filter(Boolean).join(' · ');
    if (track) box.append(el('span',track));
    if (from && to) box.append(el('span',reportAllocationValue(from,workspace.allocation.unit) + ' → ' + reportAllocationValue(to,allocation.unit)));
    box.append(reportAllocationCard(allocation, plan, review, {previous:before}), el('span',reportAllocationRule(allocation)));
    const target = review?.plans.find(p => p.plan === review.target);
    const prior = workspace.record.result.strategyReview;
    const agreed = workspace.strategy?.choices?.filter(c => c.status === 'agreed') || [];
    if (prior && target && prior.target !== target.plan) box.append(el('span','합의 대조 대상이 ' + prior.target + '안에서 ' + target.plan + '안으로 바뀝니다.'));
    if (review?.pending) {
        const affected = target.rows.flatMap((row,i) => row.unitId ? [] :
            [target.plan + '안 ' + reportFactGroups[row.group] + ' · ' + [agreed[i]?.school,agreed[i]?.major].filter(Boolean).join(' ')]);
        if (affected.length) box.append(el('strong','합의와 다른 자리 · ' + affected.join(' / '),'consulting-allocation-warning'));
        const unmet = review.plans.filter(p => !p.stableMet).map(p => p.plan + '안');
        if (unmet.length) box.append(el('span',unmet.join('·') + ' 조정 필요 · ' + reportStableGoal(workspace.strategy)));
        box.append(el('span','교체 저장 가능 · 보고서 생성 전 상담 합의 확인 필요'));
    } else if (review?.agreed) {
        box.append(el('span',review.target + '안에 상담 합의 ' + review.agreed + '건 모두 반영'));
    }
    if (plan.met === false) box.append(el('span','저장 후 다른 군을 조정하거나, 보고서 초안에서 위험 배분을 확인하세요.'));
    return box;
}

function renderReviewedReportStrategy(root,workspace) {
    const result = workspace.record?.result, review = result?.strategyReview;
    const {strategy,allocation} = workspace;
    if ((!strategy && !review && !allocation) || workspace.status === 'stale') return;
    const el = reportFactElement;
    const section = el('section',undefined,'consulting-allocation');
    if (allocation) {
        const cards = el('div',undefined,'consulting-allocation-plans');
        for (const plan of allocation.plans) cards.append(reportAllocationCard(allocation,plan,review,{result}));
        section.append(el('h4','전형 확정 전 확인'),el('strong','위험 배분 기준'),el('span',reportAllocationRule(allocation)),
            el('span','안정은 80' + allocation.unit + ' 이상인 자리만 셉니다. ' + reportStableGoal(strategy) + '.','consulting-caption'),cards);
    }
    if (review) {
        const agreed = (strategy?.choices || []).filter(x => x.status === 'agreed');
        const target = review.plans.find(x => x.plan === review.target);
        const comparison = review.pending ? el('details',undefined,'consulting-allocation-agreement') : el('div',undefined,'consulting-allocation-agreement');
        const heading = agreed.length ? '상담 합의 대조 · ' + review.target + '안 ' + target.matched + '/' + agreed.length + '건 일치' : '상담 조건 대조';
        if (review.pending) {
            comparison.id = 'consultingReportAgreementReview';
            comparison.open = true;
            comparison.append(el('summary',heading + ' · 확인 필요'));
        } else if (agreed.length) comparison.append(el('strong',heading));
        const add = (text,css) => comparison.append(el('p',text,css));
        if (!allocation) add(review.plans.map(row => row.plan + '안 안정 ' + row.stable + '개' + (row.stableMet ? '' : ' (조정 필요)')).join(' · ') +
            ' / ' + reportStableGoal(strategy));
        const states = { selected:'합의 일치', review:'합의 일치', sameGroup:'같은 군에 합의 중복', excluded:'제외 조건과 충돌', unmatched:'합의와 다름' };
        const offered = new Set();
        for (const [i,row] of target.rows.entries()) {
            const source = agreed[i] || {};
            const replacement = result.facts.find(f => f.admissionUnitId === result['plan' + target.plan].slots.find(slot => slot.group === row.group)?.factId);
            const conditional = result.conditionalChoices?.find(c => c.plan === target.plan && c.group === row.group);
            const name = [source.school, source.campus, source.major, source.track].filter(Boolean).join(' · ');
            const current = (conditional ? [conditional.university, conditional.major, conditional.campus, conditional.track] :
                [replacement?.universityName, replacement?.admissionUnitName, replacement?.campusName, replacement?.trackName]).filter(Boolean).join(' · ');
            const title = target.plan + '안 ' + reportFactGroups[row.group];
            const item = el('div',undefined,'consulting-agreement-item');
            item.dataset.match = String(Boolean(row.unitId));
            const body = el('div');
            item.append(el('strong',title + ' · ' + states[row.status]),body);
            if (row.unitId) {
                body.append(el('strong',current || name));
                if (!source.major && source.school) body.append(el('span','대학만 합의 · 학과는 별도 확인'));
            } else {
                body.append(el('span','학생과 합의한 후보 · ' + (name || '상담과 전략에서 확인')),el('strong','현재 후보 · ' + (current || '미선택')));
            }
            if (!row.unitId && workspace.canEditPortfolio && !offered.has(row.group)) {
                offered.add(row.group);
                if (reportPortfolioState().locks.includes(target.plan + '.' + row.group)) {
                    body.append(el('span','고정된 자리입니다. 고정을 해제한 뒤 바꿀 수 있습니다.'));
                } else {
                    const button = reportPortfolioButton(title + ' 후보 비교', () => openConsultingReportPortfolio(target.plan, row.group));
                    button.setAttribute('aria-haspopup', 'dialog');
                    item.append(button);
                }
            }
            comparison.append(item);
        }
        if (strategy?.plan === 'auto' && agreed.length) add('합의한 자리가 더 많은 안을 대조합니다. 일치 건수가 같으면 A안을 봅니다.', 'consulting-caption');
        if (review.invalidTracks?.length) add('제외 계열을 확인해주세요. ' + review.invalidTracks.join(', ') + ' · 아래의 지원 조건에서 계열명을 선택하세요.');
        if (strategy?.regions?.length && review.pending) add('허용 지역은 시·도 기준입니다. ' + strategy.regions.join(', '));
        if (strategy?.commuteLimit) add('편도 ' + strategy.commuteLimit + '분 이내인지 실제 등교 시간과 기숙사 이용 조건을 확인해주세요.');
        if (review.pending) {
            add('후보는 계속 바꿀 수 있습니다. 보고서를 생성하려면 상담 합의에 맞게 조정하거나 변경된 합의를 저장하고 작성 기준을 다시 고정하세요.','consulting-allocation-warning');
            const edit = el('button','상담과 전략에서 합의 수정','consulting-btn consulting-btn-secondary');
            edit.type = 'button';
            edit.addEventListener('click',() => selectConsultingReportStage('strategy',true));
            comparison.append(edit);
        }
        if (comparison.childElementCount) section.append(comparison);
    }
    if (strategy && strategy.reportType !== 'regular') {
        section.append(reportFactElement('h4','전문대 지원 순서'));
        for (const [i,row] of strategy.vocational.entries()) {
            const item = reportFactElement('details');
            item.append(reportFactElement('summary',(i+1) + '. ' + [row.school,row.major,row.campus,row.track].filter(Boolean).join(' · ')));
            for (const text of [row.reason,row.eligibility,row.method,row.schedule,row.notes,row.source + ' · ' + row.checkedAt]) if (text) item.append(reportFactElement('p',text));
            section.append(item);
        }
    }
    if (section.childElementCount) root.append(section);
}
