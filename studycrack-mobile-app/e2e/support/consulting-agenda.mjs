export function agendaFixture(items = []) {
    const current = items.find(item => item.phase === 'in_progress') || items.find(item => item.phase === 'wrap_up');
    const upcoming = item => ['scheduled', 'upcoming', 'entry_ready'].includes(item.phase);
    const today = '2026-12-20', tomorrow = '2026-12-21';
    const count = condition => items.filter(condition).length;
    return {
        serverTime: '2026-12-20T04:07:00.000Z', timeZone: 'Asia/Seoul', today, tomorrow,
        currentSessionId: current?.sessionId || null, nextSessionId: items.find(upcoming)?.sessionId || null,
        counts: {
            total: items.length, today: count(item => item.dateKey === today), tomorrow: count(item => item.dateKey === tomorrow),
            remainingToday: count(item => item.dateKey === today && upcoming(item)),
            completedToday: count(item => item.dateKey === today && item.phase === 'completed'),
            attention: count(item => item.needsAttention), firstReply: count(item => item.attentionReason === 'no_counselor_reply'),
            overdue: count(item => item.phase === 'overdue'), carriedOver: count(item => item.phase === 'overdue' && item.dateKey < today),
            changeRequests: count(item => item.changeKind === 'student')
        },
        items, unavailableCount: 0
    };
}

export function appointment(n, localTime, phase, studentNameMask, patch = {}) {
    const id = String(n).padStart(8, '0') + '-1111-4111-8111-111111111111';
    const slot = minutes => new Date(Date.parse(localTime + ':00+09:00') + minutes * 60000).toISOString();
    const reason = phase === 'overdue' ? 'not_completed' : patch.attentionReason || null;
    const writable = ['in_progress', 'wrap_up'].includes(phase);
    return {
        sessionId: 'SESSION_' + id, caseId: 'CASE_' + id, applicationId: 'APP_' + id, studentNameMask, teamRole: 'CTO',
        startAt: slot(0), endAt: slot(30), entryAt: slot(-10), writeClosesAt: slot(40), dateKey: localTime.slice(0, 10),
        phase, needsAttention: !!reason, attentionReason: reason, hasUnread: false, changeKind: null,
        entryAllowed: writable || ['entry_ready', 'overdue', 'completed'].includes(phase),
        writable, canCompose: phase === 'entry_ready' || writable, readOnly: ['completed', 'overdue', 'on_hold'].includes(phase),
        canComplete: ['wrap_up', 'overdue'].includes(phase), ...patch
    };
}
