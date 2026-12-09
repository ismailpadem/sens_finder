/** Loads and saves profiles; the single owner of profile state in the interface. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CalibrationRecord } from '../calibration/types';
import { applySettings, type Profile, type ProfileSettings, type ProfileStore } from '../storage/profiles';

export interface ProfilesState {
  /** null while loading. */
  profiles: Profile[] | null;
  active: Profile | null;
  error: string | null;
  /** Save edited settings; opens a new profile when the hardware changed (spec section 10). */
  saveSettings: (settings: ProfileSettings, asNew: boolean) => Promise<{ created: boolean }>;
  /** Change the calibration record of the active profile. Changes are applied in the order they are made. */
  patchCalibration: (patch: (calibration: CalibrationRecord) => CalibrationRecord) => Promise<void>;
  /** Change what the active profile holds besides its settings and calibration: the weights and the verification log. */
  patchProfile: (patch: (profile: Profile) => Profile) => Promise<void>;
  select: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function useProfiles(store: ProfileStore): ProfilesState {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The latest state, readable from callbacks that outlive a render.
  const latest = useRef<{ profiles: Profile[]; activeId: string | null }>({ profiles: [], activeId: null });
  const queue = useRef<Promise<void>>(Promise.resolve());

  const commit = useCallback((list: Profile[], id: string | null): void => {
    latest.current = { profiles: list, activeId: id };
    setProfiles(list);
    setActiveId(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const list = await store.list();
        const stored = await store.getActiveId();
        if (cancelled) return;
        const id = list.some((p) => p.id === stored) ? stored : (list[0]?.id ?? null);
        commit(list, id);
      } catch (e) {
        if (!cancelled) setError(message(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [store, commit]);

  /** Run storage work one after another so that two quick changes cannot overwrite each other. */
  const enqueue = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const result = queue.current.then(work);
    queue.current = result.then(
      () => undefined,
      (e: unknown) => setError(message(e)),
    );
    return result;
  }, []);

  const saveSettings = useCallback(
    (settings: ProfileSettings, asNew: boolean) =>
      enqueue(async () => {
        const state = latest.current;
        const current = asNew ? null : (state.profiles.find((p) => p.id === state.activeId) ?? null);
        const { profile, created } = applySettings(current, settings, new Date().toISOString(), () => crypto.randomUUID());
        await store.save(profile);
        await store.setActiveId(profile.id);
        commit([profile, ...state.profiles.filter((p) => p.id !== profile.id)], profile.id);
        return { created };
      }),
    [enqueue, store, commit],
  );

  const patchCalibration = useCallback(
    (patch: (calibration: CalibrationRecord) => CalibrationRecord) =>
      enqueue(async () => {
        const state = latest.current;
        const current = state.profiles.find((p) => p.id === state.activeId);
        if (!current) return;
        const next: Profile = { ...current, updatedAt: new Date().toISOString(), calibration: patch(current.calibration) };
        await store.save(next);
        commit(
          state.profiles.map((p) => (p.id === next.id ? next : p)),
          state.activeId,
        );
      }),
    [enqueue, store, commit],
  );

  const patchProfile = useCallback(
    (patch: (profile: Profile) => Profile) =>
      enqueue(async () => {
        const state = latest.current;
        const current = state.profiles.find((p) => p.id === state.activeId);
        if (!current) return;
        // The identity, the settings and the calibration have their own ways to change.
        const next: Profile = { ...patch(current), id: current.id, createdAt: current.createdAt, settings: current.settings, calibration: current.calibration, updatedAt: new Date().toISOString() };
        await store.save(next);
        commit(
          state.profiles.map((p) => (p.id === next.id ? next : p)),
          state.activeId,
        );
      }),
    [enqueue, store, commit],
  );

  const select = useCallback(
    (id: string) =>
      enqueue(async () => {
        await store.setActiveId(id);
        commit(latest.current.profiles, id);
      }),
    [enqueue, store, commit],
  );

  const remove = useCallback(
    (id: string) =>
      enqueue(async () => {
        await store.remove(id);
        const rest = latest.current.profiles.filter((p) => p.id !== id);
        const nextId = latest.current.activeId === id ? (rest[0]?.id ?? null) : latest.current.activeId;
        await store.setActiveId(nextId);
        commit(rest, nextId);
      }),
    [enqueue, store, commit],
  );

  const active = profiles?.find((p) => p.id === activeId) ?? null;
  return { profiles, active, error, saveSettings, patchCalibration, patchProfile, select, remove };
}
