import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
const source = await readFile(new URL('../../js/admin/navigation.js', import.meta.url), 'utf8');
function harness() {
    const events = {}, writes = [], calls = [];
    const window = { location: { hash: '', pathname: '/admin', search: '' }, history: {}, addEventListener: (name, listener) => { events[name] = listener; }, showQnaSection: sub => calls.push(['qna', sub]), showNotiMenu: sub => calls.push(['notifications', sub]) };
    for (const method of ['pushState', 'replaceState']) window.history[method] = (_s, _t, url) => { writes.push([method, url]); window.location.hash = url.slice(url.indexOf('#')); };
    const ctx = vm.createContext({ window, URLSearchParams, document: { addEventListener() {} }, showSection: value => calls.push(['section', value]) });
    vm.runInContext(source + '\nthis.parse = readAdminLocation; this.write = writeAdminLocation; this.restore = restoreAdminNavigation;', ctx);
    return { ctx, window, calls, writes, events, json: value => JSON.parse(JSON.stringify(value)) };
}
test('allowlisted sections and submenu states survive refresh and direct entry', () => {
    const h = harness();
    for (const hash of ['#students', '#tutors', '#advanced-stats', '#matching', '#qna?sub=read', '#notifications?sub=sent']) {
        h.window.location.hash = hash; vm.runInContext('adminNavigationReady = true', h.ctx); h.ctx.restore();
        const route = h.ctx.parse(hash); assert.equal(h.calls.at(-1)[1], route.sub || route.section);
    }
    assert.equal(h.writes.length, 0);
});
test('unsafe or duplicate route parameters do not become selectors or persisted personal data', () => {
    const h = harness();
    for (const hash of ['#__proto__', '#students?name=private', '#consulting?phase=report&phase=final', '#x\"]']) assert.equal(h.ctx.parse(hash).section, 'dashboard');
    h.ctx.write({ section: 'consulting', phase: 'private@example.invalid', applicationId: '01000000000', sourceResponseId: 'private' });
    assert.equal(h.window.location.hash, '#consulting?phase=all');
    assert.ok(!JSON.stringify(h.writes).includes('private'));
});
test('student selection keeps only opaque references and restores the selected detail tab', () => {
    const h = harness(), route = { section: 'consulting', phase: 'report', applicationId: 'APP_11111111-1111-4111-8111-111111111111', sourceResponseId: 'RESPONSE_SYNTHETIC', tab: 'report', email: 'synthetic@example.invalid' };
    h.ctx.write(route); const restored = h.json(h.ctx.parse()); delete route.email;
    assert.deepEqual(restored, route); assert.equal(h.writes.length, 1);
    h.ctx.write(route); assert.equal(h.writes.length, 1);
    vm.runInContext('adminNavigationReady = true', h.ctx); h.events.hashchange(); assert.deepEqual(h.calls.at(-1), ['section', 'consulting']);
    h.events['studycrack:session-ended'](); h.events.hashchange(); assert.equal(h.calls.length, 1);
});

test('supplement alerts restore an authorized case detail without accepting mixed or personal references', () => {
    const h = harness(), caseId = 'CASE_22222222-2222-4222-8222-222222222222';
    const route = { section: 'consulting', phase: 'onboarding', caseId, tab: 'materials' };
    h.ctx.write(route);
    assert.deepEqual(h.json(h.ctx.parse()), route);
    assert.equal(h.ctx.parse('#consulting?case=private@example.invalid').caseId, undefined);
    assert.equal(h.ctx.parse(`#consulting?case=${caseId}&student=APP_22222222-2222-4222-8222-222222222222&record=RESPONSE_SYNTHETIC`).caseId, undefined);
});

test('calculator restores independent phases and opaque application references without consulting tabs', () => {
    const h = harness(), route = { section: 'calculator', phase: 'expired', applicationId: 'APP_11111111-1111-4111-8111-111111111111', sourceResponseId: 'RESPONSE_SYNTHETIC' };
    h.ctx.write(route); assert.deepEqual(h.json(h.ctx.parse()), route);
    for (const suffix of ['&case=CASE_22222222-2222-4222-8222-222222222222', '&tab=materials']) assert.equal(h.ctx.parse(h.window.location.hash + suffix).applicationId, undefined);
    assert.equal(h.ctx.parse('#calculator?phase=report').phase, 'all');
    assert.equal(h.ctx.parse('#calculator?student=private@example.invalid&record=RESPONSE_SYNTHETIC').applicationId, undefined);
    vm.runInContext('adminNavigationReady = true', h.ctx); h.ctx.restore(); assert.deepEqual(h.calls.at(-1), ['section', 'calculator']);
});

test('정시 컨설팅 정렬 방식과 입금 미확인 조건만 안전하게 복원한다', () => {
    const h = harness();
    h.ctx.write({ section: 'consulting', phase: 'payment', sort: 'created-asc' });
    assert.equal(h.window.location.hash, '#consulting?phase=payment&sort=created-asc');
    h.ctx.write({ section: 'consulting', phase: 'payment', sort: 'created-desc' });
    assert.equal(h.window.location.hash, '#consulting?phase=payment');
    assert.deepEqual(h.json(h.ctx.parse('#consulting?phase=payment&sort=receipt')), { section: 'consulting', phase: 'payment' });
    assert.equal(h.ctx.parse('#consulting?sort=private').sort, undefined);
    assert.equal(h.ctx.parse('#consulting?sort=name-asc&sort=name-desc').section, 'dashboard');
    assert.equal(h.ctx.parse('#calculator?sort=name-asc').section, 'dashboard');
});

test('기존 변경일 링크는 같은 방향의 신청일 정렬로 열고 명단 열만 허용한다', () => {
    const {ctx} = harness();
    for (const dir of ['asc','desc']) {
        assert.equal(ctx.parse('#consulting?sort=updated-' + dir).sort,'created-' + dir);
        assert.equal(ctx.parse('#consulting?sort=schedule-' + dir).sort,'schedule-' + dir);
    }
    assert.equal(ctx.parse('#consulting?sort=private-asc').sort,undefined);
});
