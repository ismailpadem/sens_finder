/** The stored sessions of a profile with their blocks, as the session, result and history screens read them. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { blockDiagnostics, type BlockDiagnostics } from '../scoring/diagnostics';
import type { BlockRecord, BlockStore } from '../storage/blocks';
import type { SessionRecord, SessionStore } from '../storage/sessions';
import { errorText } from './format';

export interface SessionData {
  /** Oldest first. */
  sessions: SessionRecord[];
  /** The blocks of sessions only; practice blocks are not among them. */
  blocks: BlockRecord[];
}

export interface SessionDataState {
  /** null while the first read is under way. */
  data: SessionData | null;
  error: string | null;
  /** Reads again, after something was written. */
  reload: () => void;
}

/** @param testMode also the sessions recorded on a test page; only a test page asks for them */
export function useSessionData(profileId: string, sessions: SessionStore, blocks: BlockStore, testMode: boolean): SessionDataState {
  const [data, setData] = useState<SessionData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([sessions.listForProfile(profileId, testMode), blocks.listForProfile(profileId, testMode)]).then(
      ([foundSessions, foundBlocks]) => {
        if (cancelled) return;
        setError(null);
        setData({ sessions: foundSessions, blocks: foundBlocks.filter((block) => block.kind === 'session') });
      },
      (reason: unknown) => {
        if (!cancelled) setError(errorText(reason));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [sessions, blocks, profileId, testMode, version]);

  const reload = useCallback(() => setVersion((old) => old + 1), []);
  return { data, error, reload };
}

/**
 * The diagnostic measurements of blocks (first move, corrections). They need the mouse reports,
 * which are stored apart from the blocks, so they arrive a moment after the blocks themselves.
 */
export function useDiagnostics(store: BlockStore, records: readonly BlockRecord[]): ReadonlyMap<string, BlockDiagnostics> {
  const [diagnostics, setDiagnostics] = useState<ReadonlyMap<string, BlockDiagnostics>>(new Map());
  const known = useRef(new Set<string>());

  useEffect(() => {
    let cancelled = false;
    const missing = records.filter((record) => !known.current.has(record.id));
    if (missing.length === 0) return;
    void (async () => {
      // One block after another: the mouse reports of a block are large, and nothing waits for all of them.
      for (const block of missing) {
        try {
          const events = await store.events(block.id);
          if (cancelled) return;
          if (!events) continue;
          const found = blockDiagnostics(block, { t: events.t, dx: events.dx, dy: events.dy, length: events.t.length });
          known.current.add(block.id);
          setDiagnostics((old) => new Map(old).set(block.id, found));
        } catch {
          // The table shows a dash for this block; its scores do not depend on the diagnostics.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store, records]);

  return diagnostics;
}
