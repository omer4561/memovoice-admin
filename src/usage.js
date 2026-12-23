import { FUNCTION_URL } from './config.js';
import { ApiError } from './api.js?v=7';
import { esc, formatDateTime } from './format.js';
import { renderApi, renderFunnel } from './render.js?v=7';

/**
 * דף השימוש באתר המנהל. הנתונים מ-admin-analytics, שמסכמת את האירועים מ-PostHog (30, 90 או 365 ימים, ימים לפי UTC).
 * האירועים מכילים רק שמות ומספרים, ולכן אין כאן טקסט של משתמשים. כל ערך מהשרת מוצג דרך esc.
 * זמן באפליקציה נשאר בכרטיס של כל בודק. כאן יש פתיחות משני המקורות, זו ליד זו, כי הן לא תמיד שוות. "יצאו מכאן" ו"השלמה באותה כניסה" מגיעים
 * מ-flow, שהשרת מחשב משיוך כל אירוע לכניסה. המשפך של השלבים ועומס הקריאות עברו לכאן מהסקירה (overview).
 */
const USAGE_URL = FUNCTION_URL.replace('/admin-overview', '/admin-analytics');

// התוויות של השאלון באפליקציה (src/lib/questionnaire.ts), ושלושה תחומים ישנים שנשארו בשאלונים קיימים.
const AREAS = {
  business: 'עסקים ויזמות',
  career: 'קריירה והתקדמות',
  habits: 'הרגלים ומשמעת עצמית',
  focus: 'ריכוז וניהול זמן',
  relationships: 'יחסים ותקשורת',
  stress: 'רגש ובריאות',
  other: 'אחר',
  persistence: 'התמדה',
  time: 'ניהול זמן',
  motivation: 'מוטיבציה',
};
const REASONS = { forgot: 'שכחתי', too_hard: 'קשה מדי', no_time: 'אין זמן', not_relevant: 'לא רלוונטית' };
const FUNNEL = {
  questionnaire_completed: 'מילאו שאלון',
  reading_entry_created: 'התחילו הזנה',
  reading_submitted: 'שלחו הזנה',
  check_attempt: 'ניסו בדיקה יומית',
  task_marked: 'סימנו משימה',
  reflection_saved: 'כתבו משוב שבועי',
  survey_answered: 'ענו על הסקר',
};
export const SCREENS = {
  index: 'כניסה',
  home: 'בית',
  auth: 'התחברות',
  auth_callback: 'חזרה מהתחברות',
  ai_consent: 'הסכמה לבינה מלאכותית',
  permissions: 'הרשאות',
  privacy: 'פרטיות',
  settings: 'הגדרות',
  feedback: 'דיווח',
  questionnaire: 'שאלון',
  my_questionnaires: 'השאלונים שלי',
  reading: 'קריאה',
  mirror: 'מראה',
  gaps: 'פערים',
  retrieval: 'שליפה',
  check: 'בדיקה יומית',
  reread: 'קריאה חוזרת',
  recall_mode: 'מצב שליפה',
  catchup_quiz: 'מבחן מקיף',
  weekly_quiz: 'מבחן שבועי',
  finish_quiz: 'מבחן סיום',
  scores: 'ציונים',
  tasks: 'משימות',
  memory_tips: 'טיפים',
  cover_camera: 'צילום כריכה',
  book: 'ספר',
  book_ideas: 'רעיונות הספר',
  admin: 'אזור מנהל',
  admin_privacy: 'פרטיות (מנהל)',
  admin_reminders: 'תזכורות (מנהל)',
  other: 'אחר',
};

export const RANGES = [30, 90, 365];
const RANGE_LABELS = { 30: '30 יום', 90: '90 יום', 365: 'שנה' };

async function call(token, body) {
  let response;
  try {
    response = await fetch(USAGE_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0);
  }
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export const fetchUsage = (token, days = 30) => call(token, { action: 'usage', days });
export const fetchEvents = (token, userId, days, cursor = null) => call(token, { action: 'events', userId, days, cursor });

/** קישורים ולא כפתורים: הטווח הוא חלק מהכתובת, וחזרה בדפדפן עובדת. */
export function rangeBar(current, base) {
  return `<nav class="filters" aria-label="טווח זמן">${RANGES.map(
    (d) => `<a class="fbtn" href="${esc(`${base}/${d}`)}"${d === current ? ' aria-current="page"' : ''}>${RANGE_LABELS[d]}</a>`
  ).join('')}</nav>`;
}

export function table(head, rows) {
  if (rows.length === 0) return '';
  return `<div class="table-wrap"><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
}

const n = (v) => String(Number(v) || 0);
const avg = (v) => (v === null || v === undefined ? '…' : String(Number(v)));
const percent = (part, whole) => (Number(whole) > 0 ? `${Math.round((Number(part) / Number(whole)) * 100)}%` : '…');

/** הודעה כשהמדידה לא זמינה (סודות חסרים, PostHog נפל או הגביל). 503 מהשרת. */
export function renderUsageUnavailable(days, base = '#/usage') {
  return `${days ? rangeBar(days, base) : ''}<section class="message"><h2>המדידה לא זמינה כרגע</h2>
  <p>הנתונים מ-PostHog לא הגיעו. החיבור עוד לא הוגדר, השירות לא זמין, או שהוא הגביל את מספר הקריאות. נסה לרענן עוד דקה.</p></section>`;
}

// מה נחשב השלמה לכל מסך. המפתחות זהים ל-COMPLETIONS ב-adminAnalytics.ts בשרת.
const COMPLETION = {
  questionnaire: ['שאלון', 'השאלון נשלח'],
  reading: ['קריאה', 'ההזנה נשלחה'],
  check: ['בדיקה יומית', 'ניסו את הבדיקה'],
  tasks: ['משימות', 'יום סומן'],
  reflection: ['משוב שבועי (במסך המשימות)', 'המשוב נשמר'],
  survey: ['סקר (במסך המשימות)', 'הסקר נענה'],
};

const count = (v) => (v === null || v === undefined ? 'לא זמין' : n(v));

function versionCell(device) {
  if (!device?.appVersion && !device?.appBuild) return 'לא נמדד';
  return `<bdi>${esc(device.appVersion ?? '…')}${device.appBuild ? ` (${esc(device.appBuild)})` : ''}</bdi>`;
}

function systemCell(device) {
  const text = [device?.os, device?.osVersion].filter(Boolean).join(' ');
  return text ? `<bdi>${esc(text)}</bdi>` : 'לא נמדד';
}

const share = (part, whole) => (Number(whole) > 0 ? Math.round((Number(part) / Number(whole)) * 100) : 0);

function completionTable(flow) {
  if (!flow || flow.available === false) return '<p class="soft">לא זמין כרגע. הכניסות לאפליקציה לא נטענו, ושאר הדף מוצג כרגיל.</p>';
  const rows = (flow.completion ?? []).map((c) => {
    const [screen, what] = COMPLETION[c.key] ?? [c.screen, c.event];
    const visits = Number(c.visits) || 0;
    const same = Number(c.sameSession) || 0;
    const later = Number(c.laterSession) || 0;
    const bar = visits
      ? `<span class="stack" role="img" aria-label="${share(same, visits)}% באותה כניסה"><i class="g" style="inline-size:${share(same, visits)}%"></i><i class="b" style="inline-size:${share(later, visits)}%"></i></span>`
      : '';
    return [esc(screen), esc(what), n(visits), visits ? `<b class="ok">${n(same)} (${share(same, visits)}%)</b>` : '0', n(later), n(c.never), bar];
  });
  return `<div class="legend"><span class="chip c-green">באותה כניסה</span><span class="chip c-blue">בכניסה מאוחרת יותר</span><span class="chip">לא השלימו</span></div>${
    table(['מסך', 'מה נחשב השלמה', 'כניסות למסך', 'באותה כניסה', 'בכניסה מאוחרת יותר', 'לא השלימו', ''], rows) || '<p class="soft">עוד אין נתונים.</p>'
  }`;
}

export function renderUsage(data, overview = null, s = null) {
  const funnel = (data.funnel ?? []).map((f) => [esc(FUNNEL[f.event] ?? f.event), n(f.users), n(f.events)]);
  const gate = (data.gate ?? []).map((g) => [`ניסיון ${n(g.attempt)}`, n(g.tries), percent(g.passed, g.tries), avg(g.avgScore)]);
  const reasons = (data.expireReasons ?? []).map((r) => [esc(REASONS[r.reason] ?? r.reason), n(r.count)]);
  const areas = (data.questionnaire ?? []).map((a) => [esc(AREAS[a.area] ?? a.area), n(a.count), avg(a.avgStuck)]);
  const flow = data.flow ?? null;
  const flowOk = Boolean(flow && flow.available !== false);
  const exits = new Map((flow?.exits ?? []).map((e) => [e.screen, e]));
  const topExit = flowOk ? [...exits.values()].filter((e) => Number(e.views) >= 5).sort((a, b) => Number(b.exitRate) - Number(a.exitRate))[0] : null;
  const screens = (data.screens ?? []).map((sc) => {
    const e = exits.get(sc.screen);
    const rate = e && e.exitRate !== null ? `${Number(e.exitRate)}%` : '…';
    const exitCells = flowOk ? [n(e?.exits), topExit && e === topExit ? `<b class="bad">${rate}</b>` : rate] : ['לא זמין כרגע', 'לא זמין כרגע'];
    return [esc(SCREENS[sc.screen] ?? sc.screen), n(sc.views), n(sc.users), avg(sc.avgSeconds), ...exitCells];
  });
  const exitNote = flowOk
    ? `<p class="note">"יצאו מכאן" הוא כמה פעמים זה היה המסך האחרון בכניסה. אחוז היציאה מחושב מהצפיות שנפלו בתוך כניסה.${
        topExit ? ` הכי הרבה יוצאים מ<b>${esc(SCREENS[topExit.screen] ?? topExit.screen)}</b>: ${Number(topExit.exitRate)}%.` : ''
      }</p>`
    : '';
  const errors = (data.errors ?? []).map((e) => [`<bdi>${esc(e.where)}</bdi>`, `<bdi>${esc(e.kind)}</bdi>`, n(e.count), n(e.users)]);
  const days = RANGES.includes(data.windowDays) ? data.windowDays : 30;
  const testers = (data.testers ?? []).map((t) => [
    `<a class="btn-link" href="#/tester/${esc(t.userId)}"><bdi>${esc(t.email ?? t.userId)}</bdi></a> <a class="btn-link" href="#/usage/tester/${esc(t.userId)}/${days}">כל הפעולות</a>`,
    t.lastSeenAt ? esc(formatDateTime(t.lastSeenAt)) : 'עוד לא נמדד',
    count(t.opensDb),
    count(t.opensPosthog),
    versionCell(t.device),
    systemCell(t.device),
    n(t.totals?.reading_submitted),
    n(t.totals?.check_attempt),
    n(t.totals?.task_marked),
    n(t.totals?.app_error),
    esc((t.topScreens ?? []).map((s) => SCREENS[s.screen] ?? s.screen).join(', ')),
  ]);

  const tasks = data.tasks ?? { marked: 0, done: 0, passedNow: 0 };
  const quizzes = data.quizzes ?? { tries: 0, passed: 0, avgScore: null };
  const survey = data.survey ?? { answers: 0, dismissed: 0, avgRating: null, distribution: [0, 0, 0, 0, 0] };
  const since = data.coveredFrom ? ` הנתונים מתחילים ב-<bdi>${esc(formatDateTime(data.coveredFrom))}</bdi>.` : '';
  const truncated = data.truncated ? `<p class="note">יש יותר אירועים מהתקרה, והנתונים כאן חלקיים.${since}</p>` : '';
  const empty = '<p class="soft">עוד אין נתונים.</p>';

  // המשפך של השלבים ועומס הקריאות עברו מהסקירה. הם מגיעים מ-admin-overview, ולכן מוצגים רק כשהסקירה נטענה.
  const moved = overview && s ? `<div class="two">${renderFunnel(overview, s)}${renderApi(overview, s)}</div>` : '';

  return `${rangeBar(days, '#/usage')}<section class="block"><h2>שימוש באפליקציה</h2>
  <p class="soft">${n(data.windowDays)} הימים האחרונים, ימים לפי UTC. זמן באפליקציה בכרטיס של כל בודק.</p>${truncated}
  <h3>משפך: איפה משתמשים מפסיקים</h3>${table(['שלב', 'משתמשים', 'פעמים'], funnel) || empty}
  <h3>מי השלים את המסך באותה כניסה</h3><p class="note">כניסה היא מהרגע שפתחו את האפליקציה ועד הפעולה האחרונה לפני שסגרו אותה.</p>${completionTable(flow)}
  <h3>בדיקה יומית לפי ניסיון</h3>${table(['ניסיון', 'פעמים', 'עברו', 'ציון ממוצע'], gate) || empty}
  <p>מבחנים (ספר ומקיף): <bdi>${n(quizzes.tries)}</bdi> ניסיונות, <bdi>${n(quizzes.passed)}</bdi> עברו, ציון ממוצע <bdi>${avg(quizzes.avgScore)}</bdi>.</p>
  <h3>משימות</h3>
  <p>סומנו <bdi>${n(tasks.marked)}</bdi> ימים, מתוכם "עשיתי" <bdi>${n(tasks.done)}</bdi> (${percent(tasks.done, tasks.marked)}). משימות שעברו עכשיו: <bdi>${n(tasks.passedNow)}</bdi>.</p>
  <h3>סיבות פקיעה</h3>${table(['סיבה', 'כמות'], reasons) || empty}
  <h3>שאלון: תחום ורמת תקיעות</h3>${table(['תחום', 'שאלונים', 'תקיעות ממוצעת'], areas) || empty}
  <h3>מסכים</h3>${table(['מסך', 'צפיות', 'משתמשים', 'שניות ממוצעות', 'יצאו מכאן', 'אחוז יציאה'], screens) || empty}${exitNote}
  <h3>שגיאות</h3>${table(['מקום', 'סוג', 'פעמים', 'משתמשים'], errors) || '<p class="soft">אין שגיאות.</p>'}
  <h3>סקר: עד כמה המשימות עזרו</h3>
  <p>ענו <bdi>${n(survey.answers)}</bdi>, נדחו <bdi>${n(survey.dismissed)}</bdi>, ממוצע <bdi>${avg(survey.avgRating)}</bdi>. התפלגות 1 עד 5: <bdi>${(survey.distribution ?? []).map(n).join(' / ')}</bdi>.</p>
  <h3>פעילות לכל בודק</h3>${table(['בודק', 'פעילות אחרונה', 'פתיחות (מסד)', 'פתיחות (מדידה)', 'גרסה (בנייה)', 'מערכת', 'הזנות', 'בדיקות', 'סימוני משימה', 'שגיאות', 'מסכים מובילים'], testers) || empty}
  <p class="note">לחיצה על המייל פותחת את הכרטיס. "פתיחות (מסד)" נספרות לכל כניסה. "פתיחות (מדידה)" נספרות רק כשהמדידה פעילה, והיא התחילה מאוחר יותר. הגרסה היא זו שהותקנה מהחנות.</p>
  </section>${moved}`;
}
