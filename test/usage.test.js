import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderUsage, renderUsageUnavailable } from '../src/usage.js';

const base = {
  windowDays: 30,
  truncated: false,
  funnel: [{ event: 'check_attempt', events: 5, users: 3 }],
  gate: [{ attempt: 1, tries: 4, passed: 3, avgScore: 82.5 }],
  quizzes: { tries: 2, passed: 1, avgScore: 70 },
  tasks: { marked: 10, done: 6, passedNow: 1 },
  expireReasons: [{ reason: 'no_time', count: 2 }],
  questionnaire: [{ area: 'focus', count: 3, avgStuck: 3.5 }],
  screens: [{ screen: 'tasks', views: 8, users: 3, avgSeconds: 41 }],
  errors: [{ where: 'mirror.saveAddition', kind: 'TypeError', count: 2, users: 1 }],
  survey: { answers: 2, dismissed: 1, avgRating: 4, distribution: [0, 0, 1, 0, 1] },
  testers: [{ userId: 'u1', email: 'a@example.com', lastSeenAt: '2026-12-10T10:00:00Z', totals: { check_attempt: 5, task_marked: 4 }, topScreens: [{ screen: 'home', views: 3 }] }],
};

test('מציג משפך, שער, משימות וסקר בעברית', () => {
  const html = renderUsage(base);
  assert.match(html, /ניסו בדיקה יומית/);
  assert.match(html, /ניסיון 1/);
  assert.match(html, /75%/);
  assert.match(html, /60%/);
  assert.match(html, /אין זמן/);
  assert.match(html, /ריכוז/);
  assert.match(html, /משימות/);
});

test('ערך מהשרת מוצג כטקסט ולא כ-HTML', () => {
  const html = renderUsage({
    ...base,
    errors: [{ where: '<img src=x onerror=alert(1)>', kind: '<script>x</script>', count: 1, users: 1 }],
    testers: [{ userId: 'u', email: '<b>x</b>@example.com', lastSeenAt: null, totals: {}, topScreens: [] }],
  });
  assert.ok(!html.includes('<img'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<b>x'));
  assert.match(html, /&lt;script&gt;/);
});

test('בלי נתונים: הודעות ריקות ולא קריסה', () => {
  const html = renderUsage({ windowDays: 30, truncated: false });
  assert.match(html, /עוד אין נתונים/);
  assert.match(html, /אין שגיאות/);
});

test('מסך חתוך מתריע, ומסך לא זמין מסביר, כולל הגבלת קריאות', () => {
  assert.match(renderUsage({ ...base, truncated: true }), /חלקיים/);
  assert.match(renderUsageUnavailable(), /המדידה לא זמינה/);
  assert.match(renderUsageUnavailable(), /הגביל את מספר הקריאות/);
});

test('כל עשרת תחומי השאלון מוצגים בשמם בעברית, ותחום לא מוכר בשמו הגולמי', () => {
  const labels = {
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
  const html = renderUsage({
    ...base,
    questionnaire: [...Object.keys(labels), 'brand_new_area'].map((area) => ({ area, count: 1, avgStuck: 3 })),
  });
  for (const label of Object.values(labels)) assert.ok(html.includes(label), label);
  assert.match(html, /brand_new_area/);
});

test('הסקר מציג "נדחו" ולא "דילגו"', () => {
  const html = renderUsage(base);
  assert.match(html, /נדחו/);
  assert.ok(!html.includes('דילגו'));
});

const flow = {
  available: true,
  sessions: 4,
  unassigned: 1,
  exits: [{ screen: 'tasks', views: 8, exits: 4, exitRate: 50 }],
  completion: [{ key: 'reading', screen: 'reading', event: 'reading_submitted', visits: 10, sameSession: 6, laterSession: 3, never: 1 }],
};

test('השלמה באותה כניסה ועמודות היציאה מוצגות כשיש כניסות', () => {
  const html = renderUsage({ ...base, flow });
  assert.ok(html.includes('מי השלים את המסך באותה כניסה'));
  assert.ok(html.includes('ההזנה נשלחה'));
  assert.ok(html.includes('6 (60%)'));
  assert.ok(html.includes('יצאו מכאן'));
  assert.ok(html.includes('50%'));
  assert.ok(html.includes('הכי הרבה יוצאים מ<b>משימות</b>'));
});

test('בלי כניסות שתי הטבלאות אומרות "לא זמין כרגע" ושאר הדף עובד', () => {
  const html = renderUsage({ ...base, flow: { available: false, sessions: 0, unassigned: 0, exits: [], completion: [] } });
  assert.ok(html.includes('לא זמין כרגע. הכניסות'));
  assert.ok(html.includes('<td>לא זמין כרגע</td>'));
  assert.ok(html.includes('בדיקה יומית לפי ניסיון'));
});

test('המשפך של השלבים ועומס הקריאות עוברים לכאן כשהסקירה נטענה, ושם בודק מקשר לכרטיס', async () => {
  const { strings } = await import('../src/strings.js');
  const overview = { funnel: { registered: 4, opened: 3, addedBook: 2, toldFirstTime: 1, passedFirstCheck: 1 }, apiUsage: [], apiEstimatedDailyCeiling: 250 };
  const html = renderUsage({ ...base, flow }, overview, strings);
  assert.ok(html.includes(strings.funnelTitle));
  assert.ok(html.includes(strings.apiTitle));
  assert.ok(html.includes('href="#/tester/u1"'));
  assert.ok(!renderUsage({ ...base, flow }).includes(strings.apiTitle));
});
