import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { emptyCalibration } from '../calibration/types';
import { summarizeDpi } from '../core/calibration';
import { openDb } from './db';
import {
  applySettings,
  carriedSensitivity,
  defaultSettings,
  hasMeasurements,
  identityChanged,
  ProfileStore,
  startingSensitivity,
  validateSettings,
  type Profile,
  type ProfileSettings,
} from './profiles';

const settings = (over: Partial<ProfileSettings> = {}): ProfileSettings => ({
  ...defaultSettings(),
  mouseName: 'Mouse A',
  mousepadName: 'Pad A',
  declaredDpi: 1600,
  currentSensitivity: 1.1,
  ...over,
});

let counter = 0;
const newId = (): string => `id-${++counter}`;
const NOW = '2026-12-09T10:00:00.000Z';
const LATER = '2026-12-09T11:00:00.000Z';

function measured(profile: Profile): Profile {
  const strokes = [18150, -18160, 18140, -18155, 18150].map((dx) => ({ dx, dy: 0, durationMs: 900 }));
  return {
    ...profile,
    calibration: {
      ...profile.calibration,
      stopDistanceCm: 30,
      dpi: { measuredAt: NOW, summary: summarizeDpi(strokes, 30, profile.settings.declaredDpi), ignoredStrokes: 0, jumps: 0 },
      turn: {
        measuredAt: NOW,
        sens360: 0.9014,
        mYaw: profile.settings.mYaw,
        meanAbsDx: 18151,
        yawsDeg: [360.1],
        summary: {
          sens360: 0.9014,
          residualsDeg: [0.1],
          meanResidualDeg: 0.1,
          maxAbsResidualDeg: 0.1,
          maxAbsFraction: 0.1 / 360,
          toleranceDeg: 10.8,
          pass: true,
        },
        cs2: null,
      },
    },
  };
}

describe('validateSettings', () => {
  it('accepts sensible settings, with or without a current sensitivity', () => {
    expect(validateSettings(settings())).toEqual([]);
    expect(validateSettings(settings({ currentSensitivity: null }))).toEqual([]);
  });

  it('asks for the mouse and mousepad names, which tell profiles apart', () => {
    const fields = validateSettings(settings({ mouseName: ' ', mousepadName: '' })).map((p) => p.field);
    expect(fields).toEqual(['mouseName', 'mousepadName']);
  });

  it('rejects values outside their ranges', () => {
    const problems = validateSettings(
      settings({ declaredDpi: 0, currentSensitivity: 99, mYaw: Number.NaN, zoomSensitivityRatio: -1, mousepadWidthCm: 3 }),
    );
    expect(problems.map((p) => p.field)).toEqual([
      'declaredDpi',
      'currentSensitivity',
      'mYaw',
      'zoomSensitivityRatio',
      'mousepadWidthCm',
    ]);
    expect(problems.every((p) => p.kind === 'range' && p.range !== undefined)).toBe(true);
  });

  it('rejects a broken crosshair', () => {
    const bad = settings();
    bad.crosshair = { ...bad.crosshair, color: 'green' };
    expect(validateSettings(bad).map((p) => p.field)).toEqual(['crosshair']);
  });
});

describe('startingSensitivity', () => {
  it('is the current sensitivity, or the equivalent of eDPI 800', () => {
    expect(startingSensitivity(settings())).toBe(1.1);
    expect(startingSensitivity(settings({ currentSensitivity: null }))).toBe(0.5);
    expect(startingSensitivity(settings({ currentSensitivity: null, declaredDpi: 400 }))).toBe(2);
  });
});

describe('profile identity', () => {
  it('changes with mouse, mousepad, DPI or aspect mode', () => {
    const base = settings();
    expect(identityChanged(base, settings({ mouseName: 'Mouse B' }))).toBe(true);
    expect(identityChanged(base, settings({ mousepadName: 'Pad B' }))).toBe(true);
    expect(identityChanged(base, settings({ declaredDpi: 800 }))).toBe(true);
    expect(identityChanged(base, settings({ aspectMode: '16:9' }))).toBe(true);
  });

  it('does not change with spelling of the names or with the other settings', () => {
    const base = settings();
    expect(identityChanged(base, settings({ mouseName: ' mouse a ' }))).toBe(false);
    expect(identityChanged(base, settings({ currentSensitivity: 2, mYaw: 0.0165, zoomSensitivityRatio: 0.82, mousepadWidthCm: 45 }))).toBe(false);
    expect(identityChanged(base, settings({ internalResolution: [1024, 768] }))).toBe(false);
  });
});

describe('applySettings', () => {
  it('opens the first profile', () => {
    const { profile, created } = applySettings(null, settings(), NOW, newId);
    expect(created).toBe(true);
    expect(profile.createdAt).toBe(NOW);
    expect(profile.calibration).toEqual(emptyCalibration());
    expect(hasMeasurements(profile)).toBe(false);
  });

  it('updates a profile in place when only other settings change, keeping its measurements', () => {
    const first = measured(applySettings(null, settings(), NOW, newId).profile);
    const { profile, created } = applySettings(first, settings({ currentSensitivity: 1.4, mousepadWidthCm: 45 }), LATER, newId);
    expect(created).toBe(false);
    expect(profile.id).toBe(first.id);
    expect(profile.createdAt).toBe(NOW);
    expect(profile.updatedAt).toBe(LATER);
    expect(profile.calibration.dpi).toEqual(first.calibration.dpi);
    expect(profile.calibration.turn).toEqual(first.calibration.turn);
  });

  it('opens a new profile when the hardware changes and the old one holds measurements', () => {
    const first = measured(applySettings(null, settings(), NOW, newId).profile);
    const { profile, created } = applySettings(first, settings({ mousepadName: 'Pad B' }), LATER, newId);
    expect(created).toBe(true);
    expect(profile.id).not.toBe(first.id);
    expect(hasMeasurements(profile)).toBe(false);
    // The old profile is untouched.
    expect(hasMeasurements(first)).toBe(true);
  });

  it('edits an unmeasured profile in place even when the hardware changes', () => {
    const first = applySettings(null, settings(), NOW, newId).profile;
    const { profile, created } = applySettings(first, settings({ declaredDpi: 800 }), LATER, newId);
    expect(created).toBe(false);
    expect(profile.id).toBe(first.id);
    expect(profile.settings.declaredDpi).toBe(800);
  });

  it('drops the 360° result when m_yaw changes, because its sensitivity was computed for the old one', () => {
    const first = measured(applySettings(null, settings(), NOW, newId).profile);
    const { profile } = applySettings(first, settings({ mYaw: 0.0165 }), LATER, newId);
    expect(profile.calibration.turn).toBeNull();
    expect(profile.calibration.dpi).not.toBeNull();
  });
});

describe('carriedSensitivity', () => {
  it('keeps the hand speed at another DPI: old sens × old DPI ÷ new DPI', () => {
    const old = settings({ declaredDpi: 1600, currentSensitivity: 0.45 });
    expect(carriedSensitivity(old, 800)).toBe(0.9);
    expect(carriedSensitivity(old, 400)).toBe(1.8);
    expect(carriedSensitivity(old, 3200)).toBe(0.225);
    // A new mouse at the same DPI keeps the same sensitivity.
    expect(carriedSensitivity(old, 1600)).toBe(0.45);
  });

  it('rounds to four decimals', () => {
    expect(carriedSensitivity(settings({ declaredDpi: 1600, currentSensitivity: 1.1 }), 1150)).toBe(1.5304);
  });

  it('has nothing to offer without an old sensitivity or a usable DPI', () => {
    expect(carriedSensitivity(settings({ currentSensitivity: null }), 800)).toBeNull();
    expect(carriedSensitivity(settings(), Number.NaN)).toBeNull();
    expect(carriedSensitivity(settings(), 16)).toBeNull();
  });

  it('opening a new profile for a new DPI leaves the old profile and its measurements alone', () => {
    const first = measured(applySettings(null, settings({ declaredDpi: 1600, currentSensitivity: 0.45 }), NOW, newId).profile);
    const carried = carriedSensitivity(first.settings, 800)!;
    const { profile, created } = applySettings(first, settings({ declaredDpi: 800, currentSensitivity: carried }), LATER, newId);
    expect(created).toBe(true);
    expect(profile.settings.currentSensitivity).toBe(0.9);
    expect(first.settings.currentSensitivity).toBe(0.45);
    expect(first.calibration.dpi).not.toBeNull();
  });
});

describe('ProfileStore', () => {
  it('keeps profiles and the active profile across reopening the database', async () => {
    const factory = new IDBFactory();
    const db = await openDb(factory);
    const store = new ProfileStore(db);
    expect(await store.list()).toEqual([]);
    expect(await store.getActiveId()).toBeNull();

    const a = measured(applySettings(null, settings(), NOW, newId).profile);
    const b = applySettings(null, settings({ mouseName: 'Mouse B' }), LATER, newId).profile;
    await store.save(a);
    await store.save(b);
    await store.setActiveId(a.id);
    db.close();

    const reopened = new ProfileStore(await openDb(factory));
    const list = await reopened.list();
    expect(list.map((p) => p.id)).toEqual([b.id, a.id]); // newest first
    expect(list[1]).toEqual(a);
    expect(await reopened.getActiveId()).toBe(a.id);
  });

  it('overwrites on save, removes, and clears the active profile', async () => {
    const store = new ProfileStore(await openDb(new IDBFactory()));
    const a = applySettings(null, settings(), NOW, newId).profile;
    await store.save(a);
    await store.save({ ...a, updatedAt: LATER, settings: settings({ currentSensitivity: 2 }) });
    const list = await store.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.settings.currentSensitivity).toBe(2);
    await store.setActiveId(a.id);
    await store.setActiveId(null);
    expect(await store.getActiveId()).toBeNull();
    await store.remove(a.id);
    expect(await store.list()).toEqual([]);
  });
});
