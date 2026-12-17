// בניית ה-HTML של המסכים. כל ערך שמגיע מהשרת עובר דרך esc, כי בין הערכים יש מילים של בודקים, מיילים, שמות
// ספרים והערות חופשיות מהכרטיס. הפונקציות מחזירות מחרוזת (בלי DOM), כדי שאפשר יהיה לבדוק אותן ב-node --test.
// מיילים, שמות ספרים וטקסט חופשי עטופים ב-<bdi> או מקבלים dir="auto", כדי שטקסט לועזי לא ישבור משפט עברי.
// מסך הבית: רשימת הבודקים והכרטיס של הנבחר זה לצד זה (admin-overview, פעולות overview ו-tester).
import { addDays, dayDiff, esc, formatDate, formatDateTime, initials, israelDateKey } from './format.js';

const WINDOW = 14;
const GATE_PASS = 80;
const GATE_ATTEMPTS = 3;
const STATUSES = ['green', 'orange', 'red', 'never'];
export const CALL_STATUSES = ['none', 'scheduled', 'done', 'no_answer'];

function emailHtml(email, s) {
  return email ? `<bdi>${esc(email)}</bdi>` : `<span class="soft">${esc(s.noEmail)}</span>`;
}

/** השם שמוצג: שם פרטי ומשפחה מהכרטיס, ואם אין, המייל. */
function fullName(t) {
  const n = t.notes;
  return [n?.first_name, n?.last_name].filter(Boolean).join(' ');
}

function nameHtml(t, s) {
  const name = fullName(t);
  return name ? `<bdi>${esc(name)}</bdi>` : emailHtml(t.email, s);
}

function avatar(t, status) {
  const source = fullName(t) || t.email;
  return `<i class="av av-${esc(status)}" aria-hidden="true">${esc(initials(source))}</i>`;
}

function sinceText(days, s) {
  if (days === null || days === undefined) return s.neverTold;
  if (days === 0) return s.today;
  if (days === 1) return s.yesterday;
  return s.daysAgo(days);
}

/** "נראה לאחרונה": undefined = לא ידוע (app_sessions לא נטען), null = אין כניסה ב-30 הימים. */
function seenText(t, today, s) {
  if (t.lastActiveAt === undefined) return s.unknown;
  if (t.lastActiveAt === null) return s.seenOver30;
  return sinceText(dayDiff(israelDateKey(t.lastActiveAt), today), s);
}

function percent(count, total) {
  return total > 0 ? Math.round((count / total) * 100) : 0;
}

function isStuck(t) {
  const check = t.latestCheck;
  return Boolean(check && check.attempts >= GATE_ATTEMPTS && (check.score === null || check.score < GATE_PASS));
}

function callOf(t) {
  return t.notes?.call_status ?? 'none';
}

/** מי צריך אותך קודם: מי שדורש תשומת לב, אחר כך מי שעוד לא דיברת איתו, ובתוך זה לפי הסטטוס. */
function priority(t) {
  const attention = isStuck(t) || t.status === 'red' ? 0 : 10;
  const call = ['none', 'no_answer'].includes(callOf(t)) ? 0 : 5;
  return attention + call + ({ red: 0, orange: 1, never: 2, green: 3 }[t.status] ?? 4);
}

/** 14 ריבועים, הישן ביותר מימין (כיוון הקריאה בעברית) והיום משמאל. ריבוע מלא = יום עם הזנה. */
function strip(activeDays, today, s) {
  const on = new Set(activeDays ?? []);
  let filled = 0;
  const squares = [];
  for (let i = WINDOW - 1; i >= 0; i--) {
    const isOn = on.has(addDays(today, -i));
    if (isOn) filled += 1;
    squares.push(`<span class="sq${isOn ? ' on' : ''}${i === 0 ? ' today' : ''}"></span>`);
  }
  return `<div class="stripbox"><div class="strip" role="img" aria-label="${esc(s.stripLabel(filled))}">${squares.join('')}</div><div class="strip-axis" aria-hidden="true"><span>${esc(s.stripStart)}</span><span>${esc(s.stripEnd)}</span></div></div>`;
}

function chip(text, tone = '') {
  return `<span class="chip${tone ? ` c-${esc(tone)}` : ''}">${esc(text)}</span>`;
}

const CALL_TONE = { none: '', scheduled: 'blue', done: 'green', no_answer: 'orange' };

function kpiTile(name, value, label, note = '') {
  return `<div class="kpi" data-kpi="${name}"${value === 0 ? ' data-zero' : ''}><p class="kpi-num">${esc(value)}</p>${note ? `<p class="kpi-of">${esc(note)}</p>` : ''}<p class="kpi-label">${esc(label)}</p></div>`;
}

function renderKpis(data, s) {
  const { registered, toldToday } = data.totals;
  const active7 = data.testers.filter((t) => (t.activeDays ?? []).some((d) => dayDiff(d, data.today) < 7)).length;
  const notStarted = data.testers.filter((t) => t.lastEntryDate === null).length;
  return `<section class="kpis">${kpiTile('told', toldToday, s.kpiToldToday, s.kpiOf(registered))}${kpiTile('active7', active7, s.kpiActive7)}${kpiTile('notstarted', notStarted, s.kpiNotStarted)}${kpiTile('passed', data.funnel.passedFirstCheck, s.kpiPassed, s.kpiOf(registered))}</section>`;
}

function renderCallout(data, s) {
  // שורה אחת לכל בודק, גם אם יש לו כמה סיבות (נעלם וגם תקוע בשער).
  const byId = new Map(data.testers.map((t) => [t.userId, t]));
  const byTester = new Map();
  for (const a of data.attention.filter((item) => item.reason !== 'never_told')) {
    const entry = byTester.get(a.userId) ?? { reasons: [] };
    entry.reasons.push(a.reason === 'inactive' ? s.reasonInactive(a.days) : s.reasonStuck);
    byTester.set(a.userId, entry);
  }
  if (!byTester.size) return '';
  const rows = [...byTester.entries()]
    .map(([userId, e]) => {
      const t = byId.get(userId) ?? { email: data.attention.find((a) => a.userId === userId)?.email ?? null };
      return `<li><a href="#/tester/${esc(userId)}">${nameHtml(t, s)}</a><span class="reason">${esc(e.reasons.join(' · '))}</span></li>`;
    })
    .join('');
  return `<section class="callout"><h2>${esc(s.attentionNowTitle)}</h2><ul class="ledger">${rows}</ul></section>`;
}

function filterButton(kind, key, label, count, current) {
  const on = key === current;
  return `<button type="button" class="fbtn" data-filter="${kind}" data-value="${esc(key)}" aria-pressed="${on}">${esc(label)}<small>${esc(count)}</small></button>`;
}

function renderFilters(data, s, view) {
  const statusCount = (k) => (k === 'all' ? data.testers.length : data.testers.filter((t) => t.status === k).length);
  const status = ['all', ...STATUSES]
    .map((k) => filterButton('status', k, k === 'all' ? s.filterAll : s.filterStatus[k], statusCount(k), view.status))
    .join('');
  const call = data.cards?.available
    ? `<div class="fgroup" role="group" aria-label="${esc(s.filterCallLabel)}"><span>${esc(s.filterCallLabel)}</span>${['all', ...CALL_STATUSES]
        .map((k) =>
          filterButton('call', k, k === 'all' ? s.filterAll : s.callStatus[k], k === 'all' ? data.testers.length : data.testers.filter((t) => callOf(t) === k).length, view.call)
        )
        .join('')}</div>`
    : '';
  return `<div class="filters"><div class="fgroup" role="group" aria-label="${esc(s.filterStatusLabel)}"><span>${esc(s.filterStatusLabel)}</span>${status}</div>${call}</div>`;
}

function renderRow(t, data, s, selected) {
  const stage = t.stage ? s.stage[t.stage] : s.stageUnknown;
  const call = data.cards?.available ? chip(s.callStatus[callOf(t)], CALL_TONE[callOf(t)]) : '';
  const owner = t.isOwner ? chip(s.ownerTag) : '';
  return `<li><a class="row" href="#/tester/${esc(t.userId)}"${selected ? ' aria-current="true"' : ''}>${avatar(t, t.status)}<span class="row-main"><span class="nm">${nameHtml(t, s)}</span><span class="meta">${esc(stage)} · ${esc(s.seenLabel)} ${esc(seenText(t, data.today, s))}</span></span><span class="end">${chip(s.status[t.status] ?? '', t.status)}${call}${owner}</span></a></li>`;
}

/** הבודק שמוצג בכרטיס: הנבחר אם הוא ברשימה המסוננת, אחרת הראשון בה. */
export function selectedIn(list, selected) {
  return list.find((t) => t.userId === selected) ?? list[0] ?? null;
}

export function filterTesters(data, view) {
  return data.testers
    .filter((t) => (view.status === 'all' || t.status === view.status) && (view.call === 'all' || callOf(t) === view.call))
    .sort((a, b) => priority(a) - priority(b) || (b.daysSince ?? 0) - (a.daysSince ?? 0));
}

function checkText(check, s) {
  if (!check) return s.checkNone;
  if (check.score === null) return `${s.noScore}, ${s.attemptsLabel(check.attempts)}`;
  return `${check.score >= GATE_PASS ? s.checkPassed : s.checkFailed}, ${s.scoreLabel(check.score)}, ${s.attemptsLabel(check.attempts)}`;
}

function field(label, value, emptyText, wide = false) {
  const empty = value === null || value === undefined || value === '';
  const dd = empty ? `<dd class="blank">${esc(emptyText)}</dd>` : `<dd dir="auto">${esc(value)}</dd>`;
  return `<div${wide ? ' class="wide"' : ''}><dt>${esc(label)}</dt>${dd}</div>`;
}

function byLine(notes, s) {
  if (!notes?.written_by) return '';
  const who = notes.written_by === 'claude' ? `<span class="claude">${esc(s.byClaude)}</span>` : `<span>${esc(s.byOwner)}</span>`;
  return `<p class="by">${esc(s.lastChangedBy)} ${who}${notes.updated_at ? ` · <span class="num">${esc(formatDateTime(notes.updated_at))}</span>` : ''}</p>`;
}

function renderNotesSection(t, data, s) {
  const editLink = `<a class="btn-link" href="#/tester/${esc(t.userId)}/edit">${esc(s.editButton)}</a>`;
  if (!data.cards?.available) {
    return `<div class="sec"><div class="sec-h"><h3>${esc(s.cardsCallTitle)}</h3></div><p class="small soft">${esc(s.cardsUnavailable)}</p></div>`;
  }
  const n = t.notes;
  const owner = n?.note || n?.next_step
    ? `<div class="note">${n.note ? `<p dir="auto">${esc(n.note)}</p>` : ''}${n.next_step ? `<p class="next"><b>${esc(s.nextStepLabel)}</b> <span dir="auto">${esc(n.next_step)}</span></p>` : ''}${byLine(n, s)}</div>`
    : `<p class="small soft">${esc(s.cardsNoNotes)}</p>`;
  const claude = n?.claude_note
    ? `<div class="note note-claude"><p class="claude">${esc(s.addedByClaude)}</p><p dir="auto">${esc(n.claude_note)}</p></div>`
    : '';
  return `<div class="sec"><div class="sec-h"><h3>${esc(s.cardsCallTitle)}</h3>${editLink}</div>${owner}${claude}</div>`;
}

function renderDetails(t, data, s) {
  if (!data.cards?.available) return '';
  const n = t.notes ?? {};
  const consent = t.claudeConsent === true ? s.consentYes : t.claudeConsent === false ? s.consentNo : s.consentUndecided;
  const rows = [
    field(s.fieldFirstName, n.first_name, s.notFilled),
    field(s.fieldLastName, n.last_name, s.notFilled),
    field(s.fieldPhone, n.phone, s.notFilled),
    field(s.fieldAge, n.age, s.notFilled),
    field(s.fieldOccupation, n.occupation, s.notFilled),
    field(s.fieldSource, n.source, s.notFilled),
    field(s.fieldJoinReason, n.join_reason, s.notFilled, true),
    field(s.fieldExtra, n.extra, s.notFilled, true),
  ].join('');
  return `<div class="sec"><div class="sec-h"><h3>${esc(s.cardsDetailsTitle)}</h3></div><dl class="info">${rows}</dl><p class="small consent">${esc(s.consentLabel)} <b>${esc(consent)}</b></p></div>`;
}

function renderActivity(t, data, s) {
  const time = data.timeTracking.available
    ? `<div><dt>${esc(s.statTime)}</dt><dd>${esc(s.timeCell(t.activeMinutes7d ?? 0, t.opens7d ?? 0))}</dd></div><div><dt>${esc(s.statDevice)}</dt><dd>${esc(s.deviceCell(t.platforms ?? []))}</dd></div>`
    : `<div><dt>${esc(s.statTime)}</dt><dd class="blank">${esc(s.unknown)}</dd></div>`;
  return `<div class="sec"><h3>${esc(s.cardsActivityTitle)}</h3>${strip(t.activeDays, data.today, s)}
<dl class="stats"><div><dt>${esc(s.lastEntryLabel)}</dt><dd>${esc(sinceText(t.daysSince, s))}</dd></div><div><dt>${esc(s.seenLabelTitle)}</dt><dd>${esc(seenText(t, data.today, s))}</dd></div><div><dt>${esc(s.statStreak)}</dt><dd>${esc(s.streakDays(t.streak))}</dd></div><div><dt>${esc(s.statBooks)}</dt><dd>${esc(s.booksCell(t.booksStarted, t.booksFinished))}</dd></div><div><dt>${esc(s.statCheck)}</dt><dd>${esc(checkText(t.latestCheck, s))}</dd></div>${time}</dl></div>`;
}

function renderHistory(detail, s) {
  if (detail === 'loading') return `<p class="small soft">${esc(s.loading)}</p>`;
  if (detail === 'error') return `<p class="small soft">${esc(s.detailFailed)}</p>`;
  if (!detail || !detail.history.length) return `<p class="small soft">${esc(s.detailHistoryNone)}</p>`;
  return `<div class="table-wrap"><table class="history"><thead><tr><th scope="col">${esc(s.colDate)}</th><th scope="col">${esc(s.colBook)}</th><th scope="col">${esc(s.colPages)}</th></tr></thead><tbody>${detail.history
    .map((h) => `<tr><td class="num">${esc(formatDate(h.date))}</td><td><bdi>${esc(h.bookTitle)}</bdi></td><td>${esc(s.pages(h.pageFrom, h.pageTo))}</td></tr>`)
    .join('')}</tbody></table></div>`;
}

/** ציר הזמן נבנה מתאריכי הפעם הראשונה (milestones), מההזנה האחרונה ומהעדכון האחרון של השיחה. */
function renderTimeline(t, s) {
  const m = t.milestones ?? {};
  const items = [[s.tlRegistered, israelDateKey(t.registeredAt), false]];
  if (m.opened) items.push([s.tlOpened, m.opened, false]);
  if (m.addedBook) items.push([s.tlAddedBook, m.addedBook, false]);
  if (m.told) items.push([s.tlToldFirst, m.told, false]);
  if (m.passed) items.push([s.tlPassed, m.passed, false]);
  if (t.lastEntryDate && t.lastEntryDate !== m.told) items.push([s.tlToldLast, t.lastEntryDate, false]);
  const n = t.notes;
  if (n?.updated_at && n.call_status && n.call_status !== 'none') items.push([s.tlCall(s.callStatus[n.call_status]), israelDateKey(n.updated_at), true]);
  items.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const unknown = m.opened === undefined ? `<p class="small soft">${esc(s.tlOpenedUnknown)}</p>` : '';
  return `<div class="sec"><h3>${esc(s.cardsTimelineTitle)}</h3><ol class="tl">${items
    .map(([label, date, call]) => `<li${call ? ' class="call"' : ''}><span>${esc(label)}</span><span class="num">${esc(formatDate(date))}</span></li>`)
    .join('')}</ol>${unknown}</div>`;
}

function renderSaid(detail, view, s) {
  if (!detail || detail === 'loading' || detail === 'error' || !detail.lastEntry) return '';
  const last = detail.lastEntry;
  const toggle = `<button type="button" class="btn" data-action="toggle-said" aria-expanded="${view.saidOpen ? 'true' : 'false'}">${esc(view.saidOpen ? s.saidHide : s.detailSaid)}</button>`;
  const body = view.saidOpen
    ? `<p class="said" dir="auto">${last.text ? esc(last.text) : `<span class="soft">${esc(s.detailNoText)}</span>`}</p>`
    : '';
  return `<div class="sec"><div class="sec-h"><h3>${esc(s.detailLastEntry)}</h3>${toggle}</div><p class="small soft"><span class="num">${esc(formatDate(last.date))}</span> · <bdi>${esc(last.bookTitle)}</bdi> · ${esc(s.pages(last.pageFrom, last.pageTo))}</p>${body}</div>`;
}

export function renderCard(t, data, s, view = {}) {
  const stuck = isStuck(t) ? chip(s.stuckChip, 'red') : '';
  const stage = t.stage ? s.stage[t.stage] : s.stageUnknown;
  const call = data.cards?.available ? chip(s.callStatus[callOf(t)], CALL_TONE[callOf(t)]) : '';
  const sub = [t.email ? `<bdi>${esc(t.email)}</bdi>` : esc(s.noEmail), esc(s.registeredAgo(dayDiff(israelDateKey(t.registeredAt), data.today)))].join(' · ');
  return `<section class="paper card" aria-label="${esc(s.cardLabel)}">
<header class="ch">${avatar(t, t.status)}<div><h2 class="who">${nameHtml(t, s)}</h2><p class="small soft">${sub}</p><div class="chips-row">${chip(s.status[t.status] ?? '', t.status)}${chip(stage)}${call}${stuck}</div></div></header>
${renderNotesSection(t, data, s)}
${renderDetails(t, data, s)}
${renderActivity(t, data, s)}
<div class="sec"><h3>${esc(s.detailHistory)}</h3>${renderHistory(view.detail, s)}</div>
${renderTimeline(t, s)}
${renderSaid(view.detail, view, s)}
</section>`;
}

/**
 * מסך הבית. view: { status, call, selected, detail, saidOpen, notice }. selected שלא ברשימה המסוננת מוחלף
 * בראשון שבה. detail הוא תשובת tester של הנבחר, 'loading' בזמן טעינה, או 'error'.
 */
export function renderHome(data, s, view = {}) {
  const v = { status: 'all', call: 'all', selected: null, detail: null, saidOpen: false, notice: '', ...view };
  const hidden = data.hiddenAccounts > 0 ? `<p class="note stamp">${esc(s.hiddenNote(data.hiddenAccounts))}</p>` : '';
  const stamp = `${hidden}<p class="note stamp">${esc(s.updatedAt)} ${esc(formatDateTime(data.generatedAt))}</p>`;
  const notice = v.notice ? `<p class="toast" role="status">${esc(v.notice)}</p>` : '';

  if (data.totals.registered === 0) {
    return `${notice}<section class="empty"><p class="lede">${esc(s.testersNone)}</p></section>${stamp}`;
  }

  const list = filterTesters(data, v);
  const shown = selectedIn(list, v.selected);
  const rows = list.length
    ? `<ul class="rows">${list.map((t) => renderRow(t, data, s, t.userId === shown?.userId)).join('')}</ul>`
    : `<p class="empty-list">${esc(s.filterEmpty)}</p>`;
  // הפרטים שנטענו (היסטוריה, מה שאמר) שייכים רק לבודק שהם נטענו בשבילו.
  const card = shown ? renderCard(shown, data, s, shown.userId === v.selected ? v : { ...v, detail: null, saidOpen: false }) : '';
  const notes = [s.thresholdNote, data.timeTracking.available ? '' : s.timeNote].filter(Boolean).map((n) => `<p class="note">${esc(n)}</p>`).join('');

  return `${notice}${renderKpis(data, s)}${renderCallout(data, s)}${renderFilters(data, s, v)}
<div class="split"><section class="paper list" aria-label="${esc(s.listLabel)}"><div class="head"><h2>${esc(s.listTitle)}</h2><span class="small soft">${esc(s.listSorted)}</span></div>${rows}</section>${card}</div>
<div class="footnotes">${notes}</div>${stamp}`;
}

/** המשפך של השלבים, שעבר מהסקירה למסך השימוש. כולל "פתחו את האפליקציה" כשהשרת יודע. */
export function renderFunnel(data, s) {
  const f = data.funnel;
  const steps = [[s.funnelRegistered, f.registered]];
  if (f.opened !== null && f.opened !== undefined) steps.push([s.funnelOpened, f.opened]);
  steps.push([s.funnelAddedBook, f.addedBook], [s.funnelToldFirst, f.toldFirstTime], [s.funnelPassedFirst, f.passedFirstCheck]);
  const rows = steps
    .map(([label, count], i) => {
      const share = percent(count, f.registered);
      const drop = i === 0 ? '' : ` · ${s.funnelDrop(steps[i - 1][1] - count)}`;
      return `<li><div class="f-top"><span>${esc(label)}</span><b class="num">${esc(count)}</b></div><div class="f-bar" aria-hidden="true"><span style="inline-size:${share}%"></span></div><p class="f-meta">${share}%${esc(drop)}</p></li>`;
    })
    .join('');
  const unknown = f.opened === null ? `<p class="note">${esc(s.funnelOpenedUnknown)}</p>` : '';
  return `<section class="block"><h2>${esc(s.funnelTitle)}<span class="moved">${esc(s.movedFromOverview)}</span></h2><ol class="funnel">${rows}</ol>${unknown}</section>`;
}

function shortDate(key) {
  return formatDate(key).slice(0, 5);
}

export function renderApi(data, s) {
  const title = `<h2>${esc(s.apiTitle)}<span class="moved">${esc(s.movedFromOverview)}</span> <span class="count">${esc(s.apiSub)}</span></h2>`;
  if (!data.apiUsage.length) {
    return `<section class="block">${title}<p class="soft">${esc(s.apiNone)}</p></section>`;
  }
  const days = data.apiUsage;
  const ceiling = data.apiEstimatedDailyCeiling;
  const maxCalls = Math.max(...days.map((d) => d.calls));
  const max = Math.max(ceiling, maxCalls, 1);
  const maxIndex = days.findIndex((d) => d.calls === maxCalls);

  // גרף ב-HTML ו-CSS ולא ב-SVG: הטקסט נשאר קריא בכל רוחב (SVG מתכווץ יחד עם הטקסט).
  // ב-RTL הילד הראשון בשורה יושב מימין, כך שהיום הישן ביותר מימין, כמו כיוון הקריאה.
  const bars = days
    .map((d, i) => {
      const height = Math.max(1, Math.round((d.calls / max) * 100));
      const label = i === maxIndex || i === days.length - 1 ? `<b class="v">${esc(d.calls)}</b>` : '';
      return `<span class="bar" style="block-size:${height}%">${label}</span>`;
    })
    .join('');
  const ceilingPct = Math.min(100, Math.round((ceiling / max) * 100));
  const chart = `<div class="chart"><div class="plot"><div class="ceil" style="inset-block-end:${ceilingPct}%"><span>${esc(s.apiCeilingLabel(ceiling))}</span></div><div class="bars">${bars}</div></div><div class="axis"><span>${esc(shortDate(days[0].date))}</span><span>${esc(shortDate(days[days.length - 1].date))}</span></div></div>`;

  const table = `<table class="sr-only"><caption>${esc(s.apiTitle)}</caption><thead><tr><th scope="col">${esc(s.apiDate)}</th><th scope="col">${esc(s.apiCalls)}</th></tr></thead><tbody>${days
    .map((d) => `<tr><td>${esc(formatDate(d.date))}</td><td>${esc(d.calls)}</td></tr>`)
    .join('')}</tbody></table>`;

  return `<section class="block">${title}<div aria-hidden="true">${chart}</div>${table}<p class="note">${esc(s.apiCeilingNote)}</p></section>`;
}

/**
 * דף ההקלטות. onlyFailures (ברירת המחדל) מציג רק חיבורים של הקלטות שנגמרו בלי טקסט. כשל נקבע בשרת
 * לפי הקלטה ולא לפי חיבור (adminRecordings.ts). כל ערך מהשרת עובר esc, גם קודי סיבה טכניים.
 */
export function renderRecordings(data, s, onlyFailures = true) {
  const sum = data.summary ?? { attempts: 0, recordings: 0, failedRecordings: 0, failedByClass: {} };
  const rows = (data.attempts ?? []).filter((a) => !onlyFailures || a.failed);
  const toggle = onlyFailures
    ? `<a class="back" href="#/recordings/all">${esc(s.recordingsShowAll)}</a>`
    : `<a class="back" href="#/recordings">${esc(s.recordingsShowFailures)}</a>`;
  const byClass = Object.entries(sum.failedByClass ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([cls, n]) => `<li>${esc(s.diagnosis[cls] ?? cls)}: <span class="num">${esc(n)}</span></li>`)
    .join('');
  const tester = (a) => (a.userId ? emailHtml(a.email, s) : `<span class="soft">${esc(s.testerAnonymous)}</span>`);
  const diagnosis = (a) => {
    const label = esc(s.diagnosis[a.clientClass ?? 'unknown'] ?? a.clientClass);
    return a.clientSilenced === true ? `${label} <span class="soft">(${esc(s.silencedBySystem)})</span>` : label;
  };
  const table = rows.length
    ? `<table class="history"><thead><tr>${[s.colDateTime, s.colTester, s.colDuration, s.colReason, s.colDiagnosis, s.colPeak, s.colTranscripts]
        .map((h) => `<th scope="col">${esc(h)}</th>`)
        .join('')}</tr></thead><tbody>${rows
        .map(
          (a) =>
            `<tr><td class="num">${esc(formatDateTime(a.startedAt))}</td><td>${tester(a)}</td><td class="num">${esc(s.seconds(a.durationMs))}</td><td><bdi>${esc(a.closeReason)}</bdi></td><td>${diagnosis(a)}</td><td class="num">${esc(a.peak)}</td><td class="num">${esc(a.transcripts)}</td></tr>`
        )
        .join('')}</tbody></table>`
    : `<p class="soft">${esc(onlyFailures ? s.recordingsNoFailures : s.recordingsNone)}</p>`;

  return `<a class="back" href="#/">${esc(s.back)}</a>
<section class="block"><h2>${esc(s.recordingsTitle)}</h2>
<p class="soft">${esc(s.recordingsLede(data.windowDays ?? 90))}</p>
${data.truncated ? `<p class="note">${esc(s.recordingsTruncated)}</p>` : ''}
<p>${esc(s.recordingsSummary(sum.attempts, sum.recordings, sum.failedRecordings))}</p>
${byClass ? `<h3>${esc(s.recordingsByClass)}</h3><ul>${byClass}</ul>` : ''}
<p>${toggle}</p>
${table}
</section>`;
}
