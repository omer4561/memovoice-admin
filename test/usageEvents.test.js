import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderUsage, renderUsageUnavailable } from '../src/usage.js';
import { eventRows, renderEvents } from '../src/usageEvents.js';

const route = { id: '11111111-1111-4111-8111-111111111111', days: 90 };
const event = { event: 'screen_view', at: '2026-12-23T10:40:55.544000Z', props: { screen: 'home' } };

test('פעולה מוצגת בעברית ובשעון ישראל, עם טען עוד כשיש המשך', () => {
  const html = renderEvents({ email: 'a@example.com', events: [event], next: { at: 'x', id: 'y' } }, route);
  assert.match(html, /נכנסו למסך/);
  assert.match(html, /בית/);
  assert.match(html, /12:40/);
  assert.match(html, /id="events-body"/);
  assert.match(html, /data-action="events-more"/);
  assert.match(html, /href="#\/usage\/90"/);
});

test('בלי פעולות ובלי המשך: הודעה ואין כפתור', () => {
  const html = renderEvents({ email: null, events: [], next: null }, route);
  assert.match(html, /אין פעולות בטווח הזה/);
  assert.ok(!html.includes('events-more'));
});

test('ערך מהשרת מוצג כטקסט', () => {
  const html = eventRows([{ event: '<img src=x>', at: event.at, props: { where: '<b>' } }]);
  assert.ok(!html.includes('<img') && !html.includes('<b>'));
});

test('דף השימוש: טווח, שתי ספירות פתיחה, גרסה וקישור לפעולות', () => {
  const html = renderUsage({
    windowDays: 90,
    testers: [
      { userId: 'u1', email: 'a@example.com', opensDb: 5, opensPosthog: null, device: { os: 'Android', osVersion: '16', appVersion: '1.0.0', appBuild: '9' }, totals: {} },
    ],
  });
  assert.match(html, /href="#\/usage\/90" aria-current="page"/);
  assert.match(html, /<td>5<\/td><td>לא זמין<\/td>/);
  assert.match(html, /1\.0\.0 \(9\)/);
  assert.match(html, /Android 16/);
  assert.match(html, /href="#\/usage\/tester\/u1\/90"/);
  assert.match(renderUsageUnavailable(365), /href="#\/usage\/30"/);
  assert.match(renderUsageUnavailable(365, '#/usage/tester/u1'), /href="#\/usage\/tester\/u1\/30"/);
});
