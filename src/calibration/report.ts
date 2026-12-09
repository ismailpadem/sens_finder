/** "Raporu kopyala": every diagnostic result as one JSON document (spec section 9.7). Keys are English. */
import type { EnvironmentInfo } from '../app/environment';
import { CALIBRATION, FRAMES, TIMESTAMP_CHECK } from '../config';
import type { Profile } from '../storage/profiles';
import { evaluateChecks } from './checks';

export const REPORT_FORMAT = 1;

export function buildReport(profile: Profile, env: EnvironmentInfo, generatedAt: string): Record<string, unknown> {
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
    },
    checks: evaluateChecks(profile.calibration, env).map(({ id, state, detail }) => ({ id, state, detail })),
    calibration: profile.calibration,
  };
}
