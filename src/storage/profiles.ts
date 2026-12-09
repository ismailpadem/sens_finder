/**
 * Profiles (spec section 10). Results are valid only for one mouse, one mousepad, one DPI
 * and one aspect mode, so a change of any of those opens a new profile instead of editing
 * the old one. The old profile and everything measured with it stay.
 */
import { emptyCalibration, type CalibrationRecord } from '../calibration/types';
import { CS2, DISPLAY, SETUP } from '../config';
import type { AspectMode } from '../core/aspect';
import { ASPECT_MODES } from '../core/aspect';
import { sensitivityAtDpi, sensitivityFromEdpi } from '../core/math';
import { roundTo } from '../core/stats';
import type { Weights } from '../search/estimate';
import type { VerificationRun } from '../session/verification';
import { deleteValue, getAll, getValue, putValue, STORES } from './db';

export interface CrosshairSettings {
  /** Arm length, gap and thickness in pixels at a 1080-pixel-high frame. */
  length: number;
  gap: number;
  thickness: number;
  color: string;
  dot: boolean;
}

export interface ProfileSettings {
  mouseName: string;
  mousepadName: string;
  /** DPI as set in the mouse software. Physical distances (cm/360) are computed from it. */
  declaredDpi: number;
  /** The sensitivity currently used in CS2; null when not given. */
  currentSensitivity: number | null;
  mYaw: number;
  zoomSensitivityRatio: number;
  aspectMode: AspectMode;
  /** Rendering resolution of the 4:3 modes; null renders at the display's own resolution. */
  internalResolution: [number, number] | null;
  mousepadWidthCm: number;
  crosshair: CrosshairSettings;
}

export interface Profile {
  id: string;
  createdAt: string;
  updatedAt: string;
  settings: ProfileSettings;
  calibration: CalibrationRecord;
  /** Weights of the sub-scores in the composite, when they were changed on the result screen; SCORING.WEIGHTS otherwise. */
  weights?: Weights;
  /** The CS2 verification log (spec section 14): matches played in the game, typed in by hand. */
  verifications?: VerificationRun[];
}

export function defaultSettings(): ProfileSettings {
  return {
    mouseName: '',
    mousepadName: '',
    declaredDpi: 800,
    currentSensitivity: null,
    mYaw: CS2.M_YAW_DEFAULT,
    zoomSensitivityRatio: CS2.ZOOM_SENSITIVITY_RATIO_DEFAULT,
    aspectMode: '4:3-stretched',
    internalResolution: [DISPLAY.DEFAULT_INTERNAL_RESOLUTION[0], DISPLAY.DEFAULT_INTERNAL_RESOLUTION[1]],
    mousepadWidthCm: 40,
    crosshair: { ...SETUP.CROSSHAIR_DEFAULT },
  };
}

export type SettingsField =
  | 'mouseName'
  | 'mousepadName'
  | 'declaredDpi'
  | 'currentSensitivity'
  | 'mYaw'
  | 'zoomSensitivityRatio'
  | 'aspectMode'
  | 'mousepadWidthCm'
  | 'crosshair';

export interface SettingsProblem {
  field: SettingsField;
  kind: 'required' | 'range';
  /** Allowed range for 'range' problems. */
  range?: readonly [number, number];
}

function inRange(value: number, range: readonly [number, number]): boolean {
  return Number.isFinite(value) && value >= range[0] && value <= range[1];
}

/** Returns every problem that keeps these settings from being saved; empty when they are fine. */
export function validateSettings(s: ProfileSettings): SettingsProblem[] {
  const problems: SettingsProblem[] = [];
  const range = (field: SettingsField, value: number, limits: readonly [number, number]): void => {
    if (!inRange(value, limits)) problems.push({ field, kind: 'range', range: limits });
  };
  if (s.mouseName.trim() === '') problems.push({ field: 'mouseName', kind: 'required' });
  if (s.mousepadName.trim() === '') problems.push({ field: 'mousepadName', kind: 'required' });
  range('declaredDpi', s.declaredDpi, SETUP.DPI_RANGE);
  if (s.currentSensitivity !== null) range('currentSensitivity', s.currentSensitivity, SETUP.SENSITIVITY_RANGE);
  range('mYaw', s.mYaw, SETUP.M_YAW_RANGE);
  range('zoomSensitivityRatio', s.zoomSensitivityRatio, SETUP.ZOOM_RATIO_RANGE);
  range('mousepadWidthCm', s.mousepadWidthCm, SETUP.MOUSEPAD_CM_RANGE);
  if (!ASPECT_MODES.includes(s.aspectMode)) problems.push({ field: 'aspectMode', kind: 'required' });
  const c = s.crosshair;
  const crosshairOk =
    inRange(c.length, SETUP.CROSSHAIR_LENGTH_RANGE) &&
    inRange(c.gap, SETUP.CROSSHAIR_GAP_RANGE) &&
    inRange(c.thickness, SETUP.CROSSHAIR_THICKNESS_RANGE) &&
    /^#[0-9a-fA-F]{6}$/.test(c.color);
  if (!crosshairOk) problems.push({ field: 'crosshair', kind: 'range' });
  return problems;
}

const sameText = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** True when the two settings describe different hardware or a different picture (spec section 10). */
export function identityChanged(a: ProfileSettings, b: ProfileSettings): boolean {
  return (
    !sameText(a.mouseName, b.mouseName) ||
    !sameText(a.mousepadName, b.mousepadName) ||
    a.declaredDpi !== b.declaredDpi ||
    a.aspectMode !== b.aspectMode
  );
}

/** True when the profile holds measurements that would be lost or mislabelled by changing its identity. */
export function hasMeasurements(profile: Profile): boolean {
  const c = profile.calibration;
  return Boolean(c.motion || c.dpi || c.turn || c.accel || c.clickOrder || c.rawLockFailure);
}

/** The sensitivity the search starts from: the current one, or the equivalent of eDPI 800. */
export function startingSensitivity(settings: ProfileSettings): number {
  return settings.currentSensitivity ?? sensitivityFromEdpi(settings.declaredDpi, SETUP.DEFAULT_EDPI);
}

/** Decimals of a sensitivity proposed by the app. */
const PROPOSED_SENS_DECIMALS = 4;

/**
 * The sensitivity that keeps the hand speed (cm/360) of `basis` at another DPI:
 * old sens × old DPI ÷ new DPI. Offered when a new profile is opened; null when there is
 * nothing to carry over (no sensitivity in the old profile, or no usable DPI yet).
 */
export function carriedSensitivity(basis: ProfileSettings, newDpi: number): number | null {
  if (basis.currentSensitivity === null) return null;
  if (!inRange(newDpi, SETUP.DPI_RANGE)) return null;
  return roundTo(sensitivityAtDpi(basis.currentSensitivity, basis.declaredDpi, newDpi), PROPOSED_SENS_DECIMALS);
}

export function profileLabel(settings: ProfileSettings): string {
  return `${settings.mouseName.trim()} · ${settings.mousepadName.trim()} · ${settings.declaredDpi} DPI · ${settings.aspectMode}`;
}

export interface ApplyResult {
  profile: Profile;
  /** True when a new profile was opened instead of updating the current one. */
  created: boolean;
}

/**
 * Apply edited settings to the current profile.
 * A changed identity opens a new profile when the current one already holds measurements.
 */
export function applySettings(
  current: Profile | null,
  settings: ProfileSettings,
  now: string,
  newId: () => string,
): ApplyResult {
  const fresh = (): Profile => ({
    id: newId(),
    createdAt: now,
    updatedAt: now,
    settings,
    calibration: emptyCalibration(),
  });
  if (current === null) return { profile: fresh(), created: true };
  if (identityChanged(current.settings, settings)) {
    if (hasMeasurements(current)) return { profile: fresh(), created: true };
    return { profile: { ...current, updatedAt: now, settings, calibration: emptyCalibration() }, created: false };
  }
  const calibration = { ...current.calibration };
  // The 360° sensitivity was computed for one m_yaw; with another it no longer describes a full turn.
  if (calibration.turn && calibration.turn.mYaw !== settings.mYaw) calibration.turn = null;
  return { profile: { ...current, updatedAt: now, settings, calibration }, created: false };
}

const ACTIVE_PROFILE_KEY = 'activeProfileId';

export class ProfileStore {
  constructor(private readonly db: IDBDatabase) {}

  /** Newest first. */
  async list(): Promise<Profile[]> {
    const all = await getAll<Profile>(this.db, STORES.profiles);
    return all.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  }

  save(profile: Profile): Promise<void> {
    return putValue(this.db, STORES.profiles, profile);
  }

  remove(id: string): Promise<void> {
    return deleteValue(this.db, STORES.profiles, id);
  }

  async getActiveId(): Promise<string | null> {
    return (await getValue<string>(this.db, STORES.meta, ACTIVE_PROFILE_KEY)) ?? null;
  }

  setActiveId(id: string | null): Promise<void> {
    return id === null
      ? deleteValue(this.db, STORES.meta, ACTIVE_PROFILE_KEY)
      : putValue(this.db, STORES.meta, id, ACTIVE_PROFILE_KEY);
  }
}
