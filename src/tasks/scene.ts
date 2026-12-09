/** What a task asks the stage to draw. Types only, so the task logic stays free of the renderer. */

/** A direction seen from the camera. Yaw grows to the right and is not wrapped; pitch is positive looking up. */
export interface Direction {
  yawDeg: number;
  pitchDeg: number;
}

export type TargetKind =
  /** A target to shoot or to follow. */
  | 'target'
  /** The start point of a trial, before and after its click was accepted. */
  | 'start'
  | 'start-armed'
  /** A target for a moment after the shot. */
  | 'hit'
  | 'miss';

export interface TargetModel extends Direction {
  /** Angular diameter as seen from the camera. */
  diameterDeg: number;
  kind: TargetKind;
}

export interface SceneModel {
  targets: readonly TargetModel[];
  /** Direction arrow of the wide-turn task: −1 left, 1 right, 0 none. */
  arrow: -1 | 0 | 1;
}

export const EMPTY_SCENE: SceneModel = { targets: [], arrow: 0 };
