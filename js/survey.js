// js/survey.js      
const DATA_FETCH_URL = CONFIG.api.analysis;   

let examScores = {};
const scoreConversionSequence = { kor: 0, math: 0, inq1: 0, inq2: 0 };

// apiFetch는 shared/api.js 의 단일 구현 사용

// 💡 한층 더 강력해진 escapeHtml 적용 (XSS 방어)
function escapeHtml(text) {
    if (text === null || text === undefined) return ""; 
    return String(text) 
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

const JUL_AVAILABLE_INQUIRY_CODES = new Set([
    '생윤', '윤사', '한지', '세지', '동사', '세사', '경제', '정법', '사문',
    '물1', '물2', '화1', '화2', '생1', '생2', '지1', '지2'
]);

function isJulyInquiryAvailable(value) {
    if (!value) return true;
    return JUL_AVAILABLE_INQUIRY_CODES.has(String(value).trim());
}

function clearInquiryFields(prefix) {
    ['Name', 'Raw', 'Std', 'Pct', 'Grd'].forEach((suffix) => {
        const el = document.getElementById(`${prefix}${suffix}`);
        if (el) el.value = '';
    });
}

function updateScoreInputMode(month) {
    const official = month === 'csat';
    const guide = document.getElementById('scoreInputGuide');
    if (guide) guide.textContent = official
        ? '수능 성적표의 선택과목·표준점수·백분위·등급을 그대로 입력해 주세요.'
        : '원점수를 입력하면 표준점수·백분위·등급이 자동 계산됩니다.';
    for (const prefix of ['kor', 'math', 'inq1', 'inq2']) {
        scoreConversionSequence[prefix] += 1;
        for (const [suffix, max] of [['Std', 200], ['Pct', 100], ['Grd', 9]]) {
            const input = document.getElementById(`${prefix}${suffix}`);
            if (!input) continue;
            input.readOnly = !official;
            input.classList.toggle('readonly-input', !official);
            input.min = suffix === 'Grd' ? '1' : '0';
            input.max = String(max);
            input.step = month === 'oct' && suffix === 'Pct' ? 'any' : '1';
            input.placeholder = official ? '성적표 값' : '';
            input.setAttribute('aria-label', `${{ kor: '국어', math: '수학', inq1: '탐구1', inq2: '탐구2' }[prefix]} ${{ Std: '표준점수', Pct: '백분위', Grd: '등급' }[suffix]}`);
        }
    }
    for (const id of ['korCommon', 'korElective', 'mathCommon', 'mathElective', 'inq1Raw', 'inq2Raw']) {
        const input = document.getElementById(id);
        if (input) { input.disabled = official; input.placeholder = official ? '해당 없음' : '입력'; }
    }
}

function updateInquiryAvailabilityForExam(month) {
    const isJul = month === 'jul';
    ['inq1Name', 'inq2Name'].forEach((selectId) => {
        const select = document.getElementById(selectId);
        if (!select) return;
        Array.from(select.options).forEach((option) => {
            option.disabled = isJul && option.value && !isJulyInquiryAvailable(option.value);
        });
        if (isJul && !isJulyInquiryAvailable(select.value)) {
            select.value = '';
            clearInquiryFields(selectId.replace('Name', ''));
        }
    });
}

document.addEventListener('DOMContentLoaded', async () => {

    if (window.DEV_MOCK?.enabled) {
        setupUI();
        applyRequestedExamSelection();
        setTimeout(checkQualitativeForm, 500);
        return;
    }

    const userId = localStorage.getItem('userId');
    if (!userId) {
        alert("로그인이 필요합니다.");
        window.location.replace('/login');
        return;
    }

    // 페이지 로드 시 세션 상태를 갱신한다.
    if (typeof IS_LOCAL === 'undefined' || !IS_LOCAL) {
        await tryRefreshToken();
    }

    fetchUserData(userId);
    setupUI();
    applyRequestedExamSelection();
    
    setTimeout(checkQualitativeForm, 500);
    
    // 튜토리얼 3단계 (기초조사서 다단계 설명 및 이탈 방지)
    const pendingTutorial = localStorage.getItem('pending_tutorial');
    
    if (CONFIG.autoTutorialEnabled === true && pendingTutorial === 'true') {
        
        // [방어 1] 브라우저 뒤로가기 / 새로고침 경고
        const warnTutorialExit = (e) => {
            if (localStorage.getItem('pending_tutorial') === 'true') {
                e.preventDefault();
                e.returnValue = '정말 튜토리얼을 종료하시겠습니까?'; 
            }
        };
        window.addEventListener('beforeunload', warnTutorialExit);

        // [방어 2] 로고, 마이페이지 등 내부 링크 클릭 시 경고 후 삭제
        document.querySelectorAll('.logo-link, .nav-btn').forEach(link => {
            link.addEventListener('click', (e) => {
                if (localStorage.getItem('pending_tutorial') === 'true') {
                    if (!confirm('현재 튜토리얼이 진행 중입니다.\n정말 튜토리얼을 종료하고 이동하시겠습니까?')) {
                        e.preventDefault(); // 이동 취소
                    } else {
                        // 동의 시 튜토리얼 신호 파기 및 이벤트 해제
                        localStorage.removeItem('pending_tutorial');
                        window.removeEventListener('beforeunload', warnTutorialExit);
                    }
                }
            });
        });

        // 다단계 UI 로직 실행
        setTimeout(() => {
            const overlay = document.getElementById('tutorialOverlay');
            const cloneContainer = document.getElementById('tutorialCloneContainer');
            const targetEl = document.querySelector('.survey-tabs'); // 복제할 원본 탭 영역
            
            if (targetEl) {
                overlay.classList.remove('hidden');
                
                // 원본 탭 영역의 위치 계산 및 클론(복제본) 생성
                const rect = targetEl.getBoundingClientRect();
                cloneContainer.style.top = `${rect.top}px`;
                cloneContainer.style.left = `${rect.left}px`;
                cloneContainer.style.width = `${rect.width}px`;
                cloneContainer.style.height = `${rect.height}px`;

                const clone = targetEl.cloneNode(true);
                cloneContainer.appendChild(clone);
                
                const tooltip = document.getElementById('tutorialTooltip');
                // 툴팁 위치 중앙 정렬
                tooltip.style.top = `${rect.bottom + 15}px`;
                tooltip.style.left = `${rect.left + (rect.width / 2)}px`;
                tooltip.style.transform = `translateX(-50%)`;

                // 제어할 요소들 맵핑
                const msgEl = document.getElementById('tutorialMsg');
                const prevBtn = document.getElementById('tutPrevBtn');
                const nextBtn = document.getElementById('tutNextBtn');
                const skipBtn = document.getElementById('skipTutorialBtn');
                const cloneBtns = clone.querySelectorAll('.tab-btn');

                let tutStep = 0;
                const tutMsgs = [
                    '기초조사서는 총 두 영역으로 구성되어 있습니다.',
                    '정성 영역은 학생의 성향과 기본정보를 판단하는 기준으로 구성되어 있습니다.',
                    '정량 영역은 학생의 객관적인 현재위치를 판단하기 위해 성적을 작성하는 부분으로 구성되어 있습니다.',
                    '보다 세세한 분석을 위해 최대한 자세히 적어주세요. 작성이 완료되면 다음 단계로 넘어가겠습니다.'
                ];

                const updateStep = () => {
                    msgEl.innerText = tutMsgs[tutStep];
                    
                    // 스텝에 따른 탭(버튼) 강조(투명도) 처리
                    if(cloneBtns.length === 2) {
                        if (tutStep === 0 || tutStep === 3) {
                            cloneBtns[0].style.opacity = '1';
                            cloneBtns[1].style.opacity = '1';
                        } else if (tutStep === 1) {
                            cloneBtns[0].style.opacity = '1';
                            cloneBtns[1].style.opacity = '0.3';
                        } else if (tutStep === 2) {
                            cloneBtns[0].style.opacity = '0.3';
                            cloneBtns[1].style.opacity = '1';
                        }
                    }

                    // 버튼 텍스트 및 노출 상태 변경
                    prevBtn.style.display = tutStep > 0 ? 'block' : 'none';
                    nextBtn.innerText = tutStep === 3 ? '확인했습니다.' : '다음';
                };

                prevBtn.addEventListener('click', () => { tutStep--; updateStep(); });
                nextBtn.addEventListener('click', () => {
                    if (tutStep === 3) {
                        // '확인했습니다' 클릭 시 오버레이 해제 (작성 시작)
                        // 🚨 저장 후 다음 페이지(/analysis) 튜토리얼을 위해 localStorage는 지우지 않음!
                        overlay.classList.add('hidden');
                    } else {
                        tutStep++; updateStep();
                    }
                });

                // 건너뛰기 클릭 시 튜토리얼 강제 완전 종료
                skipBtn.addEventListener('click', () => {
                    localStorage.removeItem('pending_tutorial');
                    overlay.classList.add('hidden');
                    window.removeEventListener('beforeunload', warnTutorialExit);
                });

                updateStep(); // 최초 1단계 렌더링
            }
        }, 400);
    }
});

function openTab(tabName) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
    
    const targetContent = document.getElementById(tabName);
    if (targetContent) targetContent.classList.add('active');
    
    const targetBtn = document.querySelector(`.tab-btn[onclick="openTab('${tabName}')"]`);
    if (targetBtn) targetBtn.classList.add('active');
}

function applyRequestedExamSelection() {
    const requestedExam = new URLSearchParams(window.location.search).get('exam');
    if (requestedExam !== 'sep' && requestedExam !== 'oct') return;
    const examSelect = document.getElementById('examSelect');
    if (!examSelect) return;
    examSelect.value = requestedExam;
    openTab('quantitative');
    loadExamData();
}

// ============================================================
// 성적 자동 환산 요청
// ============================================================
async function requestScoreConversion(type) {
    const month = document.getElementById('examSelect').value;
    if (month === 'csat') return;
    const sequence = ++scoreConversionSequence[type];
    let subjectKey = type;
    let scoreVal = 0;
    let optVal = "";
    let subNameVal = "";
    
    // 원점수(rawId)와 표준점수(stdId) 매핑 변경
    let rawId = "", stdId = "", pctId = "", grdId = "";
    let commonId = "", electiveId = "";

    if (type === 'kor') {
        rawId = "korRaw"; stdId = "korStd"; pctId = "korPct"; grdId = "korGrd";
        commonId = "korCommon"; electiveId = "korElective";
        optVal = document.getElementById('koreanOpt').value;
    } else if (type === 'math') {
        rawId = "mathRaw"; stdId = "mathStd"; pctId = "mathPct"; grdId = "mathGrd";
        commonId = "mathCommon"; electiveId = "mathElective";
        optVal = document.getElementById('mathOpt').value;
    } else if (type === 'inq1') {
        rawId = "inq1Raw"; stdId = "inq1Std"; pctId = "inq1Pct"; grdId = "inq1Grd";
        subNameVal = document.getElementById('inq1Name').value;
    } else if (type === 'inq2') {
        rawId = "inq2Raw"; stdId = "inq2Std"; pctId = "inq2Pct"; grdId = "inq2Grd";
        subNameVal = document.getElementById('inq2Name').value;
    }

    const metricFields = [['std', stdId], ['pct', pctId], ['grd', grdId]]
        .map(([key, id]) => [key, document.getElementById(id)]);
    for (const [, field] of metricFields) {
        if (field) {
            field.value = '';
            field.placeholder = '';
        }
    }
    const rawEl = document.getElementById(rawId);
    if (!rawEl || !rawEl.value) return; 
    scoreVal = parseInt(rawEl.value);

    if (month === 'jul' && (type === 'inq1' || type === 'inq2') && !isJulyInquiryAvailable(subNameVal)) {
        alert('7월 학평에서 지원하지 않는 탐구 과목입니다.');
        rawEl.value = '';
        return;
    }

    // 원점수 방어 로직 (국수 최대 100점)
    if (scoreVal < 0 || scoreVal > 100) {
        alert("유효하지 않은 원점수입니다.");
        rawEl.value = "";
        return;
    }
    
    // --- 없는 점수 방어 로직 ---
    if (type === 'kor') {
        const comVal = parseInt(document.getElementById(commonId).value) || 0;
        const elecVal = parseInt(document.getElementById(electiveId).value) || 0;
        if (comVal === 75 || comVal === 1 || elecVal === 23 || elecVal === 1) {
            alert("입력하신 국어 점수 조합(75점, 23점 또는 1점)은 시스템상 없는 점수입니다.");
            rawEl.value = "";
            return;
        }
    } else if (type === 'math') {
        const comVal = parseInt(document.getElementById(commonId).value) || 0;
        const elecVal = parseInt(document.getElementById(electiveId).value) || 0;
        if (comVal === 73 || comVal === 1 || elecVal === 25 || elecVal === 1) {
            alert("입력하신 수학 점수 조합(73점, 25점 또는 1점)은 시스템상 없는 점수입니다.");
            rawEl.value = "";
            return;
        }
    } else if (type === 'inq1' || type === 'inq2') {
        if (scoreVal === 49 || scoreVal === 1) {
            alert("입력하신 탐구 점수(49점 또는 1점)는 시스템상 없는 점수입니다.");
            rawEl.value = "";
            return;
        }
    }

    try {
        for (const [, field] of metricFields) {
            if (field) field.placeholder = '...';
        }
        
        // 💡 apiFetch 적용
        const isDualSubject = (type === 'kor' || type === 'math');
        const commonVal   = isDualSubject ? (parseInt(document.getElementById(commonId)?.value)   || 0) : undefined;
        const electiveVal = isDualSubject ? (parseInt(document.getElementById(electiveId)?.value) || 0) : undefined;

        const response = await apiFetch(DATA_FETCH_URL, {
            method: 'POST',
            body: JSON.stringify({
                type: 'convert_score',
                month: month,
                subject: subjectKey,
                score: scoreVal,
                opt: optVal,
                subName: subNameVal,
                ...(isDualSubject ? { common: commonVal, elective: electiveVal } : {})
            })
        });

        const data = await response.json();
        if (scoreConversionSequence[type] !== sequence || document.getElementById('examSelect').value !== month) return;
        
        if (data.error || !Number.isInteger(data.std) || !Number.isFinite(data.pct) || !Number.isInteger(data.grd)) {
            alert(data.error || "입력하신 원점수에 해당하는 데이터가 없습니다.\n(선택과목을 먼저 지정했는지 확인해주세요)");
            if (month !== 'oct') {
                rawEl.value = "";
                rawEl.focus();
            }
            return;
        }
        
        for (const [key, field] of metricFields) {
            if (field) field.value = data[key];
        }

    } catch (e) {
        if (scoreConversionSequence[type] !== sequence || document.getElementById('examSelect').value !== month) return;
        if (e.message === "Auth expired") return;
        if (month === 'oct') {
            alert(e.code === 'OCT_NOT_READY' || e.code === 'OCT_SUBJECT_NOT_AVAILABLE'
                ? e.message
                : '10월 학력평가 성적을 환산하지 못했습니다. 잠시 후 다시 시도해 주세요.');
            return;
        }
        // 월별 모의고사 데이터 미준비 등 서버측 명시 사유는 그대로 노출하고 3월로 복귀.
        const msg = e.message || "";
        if (msg.includes('6월 모평') || msg.includes('7월 학평') || msg.includes('9월 모평') || msg.includes('JUN_NOT_READY') || msg.includes('JUL_NOT_READY') || msg.includes('SEP_NOT_READY')) {
            alert(msg);
            const examSel = document.getElementById('examSelect');
            if (examSel && (examSel.value === 'jun' || examSel.value === 'jul' || examSel.value === 'sep')) {
                examSel.value = 'mar';
                if (typeof loadExamData === 'function') loadExamData();
            }
            return;
        }
        console.error("환산 실패:", e);
        alert("점수 환산 중 오류가 발생했습니다.");
    } finally {
        if (scoreConversionSequence[type] === sequence) {
            for (const [, field] of metricFields) {
                if (field) field.placeholder = '';
            }
        }
    }
}

function handleScoreInput(el, maxVal, subject) {
    window.SCTrack?.once('survey-score-input', 'score_input_start');
    let val = parseInt(el.value);
    
    if (isNaN(val) || val < 0) { 
        el.value = ''; 
        val = 0; 
    } else if (val > maxVal) {
        alert(`최대 ${maxVal}점까지만 입력 가능합니다.`);
        el.value = maxVal;
        val = maxVal;
    }

    const commonVal = parseInt(document.getElementById(`${subject}Common`).value) || 0;
    const electiveVal = parseInt(document.getElementById(`${subject}Elective`).value) || 0;
    document.getElementById(`${subject}Raw`).value = commonVal + electiveVal;
}

function normalizeGradeValue(raw) {
    const value = String(raw ?? '').trim();
    return /^[1-9]$/.test(value) ? value : '';
}

// === UI 설정 ===
function setupUI() {
    const radioGroup = document.getElementById('statusRadioGroup');
    const etcInput = document.getElementById('statusEtcInput');
    const qualTab = document.getElementById('qualitative');

    if(etcInput) {
        etcInput.style.display = 'none';
        etcInput.removeAttribute('required'); 
    }

    if (radioGroup) {
        radioGroup.addEventListener('change', (e) => {
            if (e.target.value === 'other') {
                etcInput.style.display = 'block';
                etcInput.setAttribute('required', 'true');
            } else {
                etcInput.style.display = 'none';
                etcInput.removeAttribute('required');
                etcInput.value = '';
            }
            checkQualitativeForm();
        });
    }

    if (qualTab) {
        qualTab.addEventListener('input', checkQualitativeForm);
        qualTab.addEventListener('change', checkQualitativeForm);
        qualTab.addEventListener('click', checkQualitativeForm);
    }
}

function checkQualitativeForm() {
    const saveBtn = document.getElementById('btnSaveQual');
    const container = document.getElementById('qualitative');
    if (!saveBtn || !container) return;

    const inputs = container.querySelectorAll('[required]');
    let isValid = true;

    for (const input of inputs) {
        if (input.offsetParent === null) continue; 
        if (input.type === 'radio') {
            if (!container.querySelector(`input[name="${input.name}"]:checked`)) {
                isValid = false; break; 
            }
        } else if (input.type === 'checkbox') {
            if (!input.checked) { isValid = false; break; }
        } else {
            if (!input.value || !input.value.trim()) { isValid = false; break; }
        }
    }

    saveBtn.disabled = !isValid;
    if (isValid) {
        saveBtn.innerText = "정성 데이터 저장";
        saveBtn.style.backgroundColor = "#2563EB"; 
        saveBtn.style.cursor = "pointer";
    } else {
        saveBtn.innerText = "필수 항목을 모두 입력해주세요";
        saveBtn.style.backgroundColor = "#cbd5e1"; 
        saveBtn.style.cursor = "not-allowed";
    }
}

// === 데이터 로드 ===
async function fetchUserData(userId) {
    try {
        // 💡 apiFetch 적용
        const response = await apiFetch(USER_API_URL, {
            method: 'POST',
            body: JSON.stringify({ type: 'get_user_analysis' })
        });
        const data = await response.json();

        if (data.qualitative) fillQualitativeForm(data.qualitative);
        if (data.quantitative) {
            examScores = data.quantitative;
            loadExamData(); 
        }
    } catch (error) { 
        if (error.message !== "Auth expired") console.error("데이터 로드 오류:", error); 
    }
}

function fillQualitativeForm(qual) {
    if (!qual) return;
    
    // 학년/상태 라디오 버튼 및 기타 입력창 처리
    if (qual.status) {
        const radio = document.querySelector(`input[name="studentStatus"][value="${qual.status}"]`);
        if (radio) radio.checked = true;
        else {
            const otherBtn = document.querySelector('input[name="studentStatus"][value="other"]');
            if(otherBtn) otherBtn.checked = true;
            const etc = document.getElementById('statusEtcInput');
            if(etc) { etc.style.display = 'block'; etc.value = qual.status; }
        }
    }
    
    // 텍스트/셀렉트 데이터 매핑
    const ids = {
        'highSchool': qual.school, 
        'targetStream': qual.stream,
        'expectedBenefits': qual.benefits,
        'consultingQuestions': qual.questions
    };
    
    for (const [id, val] of Object.entries(ids)) {
        const el = document.getElementById(id);
        if (el) el.value = val ?? '';
    }
    
    // 검정고시 체크박스 처리
    if (qual.school === '검정고시') {
        const gedCheck = document.getElementById('isGed');
        if(gedCheck) {
            gedCheck.checked = true;
            toggleSchoolInput();
        }
    }

    checkQualitativeForm();
}

function toggleSchoolInput() {
    const isGed = document.getElementById('isGed').checked;
    const hsInput = document.getElementById('highSchool');
    
    if (isGed) {
        hsInput.value = "검정고시";
        hsInput.disabled = true;
        hsInput.removeAttribute('required');
    } else {
        if (hsInput.value === "검정고시") hsInput.value = "";
        hsInput.disabled = false;
        hsInput.setAttribute('required', 'true');
    }
    checkQualitativeForm(); 
}

// 약관 모달 열기
window.openTermModal = function(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('hidden');
        document.body.style.overflow = 'hidden'; // 모달 떴을 때 배경 스크롤 방지
    }
};

// 약관 모달 닫기
window.closeTermModal = function(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.add('hidden');
        document.body.style.overflow = ''; // 배경 스크롤 복구
    }
};

async function saveQualitative() {
    let statusVal = document.querySelector('input[name="studentStatus"]:checked')?.value;
    if (statusVal === 'other') statusVal = document.getElementById('statusEtcInput').value;

    // 대폭 다이어트된 데이터 페이로드
    const data = {
        status: statusVal,
        school: document.getElementById('highSchool').value,
        stream: document.getElementById('targetStream').value,
        benefits: document.getElementById('expectedBenefits').value,
        questions: document.getElementById('consultingQuestions').value
    };

    try {
        await apiFetch(USER_API_URL, {
            method: 'POST',
            body: JSON.stringify({ type: 'update_qual', data: data })
        });
        
        alert("저장되었습니다! 다음으로 '성적 입력' 탭을 작성해주세요.");
        openTab('quantitative');
        window.scrollTo(0,0);
        
    } catch (e) { 
        if (e.message !== "Auth expired") alert("저장 중 일시적인 문제가 발생했습니다. 닫고 다시 시도해주세요."); 
    }
}

function loadExamData() {
    const month = document.getElementById('examSelect').value;
    const d = examScores[month] || {};
    updateScoreInputMode(month);
    
    const setVal = (id, val) => { 
        const el = document.getElementById(id); 
        if(el) {
            const value = val ?? '';
            const key = text => String(text).normalize('NFKC').replace(/[\s·ㆍ・]/g, '').toLowerCase().replace(/ii$/, '2').replace(/i$/, '1');
            const option = el.tagName === 'SELECT' ? Array.from(el.options).find(item => key(item.value) === key(value) || key(item.textContent) === key(value)) : null;
            el.value = option ? option.value : value;
        }
    };

    // 국어 세팅
    setVal('koreanOpt', d.kor?.opt || 'none');
    setVal('korCommon', d.kor?.common); 
    setVal('korElective', d.kor?.elective); 
    setVal('korRaw', d.kor?.raw); 
    setVal('korStd', d.kor?.std); setVal('korPct', d.kor?.pct); setVal('korGrd', d.kor?.grd);
    
    // 수학 세팅
    setVal('mathOpt', d.math?.opt || 'none');
    setVal('mathCommon', d.math?.common); 
    setVal('mathElective', d.math?.elective); 
    setVal('mathRaw', d.math?.raw); 
    setVal('mathStd', d.math?.std); setVal('mathPct', d.math?.pct); setVal('mathGrd', d.math?.grd);
    
    setVal('engGrd', normalizeGradeValue(d.eng?.grd ?? d.eng?.grade));
    setVal('histGrd', normalizeGradeValue(d.hist?.grd ?? d.hist?.grade ?? d.history?.grd ?? d.history?.grade));
    
    setVal('inq1Name', d.inq1?.name); setVal('inq1Raw', d.inq1?.raw); setVal('inq1Std', d.inq1?.std); setVal('inq1Pct', d.inq1?.pct); setVal('inq1Grd', d.inq1?.grd);
    setVal('inq2Name', d.inq2?.name); setVal('inq2Raw', d.inq2?.raw); setVal('inq2Std', d.inq2?.std); setVal('inq2Pct', d.inq2?.pct); setVal('inq2Grd', d.inq2?.grd);
    
    setVal('foreignName', d.foreign?.name); setVal('foreignGrd', d.foreign?.grd);
    updateInquiryAvailabilityForExam(month);
    if (month === 'csat') {
        for (const id of ['korCommon', 'korElective', 'korRaw', 'mathCommon', 'mathElective', 'mathRaw', 'inq1Raw', 'inq2Raw']) {
            const input = document.getElementById(id);
            if (input) input.value = '';
        }
    }

}

// ============================================================
// 성적 저장
// ============================================================
async function saveQuantitative() {
    const month = document.getElementById('examSelect').value;
    
    const getVal = (id) => {
        const el = document.getElementById(id);
        return el ? el.value : "";
    };

    const korOpt = getVal('koreanOpt');
    const mathOpt = getVal('mathOpt');
    const inq1Name = getVal('inq1Name');
    const inq2Name = getVal('inq2Name');
    const engGrd = normalizeGradeValue(getVal('engGrd'));
    const histGrd = normalizeGradeValue(getVal('histGrd'));

    if (!engGrd || !histGrd) {
        alert("영어/한국사는 등급(1~9)만 선택할 수 있습니다.");
        return;
    }

    if (month === 'jul' && (!isJulyInquiryAvailable(inq1Name) || !isJulyInquiryAvailable(inq2Name))) {
        alert('7월 학평에서 지원하지 않는 탐구 과목입니다.');
        return;
    }

    let currentData = {
        kor: { opt: korOpt, common: getVal('korCommon'), elective: getVal('korElective'), raw: getVal('korRaw'), std: getVal('korStd'), pct: getVal('korPct'), grd: getVal('korGrd') },
        math: { opt: mathOpt, common: getVal('mathCommon'), elective: getVal('mathElective'), raw: getVal('mathRaw'), std: getVal('mathStd'), pct: getVal('mathPct'), grd: getVal('mathGrd') },
        eng: { grd: engGrd }, 
        hist: { grd: histGrd },
        inq1: { name: inq1Name, raw: getVal('inq1Raw'), std: getVal('inq1Std'), pct: getVal('inq1Pct'), grd: getVal('inq1Grd') },
        inq2: { name: inq2Name, raw: getVal('inq2Raw'), std: getVal('inq2Std'), pct: getVal('inq2Pct'), grd: getVal('inq2Grd') },
        foreign: { name: getVal('foreignName'), grd: getVal('foreignGrd') }
    };

    if (month === 'oct') {
        const hasAllMetrics = ['kor', 'math', 'inq1', 'inq2'].every(key => {
            const { std, pct, grd } = currentData[key];
            return /^\d+$/.test(std) && /^\d+(?:\.\d+)?$/.test(pct) && Number(pct) <= 100 && /^[1-9]$/.test(grd);
        });
        if (!hasAllMetrics) {
            alert('국어·수학·탐구 원점수와 환산 결과를 확인한 뒤 저장해 주세요.');
            return;
        }
    }
    
    if (month === 'csat') {
        const numeric = (value, min, max) => /^\d{1,3}$/.test(String(value).trim()) && Number(value) >= min && Number(value) <= max;
        if (!['화작', '언매'].includes(korOpt) || !['확통', '미적', '기하'].includes(mathOpt) || !inq1Name || !inq2Name || inq1Name === inq2Name) {
            alert('국어·수학 선택과목과 서로 다른 탐구 두 과목을 선택해 주세요.');
            return;
        }
        const official = { scoreBasis: 'official', eng: { grd: Number(engGrd) }, hist: { grd: Number(histGrd) }, foreign: currentData.foreign };
        for (const [key, label] of [['kor', '국어'], ['math', '수학'], ['inq1', '탐구1'], ['inq2', '탐구2']]) {
            const item = currentData[key];
            if (!numeric(item.std, 0, 200) || !numeric(item.pct, 0, 100) || !numeric(item.grd, 1, 9)) {
                alert(`${label} 성적표의 표준점수·백분위·등급을 확인해 주세요.`);
                return;
            }
            official[key] = { [key === 'kor' || key === 'math' ? 'opt' : 'name']: item.opt || item.name, std: Number(item.std), pct: Number(item.pct), grd: Number(item.grd) };
        }
        currentData = official;
    }
    const nextExamScores = { ...examScores, [month]: currentData };

    try {
        const response = await apiFetch(USER_API_URL, {
            method: 'POST',
            body: JSON.stringify({ type: 'update_quan', data: nextExamScores })
        });
        
        // 💡 [해결] 응답 성공 여부를 확실히 체크
        if (!response.ok) throw new Error("서버 응답 오류");
        examScores = nextExamScores;
        
        window.SCTrack?.event('score_input_complete');
        // 튜토리얼 여부에 따라 알림 메시지와 이동 경로 분기
        if (CONFIG.autoTutorialEnabled === true && localStorage.getItem('pending_tutorial') === 'true') {
            alert("성적 데이터가 저장되었습니다.\n이어서 다음 튜토리얼을 진행합니다!");
            localStorage.setItem('pending_tutorial', 'step3');
            
            // 정상적인 페이지 이동이므로 이탈 경고 무시 처리
            window.isTutorialMoving = true; 
            window.location.href = '/analysis';
        } else {
            alert("성적 데이터가 저장되었습니다.\n(지원 가능 전형이 자동 계산되었습니다)\n\n솔루션 페이지로 이동합니다.");
            window.location.href = '/analysis'; 
        }
        
    } catch (e) { 
        if (e.message !== "Auth expired") alert("저장 실패: 다시 시도해주세요."); 
    }
}
