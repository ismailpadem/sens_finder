/** The long-lived objects of the app, created once at startup. */
import { InputCore } from '../input/inputCore';
import { Recorder } from '../input/recorder';
import { Engine, type ViewSettings } from '../render/engine';
import { openDb } from '../storage/db';
import { defaultSettings, ProfileStore, type ProfileSettings } from '../storage/profiles';
import { collectEnvironment, type EnvironmentInfo } from './environment';
import { Runner } from './runner';

export interface Services {
  store: ProfileStore;
  engine: Engine;
  recorder: Recorder;
  runner: Runner;
  env: EnvironmentInfo;
  /** Whether the browser promised not to evict the stored data; null when it would not say. */
  storagePersisted: boolean | null;
}

export function viewSettings(settings: ProfileSettings): ViewSettings {
  return {
    aspectMode: settings.aspectMode,
    internalResolution: settings.internalResolution,
    crosshair: settings.crosshair,
  };
}

export async function createServices(): Promise<Services> {
  const db = await openDb();
  const core = new InputCore();
  const engine = new Engine(core.aim, viewSettings(defaultSettings()));
  const recorder = new Recorder(engine.canvas, core);
  const runner = new Runner(engine, recorder);
  let storagePersisted: boolean | null = null;
  try {
    // Asks the browser to keep the local data. No prompt in Chrome; purely local.
    storagePersisted = (await navigator.storage?.persist?.()) ?? null;
  } catch {
    storagePersisted = null;
  }
  return {
    store: new ProfileStore(db),
    engine,
    recorder,
    runner,
    env: collectEnvironment(engine),
    storagePersisted,
  };
}
