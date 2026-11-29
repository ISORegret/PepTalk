/**
 * Apple Health (HealthKit) live sync — native iPhone app only.
 *
 * PepTalk reads health data through the @capgo/capacitor-health plugin
 * (the maintained successor to @capacitor-community/health, which no longer
 * exists on npm). READ-ONLY: PepTalk never writes anything to HealthKit.
 *
 * Why this is safe on web: every native call goes through a dynamic
 * `import()` that only runs on a native platform. On the web build and in
 * the single-file preview, `isNativePlatform()` is false, so the plugin is
 * never loaded and every function returns "not available" instead of
 * throwing. No HealthKit code executes in a browser.
 *
 * What actually lands in PepTalk:
 *   - Weight -> `health-weight-entries` (lbs, one entry per calendar day,
 *     deduped against existing days using the same daily rule as the
 *     Apple Health file importer: morning / latest / lowest / average).
 *   - Height -> user profile `height` (inches), only when HealthKit has a
 *     different value.
 *   - Sleep -> `health-sleep-entries` (one entry per night: bed time,
 *     wake time, hours asleep, deduped by date).
 *   - Body fat % -> `health-measurements` (type 'Body Fat %', one entry
 *     per calendar day, latest reading wins, deduped against existing
 *     days). HealthKit stores body fat as a fraction (0–1); it is
 *     converted to percent here.
 * Heart rate, resting heart rate, steps, active energy and workouts are
 * read and reported in the sync summary, but PepTalk has no data model
 * for them yet, so they are not stored as entries.
 *
 * Waist circumference is NOT available: HealthKit has a waist type, but
 * this plugin does not expose it, so waist stays a manual entry.
 */

import { Capacitor } from '@capacitor/core';

/** Read-only types requested from Apple Health. No write scopes. */
export const HEALTHKIT_READ_TYPES = [
  'weight',
  'height',
  'heartRate',
  'restingHeartRate',
  'sleep',
  'steps',
  'calories',
  'workouts',
  'bodyFat',
];

/** Device-local sync status. Not part of cloud backup (permissions are per-device). */
export const HEALTHKIT_SYNC_STORAGE_KEY = 'health-healthkit-sync';

export const KG_TO_LB = 2.2046226218;
export const CM_TO_IN = 0.3937007874;

const SYNC_SOURCE = 'Apple Health sync';

/* ------------------------------------------------------------------ */
/* Plugin loading (dynamic — never loaded on web)                      */
/* ------------------------------------------------------------------ */

let cachedHealth = null; // null = not attempted yet, false = failed to load

async function loadHealthPlugin() {
  if (cachedHealth !== null) return cachedHealth || null;
  try {
    const mod = await import('@capgo/capacitor-health');
    // Wrapped in an object: a Capacitor plugin proxy treats `.then` as a native
    // method, so returning it straight from an async function makes `await` hang.
    cachedHealth = mod.Health ? { plugin: mod.Health } : false;
  } catch (error) {
    console.warn('HealthKit plugin could not be loaded:', error);
    cachedHealth = false;
  }
  return cachedHealth || null;
}

export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Availability + authorization                                        */
/* ------------------------------------------------------------------ */

/**
 * Returns { available, platform, reason }.
 * On web this is always { available: false, platform: 'web' } — the
 * plugin is never even imported.
 */
export async function getHealthKitAvailability() {
  if (!isNativeApp()) {
    return {
      available: false,
      platform: 'web',
      reason: 'Live sync needs the PepTalk iPhone app — a web page cannot reach Apple Health.',
    };
  }
  const Health = (await loadHealthPlugin())?.plugin;
  if (!Health) {
    return {
      available: false,
      platform: Capacitor.getPlatform(),
      reason: 'The Health plugin could not be loaded on this device.',
    };
  }
  try {
    const result = await Health.isAvailable();
    return {
      available: !!result.available,
      platform: result.platform || Capacitor.getPlatform(),
      reason: result.reason || null,
    };
  } catch (error) {
    return {
      available: false,
      platform: Capacitor.getPlatform(),
      reason: error?.message || String(error),
    };
  }
}

/** Shows the iOS Health permission sheet. Read-only, no write scopes. */
export async function requestHealthKitAccess() {
  const Health = (await loadHealthPlugin())?.plugin;
  if (!Health) throw new Error('Apple Health is not available on this device.');
  const status = await Health.requestAuthorization({
    read: [...HEALTHKIT_READ_TYPES],
    write: [],
  });
  const authorized = Array.isArray(status.readAuthorized) ? status.readAuthorized : [];
  const denied = Array.isArray(status.readDenied) ? status.readDenied : [];
  return { authorized, denied, granted: authorized.length > 0, raw: status };
}

/** Checks current permission state without prompting the user. */
export async function checkHealthKitAccess() {
  const Health = (await loadHealthPlugin())?.plugin;
  if (!Health) throw new Error('Apple Health is not available on this device.');
  const status = await Health.checkAuthorization({
    read: [...HEALTHKIT_READ_TYPES],
    write: [],
  });
  const authorized = Array.isArray(status.readAuthorized) ? status.readAuthorized : [];
  const denied = Array.isArray(status.readDenied) ? status.readDenied : [];
  return { authorized, denied, granted: authorized.length > 0, raw: status };
}

/* ------------------------------------------------------------------ */
/* Sync-status record (localStorage, device-local)                     */
/* ------------------------------------------------------------------ */

export function loadHealthKitSyncRecord() {
  try {
    return JSON.parse(localStorage.getItem(HEALTHKIT_SYNC_STORAGE_KEY)) || null;
  } catch {
    return null;
  }
}

export function saveHealthKitSyncRecord(record) {
  try {
    localStorage.setItem(HEALTHKIT_SYNC_STORAGE_KEY, JSON.stringify(record));
    return true;
  } catch (error) {
    console.warn('Could not save HealthKit sync record:', error);
    return false;
  }
}

export function clearHealthKitSyncRecord() {
  try {
    localStorage.removeItem(HEALTHKIT_SYNC_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** ISO timestamp -> local calendar day "YYYY-MM-DD" (PepTalk's day key). */
function toLocalDay(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toClock(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

/**
 * Reduce several same-day weight readings to one value, using the same
 * daily rule as the Apple Health file importer.
 * strategy: 'morning' (first reading before noon, else first) | 'latest' | 'lowest' | 'average'
 */
function pickDailyWeight(readings, strategy) {
  if (readings.length === 0) return null;
  const sorted = [...readings].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (strategy === 'latest') return sorted[sorted.length - 1];
  if (strategy === 'lowest') return sorted.reduce((low, r) => (r.weight < low.weight ? r : low), sorted[0]);
  if (strategy === 'average') {
    const avg = sorted.reduce((sum, r) => sum + r.weight, 0) / sorted.length;
    return { ...sorted[0], weight: round1(avg) };
  }
  const morning = sorted.find((r) => {
    const hour = Number(String(r.at).slice(11, 13));
    return Number.isFinite(hour) && hour < 12;
  });
  return morning || sorted[0];
}

async function readSamplesSafe(Health, dataType, startDate, endDate, limit = 500) {
  try {
    const result = await Health.readSamples({ dataType, startDate, endDate, limit });
    return { samples: Array.isArray(result?.samples) ? result.samples : [], error: null };
  } catch (error) {
    return { samples: [], error: error?.message || String(error) };
  }
}

/* ------------------------------------------------------------------ */
/* Sync                                                                */
/* ------------------------------------------------------------------ */

/**
 * Pulls the last 90 days from HealthKit and merges them into PepTalk's
 * existing arrays. Nothing is overwritten: weight, sleep and body fat are
 * deduped by calendar day, so re-running a sync never creates duplicates.
 *
 * @param {Object} input
 * @param {Array}  input.weightEntries   current `health-weight-entries`
 * @param {Array}  input.sleepEntries    current `health-sleep-entries`
 * @param {Array}  input.measurementEntries current `health-measurements`
 * @param {Object} input.userProfile     current profile ({ height in inches, ... })
 * @param {string} input.dailyStrategy   'morning' | 'latest' | 'lowest' | 'average'
 * @returns {Promise<{ weightEntries, sleepEntries, measurementEntries, profilePatch, summary }>}
 */
export async function syncHealthKitData({
  weightEntries = [],
  sleepEntries = [],
  measurementEntries = [],
  userProfile = {},
  dailyStrategy = 'morning',
}) {
  const Health = (await loadHealthPlugin())?.plugin;
  if (!Health) throw new Error('Apple Health is not available on this device.');

  const now = new Date();
  const endISO = now.toISOString();
  const start90ISO = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString();
  const start30ISO = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const start24ISO = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  const [weightRes, heightRes, sleepRes, rhrRes, hrRes, stepsRes, calRes, bodyFatRes, workoutsRes] =
    await Promise.all([
      readSamplesSafe(Health, 'weight', start90ISO, endISO, 1000),
      readSamplesSafe(Health, 'height', start90ISO, endISO, 50),
      readSamplesSafe(Health, 'sleep', start90ISO, endISO, 1000),
      readSamplesSafe(Health, 'restingHeartRate', start30ISO, endISO, 100),
      readSamplesSafe(Health, 'heartRate', start24ISO, endISO, 100),
      readSamplesSafe(Health, 'steps', start24ISO, endISO, 500),
      readSamplesSafe(Health, 'calories', start24ISO, endISO, 500),
      readSamplesSafe(Health, 'bodyFat', start90ISO, endISO, 500),
      (async () => {
        try {
          const result = await Health.queryWorkouts({ startDate: start30ISO, endDate: endISO, limit: 100 });
          return { workouts: Array.isArray(result?.workouts) ? result.workouts : [], error: null };
        } catch (error) {
          return { workouts: [], error: error?.message || String(error) };
        }
      })(),
    ]);

  const errors = {};
  if (weightRes.error) errors.weight = weightRes.error;
  if (heightRes.error) errors.height = heightRes.error;
  if (sleepRes.error) errors.sleep = sleepRes.error;
  if (rhrRes.error) errors.restingHeartRate = rhrRes.error;
  if (hrRes.error) errors.heartRate = hrRes.error;
  if (stepsRes.error) errors.steps = stepsRes.error;
  if (calRes.error) errors.calories = calRes.error;
  if (bodyFatRes.error) errors.bodyFat = bodyFatRes.error;
  if (workoutsRes.error) errors.workouts = workoutsRes.error;

  /* ---- Weight: one entry per day, deduped against existing days ---- */
  const existingWeightDays = new Set(
    weightEntries.map((e) => toLocalDay(e.date)).filter(Boolean),
  );
  const weightByDay = new Map();
  weightRes.samples.forEach((s) => {
    const day = toLocalDay(s.startDate);
    const kg = Number(s.value);
    if (!day || !Number.isFinite(kg) || kg <= 0) return;
    const lb = round1(kg * KG_TO_LB);
    if (!lb || lb <= 0) return;
    if (!weightByDay.has(day)) weightByDay.set(day, []);
    weightByDay.get(day).push({ day, at: s.startDate, weight: lb });
  });
  const newWeights = [];
  let baseId = Date.now();
  [...weightByDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([day, readings]) => {
      if (existingWeightDays.has(day)) return;
      const picked = pickDailyWeight(readings, dailyStrategy);
      if (!picked) return;
      newWeights.push({
        id: baseId + newWeights.length,
        weight: picked.weight,
        date: day,
        source: SYNC_SOURCE,
      });
    });
  const mergedWeights = [...weightEntries, ...newWeights].sort((a, b) =>
    String(a.date).localeCompare(String(b.date)),
  );

  /* ---- Height: latest sample only, only if it differs ---- */
  let profilePatch = null;
  const heightSamples = heightRes.samples
    .map((s) => ({ cm: Number(s.value), at: s.startDate }))
    .filter((s) => Number.isFinite(s.cm) && s.cm > 0)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  if (heightSamples.length > 0) {
    const latestInches = Math.round(heightSamples[heightSamples.length - 1].cm * CM_TO_IN);
    const currentHeight = Number(userProfile.height);
    if (latestInches > 0 && (!Number.isFinite(currentHeight) || Math.abs(latestInches - currentHeight) >= 1)) {
      profilePatch = { height: latestInches };
    }
  }

  /* ---- Sleep: one entry per night, deduped by bed date ---- */
  const existingSleepDays = new Set(sleepEntries.map((e) => String(e.date)).filter(Boolean));
  const asleepStates = new Set(['asleep', 'rem', 'deep', 'light']);
  const nights = new Map();
  sleepRes.samples.forEach((s) => {
    if (s.sleepState && !asleepStates.has(s.sleepState)) return;
    const day = toLocalDay(s.startDate);
    const minutes = Number(s.value);
    if (!day || !Number.isFinite(minutes) || minutes <= 0) return;
    if (!nights.has(day)) nights.set(day, { minutes: 0, bedTime: s.startDate, wakeTime: s.endDate });
    const night = nights.get(day);
    night.minutes += minutes;
    if (String(s.startDate) < String(night.bedTime)) night.bedTime = s.startDate;
    if (String(s.endDate) > String(night.wakeTime)) night.wakeTime = s.endDate;
  });
  const newSleep = [];
  [...nights.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([day, night]) => {
      if (existingSleepDays.has(day)) return;
      const hours = round1(night.minutes / 60);
      if (hours < 1) return;
      newSleep.push({
        id: baseId + 1000 + newSleep.length,
        date: day,
        bedTime: toClock(night.bedTime),
        wakeTime: toClock(night.wakeTime),
        quality: 3,
        hours,
        notes: SYNC_SOURCE,
        source: SYNC_SOURCE,
      });
    });
  const mergedSleep = [...sleepEntries, ...newSleep].sort(
    (a, b) => String(b.date).localeCompare(String(a.date)) || (b.id || 0) - (a.id || 0),
  );

  /* ---- Body fat: one entry per day (latest reading), deduped by day ----
     HealthKit stores body fat as a fraction (0–1); values over 1 are
     already percent. Stored as a 'Body Fat %' measurement so the Body
     section and Progress charts pick it up like any manual entry. */
  const existingBodyFatDays = new Set(
    measurementEntries
      .filter((e) => e.type === 'Body Fat %')
      .map((e) => toLocalDay(e.date))
      .filter(Boolean),
  );
  const bodyFatByDay = new Map();
  bodyFatRes.samples.forEach((s) => {
    const day = toLocalDay(s.startDate);
    const raw = Number(s.value);
    if (!day || !Number.isFinite(raw) || raw <= 0) return;
    const pct = round1(raw <= 1 ? raw * 100 : raw);
    if (pct <= 0 || pct >= 100) return;
    if (!bodyFatByDay.has(day) || String(s.startDate) > String(bodyFatByDay.get(day).at)) {
      bodyFatByDay.set(day, { at: s.startDate, pct });
    }
  });
  const newBodyFat = [];
  [...bodyFatByDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([day, reading]) => {
      if (existingBodyFatDays.has(day)) return;
      newBodyFat.push({
        id: baseId + 2000 + newBodyFat.length,
        type: 'Body Fat %',
        value: reading.pct,
        date: day,
      });
    });
  const mergedMeasurements = [...measurementEntries, ...newBodyFat].sort((a, b) =>
    String(a.date).localeCompare(String(b.date)),
  );

  /* ---- Summary values (read, not stored as entries) ---- */
  const latestSample = (samples) => {
    const sorted = [...samples].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
    return sorted.length > 0 ? Number(sorted[sorted.length - 1].value) : null;
  };
  const latestRhr = latestSample(rhrRes.samples);
  const latestHr = latestSample(hrRes.samples);
  const stepsToday = Math.round(
    stepsRes.samples.reduce((sum, s) => sum + (Number(s.value) || 0), 0),
  );
  const activeEnergyToday = Math.round(
    calRes.samples.reduce((sum, s) => sum + (Number(s.value) || 0), 0),
  );

  const summary = {
    syncedAt: new Date().toISOString(),
    weightsAdded: newWeights.length,
    weightsSkipped: weightByDay.size - newWeights.length,
    sleepAdded: newSleep.length,
    sleepSkipped: nights.size - newSleep.length,
    bodyFatAdded: newBodyFat.length,
    bodyFatSkipped: bodyFatByDay.size - newBodyFat.length,
    latestBodyFat: newBodyFat.length > 0 ? newBodyFat[newBodyFat.length - 1].value : null,
    heightUpdated: profilePatch ? profilePatch.height : null,
    restingHeartRate: Number.isFinite(latestRhr) ? Math.round(latestRhr) : null,
    heartRate: Number.isFinite(latestHr) ? Math.round(latestHr) : null,
    stepsToday,
    activeEnergyToday,
    workoutsLast30: workoutsRes.workouts.length,
    latestWorkoutType: workoutsRes.workouts.length > 0
      ? workoutsRes.workouts[workoutsRes.workouts.length - 1].workoutType
      : null,
    errors: Object.keys(errors).length > 0 ? errors : null,
  };

  return { weightEntries: mergedWeights, sleepEntries: mergedSleep, measurementEntries: mergedMeasurements, profilePatch, summary };
}
