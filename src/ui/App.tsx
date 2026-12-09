import { useEffect, useState, type ReactNode } from 'react';
import type { Services } from '../app/services';
import { viewSettings } from '../app/services';
import { defaultSettings, profileLabel, type ProfileSettings } from '../storage/profiles';
import { CalibrationScreen } from './CalibrationScreen';
import { FreeLookScreen } from './FreeLookScreen';
import { HistoryScreen } from './HistoryScreen';
import { PracticeScreen } from './PracticeScreen';
import { ResultScreen } from './ResultScreen';
import { SessionScreen } from './SessionScreen';
import { SetupScreen } from './SetupScreen';
import { StageHost, useRunnerBusy } from './StageHost';
import { useProfiles } from './useProfiles';
import { VerifyScreen } from './VerifyScreen';

type Screen = 'setup' | 'calibration' | 'free-look' | 'practice' | 'session' | 'result' | 'history' | 'verify';

const SCREENS: ReadonlyArray<{ id: Screen; label: string }> = [
  { id: 'setup', label: 'Kurulum' },
  { id: 'calibration', label: 'Kalibrasyon' },
  { id: 'free-look', label: 'Serbest bakış' },
  { id: 'practice', label: 'Deneme bloğu' },
  { id: 'session', label: 'Oturum' },
  { id: 'result', label: 'Sonuç' },
  { id: 'history', label: 'Geçmiş' },
  { id: 'verify', label: 'CS2 doğrulama' },
];

export function App({ services }: { services: Services }): ReactNode {
  const { store, blocks, sessions, engine, runner, env } = services;
  const state = useProfiles(store);
  const { profiles, active } = state;
  const [screen, setScreen] = useState<Screen>('setup');
  /** True while the setup form describes a profile that does not exist yet. */
  const [creating, setCreating] = useState(false);
  /** Settings being edited on the setup screen, shown live on the stage. */
  const [preview, setPreview] = useState<ProfileSettings | null>(null);
  /** What the last save did, shown on the setup screen until the form is edited again. */
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const busy = useRunnerBusy(runner);

  const shown = (screen === 'setup' ? preview : null) ?? active?.settings ?? null;
  useEffect(() => {
    engine.setView(viewSettings(shown ?? defaultSettings()));
  }, [engine, shown]);

  if (profiles === null) {
    return <div className="fatal">{state.error ? <pre>{state.error}</pre> : <p>Yükleniyor…</p>}</div>;
  }

  const needsProfile = active === null || creating;
  const current: Screen = needsProfile ? 'setup' : screen;

  const onDelete = (): void => {
    if (!active) return;
    const ok = window.confirm(
      `“${profileLabel(active.settings)}” profili, kalibrasyon sonuçları, doğrulama günlüğü ve bu profille kaydedilen oturumlar ile bloklar silinsin mi? Bu geri alınamaz.`,
    );
    if (!ok) return;
    const { id } = active;
    // The recordings go first, and the profile only once they are gone: records left without a profile could never be found again.
    void sessions
      .removeForProfile(id)
      .then(() => blocks.removeForProfile(id))
      .then(
        () => state.remove(id),
        (error: unknown) =>
          window.alert(`Profilin oturumları ve blokları silinemedi; profil yerinde bırakıldı. (${error instanceof Error ? error.message : String(error)})`),
      );
  };

  return (
    <div className="app">
      <header className="topbar">
        <h1>CS2 Sens Bulucu</h1>
        <nav>
          {SCREENS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={current === s.id ? 'tab tab-active' : 'tab'}
              disabled={busy || (needsProfile && s.id !== 'setup')}
              data-tab={s.id}
              onClick={() => setScreen(s.id)}
            >
              {s.label}
            </button>
          ))}
        </nav>
        <div className="profile-picker">
          {profiles.length > 0 ? (
            <select
              aria-label="Profil"
              value={creating ? '' : (active?.id ?? '')}
              disabled={busy}
              onChange={(event) => {
                setCreating(false);
                setPreview(null);
                setSaveNotice(null);
                void state.select(event.target.value);
              }}
            >
              {creating ? <option value="">Yeni profil…</option> : null}
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {profileLabel(p.settings)}
                </option>
              ))}
            </select>
          ) : null}
          {active && !creating ? (
            <>
              <button type="button" className="button-small" disabled={busy} onClick={() => setCreating(true)}>
                Yeni profil
              </button>
              <button type="button" className="button-small" disabled={busy} onClick={onDelete}>
                Profili sil
              </button>
            </>
          ) : null}
        </div>
      </header>

      {state.error ? <p className="banner banner-fail">Depolama hatası: {state.error}</p> : null}

      <div className="layout">
        <main>
          {current === 'setup' ? (
            <SetupScreen
              key={creating ? 'new' : (active?.id ?? 'first')}
              profile={creating ? null : active}
              basis={creating ? (active?.settings ?? null) : null}
              notice={saveNotice}
              onPreview={setPreview}
              onSave={async (settings) => {
                const { created } = await state.saveSettings(settings, creating);
                setCreating(false);
                setPreview(null);
                setSaveNotice(created ? 'Yeni profil açıldı.' : 'Kaydedildi.');
              }}
              onCancelNew={creating && active ? () => setCreating(false) : null}
              onContinue={() => setScreen('calibration')}
            />
          ) : null}
          {current === 'calibration' && active ? (
            <CalibrationScreen profile={active} env={env} runner={runner} onPatch={state.patchCalibration} />
          ) : null}
          {current === 'free-look' && active ? <FreeLookScreen profile={active} runner={runner} /> : null}
          {current === 'practice' && active ? (
            <PracticeScreen
              key={active.id}
              profile={active}
              env={env}
              runner={runner}
              blocks={blocks}
              testMode={services.testMode}
              onPatch={state.patchCalibration}
              onOpenCalibration={() => setScreen('calibration')}
            />
          ) : null}
          {current === 'session' && active ? (
            <SessionScreen
              key={active.id}
              profile={active}
              env={env}
              runner={runner}
              blocks={blocks}
              sessions={sessions}
              testMode={services.testMode}
              onPatch={state.patchCalibration}
              onOpenCalibration={() => setScreen('calibration')}
            />
          ) : null}
          {current === 'result' && active ? (
            <ResultScreen
              key={active.id}
              profile={active}
              blocks={blocks}
              sessions={sessions}
              testMode={services.testMode}
              onWeights={(weights) =>
                state.patchProfile((profile) => {
                  const { weights: _old, ...rest } = profile;
                  return weights ? { ...rest, weights } : rest;
                })
              }
              onOpenSession={() => setScreen('session')}
            />
          ) : null}
          {current === 'history' && active ? <HistoryScreen key={active.id} profile={active} blocks={blocks} sessions={sessions} testMode={services.testMode} /> : null}
          {current === 'verify' && active ? (
            <VerifyScreen
              key={active.id}
              profile={active}
              blocks={blocks}
              sessions={sessions}
              testMode={services.testMode}
              onRuns={(update) => state.patchProfile((profile) => ({ ...profile, verifications: update(profile.verifications ?? []) }))}
            />
          ) : null}
        </main>
        <aside>
          <StageHost engine={engine} runner={runner} />
          <p className="caption">
            Sahne önizlemesi. Testler tam ekranda çalışır; görüntü burada küçültülmüş hâliyle aynı piksellerden oluşur.
          </p>
          <dl className="facts">
            <dt>Ekran</dt>
            <dd>
              {env.screen.width}×{env.screen.height}, ölçek {env.devicePixelRatio}
            </dd>
            <dt>Ekran kartı</dt>
            <dd>{env.gpu?.renderer ?? 'bilinmiyor'}</dd>
            <dt>crossOriginIsolated</dt>
            <dd>{env.crossOriginIsolated ? 'evet' : 'hayır'}</dd>
            <dt>Kalıcı depolama</dt>
            <dd>{services.storagePersisted === null ? 'bilinmiyor' : services.storagePersisted ? 'evet' : 'tarayıcı söz vermedi'}</dd>
          </dl>
        </aside>
      </div>
    </div>
  );
}
