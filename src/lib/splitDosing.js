/**
 * Split dosing — pure helpers, no React.
 *
 * A "split" schedule is a specific_days protocol with more than one dose day
 * per week (e.g. Retatrutide 1mg Sat + 1mg Wed = 2mg/week total). The dose
 * stored on the protocol is always the PER-INJECTION dose; escalation steps
 * are WEEKLY TOTALS (Retatrutide ladder 2 → 4 → 6 → 9 → 12 mg/week, one
 * step every 4 weeks). All date math uses local calendar days, matching
 * App.jsx's parseLocalDate / formatDateLocal helpers.
 */

export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DAY_NAMES_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function parseLocalDay(value) {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const s = typeof value === 'string' ? value.trim() : String(value ?? '').trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatLocalDay(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function startOfDay(date) {
  const d = parseLocalDay(date);
  if (!d) return null;
  d.setHours(0, 0, 0, 0);
  return d;
}

const sortedDays = (specificDays) => [...(specificDays || [])]
  .map((d) => Number(d))
  .filter((d) => Number.isFinite(d) && d >= 0 && d <= 6)
  .sort((a, b) => a - b);

/** True when the protocol doses on 2+ weekdays per week. */
export function isSplitSchedule(schedule) {
  return schedule?.scheduleType === 'specific_days'
    && Array.isArray(schedule.specificDays)
    && sortedDays(schedule.specificDays).length > 1;
}

export function getSplitDosesPerWeek(schedule) {
  return isSplitSchedule(schedule) ? sortedDays(schedule.specificDays).length : 0;
}

/**
 * Weekly total for a split protocol, in the protocol's own unit.
 * Returns null for non-split schedules or a missing/invalid dose.
 * { perDose, perWeek, unit, dosesPerWeek, days: [3, 6] }
 */
export function getSplitWeeklyTotal(schedule) {
  const dosesPerWeek = getSplitDosesPerWeek(schedule);
  const perDose = Number(schedule?.dose);
  if (!dosesPerWeek || !Number.isFinite(perDose) || perDose <= 0) return null;
  const unit = schedule?.unit || 'mg';
  return {
    perDose,
    perWeek: Math.round(perDose * dosesPerWeek * 100) / 100,
    unit,
    dosesPerWeek,
    days: sortedDays(schedule.specificDays),
  };
}

const fmtNum = (n) => {
  const v = Math.round(Number(n) * 100) / 100;
  return String(v).replace(/\.00$/, '');
};

/** "1mg Sat, Wed · 2mg/week" — null when not a split schedule. */
export function formatSplitLabel(schedule) {
  const total = getSplitWeeklyTotal(schedule);
  if (!total) return null;
  const days = total.days.map((d) => DAY_NAMES_SHORT[d]).join(', ');
  return `${fmtNum(total.perDose)}${total.unit} ${days} · ${fmtNum(total.perWeek)}${total.unit}/week`;
}

/** Next calendar date (local midnight) whose weekday is in specificDays. */
export function getNextScheduledDayAfter(specificDays, fromDate, { inclusive = false } = {}) {
  const days = sortedDays(specificDays);
  const from = startOfDay(fromDate);
  if (!days.length || !from) return null;
  for (let offset = inclusive ? 0 : 1; offset <= 7; offset += 1) {
    const candidate = new Date(from);
    candidate.setDate(candidate.getDate() + offset);
    if (days.includes(candidate.getDay())) return candidate;
  }
  return null;
}

/** Most recent calendar date before fromDate whose weekday is in specificDays. */
export function getPrevScheduledDayBefore(specificDays, fromDate) {
  const days = sortedDays(specificDays);
  const from = startOfDay(fromDate);
  if (!days.length || !from) return null;
  for (let offset = 1; offset <= 7; offset += 1) {
    const candidate = new Date(from);
    candidate.setDate(candidate.getDate() - offset);
    if (days.includes(candidate.getDay())) return candidate;
  }
  return null;
}

/**
 * Next dose for a schedule, mirroring getNextInjections() semantics:
 * - specific_days: next scheduled weekday on/after today; if today's dose
 *   was already logged, the next scheduled day after today.
 * - recurring: last injection + frequencyDays, or today when never dosed.
 * Returns { nextDate, daysUntil, intervalDays, isSplit, dosesPerWeek }.
 * intervalDays = days between the previous scheduled dose day and nextDate
 * (Sat→Wed = 4, Wed→Sat = 3), or frequencyDays for recurring schedules.
 */
export function getNextDoseForSchedule(schedule, { today = new Date(), lastInjectionDate = null } = {}) {
  const todayDay = startOfDay(today);
  if (!todayDay) return { nextDate: null, daysUntil: 0, intervalDays: null, isSplit: false, dosesPerWeek: 0 };
  const isSplit = isSplitSchedule(schedule);
  const dosesPerWeek = getSplitDosesPerWeek(schedule);

  if (schedule?.scheduleType === 'specific_days' && Array.isArray(schedule.specificDays) && schedule.specificDays.length > 0) {
    const days = sortedDays(schedule.specificDays);
    let start = new Date(todayDay);
    if (lastInjectionDate) {
      const lastDay = parseLocalDay(lastInjectionDate);
      if (lastDay && formatLocalDay(lastDay) === formatLocalDay(todayDay) && days.includes(lastDay.getDay())) {
        start.setDate(start.getDate() + 1);
      }
    }
    const nextDate = getNextScheduledDayAfter(days, start, { inclusive: true });
    if (!nextDate) return { nextDate: null, daysUntil: 0, intervalDays: null, isSplit, dosesPerWeek };
    const daysUntil = Math.round((nextDate - todayDay) / MS_PER_DAY);
    const prev = getPrevScheduledDayBefore(days, nextDate);
    const intervalDays = prev ? Math.round((nextDate - prev) / MS_PER_DAY) : null;
    return { nextDate, daysUntil, intervalDays, isSplit, dosesPerWeek };
  }

  const frequencyDays = Math.max(1, Number(schedule?.frequencyDays) || 7);
  let nextDate;
  if (lastInjectionDate) {
    const lastDay = parseLocalDay(lastInjectionDate);
    nextDate = lastDay ? new Date(lastDay) : new Date(todayDay);
    nextDate.setDate(nextDate.getDate() + frequencyDays);
  } else {
    nextDate = new Date(todayDay);
  }
  nextDate.setHours(0, 0, 0, 0);
  return {
    nextDate,
    daysUntil: Math.round((nextDate - todayDay) / MS_PER_DAY),
    intervalDays: frequencyDays,
    isSplit: false,
    dosesPerWeek: 0,
  };
}

/**
 * Interval from a logged dose to the next scheduled dose.
 * { nextDate, intervalDays, intervalHours } — e.g. Sat Nov 28 → Wed Dec 2
 * is 4 days / 96h; Wed Dec 2 → Sat Dec 5 is 3 days / 72h.
 */
export function getIntervalToNextDose(schedule, lastDoseDate) {
  const lastDay = parseLocalDay(lastDoseDate);
  if (!lastDay) return null;
  if (isSplitSchedule(schedule)) {
    const nextDate = getNextScheduledDayAfter(schedule.specificDays, lastDay);
    if (!nextDate) return null;
    const intervalDays = Math.round((nextDate - lastDay) / MS_PER_DAY);
    return { nextDate, intervalDays, intervalHours: intervalDays * 24 };
  }
  const frequencyDays = Math.max(1, Number(schedule?.frequencyDays) || 7);
  const nextDate = new Date(lastDay);
  nextDate.setDate(nextDate.getDate() + frequencyDays);
  return { nextDate, intervalDays: frequencyDays, intervalHours: frequencyDays * 24 };
}

/**
 * Phase thresholds for the Levels chart when the gap to the next dose is
 * shorter than a 7-day week. Trough lands in the last 15% of the actual
 * interval (right before the next split dose), instead of at day 6–7.
 * Returns { peakEndHours, fallingEndHours, troughStartHours }.
 */
export function getSplitPhaseThresholds({ intervalHours, peakHours, halfLife }) {
  const interval = Math.max(1, Number(intervalHours) || 0);
  const peak = Math.max(1, Number(peakHours) || 24);
  const round1 = (n) => Math.round(n * 10) / 10;
  const peakEndHours = round1(Math.min(peak * 2, interval * 0.55));
  const troughStartHours = round1(interval * 0.85);
  return { peakEndHours, fallingEndHours: troughStartHours, troughStartHours, halfLife: Number(halfLife) || 168 };
}

/**
 * Compress a phase timeline (hours ranges, last phase open-ended at 999)
 * so its span ends at the actual inter-dose interval instead of 168h.
 * The trough phase then starts shortly before the next split dose.
 */
export function getSplitScaledTimeline(timeline, intervalHours) {
  if (!timeline || !Array.isArray(timeline.phases) || timeline.phases.length === 0) return timeline;
  if (!Number.isFinite(Number(intervalHours)) || Number(intervalHours) <= 0) return timeline;
  const finiteMax = timeline.phases.reduce((max, phase) => {
    const end = Array.isArray(phase.hours) ? phase.hours[1] : 0;
    return end != null && end !== 999 && Number.isFinite(end) ? Math.max(max, end) : max;
  }, 0);
  if (!finiteMax) return timeline;
  const factor = Number(intervalHours) / finiteMax;
  return {
    ...timeline,
    phases: timeline.phases.map((phase) => {
      if (!Array.isArray(phase.hours)) return phase;
      const [start, end] = phase.hours;
      return {
        ...phase,
        hours: [Math.round(start * factor * 10) / 10, end === 999 ? 999 : Math.round(end * factor * 10) / 10],
      };
    }),
  };
}

/**
 * A titration step is a WEEKLY TOTAL. For a split protocol, split it across
 * the week's dose days: { weeklyTotal, perDose, unit, dosesPerWeek }.
 */
export function getTitrationSplitView(stepDose, stepUnit, dosesPerWeek) {
  const weeklyTotal = Number(stepDose);
  const n = Math.max(1, Number(dosesPerWeek) || 1);
  if (!Number.isFinite(weeklyTotal) || weeklyTotal <= 0) return null;
  return {
    weeklyTotal,
    perDose: Math.round((weeklyTotal / n) * 100) / 100,
    unit: stepUnit || 'mg',
    dosesPerWeek: n,
  };
}
