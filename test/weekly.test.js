import test from 'node:test';
import assert from 'node:assert/strict';
import { renderWeekly } from '../src/weekly.js';
import { strings } from '../src/strings.js';

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

function weekly(overrides = {}) {
  return {
    generatedAt: '2026-12-17T10:00:00Z',
    fromDate: '2026-12-11',
    toDate: '2026-12-17',
    newTesters: [{ userId: A, stage: 'opened' }],
    advanced: [{ userId: B, from: 'opened', to: 'added_book' }],
    dropped: [{ userId: B, from: 'green', to: 'red' }],
    calls: { done: [A], noAnswer: [], scheduled: [B] },
    people: { [A]: { email: 'a@example.com', firstName: 'דנה' }, [B]: { email: 'b@example.com', firstName: null } },
    cards: { available: true },
    sessionsKnown: true,
    ...overrides,
  };
}

test('the week in Israeli dates, four counts and four lists linking to the card', () => {
  const html = renderWeekly(weekly(), strings);
  assert.ok(html.includes('11/12/2026'));
  assert.ok(html.includes('17/12/2026'));
  assert.ok(html.includes(`href="#/tester/${A}"`));
  assert.ok(html.includes('דנה'));
  assert.ok(html.includes('b@example.com'), 'without a first name the email is shown');
  assert.ok(html.includes(strings.weeklyAdvancedItem(strings.stage.opened, strings.stage.added_book).replaceAll('"', '&quot;')));
  assert.ok(html.includes(strings.weeklyCallScheduled));
});

test('empty lists say so, and missing cards or sessions are explained', () => {
  const html = renderWeekly(weekly({ newTesters: [], advanced: [], dropped: [], calls: { done: [], noAnswer: [], scheduled: [] }, cards: { available: false }, sessionsKnown: false }), strings);
  assert.equal(html.split(strings.weeklyNone).length - 1, 4);
  assert.ok(html.includes(strings.weeklyCardsUnavailable));
  assert.ok(html.includes(strings.weeklySessionsUnknown.replaceAll('"', '&quot;')));
});

test('names are escaped', () => {
  const html = renderWeekly(weekly({ people: { [A]: { email: null, firstName: '<img src=x>' } } }), strings);
  assert.ok(!html.includes('<img'));
});
