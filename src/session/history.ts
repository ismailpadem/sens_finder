/**
 * The history screen (spec section 14): every session of the profile, and how the combined
 * estimate moved from session to session. Nothing here is stored: the estimate after each
 * session is computed again from the blocks of the sessions up to it.
 */
import { isScorable } from '../scoring/units';
import { estimate, type Estimate, type EstimateOptions } from '../search/estimate';
import type { BlockRecord } from '../storage/blocks';
import type { SessionRecord } from '../storage/sessions';
import { blocksOf, sessionInputs } from './analysis';

export interface HistoryRow {
  session: SessionRecord;
  /** Number among the profile's sessions, oldest first, from 1. */
  number: number;
  /** False for a session left out of the calculation. */
  included: boolean;
  /** Blocks that were stored, and those among them that may be scored. */
  played: number;
  scorable: number;
  /** Lowest and highest sensitivity among the stored blocks. */
  tested: [number, number] | null;
  /**
   * The combined estimate as it stood after this session: computed from the included sessions
   * up to and including it, compared with this session's S0. null for a session left out.
   */
  after: Estimate | null;
  /** Did this session enter the fit of that estimate? A session with fewer than three scored blocks does not. */
  fitted: boolean;
  /** T of that estimate against T of the estimate before it: 0.05 is 5% higher. null when either has none. */
  change: number | null;
}

/**
 * One row per session, oldest first.
 * @param options weights of the composite and, for tests, fewer bootstrap repeats
 */
export function historyRows(sessions: readonly SessionRecord[], blocks: readonly BlockRecord[], options: Pick<EstimateOptions, 'weights' | 'repeats'> = {}): HistoryRow[] {
  const ordered = sessions.slice().sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : 0));
  const inputs = sessionInputs(ordered, blocks);
  let before: Estimate | null = null;
  return ordered.map((session, index) => {
    const own = blocksOf(session, blocks);
    const sens = own.map((block) => block.sensitivity);
    const included = session.excluded !== true;
    const position = inputs.findIndex((input) => input.id === session.id);
    const after = included && position >= 0 ? estimate(inputs.slice(0, position + 1), options) : null;
    const change: number | null = after?.target && before?.target ? after.target.sens / before.target.sens - 1 : null;
    if (after) before = after;
    return {
      session,
      number: index + 1,
      included,
      played: own.length,
      scorable: own.filter((block) => isScorable(block.validity)).length,
      tested: sens.length > 0 ? [Math.min(...sens), Math.max(...sens)] : null,
      after,
      fitted: after !== null && after.points.some((point) => point.sessionId === session.id && point.used),
      change,
    };
  });
}
