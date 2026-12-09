/**
 * The launch of a stored trial, found again from the block's raw mouse reports. The same call
 * the task made while the block was played, so a stored block can be read with a later version
 * of the rule, and a block recorded with an earlier rule can be read with the present one.
 */
import type { AimConversion } from '../core/input';
import { axisToTarget, findLaunch, LAUNCH_RULE, type EventsView, type Launch, type LaunchRule } from './movement';
import type { DiscardReason, FlickTrialRecord, TurnTrialRecord } from './types';
import { TASKS } from '../config';

type Timed = Pick<FlickTrialRecord, 'origin' | 'target' | 'armT' | 'onsetT' | 'eventStart' | 'eventEnd'>;

function relaunch(trial: Timed, endT: number | null, events: EventsView, conversion: AimConversion, rule: LaunchRule): Launch | null {
  if (endT === null) return null;
  return findLaunch(
    events,
    { from: trial.eventStart, to: trial.eventEnd, armT: trial.armT, onsetT: trial.onsetT, endT, ...axisToTarget(trial.origin, trial.target, conversion) },
    rule,
  );
}

/** A flick trial ends with its shot. null when there was no shot or no movement towards the target. */
export function relaunchFlick(trial: FlickTrialRecord, events: EventsView, conversion: AimConversion, rule: LaunchRule = LAUNCH_RULE): Launch | null {
  return relaunch(trial, trial.shot?.t ?? null, events, conversion, rule);
}

/** A wide turn ends with the shot that hit. */
export function relaunchTurn(trial: TurnTrialRecord, events: EventsView, conversion: AimConversion, rule: LaunchRule = LAUNCH_RULE): Launch | null {
  return relaunch(trial, trial.hitT, events, conversion, rule);
}

/** What the tasks decide from a launch: the reason to discard the trial, or null when it counts. `ended` is false for a timeout. */
export function discardFor(launch: Launch | null, onsetT: number, ended: boolean): DiscardReason | null {
  if (!ended) return 'timeout';
  if (launch === null) return 'no-movement';
  return launch.t - onsetT < TASKS.MIN_REACTION_MS ? 'early-start' : null;
}
