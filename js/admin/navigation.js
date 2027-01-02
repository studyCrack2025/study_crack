const ADMIN_SECTIONS = ['dashboard', 'advanced-stats', 'sales-chart', 'students', 'tutors', 'notifications', 'qna', 'matching', 'consulting', 'calculator'];
const ADMIN_CALCULATOR_PHASES = ['all', 'intake', 'onboarding', 'completed', 'expired', 'attention'];
const ADMIN_CONSULTING_DEFAULT_SORT = 'created-desc';
const ADMIN_CONSULTING_SORTS = ['name','created','payment','activation','survey','schedule','report','next',
    'channel','application','current','scores','team','change','written','final','owner','exception'].flatMap(key => [key + '-asc', key + '-desc']).concat('grade-asc');
const ADMIN_CONSULTING_PHASES = ['all', 'payment', 'intake', 'onboarding', 'written', 'report', 'final', 'completed', 'attention'];
const ADMIN_CONSULTING_TABS = ['overview', 'activation', 'materials', 'written', 'report', 'final', 'completed', 'service'];
let adminRestoringLocation = false;
let adminNavigationReady = false;

function readAdminLocation(hash = window.location.hash) {
    const fallback = { section: 'dashboard' };
    if (typeof hash !== 'string' || hash.length > 1000) return fallback;
    const [section, query = '', extra] = hash.replace(/^#/, '').split('?');
    if (!ADMIN_SECTIONS.includes(section) || extra !== undefined) return fallback;
    const params = new URLSearchParams(query);
    const allowed = ['sub', 'phase', 'student', 'record', 'case', 'tab'];
    if (section === 'consulting') allowed.push('sort');
    if ([...params.keys()].some(key => !allowed.includes(key) || params.getAll(key).length !== 1)) return fallback;
    if (section === 'qna') return { section, sub: ['waiting', 'read', 'done'].includes(params.get('sub')) ? params.get('sub') : 'waiting' };
    if (section === 'notifications') return { section, sub: ['inbox', 'send', 'sent'].includes(params.get('sub')) ? params.get('sub') : 'inbox' };
    if (section === 'calculator') {
        const route = { section, phase: ADMIN_CALCULATOR_PHASES.includes(params.get('phase')) ? params.get('phase') : 'all' };
        if (params.has('case') || params.has('tab')) return route;
        if (/^APP_[0-9a-f-]{36}$/i.test(params.get('student') || '') && /^[A-Za-z0-9_-]{8,200}$/.test(params.get('record') || '')) {
            Object.assign(route, { applicationId: params.get('student'), sourceResponseId: params.get('record') });
        }
        return route;
    }
    if (section !== 'consulting') return { section };
    const route = { section, phase: ADMIN_CONSULTING_PHASES.includes(params.get('phase')) ? params.get('phase') : 'all' };
    const sort = params.get('sort')?.replace(/^updated-(asc|desc)$/, 'created-$1');
    if (ADMIN_CONSULTING_SORTS.includes(sort)) route.sort = sort;
    if (params.has('case')) {
        if (!/^CASE_[0-9a-f-]{36}$/i.test(params.get('case') || '') || params.has('student') || params.has('record')) return route;
        route.caseId = params.get('case');
        if (ADMIN_CONSULTING_TABS.includes(params.get('tab'))) route.tab = params.get('tab');
        return route;
    }
    if (params.has('student') || params.has('record')) {
        if (!/^APP_[0-9a-f-]{36}$/i.test(params.get('student') || '') || !/^[A-Za-z0-9_-]{8,200}$/.test(params.get('record') || '')) return route;
        Object.assign(route, { applicationId: params.get('student'), sourceResponseId: params.get('record') });
        if (ADMIN_CONSULTING_TABS.includes(params.get('tab'))) route.tab = params.get('tab');
    }
    return route;
}

function writeAdminLocation(route, replace = false) {
    if (adminRestoringLocation) return;
    const params = new URLSearchParams();
    if (route.sub) params.set('sub', route.sub);
    if (route.phase) params.set('phase', route.phase);
    if (route.sort && route.sort !== ADMIN_CONSULTING_DEFAULT_SORT) params.set('sort', route.sort);
    if (route.applicationId) params.set('student', route.applicationId);
    if (route.sourceResponseId) params.set('record', route.sourceResponseId);
    if (route.caseId) params.set('case', route.caseId);
    if (route.tab) params.set('tab', route.tab);
    const safe = readAdminLocation(`#${route.section}${params.size ? `?${params}` : ''}`);
    const canonical = new URLSearchParams();
    for (const [key, field] of [['sub', 'sub'], ['phase', 'phase'], ['sort', 'sort'], ['student', 'applicationId'], ['record', 'sourceResponseId'], ['case', 'caseId'], ['tab', 'tab']]) if (safe[field]) canonical.set(key, safe[field]);
    const hash = `#${safe.section}${canonical.size ? `?${canonical}` : ''}`;
    if (window.location.hash === hash) return;
    window.history[replace ? 'replaceState' : 'pushState'](null, '', `${window.location.pathname}${window.location.search}${hash}`);
}

function restoreAdminNavigation() {
    if (!adminNavigationReady) return;
    const route = readAdminLocation();
    adminRestoringLocation = true;
    try {
        if (route.section === 'qna') window.showQnaSection(route.sub);
        else if (route.section === 'notifications') window.showNotiMenu(route.sub);
        else showSection(route.section);
    } finally { adminRestoringLocation = false; }
}

window.addEventListener('hashchange', restoreAdminNavigation);
window.addEventListener('studycrack:session-ended', () => { adminNavigationReady = false; });
document.addEventListener('click', event => {
    const link = event.target.closest?.('.sidebar a[onclick]');
    if (link && link.getAttribute('href')?.startsWith('#')) event.preventDefault();
});
