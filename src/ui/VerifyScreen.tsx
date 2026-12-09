/**
 * CS2 verification log (spec section 14): a plan for trying a sensitivity in the game and a
 * form for what came out. The current sensitivity (A) and the one being tried (B) are played
 * in the order A-B-B-A, ten minutes of deathmatch each; kills, deaths and the headshot share are
 * typed in by hand. The app reads nothing from the game.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { SCORING, SEARCH, SETUP, VERIFY } from '../config';
import { cmPer360 } from '../core/math';
import { roundTo } from '../core/stats';
import { profileEstimate } from '../session/analysis';
import {
  matchEntered,
  newRun,
  parseCount,
  parseShare,
  summarizeRun,
  type Difference,
  type RunSummary,
  type VerificationMatch,
  type VerificationRun,
} from '../session/verification';
import type { Estimate } from '../search/estimate';
import type { BlockStore } from '../storage/blocks';
import { startingSensitivity, type Profile } from '../storage/profiles';
import type { SessionStore } from '../storage/sessions';
import { errorText, localTime, pct, sensText, signedPct } from './format';
import { Card, Command, Field, num, parseNumber } from './parts';
import { useSessionData } from './useSessionData';

export interface VerifyScreenProps {
  profile: Profile;
  blocks: BlockStore;
  sessions: SessionStore;
  testMode: boolean;
  /** Changes the profile's verification log. */
  onRuns: (update: (runs: VerificationRun[]) => VerificationRun[]) => Promise<void>;
}

const isoNow = (): string => new Date().toISOString();

/** What the form offers as A and B: the current sensitivity, and what the result points at. */
export function proposedSides(result: Estimate | null, fallback: number): { a: number; b: number | null; why: string } {
  const a = result?.current ?? fallback;
  if (result?.recommended != null) return { a, b: result.recommended, why: 'B, sonuç ekranındaki öneridir.' };
  if (result?.peak) {
    return {
      a,
      b: roundTo(result.peak.sens, SEARCH.RECOMMEND_DECIMALS),
      why: 'Sonuç “değiştirmene gerek yok” diyor; B olarak eğrinin tepesi yazıldı. Denemek istemiyorsan doğrulamaya gerek yok.',
    };
  }
  return { a, b: null, why: 'Henüz bir öneri ya da tepe yok; B’yi kendin yaz.' };
}

const differenceText = (difference: Difference | null, unit: 'ratio' | 'points'): string => {
  if (!difference) return '—';
  const one = (value: number): string => (unit === 'ratio' ? signedPct(value) : `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(1)} puan`);
  return `${one(difference.value)} (${one(difference.interval[0])} … ${one(difference.interval[1])})`;
};

/** What the entered matches allow to be said. */
export function conclusionText(summary: RunSummary): string {
  if (summary.a.matches === 0 && summary.b.matches === 0) return 'Henüz maç girilmedi.';
  if (!summary.balanced) return 'Karşılaştırma için iki sens’ten de aynı sayıda maç girilmeli (A-B-B-A sırasıyla).';
  if (!summary.kd) return 'K/D karşılaştırması için iki tarafta da en az bir öldürme ve bir ölüm gerekir.';
  const partial = summary.complete ? '' : ' Dört maçın hepsi girilmedi; sıra etkisi (ısınma, yorulma) henüz dengelenmedi.';
  const beyond = summary.kd.interval[0] > 0 || summary.kd.interval[1] < 0;
  return beyond
    ? `B’nin K/D’si A’ya göre ${signedPct(summary.kd.value)}; aralığı sıfırı içermiyor, yani fark sayıların kendi şansından büyük. Yine de birkaç maç küçük bir örnektir: rakipler, doğma yerleri ve günün formu bu aralığa dahil değildir.${partial}`
    : `B’nin K/D’si A’ya göre ${signedPct(summary.kd.value)}; aralığı sıfırı içeriyor: bu maçlardan hangi sens’in daha iyi olduğu çıkarılamaz.${partial}`;
}

interface Draft {
  kills: string;
  deaths: string;
  hs: string;
}

const draftOf = (match: VerificationMatch): Draft => ({
  kills: match.kills === null ? '' : String(match.kills),
  deaths: match.deaths === null ? '' : String(match.deaths),
  hs: match.hsPercent === null ? '' : String(match.hsPercent),
});

/** The typed fields of a match; a field that cannot be read counts as not typed in, and is reported. */
function readDraft(draft: Draft): { match: VerificationMatch; invalid: boolean } {
  const kills = parseCount(draft.kills);
  const deaths = parseCount(draft.deaths);
  const hs = parseShare(draft.hs);
  return {
    match: { kills: kills === 'invalid' ? null : kills, deaths: deaths === 'invalid' ? null : deaths, hsPercent: hs === 'invalid' ? null : hs },
    invalid: kills === 'invalid' || deaths === 'invalid' || hs === 'invalid',
  };
}

/** The two sensitivities side by side. */
export function SummaryTable({ summary }: { summary: RunSummary }): ReactNode {
  const { a, b } = summary;
  return (
    <table data-verify-summary>
      <thead>
        <tr>
          <th style={{ textAlign: 'left' }}> </th>
          <th>A · sens {sensText(a.sens)}</th>
          <th>B · sens {sensText(b.sens)}</th>
          <th>B, A’ya göre (%80 aralık)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style={{ textAlign: 'left' }}>Girilen maç</td>
          <td>{a.matches}</td>
          <td>{b.matches}</td>
          <td> </td>
        </tr>
        <tr>
          <td style={{ textAlign: 'left' }}>Öldürme</td>
          <td>{a.kills}</td>
          <td>{b.kills}</td>
          <td>{differenceText(summary.kills, 'ratio')}</td>
        </tr>
        <tr>
          <td style={{ textAlign: 'left' }}>Ölüm</td>
          <td>{a.deaths}</td>
          <td>{b.deaths}</td>
          <td> </td>
        </tr>
        <tr data-verify-kd>
          <td style={{ textAlign: 'left' }}>K/D</td>
          <td>{num(a.kd, 2)}</td>
          <td>{num(b.kd, 2)}</td>
          <td>{differenceText(summary.kd, 'ratio')}</td>
        </tr>
        <tr>
          <td style={{ textAlign: 'left' }}>Maç başına öldürme</td>
          <td>{num(a.killsPerMatch, 1)}</td>
          <td>{num(b.killsPerMatch, 1)}</td>
          <td> </td>
        </tr>
        <tr>
          <td style={{ textAlign: 'left' }}>HS%</td>
          <td>{a.hsPercent === null ? '—' : pct(a.hsPercent / 100, 1)}</td>
          <td>{b.hsPercent === null ? '—' : pct(b.hsPercent / 100, 1)}</td>
          <td>{differenceText(summary.hs, 'points')}</td>
        </tr>
      </tbody>
    </table>
  );
}

function RunCard({ run, dpi, mYaw, onSave, onDelete }: { run: VerificationRun; dpi: number; mYaw: number; onSave: (run: VerificationRun) => Promise<void>; onDelete: () => void }): ReactNode {
  const [drafts, setDrafts] = useState<Draft[]>(() => run.matches.map(draftOf));
  const [note, setNote] = useState(run.note);
  const [status, setStatus] = useState<string | null>(null);
  const read = drafts.map(readDraft);
  const typed: VerificationRun = { ...run, matches: read.map((entry) => entry.match), note };
  const summary = summarizeRun(typed);
  const invalid = read.some((entry) => entry.invalid);
  const changed = note !== run.note || typed.matches.some((match, i) => JSON.stringify(match) !== JSON.stringify(run.matches[i]));
  const set = (index: number, field: keyof Draft, value: string): void => {
    setStatus(null);
    setDrafts((old) => old.map((draft, i) => (i === index ? { ...draft, [field]: value } : draft)));
  };
  const sensOf = (side: 'A' | 'B'): number => (side === 'A' ? run.sensA : run.sensB);
  const entered = typed.matches.filter(matchEntered).length;
  return (
    <Card title={`Doğrulama · ${localTime(run.createdAt)}`} state={summary.complete ? 'pass' : 'pending'} stateText={summary.complete ? 'Tamamlandı' : `${entered} / ${VERIFY.ORDER.length} maç`}>
      <div data-verify-run={run.id}>
        <p className="note">
          A = mevcut sens {sensText(run.sensA)} ({num(cmPer360(dpi, run.sensA, mYaw), 1)} cm/360) · B = denenen sens {sensText(run.sensB)} ({num(cmPer360(dpi, run.sensB, mYaw), 1)} cm/360).
        </p>
        <table data-verify-matches>
          <thead>
            <tr>
              <th>Maç</th>
              <th style={{ textAlign: 'left' }}>Sens</th>
              <th style={{ textAlign: 'left' }}>Konsol komutu</th>
              <th>Öldürme</th>
              <th>Ölüm</th>
              <th>HS%</th>
            </tr>
          </thead>
          <tbody>
            {VERIFY.ORDER.map((side, index) => {
              const draft = drafts[index]!;
              return (
                <tr key={index} data-verify-match={index}>
                  <td>{index + 1}</td>
                  <td style={{ textAlign: 'left' }}>
                    {side} · {sensText(sensOf(side))}
                  </td>
                  <td style={{ textAlign: 'left' }}>
                    <Command text={`sensitivity ${sensText(sensOf(side))}`} />
                  </td>
                  <td>
                    <input type="text" inputMode="numeric" aria-label={`${index + 1}. maç öldürme`} value={draft.kills} data-verify-kills onChange={(event) => set(index, 'kills', event.target.value)} />
                  </td>
                  <td>
                    <input type="text" inputMode="numeric" aria-label={`${index + 1}. maç ölüm`} value={draft.deaths} data-verify-deaths onChange={(event) => set(index, 'deaths', event.target.value)} />
                  </td>
                  <td>
                    <input type="text" inputMode="decimal" aria-label={`${index + 1}. maç HS yüzdesi`} value={draft.hs} data-verify-hs onChange={(event) => set(index, 'hs', event.target.value)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {invalid ? (
          <p className="message" data-verify-invalid>
            Öldürme ve ölüm {VERIFY.COUNT_RANGE[0]}–{VERIFY.COUNT_RANGE[1]} arası tam sayı, HS% 0–100 arası bir sayı olmalı; okunamayan alanlar hesaba girmedi.
          </p>
        ) : null}
        <Field label="Not (isteğe bağlı)">
          <input type="text" value={note} data-verify-note onChange={(event) => { setStatus(null); setNote(event.target.value); }} />
        </Field>

        <h3>Yan yana</h3>
        <SummaryTable summary={summary} />
        <p data-verify-conclusion>{conclusionText(summary)}</p>
        <p className="note">
          Aralıklar yalnızca sayıların kendi şansını hesaba katar (öldürme ve ölümler bağımsız olaylar sayılır); gerçek belirsizlik en az bu kadardır. HS%, öldürme sayısıyla
          ağırlıklı ortalamadır.
        </p>
        <div className="actions">
          <button
            type="button"
            className="button-primary"
            data-verify-save
            disabled={!changed || invalid}
            onClick={() => {
              void onSave({ ...typed, updatedAt: isoNow() }).then(
                () => setStatus('Kaydedildi.'),
                (error: unknown) => setStatus(`Kaydedilemedi: ${errorText(error)}`),
              );
            }}
          >
            Kaydet
          </button>
          <button type="button" data-verify-delete onClick={onDelete}>
            Bu doğrulamayı sil
          </button>
          {status ? (
            <span className="saved" data-verify-status>
              {status}
            </span>
          ) : changed ? (
            <span className="message">Kaydedilmemiş değişiklik var.</span>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export function VerifyScreen({ profile, blocks, sessions, testMode, onRuns }: VerifyScreenProps): ReactNode {
  const { settings } = profile;
  const { data } = useSessionData(profile.id, sessions, blocks, testMode);
  const result = useMemo(() => (data ? profileEstimate(data.sessions, data.blocks, profile.weights ?? SCORING.WEIGHTS) : null), [data, profile.weights]);
  const proposed = useMemo(() => proposedSides(result, startingSensitivity(settings)), [result, settings]);
  const [aText, setAText] = useState<string | null>(null);
  const [bText, setBText] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const runs = profile.verifications ?? [];

  // Until something is typed, the fields follow what the result proposes.
  const a = parseNumber(aText ?? String(proposed.a));
  const b = parseNumber(bText ?? (proposed.b === null ? '' : String(proposed.b)));
  const inRange = (value: number): boolean => value >= SETUP.SENSITIVITY_RANGE[0] && value <= SETUP.SENSITIVITY_RANGE[1];
  const valid = inRange(a) && inRange(b) && a !== b;

  const start = (): void => {
    if (!valid) return;
    setMessage(null);
    void onRuns((old) => [newRun(crypto.randomUUID(), isoNow(), a, b), ...old]).then(
      () => {
        setAText(null);
        setBText(null);
      },
      (error: unknown) => setMessage(`Kaydedilemedi: ${errorText(error)}`),
    );
  };

  return (
    <div className="screen" data-verify-screen>
      <Card title="CS2’de doğrulama">
        <p>
          Tarayıcı testi nişan almanın yalnızca bir bölümünü ölçer; sekmeyi (recoil), hareketi ve oyunun kendi gecikmesini ölçmez. Bir sens’i gerçekten değiştirmeden önce oyunda
          dene. Uygulama oyundan hiçbir veri okumaz: sonuçları skor tablosundan sen yazarsın.
        </p>
        <ol className="steps">
          <li>
            Aynı gün, aynı deathmatch kipinde ve ısındıktan sonra {VERIFY.ORDER.length} maç oyna; her biri {VERIFY.MATCH_MINUTES} dakika. Sıra {VERIFY.ORDER.join('-')}: A mevcut
            sens’in, B denediğin sens.
          </li>
          <li>Bu sıra, ısınma ya da yorulma gibi düzenli bir kaymayı iki sens’e eşit dağıtır.</li>
          <li>Maçlar arasında yalnızca sens’i değiştir (aşağıdaki konsol komutlarıyla); başka hiçbir ayara dokunma.</li>
          <li>Her maçın sonunda skor tablosundaki öldürme, ölüm ve HS% değerlerini aşağıdaki forma yaz.</li>
        </ol>
        <div className="grid grid-narrow grid-top">
          <Field label="A · mevcut sens" error={inRange(a) ? null : 'Geçerli bir sens gir.'}>
            <input type="text" inputMode="decimal" value={aText ?? String(proposed.a)} data-verify-a onChange={(event) => setAText(event.target.value)} />
          </Field>
          <Field label="B · denenecek sens" error={inRange(b) ? (a === b ? 'A’dan farklı olmalı.' : null) : 'Geçerli bir sens gir.'}>
            <input type="text" inputMode="decimal" value={bText ?? (proposed.b === null ? '' : String(proposed.b))} data-verify-b onChange={(event) => setBText(event.target.value)} />
          </Field>
        </div>
        <p className="note" data-verify-proposal>
          {proposed.why}
          {valid ? ` A: ${num(cmPer360(settings.declaredDpi, a, settings.mYaw), 1)} cm/360, B: ${num(cmPer360(settings.declaredDpi, b, settings.mYaw), 1)} cm/360.` : ''}
        </p>
        <div className="actions">
          <button type="button" className="button-primary" data-verify-start disabled={!valid} onClick={start}>
            Yeni doğrulama başlat
          </button>
          {message ? <span className="message">{message}</span> : null}
        </div>
      </Card>

      {runs.map((run) => (
        <RunCard
          key={run.id}
          run={run}
          dpi={settings.declaredDpi}
          mYaw={settings.mYaw}
          onSave={(next) => onRuns((old) => old.map((entry) => (entry.id === next.id ? next : entry)))}
          onDelete={() => {
            if (window.confirm(`${localTime(run.createdAt)} tarihli doğrulama kaydı silinsin mi? Bu geri alınamaz.`)) void onRuns((old) => old.filter((entry) => entry.id !== run.id));
          }}
        />
      ))}
    </div>
  );
}
