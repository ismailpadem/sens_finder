/**
 * CS2 verification log (spec section 14): the current sensitivity (A) and the one being tried (B)
 * are played in the game in the order A-B-B-A, ten minutes of deathmatch each, and the kills,
 * deaths and headshot share of every match are typed in by hand. The app reads nothing from the
 * game; it only puts the two sensitivities side by side.
 *
 * Four matches are a small sample. The intervals given here count only the chance in the
 * counts themselves (kills and deaths as counts of independent events); opponents, spawns and
 * the form of the day come on top, so the true uncertainty is at least this wide.
 */
import { VERIFY } from '../config';

export type VerificationSide = 'A' | 'B';

export interface VerificationMatch {
  kills: number | null;
  deaths: number | null;
  /** Share of the kills that were headshots, 0–100, as the game shows it. */
  hsPercent: number | null;
}

export interface VerificationRun {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** A: the sensitivity in use. B: the one being tried. */
  sensA: number;
  sensB: number;
  /** One entry per match, in the order of VERIFY.ORDER. */
  matches: VerificationMatch[];
  note: string;
}

export const emptyMatch = (): VerificationMatch => ({ kills: null, deaths: null, hsPercent: null });

export function newRun(id: string, now: string, sensA: number, sensB: number): VerificationRun {
  return { id, createdAt: now, updatedAt: now, sensA, sensB, matches: VERIFY.ORDER.map(emptyMatch), note: '' };
}

/** A match counts once its kills and deaths are typed in; the headshot share may be missing. */
export const matchEntered = (match: VerificationMatch): boolean => match.kills !== null && match.deaths !== null;

export interface SideSummary {
  side: VerificationSide;
  sens: number;
  /** Matches of this side that were typed in. */
  matches: number;
  kills: number;
  deaths: number;
  /** null when no death was recorded. */
  kd: number | null;
  killsPerMatch: number | null;
  /** Headshot share of all kills of this side, 0–100; null when it was not typed in for every match with kills. */
  hsPercent: number | null;
}

export interface Difference {
  /** B against A. */
  value: number;
  interval: [number, number];
}

export interface RunSummary {
  a: SideSummary;
  b: SideSummary;
  /** All four matches are typed in. */
  complete: boolean;
  /** Both sides have the same number of matches: only then are they compared. */
  balanced: boolean;
  /** K/D of B over K/D of A, minus one: 0.08 is 8% better. */
  kd: Difference | null;
  /** Kills of B over kills of A, minus one. */
  kills: Difference | null;
  /** Headshot share of B minus that of A, in percentage points. */
  hs: Difference | null;
}

function sideOf(run: VerificationRun, side: VerificationSide): SideSummary {
  const own = run.matches.filter((match, i) => VERIFY.ORDER[i] === side && matchEntered(match));
  const kills = own.reduce((sum, match) => sum + match.kills!, 0);
  const deaths = own.reduce((sum, match) => sum + match.deaths!, 0);
  const withKills = own.filter((match) => match.kills! > 0);
  const hsKnown = withKills.length > 0 && withKills.every((match) => match.hsPercent !== null);
  return {
    side,
    sens: side === 'A' ? run.sensA : run.sensB,
    matches: own.length,
    kills,
    deaths,
    kd: deaths > 0 ? kills / deaths : null,
    killsPerMatch: own.length > 0 ? kills / own.length : null,
    hsPercent: hsKnown ? withKills.reduce((sum, match) => sum + match.kills! * match.hsPercent!, 0) / kills : null,
  };
}

/** A ratio of counts, minus one, with the interval that the chance in the counts alone gives. */
function ratio(value: number, relativeVariance: number): Difference {
  const half = VERIFY.INTERVAL_Z * Math.sqrt(relativeVariance);
  const log = Math.log(value);
  return { value: value - 1, interval: [Math.exp(log - half) - 1, Math.exp(log + half) - 1] };
}

export function summarizeRun(run: VerificationRun): RunSummary {
  const a = sideOf(run, 'A');
  const b = sideOf(run, 'B');
  const balanced = a.matches > 0 && a.matches === b.matches;
  const counted = balanced && a.kills > 0 && b.kills > 0;
  let hs: Difference | null = null;
  if (counted && a.hsPercent !== null && b.hsPercent !== null) {
    const pa = a.hsPercent / 100;
    const pb = b.hsPercent / 100;
    const half = VERIFY.INTERVAL_Z * Math.sqrt((pa * (1 - pa)) / a.kills + (pb * (1 - pb)) / b.kills) * 100;
    hs = { value: b.hsPercent - a.hsPercent, interval: [b.hsPercent - a.hsPercent - half, b.hsPercent - a.hsPercent + half] };
  }
  return {
    a,
    b,
    complete: run.matches.length === VERIFY.ORDER.length && run.matches.every(matchEntered),
    balanced,
    kd: counted && a.kd !== null && b.kd !== null ? ratio(b.kd / a.kd, 1 / a.kills + 1 / b.kills + 1 / a.deaths + 1 / b.deaths) : null,
    kills: counted ? ratio(b.kills / a.kills, 1 / a.kills + 1 / b.kills) : null,
    hs,
  };
}

/** A count typed into the form: a whole number within VERIFY.COUNT_RANGE, or nothing yet. */
export function parseCount(text: string): number | null | 'invalid' {
  const cleaned = text.trim();
  if (cleaned === '') return null;
  if (!/^\d+$/.test(cleaned)) return 'invalid';
  const value = Number(cleaned);
  return value >= VERIFY.COUNT_RANGE[0] && value <= VERIFY.COUNT_RANGE[1] ? value : 'invalid';
}

/** A headshot share typed into the form: 0–100, a decimal comma and a percent sign are accepted. */
export function parseShare(text: string): number | null | 'invalid' {
  const cleaned = text.trim().replace('%', '').trim().replace(',', '.');
  if (cleaned === '') return null;
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return 'invalid';
  const value = Number(cleaned);
  return value >= 0 && value <= 100 ? value : 'invalid';
}
