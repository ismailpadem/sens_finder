/**
 * Import of exported sessions into a profile (spec section 14). Results are valid for one
 * mouse, one mousepad, one DPI and one aspect mode (section 10), and a sensitivity means a
 * turning speed only together with its m_yaw. A session is therefore taken in only when what
 * its file says about the DPI, m_yaw and the aspect mode agrees with the profile. The file
 * does not name the mouse or the mousepad: that they are the profile's is left to the user.
 */
import type { AspectMode } from '../core/aspect';
import { BLOCK_FORMAT } from './blocks';
import type { ExportedSession } from './sessionExport';
import { SESSION_FORMAT, type SessionRecord, type SessionStore } from './sessions';

export interface ImportTarget {
  profileId: string;
  declaredDpi: number;
  mYaw: number;
  aspectMode: AspectMode;
  /** The page was opened with ?test-hooks: only there may test sessions be taken in. */
  testMode: boolean;
}

export type ImportRefusal =
  /** A session with this id is already stored, in this profile or in another one. */
  | { kind: 'exists'; sameProfile: boolean }
  | { kind: 'format'; detail: string }
  | { kind: 'empty' }
  | { kind: 'dpi'; file: number; profile: number }
  | { kind: 'm-yaw'; file: number; profile: number }
  | { kind: 'aspect'; file: string; profile: string }
  /** Recorded on a test page: it may never enter the results of a normally opened page. */
  | { kind: 'test' };

const differs = (a: number, b: number): boolean => Math.abs(a - b) > 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Why a session of a file cannot be taken into the profile; null when it can. */
export function refusalOf(entry: ExportedSession, target: ImportTarget, existing: Pick<SessionRecord, 'profileId'> | undefined): ImportRefusal | null {
  const { session, blocks } = entry;
  if (existing) return { kind: 'exists', sameProfile: existing.profileId === target.profileId };
  if (session.format !== SESSION_FORMAT) return { kind: 'format', detail: `session format ${String(session.format)}` };
  if (blocks.length === 0) return { kind: 'empty' };
  for (const { record } of blocks) {
    if (record.format !== BLOCK_FORMAT) return { kind: 'format', detail: `block format ${String(record.format)}` };
    if (record.kind !== 'session' || record.sessionId !== session.id) return { kind: 'format', detail: 'a block that is not of this session' };
  }
  const dpi = [session.declaredDpi, ...blocks.map(({ record }) => record.declaredDpi)].find((value) => value !== target.declaredDpi);
  if (dpi !== undefined) return { kind: 'dpi', file: dpi, profile: target.declaredDpi };
  const mYaw = [session.mYaw, ...blocks.map(({ record }) => record.mYaw)].find((value) => differs(value, target.mYaw));
  if (mYaw !== undefined) return { kind: 'm-yaw', file: mYaw, profile: target.mYaw };
  const aspect = blocks.map(({ record }) => record.view.aspectMode).find((value) => value !== target.aspectMode);
  if (aspect !== undefined) return { kind: 'aspect', file: aspect, profile: target.aspectMode };
  if (session.test && !target.testMode) return { kind: 'test' };
  return null;
}

/** The session and its blocks as they are stored in the profile that takes them in. */
export function adopt(entry: ExportedSession, target: Pick<ImportTarget, 'profileId'>, importedAt: string): ExportedSession {
  return {
    session: { ...entry.session, profileId: target.profileId, importedAt },
    blocks: entry.blocks.map(({ record, events }) => ({ record: { ...record, profileId: target.profileId }, events })),
  };
}

export interface ImportOutcome {
  session: Pick<SessionRecord, 'id' | 'startedAt' | 's0'>;
  blocks: number;
  refusal: ImportRefusal | null;
}

/** Takes the sessions of a file into the profile, one after another; each is written whole or not at all. */
export async function importSessions(
  entries: readonly ExportedSession[],
  target: ImportTarget,
  store: Pick<SessionStore, 'get' | 'saveWithBlocks'>,
  importedAt: string,
): Promise<ImportOutcome[]> {
  const outcomes: ImportOutcome[] = [];
  for (const entry of entries) {
    const { id, startedAt, s0 } = entry.session;
    const refusal = refusalOf(entry, target, await store.get(id));
    if (!refusal) {
      const adopted = adopt(entry, target, importedAt);
      await store.saveWithBlocks(adopted.session, adopted.blocks);
    }
    outcomes.push({ session: { id, startedAt, s0 }, blocks: entry.blocks.length, refusal });
  }
  return outcomes;
}
