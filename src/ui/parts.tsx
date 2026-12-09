/** Small shared pieces of the interface. */
import { useState, type ReactNode } from 'react';
import type { CheckState } from '../calibration/checks';

const STATE_TEXT: Record<CheckState, string> = {
  pass: 'Geçti',
  warn: 'Uyarı',
  fail: 'Geçmedi',
  pending: 'Bekliyor',
  inconclusive: 'Belirsiz',
};

export function Pill({ state, text }: { state: CheckState; text?: string }): ReactNode {
  return <span className={`pill pill-${state}`}>{text ?? STATE_TEXT[state]}</span>;
}

export function Field(props: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode }): ReactNode {
  return (
    <label className={`field${props.error ? ' field-error' : ''}`}>
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.error ? <span className="field-message">{props.error}</span> : null}
      {props.hint ? <span className="field-hint">{props.hint}</span> : null}
    </label>
  );
}

export function Card(props: { title: string; state?: CheckState; stateText?: string; children: ReactNode }): ReactNode {
  return (
    <section className="card">
      <header className="card-header">
        <h2>{props.title}</h2>
        {props.state ? <Pill state={props.state} text={props.stateText} /> : null}
      </header>
      {props.children}
    </section>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for when the clipboard API refuses: select the text in a temporary field.
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

export function CopyButton({ text, label = 'Kopyala' }: { text: () => string; label?: string }): ReactNode {
  const [status, setStatus] = useState<'idle' | 'done' | 'failed'>('idle');
  const onClick = (): void => {
    void copyText(text()).then((ok) => {
      setStatus(ok ? 'done' : 'failed');
      window.setTimeout(() => setStatus('idle'), 2000);
    });
  };
  return (
    <button type="button" className="button-small" onClick={onClick}>
      {status === 'done' ? 'Kopyalandı' : status === 'failed' ? 'Kopyalanamadı' : label}
    </button>
  );
}

/** A console command to be typed into CS2 by hand, with a copy button. */
export function Command({ text }: { text: string }): ReactNode {
  return (
    <span className="command">
      <code>{text}</code>
      <CopyButton text={() => text} />
    </span>
  );
}

/** Numbers are shown with a decimal point, as in the game console. */
export function num(value: number | null | undefined, decimals: number): string {
  return value === null || value === undefined || !Number.isFinite(value) ? '—' : value.toFixed(decimals);
}

/** Parses what the user typed; a decimal comma is accepted. Returns NaN for anything else. */
export function parseNumber(text: string): number {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '' || !/^-?\d*\.?\d+$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}
