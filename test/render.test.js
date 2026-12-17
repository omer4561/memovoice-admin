import test from 'node:test';
import assert from 'node:assert/strict';
import { esc } from '../src/format.js';
import { filterTesters, renderApi, renderCard, renderFunnel, renderHome } from '../src/render.js';
import { strings } from '../src/strings.js';

const ID = '11111111-1111-1111-1111-111111111111';
const ID2 = '22222222-2222-2222-2222-222222222222';

function overview(overrides = {}) {
  return {
    generatedAt: '2026-10-16T09:00:00Z',
    today: '2026-10-16',
    totals: { registered: 12, toldToday: 5, inactive3Plus: 1 },
    funnel: { registered: 12, opened: 11, addedBook: 10, toldFirstTime: 8, passedFirstCheck: 5 },
    attention: [],
    testers: [],
    apiUsage: [],
    apiEstimatedDailyCeiling: 250,
    timeTracking: { available: false },
    cards: { available: true },
    ...overrides,
  };
}

function notes(overrides = {}) {
  return {
    first_name: 'דנה',
    last_name: 'לוי',
    phone: '050-5550142',
    age: 24,
    occupation: 'סטודנטית',
    source: 'חברה',
    join_reason: 'לזכור מה קראה',
    extra: null,
    call_status: 'scheduled',
    next_step: 'להתקשר ביום ראשון',
    note: 'קוראת בערב',
    claude_note: null,
    written_by: 'owner',
    updated_at: '2026-10-15T10:00:00Z',
    ...overrides,
  };
}

function tester(overrides = {}) {
  return {
    userId: ID,
    email: 'one@example.com',
    registeredAt: '2026-10-02T08:00:00Z',
    lastEntryDate: '2026-10-15',
    lastEntryBook: 'ספר',
    lastEntryPages: { from: 20, to: 31 },
    daysSince: 1,
    streak: 3,
    activeDays: ['2026-10-15', '2026-10-14', '2026-10-10'],
    booksStarted: 2,
    booksFinished: 1,
    status: 'green',
    latestCheck: { score: 92, attempts: 1, date: '2026-10-16' },
    isOwner: false,
    stage: 'passed_check',
    milestones: { opened: '2026-10-02', addedBook: '2026-10-03', told: '2026-10-04', passed: '2026-10-08' },
    lastActiveAt: '2026-10-16T07:00:00Z',
    notes: notes(),
    claudeConsent: true,
    ...overrides,
  };
}

function neverTold(id, email) {
  return tester({
    userId: id,
    email,
    lastEntryDate: null,
    lastEntryBook: null,
    lastEntryPages: null,
    daysSince: null,
    streak: 0,
    activeDays: [],
    booksStarted: 0,
    booksFinished: 0,
    status: 'never',
    latestCheck: null,
    stage: 'opened',
    milestones: { opened: '2026-10-03', addedBook: null, told: null, passed: null },
    notes: null,
    claudeConsent: null,
  });
}

const count = (html, part) => html.split(part).length - 1;
const kpi = (html, name) => Number(new RegExp(`data-kpi="${name}"[^>]*><p class="kpi-num">(\\d+)`).exec(html)?.[1]);

test('the four tiles: told today of registered, active in 7 days, not started, passed the first check', () => {
  const html = renderHome(overview({ testers: [tester(), tester({ userId: ID2, activeDays: ['2026-10-12'] }), neverTold('33333333-3333-3333-3333-333333333333', 'n@example.com')] }), strings);
  assert.equal(kpi(html, 'told'), 5);
  assert.ok(html.includes('מתוך 12'));
  assert.equal(kpi(html, 'active7'), 2);
  assert.equal(kpi(html, 'notstarted'), 1);
  assert.equal(kpi(html, 'passed'), 5);
});

test('every tester is one row in the list, linking to their card, with status and call status as words', () => {
  const html = renderHome(overview({ testers: [tester(), neverTold(ID2, 'two@example.com')] }), strings);
  assert.equal(count(html, 'class="row"'), 2);
  assert.ok(html.includes(`href="#/tester/${ID}"`));
  assert.ok(html.includes(`href="#/tester/${ID2}"`));
  assert.ok(html.includes(esc(strings.status.green)));
  assert.ok(html.includes(esc(strings.status.never)));
  assert.ok(html.includes(esc(strings.callStatus.scheduled)));
  assert.ok(html.includes('דנה לוי'), 'the name from the card is shown');
  assert.ok(html.includes('two@example.com'), 'without a name, the email is shown');
});

test('the selected row is marked, and the card of the first tester shows when nothing is selected', () => {
  const data = overview({ testers: [tester(), neverTold(ID2, 'two@example.com')] });
  const first = renderHome(data, strings);
  assert.equal(count(first, 'aria-current="true"'), 1);
  assert.ok(first.includes('class="paper card"'));
  const picked = renderHome(data, strings, { selected: ID2 });
  assert.ok(picked.includes(`href="#/tester/${ID2}" aria-current="true"`));
});

test('filters by status and by call, and says so when nothing matches', () => {
  const data = overview({ testers: [tester(), neverTold(ID2, 'two@example.com')] });
  assert.deepEqual(filterTesters(data, { status: 'never', call: 'all' }).map((t) => t.userId), [ID2]);
  assert.deepEqual(filterTesters(data, { status: 'all', call: 'scheduled' }).map((t) => t.userId), [ID]);
  const html = renderHome(data, strings, { status: 'red', call: 'all' });
  assert.ok(html.includes(esc(strings.filterEmpty)));
  assert.ok(html.includes('data-filter="status" data-value="red" aria-pressed="true"'));
  assert.ok(!html.includes('class="paper card"'));
});

test('the list is ordered by need: attention first, then no call yet', () => {
  const quiet = tester({ userId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', status: 'green', notes: notes({ call_status: 'done' }) });
  const gone = tester({ userId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', status: 'red', daysSince: 6, notes: notes({ call_status: 'done' }) });
  const noCall = tester({ userId: 'cccccccc-cccc-cccc-cccc-cccccccccccc', status: 'green', notes: null });
  const order = filterTesters(overview({ testers: [quiet, gone, noCall] }), { status: 'all', call: 'all' }).map((t) => t.userId[0]);
  assert.deepEqual(order, ['b', 'c', 'a']);
});

test('the call filter is hidden before the server has cards', () => {
  const html = renderHome(overview({ cards: { available: false }, testers: [tester({ notes: undefined, claudeConsent: undefined })] }), strings);
  assert.ok(!html.includes('data-filter="call"'));
  assert.ok(html.includes(esc(strings.cardsUnavailable)));
});

test('the card: call and notes, details, consent, activity, timeline', () => {
  const html = renderCard(tester(), overview({ timeTracking: { available: true } }), strings);
  assert.ok(html.includes(esc(strings.cardsCallTitle)));
  assert.ok(html.includes(`href="#/tester/${ID}/edit"`));
  assert.ok(html.includes('קוראת בערב'));
  assert.ok(html.includes('להתקשר ביום ראשון'));
  assert.ok(html.includes('050-5550142'));
  assert.ok(html.includes(`${esc(strings.consentLabel)} <b>${esc(strings.consentYes)}</b>`));
  assert.ok(html.includes(esc(strings.stage.passed_check)));
  assert.equal(count(html, '<span class="sq'), 14);
  assert.equal(count(html, 'class="sq on'), 3);
  assert.ok(html.includes(esc(strings.tlPassed)));
  assert.ok(html.includes('08/10/2026'));
  assert.ok(html.includes(esc(strings.byOwner)));
});

test('the Claude note is shown with "added by Claude" whenever it is not empty, and the last writer is named', () => {
  const withNote = renderCard(tester({ notes: notes({ claude_note: 'נשמעה מרוצה', written_by: 'claude' }) }), overview(), strings);
  assert.ok(withNote.includes(esc(strings.addedByClaude)));
  assert.ok(withNote.includes('נשמעה מרוצה'));
  assert.ok(withNote.includes(esc(strings.byClaude)));
  assert.ok(!renderCard(tester(), overview(), strings).includes(esc(strings.addedByClaude)));
});

test('empty fields say "not filled", undecided consent says so', () => {
  const html = renderCard(neverTold(ID2, 'two@example.com'), overview(), strings);
  assert.ok(count(html, esc(strings.notFilled)) >= 8);
  assert.ok(html.includes(esc(strings.consentUndecided)));
  assert.ok(html.includes(esc(strings.cardsNoNotes)));
});

test('last seen: unknown when sessions were not loaded, and over 30 days when there was none', () => {
  assert.ok(renderCard(tester({ lastActiveAt: undefined }), overview(), strings).includes(esc(strings.unknown)));
  assert.ok(renderCard(tester({ lastActiveAt: null }), overview(), strings).includes(esc(strings.seenOver30)));
  assert.ok(renderCard(tester({ lastActiveAt: '2026-10-15T07:00:00Z' }), overview(), strings).includes(esc(strings.yesterday)));
});

test('an unknown opened step stays unknown on the timeline and in the stage', () => {
  const html = renderCard(tester({ stage: null, milestones: { addedBook: null, told: null, passed: null } }), overview(), strings);
  assert.ok(html.includes(esc(strings.stageUnknown)));
  assert.ok(html.includes(esc(strings.tlOpenedUnknown)));
});

test('history and what the tester said load with the card; what they said shows only on request', () => {
  const detail = {
    history: [{ date: '2026-10-15', bookTitle: 'ספר', pageFrom: 20, pageTo: 31 }],
    lastEntry: { entryId: 'e', date: '2026-10-15', bookTitle: 'ספר', pageFrom: 20, pageTo: 31, text: 'סיפרתי על הפרק' },
  };
  const closed = renderCard(tester(), overview(), strings, { detail, saidOpen: false });
  assert.ok(closed.includes('class="history"'));
  assert.ok(closed.includes('data-action="toggle-said"'));
  assert.ok(!closed.includes('סיפרתי על הפרק'));
  const open = renderCard(tester(), overview(), strings, { detail, saidOpen: true });
  assert.ok(open.includes('class="said" dir="auto">סיפרתי על הפרק'));
  assert.ok(renderCard(tester(), overview(), strings, { detail: 'loading' }).includes(esc(strings.loading)));
  assert.ok(renderCard(tester(), overview(), strings, { detail: 'error' }).includes(esc(strings.detailFailed)));
});

test('the check result is in words: passed from 80, not passed below, none when not taken', () => {
  const at = (latestCheck) => renderCard(tester({ latestCheck }), overview(), strings);
  assert.ok(at({ score: 92, attempts: 1, date: 'x' }).includes(`${strings.checkPassed}, ${strings.scoreLabel(92)}`));
  assert.ok(at({ score: 68, attempts: 3, date: 'x' }).includes(`${strings.checkFailed}, ${strings.scoreLabel(68)}`));
  assert.ok(at(null).includes(esc(strings.checkNone)));
});

test('a tester stuck at the gate is flagged on the card', () => {
  const html = renderCard(tester({ latestCheck: { score: 60, attempts: 3, date: 'x' } }), overview(), strings);
  assert.ok(html.includes(esc(strings.stuckChip)));
});

test('the callout lists only people who need action now, with the reason in words', () => {
  const html = renderHome(
    overview({
      testers: [tester()],
      attention: [
        { userId: ID, email: 'one@example.com', reason: 'inactive', days: 5 },
        { userId: ID, email: 'one@example.com', reason: 'stuck_at_gate', days: null },
        { userId: ID2, email: 'b@example.com', reason: 'never_told', days: 3 },
      ],
    }),
    strings
  );
  assert.ok(html.includes('class="callout"'));
  assert.ok(html.includes(esc(strings.reasonInactive(5))));
  assert.ok(html.includes(esc(strings.reasonStuck)));
  assert.ok(!html.includes('b@example.com'));
});

test('time and device show only once time tracking is available', () => {
  const off = renderHome(overview({ testers: [tester()] }), strings);
  assert.equal(count(off, strings.timeNote), 1);
  assert.ok(!off.includes(strings.statDevice));
  const on = renderCard(tester({ activeMinutes7d: 42, opens7d: 9, platforms: ['android', 'ios'] }), overview({ timeTracking: { available: true } }), strings);
  assert.ok(on.includes(esc(strings.timeCell(42, 9))));
  assert.ok(on.includes('אנדרואיד ואייפון'));
});

test('nobody registered: a friendly empty state and no tiles', () => {
  const html = renderHome(overview({ totals: { registered: 0, toldToday: 0, inactive3Plus: 0 }, funnel: { registered: 0, opened: 0, addedBook: 0, toldFirstTime: 0, passedFirstCheck: 0 } }), strings);
  assert.ok(html.includes(strings.testersNone));
  assert.ok(!html.includes('class="kpis"'));
  assert.ok(!html.includes('NaN'));
});

test('hidden empty accounts are mentioned once in a quiet footer note, and only when there are some', () => {
  const some = renderHome(overview({ hiddenAccounts: 7, testers: [tester()] }), strings);
  assert.equal(count(some, esc(strings.hiddenNote(7))), 1);
  const none = renderHome(overview({ hiddenAccounts: 0, testers: [tester()] }), strings);
  assert.ok(!none.includes(strings.hiddenNote(0)));
  const old = renderHome(overview({ testers: [tester()] }), strings);
  assert.ok(!old.includes('undefined'));
});

test('hostile values in names, notes, emails and book titles are escaped everywhere', () => {
  const bad = '<script>alert(1)</script>';
  const t = tester({
    email: `${bad}@x.com`,
    lastEntryBook: bad,
    notes: notes({ first_name: bad, note: `<img src=x onerror=alert(1)>`, claude_note: bad, next_step: bad, extra: bad }),
  });
  const detail = { history: [{ date: '2026-10-15', bookTitle: bad, pageFrom: 1, pageTo: 2 }], lastEntry: { entryId: 'e', date: '2026-10-15', bookTitle: bad, pageFrom: 1, pageTo: 2, text: bad } };
  const html = renderHome(overview({ testers: [t], attention: [{ userId: ID, email: bad, reason: 'inactive', days: 5 }] }), strings, { selected: ID, detail, saidOpen: true });
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<img'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('a tester id that is not a uuid never reaches an attribute unescaped', () => {
  const html = renderHome(overview({ testers: [tester({ userId: '"><img src=x>' })] }), strings);
  assert.ok(!html.includes('"><img'));
});

test('the funnel moved to the usage page: share of registered, the drop, and the opened step when known', () => {
  const html = renderFunnel(overview(), strings);
  for (const expected of ['100%', '92%', '83%', '67%', '42%', 'נשרו 1', 'נשרו 3']) assert.ok(html.includes(expected), expected);
  assert.ok(html.includes(esc(strings.funnelOpened)));
  assert.ok(html.includes(esc(strings.movedFromOverview)));
  const unknown = renderFunnel(overview({ funnel: { registered: 12, opened: null, addedBook: 10, toldFirstTime: 8, passedFirstCheck: 5 } }), strings);
  assert.ok(!unknown.includes(esc(strings.funnelOpened) + '<'));
  assert.ok(unknown.includes(esc(strings.funnelOpenedUnknown)));
});

test('the load chart moved too, prints its numbers and has a table for screen readers', () => {
  const html = renderApi(overview({ apiUsage: [{ date: '2026-10-14', calls: 120 }, { date: '2026-10-15', calls: 180 }] }), strings);
  assert.ok(html.includes('class="chart"'));
  assert.ok(html.includes('>180<'));
  assert.ok(html.includes(esc(strings.apiCeilingLabel(250))));
  assert.ok(html.includes('class="sr-only"'));
  assert.ok(html.includes('15/10/2026'));
});
