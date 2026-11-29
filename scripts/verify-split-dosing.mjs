// Verification for split dosing (Retatrutide 1mg Sat/Wed, 2mg/week total).
// Run: node scripts/verify-split-dosing.mjs
// Pure-logic check of src/lib/splitDosing.js — no React, no phone, no Mac.
import {
  isSplitSchedule,
  getSplitWeeklyTotal,
  formatSplitLabel,
  getNextDoseForSchedule,
  getIntervalToNextDose,
  getSplitScaledTimeline,
  getSplitPhaseThresholds,
  getTitrationSplitView,
  formatLocalDay,
} from '../src/lib/splitDosing.js';

let failures = 0;
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: got ${JSON.stringify(actual)} — expected ${JSON.stringify(expected)}`);
  if (!ok) failures += 1;
};

const reta = { medication: 'Retatrutide', scheduleType: 'specific_days', specificDays: [3, 6], dose: 1, unit: 'mg', startDate: '2026-11-28', preferredTime: '22:00' };

check('is split (Sat/Wed)', isSplitSchedule(reta), true);
check('weekly total', getSplitWeeklyTotal(reta), { perDose: 1, perWeek: 2, unit: 'mg', dosesPerWeek: 2, days: [3, 6] });
check('split label', formatSplitLabel(reta), '1mg Wed, Sat · 2mg/week');

// Sat Nov 28, 2026 — dose logged today → next is Wed Dec 2 (4 days)
let r = getNextDoseForSchedule(reta, { today: new Date(2026, 10, 28), lastInjectionDate: '2026-11-28' });
check('Sat Nov 28 logged → next date', formatLocalDay(r.nextDate), '2026-12-02');
check('Sat Nov 28 logged → daysUntil', r.daysUntil, 4);
check('Sat Nov 28 logged → intervalDays', r.intervalDays, 4);

// Sun Nov 29, last dose Sat → next Wed Dec 2 (3 days)
r = getNextDoseForSchedule(reta, { today: new Date(2026, 10, 29), lastInjectionDate: '2026-11-28' });
check('Sun Nov 29 → next date', formatLocalDay(r.nextDate), '2026-12-02');
check('Sun Nov 29 → daysUntil', r.daysUntil, 3);

// Wed Dec 2, before the dose → due today
r = getNextDoseForSchedule(reta, { today: new Date(2026, 11, 2), lastInjectionDate: '2026-11-28' });
check('Wed Dec 2 before dose → next date', formatLocalDay(r.nextDate), '2026-12-02');
check('Wed Dec 2 before dose → daysUntil', r.daysUntil, 0);

// Wed Dec 2, dose logged → next Sat Dec 5 (3 days)
r = getNextDoseForSchedule(reta, { today: new Date(2026, 11, 2), lastInjectionDate: '2026-12-02' });
check('Wed Dec 2 logged → next date', formatLocalDay(r.nextDate), '2026-12-05');
check('Wed Dec 2 logged → daysUntil', r.daysUntil, 3);
check('Wed Dec 2 logged → intervalDays', r.intervalDays, 3);

// Sat Dec 5, dose logged → next Wed Dec 9 (4 days)
r = getNextDoseForSchedule(reta, { today: new Date(2026, 11, 5), lastInjectionDate: '2026-12-05' });
check('Sat Dec 5 logged → next date', formatLocalDay(r.nextDate), '2026-12-09');
check('Sat Dec 5 logged → intervalDays', r.intervalDays, 4);

// Interval helper (Levels decay window)
let iv = getIntervalToNextDose(reta, '2026-11-28');
check('interval Sat→Wed days', iv.intervalDays, 4);
check('interval Sat→Wed hours', iv.intervalHours, 96);
iv = getIntervalToNextDose(reta, '2026-12-02');
check('interval Wed→Sat days', iv.intervalDays, 3);
check('interval Wed→Sat hours', iv.intervalHours, 72);

// Phase thresholds: retatrutide peak 48h, half-life 144h, 96h gap.
// Old weekly rule put trough at ~122h (halfLife*0.85) — after the Wed dose.
// New rule puts trough at 81.6h, i.e. right before the Wed dose.
const th = getSplitPhaseThresholds({ intervalHours: 96, peakHours: 48, halfLife: 144 });
check('trough starts (96h gap)', th.troughStartHours, 81.6);
check('peak ends (96h gap)', th.peakEndHours, 52.8);

// Scaled timeline: Triple Agonist weekly timeline spans 168h; scaled to a
// 96h Sat→Wed gap, the trough phase [144,168] must start at ~82h.
const weeklyTimeline = { phases: [
  { name: 'Absorption', hours: [0, 24] },
  { name: 'Rising Effect', hours: [24, 48] },
  { name: 'Peak Power', hours: [48, 96] },
  { name: 'Cruise Phase', hours: [96, 144] },
  { name: 'Trough', hours: [144, 168] },
] };
const scaled = getSplitScaledTimeline(weeklyTimeline, 96);
check('scaled trough starts', scaled.phases[4].hours[0], 82.3);
check('scaled trough ends', scaled.phases[4].hours[1], 96);
check('scaled peak ends', scaled.phases[2].hours[1], 54.9);

// Titration: steps are WEEKLY totals. Step 2mg/week split = 1mg per shot;
// step 4mg/week split = 2mg per shot.
check('titration step 2mg/wk split', getTitrationSplitView(2, 'mg', 2), { weeklyTotal: 2, perDose: 1, unit: 'mg', dosesPerWeek: 2 });
check('titration step 4mg/wk split', getTitrationSplitView(4, 'mg', 2), { weeklyTotal: 4, perDose: 2, unit: 'mg', dosesPerWeek: 2 });
check('titration step 6mg/wk split', getTitrationSplitView(6, 'mg', 2), { weeklyTotal: 6, perDose: 3, unit: 'mg', dosesPerWeek: 2 });

// Regression: once-weekly schedule is NOT split and still works.
const weekly = { scheduleType: 'recurring', frequencyDays: 7, dose: 2, unit: 'mg' };
check('once-weekly is not split', isSplitSchedule(weekly), false);
check('once-weekly split label', formatSplitLabel(weekly), null);
r = getNextDoseForSchedule(weekly, { today: new Date(2026, 10, 28), lastInjectionDate: '2026-11-28' });
check('once-weekly Sat→Sat', formatLocalDay(r.nextDate), '2026-12-05');
check('once-weekly daysUntil', r.daysUntil, 7);

// Regression: single specific day is not split.
const single = { scheduleType: 'specific_days', specificDays: [6], dose: 2, unit: 'mg' };
check('single day is not split', isSplitSchedule(single), false);

if (failures) { console.error(`\n${failures} check(s) FAILED`); process.exit(1); }
console.log('\nAll split-dosing checks passed.');
