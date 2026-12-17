// הסיכום השבועי (#/weekly). הנתונים מ-admin-overview, פעולת weekly: חדשים, עלו שלב, ירדו בסטטוס ושיחות, שבעת
// הימים האחרונים לפי שעון ישראל. השרת מחזיר מזהים, ומייל ושם פרטי בנפרד (people). כל ערך עובר דרך esc.
import { call } from './api.js?v=7';
import { esc, formatDate } from './format.js';

export function fetchWeekly(token) {
  return call(token, { action: 'weekly' });
}

function who(data, userId, s) {
  const p = data.people?.[userId];
  const label = p?.firstName || p?.email || s.noEmail;
  return `<a href="#/tester/${esc(userId)}"><bdi>${esc(label)}</bdi></a>`;
}

function stageName(stage, s) {
  return stage ? s.stage[stage] ?? stage : s.stageUnknown;
}

function list(items, s) {
  return items.length ? `<ul class="wk-list">${items.join('')}</ul>` : `<p class="small soft">${esc(s.weeklyNone)}</p>`;
}

export function renderWeekly(data, s) {
  const newItems = (data.newTesters ?? []).map(
    (n) => `<li>${who(data, n.userId, s)}<span>${esc(s.weeklyNewItem(stageName(n.stage, s)))}</span></li>`
  );
  const advanced = (data.advanced ?? []).map(
    (a) => `<li>${who(data, a.userId, s)}<span>${esc(s.weeklyAdvancedItem(stageName(a.from, s), stageName(a.to, s)))}</span></li>`
  );
  const dropped = (data.dropped ?? []).map(
    (d) => `<li>${who(data, d.userId, s)}<span>${esc(s.weeklyDroppedItem(s.status[d.from] ?? d.from, s.status[d.to] ?? d.to))}</span></li>`
  );
  const calls = data.calls ?? { done: [], noAnswer: [], scheduled: [] };
  const callItems = [
    ...calls.done.map((id) => `<li>${who(data, id, s)}<span>${esc(s.weeklyCallDone)}</span></li>`),
    ...calls.noAnswer.map((id) => `<li>${who(data, id, s)}<span>${esc(s.weeklyCallNoAnswer)}</span></li>`),
    ...calls.scheduled.map((id) => `<li>${who(data, id, s)}<span>${esc(s.weeklyCallScheduled)}</span></li>`),
  ];
  const count = (n, label) => `<div><b class="num">${esc(n)}</b><span>${esc(label)}</span></div>`;
  const notes = [
    data.cards?.available === false ? s.weeklyCardsUnavailable : '',
    data.sessionsKnown === false ? s.weeklySessionsUnknown : '',
  ]
    .filter(Boolean)
    .map((n) => `<p class="note">${esc(n)}</p>`)
    .join('');

  return `<section class="paper"><h2>${esc(s.weeklyTitle(formatDate(data.fromDate), formatDate(data.toDate)))}</h2><p class="small soft">${esc(s.weeklyLede)}</p>
<div class="cmp">${count(newItems.length, s.weeklyCountNew)}${count(advanced.length, s.weeklyCountAdvanced)}${count(dropped.length, s.weeklyCountDropped)}${count(calls.done.length, s.weeklyCountCalls)}</div>${notes}</section>
<div class="wk">
<section class="paper"><h2>${esc(s.weeklyAdvanced)}</h2>${list(advanced, s)}</section>
<section class="paper"><h2>${esc(s.weeklyDropped)}</h2>${list(dropped, s)}</section>
<section class="paper"><h2>${esc(s.weeklyNew)}</h2>${list(newItems, s)}</section>
<section class="paper"><h2>${esc(s.weeklyCalls)}</h2>${list(callItems, s)}</section>
</div>`;
}
