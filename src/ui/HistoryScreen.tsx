/**
 * History screen (spec section 14): every session of the profile, how the combined estimate
 * moved from session to session, leaving a session out of the calculation or deleting it, and
 * the export and import of sessions as JSON files. Files are written by the browser's own
 * download and read from a file the user picks; nothing is sent anywhere.
 */
import { useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { SCORING, SEARCH } from '../config';
import { blocksOf } from '../session/analysis';
import { historyRows, type HistoryRow } from '../session/history';
import type { Estimate, Weights } from '../search/estimate';
import type { BlockStore } from '../storage/blocks';
import type { Profile } from '../storage/profiles';
import { parseSessionsFile } from '../storage/sessionExport';
import { importSessions, type ImportOutcome, type ImportRefusal, type ImportTarget } from '../storage/sessionImport';
import type { SessionRecord, SessionStore } from '../storage/sessions';
import { ProgressChart, type ProgressEntry } from './Chart';
import { downloadParts, downloadText } from './download';
import { exportAllSessions, exportRawSession } from './exportSession';
import { errorText, localTime, pct, sensText, signedPct } from './format';
import { Card } from './parts';
import { STATUS_TEXT } from './SessionScreen';
import { useSessionData } from './useSessionData';

export interface HistoryScreenProps {
  profile: Profile;
  blocks: BlockStore;
  sessions: SessionStore;
  /** The page was opened with ?test-hooks: test sessions are listed and may be imported. */
  testMode: boolean;
}

const isoNow = (): string => new Date().toISOString();

const VERDICT_TEXT: Record<Estimate['verdict'], string> = {
  insufficient: 'henüz sonuç yok',
  keep: 'değiştirme',
  change: 'öneri var',
  'extend-up': 'aralığı yukarı genişlet',
  'extend-down': 'aralığı aşağı genişlet',
};

const CONFIDENCE_TEXT = { low: 'Düşük', medium: 'Orta', high: 'Yüksek' } as const;

/** T of an estimate in a few words: "tepe 0.36", "en yüksek uç 0.61". */
export function shortTarget(result: Estimate | null): string {
  if (!result?.target) return '—';
  const { kind, sens } = result.target;
  return kind === 'peak' ? `tepe ${sensText(sens)}` : kind === 'edge-high' ? `en yüksek uç ${sensText(sens)}` : `en düşük uç ${sensText(sens)}`;
}

/** Why a session of a file was not taken in. */
export function refusalText(refusal: ImportRefusal): string {
  switch (refusal.kind) {
    case 'exists':
      return refusal.sameProfile ? 'zaten bu profilde kayıtlı' : 'başka bir profilde kayıtlı';
    case 'format':
      return `tanınmayan kayıt biçimi (${refusal.detail})`;
    case 'empty':
      return 'blok içermiyor';
    case 'dpi':
      return `dosyada ${refusal.file} DPI, bu profilde ${refusal.profile} DPI: sens değerleri karşılaştırılamaz`;
    case 'm-yaw':
      return `dosyada m_yaw ${refusal.file}, bu profilde ${refusal.profile}: sens değerleri karşılaştırılamaz`;
    case 'aspect':
      return `dosyada ${refusal.file}, bu profilde ${refusal.profile} görüntü modu`;
    case 'test':
      return 'test kipinde kaydedilmiş; normal açılan sayfanın sonuçlarına giremez';
  }
}

/** One line per session of an imported file. */
export function importLine(outcome: ImportOutcome): string {
  const name = `${localTime(outcome.session.startedAt)} · S0 ${sensText(outcome.session.s0)}`;
  return outcome.refusal ? `${name}: içe aktarılmadı (${refusalText(outcome.refusal)}).` : `${name}: içe aktarıldı (${outcome.blocks} blok).`;
}

/** The rows of the progress graph: the sessions after which the estimate had a best point. */
export function progressEntries(rows: readonly HistoryRow[]): ProgressEntry[] {
  return rows.flatMap((row) => {
    const after = row.after;
    if (!after?.target) return [];
    return [
      {
        number: row.number,
        target: after.target.sens,
        interval: after.peak ? after.peak.interval : null,
        s0: row.session.s0,
        title: `Oturum ${row.number} sonrası: ${shortTarget(after)}`,
        detail: `${after.peak ? `%${SEARCH.INTERVAL * 100} aralık ${sensText(after.peak.interval[0])}–${sensText(after.peak.interval[1])} · ` : ''}S0 ${sensText(row.session.s0)}`,
      },
    ];
  });
}

export function SessionsTable({
  rows,
  busy,
  onExclude,
  onExport,
  onDelete,
}: {
  rows: readonly HistoryRow[];
  busy: boolean;
  onExclude: ((session: SessionRecord, excluded: boolean) => void) | null;
  onExport: ((session: SessionRecord) => void) | null;
  onDelete: ((session: SessionRecord) => void) | null;
}): ReactNode {
  return (
    <div className="table-scroll">
      <table data-history-table>
        <thead>
          <tr>
            <th>#</th>
            <th style={{ textAlign: 'left' }}>Başlangıç</th>
            <th>S0</th>
            <th style={{ textAlign: 'left' }}>Adayların merkezi</th>
            <th style={{ textAlign: 'left' }}>Durum</th>
            <th>Puanlanan / oynanan blok</th>
            <th>Test edilen aralık</th>
            <th style={{ textAlign: 'left' }}>Hesapta</th>
            <th style={{ textAlign: 'left' }}>İşlemler</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const { session } = row;
            return (
              <tr key={session.id} className={row.included ? undefined : 'row-muted'} data-history-row={session.id} data-history-included={row.included}>
                <td>{row.number}</td>
                <td style={{ textAlign: 'left' }}>
                  {localTime(session.startedAt)}
                  {session.test ? ' · test' : ''}
                  {session.importedAt ? ' · içe aktarıldı' : ''}
                </td>
                <td>{sensText(session.s0)}</td>
                <td style={{ textAlign: 'left' }}>{session.target === null ? 'S0 (ilk oturum düzeni)' : `T = ${sensText(session.target)}`}</td>
                <td style={{ textAlign: 'left' }}>{STATUS_TEXT[session.status]}</td>
                <td>
                  {row.scorable} / {row.played}
                </td>
                <td>{row.tested ? `${sensText(row.tested[0])}–${sensText(row.tested[1])}` : '—'}</td>
                <td style={{ textAlign: 'left' }}>{!row.included ? 'hayır (çıkarıldı)' : row.fitted ? 'evet' : `eğriye girmiyor (${SEARCH.MIN_BLOCKS_PER_SESSION} puanlı bloktan az)`}</td>
                <td style={{ textAlign: 'left' }}>
                  <span className="actions" style={{ margin: 0 }}>
                    {onExclude ? (
                      <button type="button" className="button-small" disabled={busy} data-history-exclude onClick={() => onExclude(session, row.included)}>
                        {row.included ? 'Hesaptan çıkar' : 'Hesaba kat'}
                      </button>
                    ) : null}
                    {onExport ? (
                      <button type="button" className="button-small" disabled={busy} data-history-export onClick={() => onExport(session)}>
                        Dosyaya aktar
                      </button>
                    ) : null}
                    {onDelete ? (
                      <button type="button" className="button-small" disabled={busy} data-history-delete onClick={() => onDelete(session)}>
                        Sil
                      </button>
                    ) : null}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** How the combined estimate stood after each session that is part of the calculation. */
export function ProgressTable({ rows }: { rows: readonly HistoryRow[] }): ReactNode {
  const shown = rows.filter((row) => row.after !== null);
  return (
    <div className="table-scroll">
      <table data-progress-table>
        <thead>
          <tr>
            <th>Oturum</th>
            <th>Eğrideki oturum</th>
            <th style={{ textAlign: 'left' }}>Tahmin (T)</th>
            <th>Tepenin %{SEARCH.INTERVAL * 100} aralığı</th>
            <th>Önceki tahmine göre</th>
            <th>S0’a göre kazanç (%{SEARCH.INTERVAL * 100} aralık)</th>
            <th style={{ textAlign: 'left' }}>Sonuç</th>
            <th style={{ textAlign: 'left' }}>Güven</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => {
            const after = row.after!;
            return (
              <tr key={row.session.id} data-progress-row={row.number} data-progress-verdict={after.verdict}>
                <td>{row.number}</td>
                <td>{after.sessions}</td>
                <td style={{ textAlign: 'left' }}>{shortTarget(after)}</td>
                <td>{after.peak ? `${sensText(after.peak.interval[0])}–${sensText(after.peak.interval[1])} (±${pct(after.peak.halfWidth, 1)})` : '—'}</td>
                <td>{signedPct(row.change)}</td>
                <td>{after.gain ? `${signedPct(after.gain.value)} (${signedPct(after.gain.interval[0])} … ${signedPct(after.gain.interval[1])})` : '—'}</td>
                <td style={{ textAlign: 'left' }}>
                  {VERDICT_TEXT[after.verdict]}
                  {after.recommended !== null ? `: ${after.recommended}` : ''}
                </td>
                <td style={{ textAlign: 'left' }}>{after.confidence ? CONFIDENCE_TEXT[after.confidence] : '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function HistoryScreen({ profile, blocks, sessions, testMode }: HistoryScreenProps): ReactNode {
  const { settings } = profile;
  const { data, error, reload } = useSessionData(profile.id, sessions, blocks, testMode);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [imported, setImported] = useState<string[]>([]);
  const weights: Weights = profile.weights ?? SCORING.WEIGHTS;
  const rows = useMemo(() => (data ? historyRows(data.sessions, data.blocks, { weights }) : []), [data, weights]);
  const entries = useMemo(() => progressEntries(rows), [rows]);

  if (error) return <p className="banner banner-fail">Kayıtlı oturumlar okunamadı: {error}</p>;
  if (!data) return <p className="note">Yükleniyor…</p>;

  /** One storage action at a time; the list is read again when it is done. */
  const run = (work: () => Promise<string | null>): void => {
    setBusy(true);
    setNote(null);
    work()
      .then(
        (text) => setNote(text),
        (reason: unknown) => setNote(`İşlem tamamlanamadı: ${errorText(reason)}`),
      )
      .finally(() => {
        setBusy(false);
        reload();
      });
  };

  const onExclude = (session: SessionRecord, included: boolean): void =>
    run(async () => {
      await sessions.setExcluded(session.id, included);
      return included ? `${localTime(session.startedAt)} oturumu hesaptan çıkarıldı; kaydı ve blokları duruyor.` : `${localTime(session.startedAt)} oturumu yeniden hesaba katıldı.`;
    });

  const onExport = (session: SessionRecord): void =>
    run(async () => (await exportRawSession(session, blocksOf(session, data.blocks), blocks, isoNow(), downloadText)).note);

  const onDelete = (session: SessionRecord): void => {
    const own = blocksOf(session, data.blocks);
    const ok = window.confirm(
      `${localTime(session.startedAt)} oturumu (S0 ${sensText(session.s0)}), ${own.length} bloğu ve mouse olaylarıyla birlikte silinsin mi? Bu geri alınamaz. Yedeği yoksa önce “Dosyaya aktar” ile dosyasını al; yalnızca sonuca girmesin istiyorsan “Hesaptan çıkar” yeter.`,
    );
    if (!ok) return;
    run(async () => {
      await sessions.remove(session);
      return `${localTime(session.startedAt)} oturumu ${own.length} bloğuyla silindi.`;
    });
  };

  const onExportAll = (): void =>
    run(async () => (await exportAllSessions(data.sessions, (session) => blocksOf(session, data.blocks), blocks, isoNow(), downloadParts)).note);

  const onImport = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = [...(event.target.files ?? [])];
    // The same file can be picked again afterwards.
    event.target.value = '';
    if (files.length === 0) return;
    const target: ImportTarget = { profileId: profile.id, declaredDpi: settings.declaredDpi, mYaw: settings.mYaw, aspectMode: settings.aspectMode, testMode };
    setImported([]);
    run(async () => {
      const lines: string[] = [];
      let taken = 0;
      for (const file of files) {
        try {
          const outcomes = await importSessions(parseSessionsFile(await file.text()), target, sessions, isoNow());
          taken += outcomes.filter((outcome) => outcome.refusal === null).length;
          lines.push(...outcomes.map((outcome) => `${file.name} · ${importLine(outcome)}`));
        } catch (reason) {
          lines.push(`${file.name}: okunamadı (${errorText(reason)}). Bu uygulamanın “Dosyaya aktar” ile yazdığı bir oturum dosyası olmalı.`);
        }
      }
      setImported(lines);
      return `${files.length} dosya okundu; ${taken} oturum içe aktarıldı.`;
    });
  };

  const excluded = rows.filter((row) => !row.included).length;
  return (
    <div className="screen" data-history-screen>
      <Card title="Oturumlar">
        {testMode ? <p className="banner banner-warn">Test kipi: test oturumları da listelenir; normal açılan sayfada görünmezler.</p> : null}
        {rows.length === 0 ? (
          <p data-history-empty>Bu profilde kayıtlı oturum yok.</p>
        ) : (
          <>
            <SessionsTable rows={rows} busy={busy} onExclude={onExclude} onExport={onExport} onDelete={onDelete} />
            <p className="note">
              {rows.length} oturum kayıtlı{excluded > 0 ? `; ${excluded} tanesi hesaptan çıkarılmış` : ''}. “Hesaptan çıkar”, oturumu ve bloklarını saklar ama sonuca ve sonraki
              oturumun adaylarına katmaz; geri alınabilir. “Sil”, oturumu bloklarıyla ve mouse olaylarıyla kalıcı olarak siler. “Mevcut sens” her zaman son oynanan oturumun
              S0’ıdır, o oturum hesapta olmasa da.
            </p>
          </>
        )}
        {note ? (
          <p className="message" data-history-note>
            {note}
          </p>
        ) : null}
      </Card>

      {rows.some((row) => row.after !== null) ? (
        <Card title="Birleşik tahminin oturumdan oturuma değişimi">
          <ProgressChart name="Her oturumdan sonraki birleşik tahmin ve tepenin aralığı" entries={entries} />
          <ProgressTable rows={rows} />
          <p className="note">
            Her satır, o oturuma kadarki hesaptaki oturumlardan çıkan birleşik tahmindir; kazanç o oturumun S0’ına göredir. “Eğrideki oturum”, en az{' '}
            {SEARCH.MIN_BLOCKS_PER_SESSION} puanlı bloğu olup eğriye giren oturumların sayısıdır. Tahmin saklanmaz: her seferinde bloklardan, şimdiki ağırlıklarla (
            {weights.flick} / {weights.tracking} / {weights.turn}) yeniden hesaplanır.
          </p>
        </Card>
      ) : null}

      <Card title="Dışa ve içe aktarma">
        <p>
          Oturumlar, bütün blokları ve mouse olaylarıyla birlikte JSON dosyasına yazılır ve aynı dosyadan geri okunur. Dosya tarayıcının indirilenler klasörüne iner; hiçbir yere
          gönderilmez.
        </p>
        <div className="actions">
          <button type="button" data-history-export-all disabled={busy || rows.length === 0} onClick={onExportAll}>
            Tüm oturumları dosyaya aktar
          </button>
          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: '0.5rem' }}>
            <span className="field-label">Dosyadan içe aktar:</span>
            <input type="file" accept=".json,application/json" multiple disabled={busy} data-history-import onChange={onImport} />
          </label>
        </div>
        {imported.length > 0 ? (
          <ul className="checks" data-history-imported>
            {imported.map((line, index) => (
              <li key={index}>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="note">
          İçe aktarma, tek oturumluk dosyayı da (“Dosyaya aktar”) çok oturumluk dosyayı da okur. Sonuçlar tek mouse, tek mousepad, tek DPI ve tek görüntü modu için geçerlidir:
          dosyadaki oturumun DPI’ı ({settings.declaredDpi}), m_yaw’ı ({settings.mYaw}) ya da görüntü modu ({settings.aspectMode}) bu profilinkinden farklıysa oturum alınmaz.
          Dosya mouse’un ve mousepad’in adını taşımaz; aynı donanımla oynandığından emin ol. Zaten kayıtlı bir oturum ikinci kez alınmaz.
        </p>
      </Card>
    </div>
  );
}
