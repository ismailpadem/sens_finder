/** "Raporu kopyala": every diagnostic result as one JSON document (spec section 9). Keys are English. */
import type { EnvironmentInfo } from '../app/environment';
import { CALIBRATION, FRAMES, TIMESTAMP_CHECK } from '../config';
import type { Profile } from '../storage/profiles';
import { evaluateChecks, requiredStatus } from './checks';

/** 2: checks carry `required`, the state 'inconclusive' exists, and `basis` and `required` were added. */
export const REPORT_FORMAT = 2;

export function buildReport(profile: Profile, env: EnvironmentInfo, generatedAt: string): Record<string, unknown> {
  const checks = evaluateChecks(profile.calibration, env);
  const status = requiredStatus(checks);
  return {
    tool: 'cs2-sens-bulucu',
    reportFormat: REPORT_FORMAT,
    generatedAt,
    environment: env,
    profile: {
      id: profile.id,
      createdAt: profile.createdAt,
      updatedAt: profile.updatedAt,
      settings: profile.settings,
    },
    thresholds: {
      timestampCheck: TIMESTAMP_CHECK,
      frames: FRAMES,
      dpiTolerance: CALIBRATION.DPI_TOLERANCE,
      maxRepeatSpread: CALIBRATION.MAX_REPEAT_SPREAD,
      tiltWarnDeg: CALIBRATION.TILT_WARN_DEG,
      turnTolerance: CALIBRATION.TURN_TOLERANCE,
      accelMaxDiff: CALIBRATION.ACCEL_MAX_DIFF,
      accelMaxGroupSpread: CALIBRATION.ACCEL_MAX_GROUP_SPREAD,
    },
    /** What the claims of the app rest on (spec sections 9 and 16). */
    basis: {
      cs2Match:
        'Counts arrive raw and unscaled (required checks) and the counts-to-degrees formula is unit-tested against the spec table. A physical comparison with CS2 is optional and informal.',
      cmPer360: 'Computed from the declared DPI, not from a measured one.',
    },
    required: { ready: status.ready, passed: status.passed, total: status.total, blocking: status.blocking.map((c) => c.id) },
    checks: checks.map(({ id, required, state, detail }) => ({ id, required, state, detail })),
    calibration: profile.calibration,
  };
}
