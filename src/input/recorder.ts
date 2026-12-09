/**
 * Browser side of the mouse input: the raw pointer lock and the event listeners (spec section 7).
 * All processing happens in InputCore; this file only reads the events.
 */
import { InputCore, type MoveInfo, type PointerLike } from './inputCore';

export type LockOutcome =
  /** The browser granted a lock with unadjusted (raw) movement. */
  | { kind: 'raw' }
  /** NotSupportedError: this browser or system cannot give raw input. */
  | { kind: 'unsupported'; message: string }
  /** The browser took the request without confirming anything, so raw input cannot be assumed. */
  | { kind: 'unverified' }
  /** Any other failure, for example a request made too soon after Esc. Worth another try. */
  | { kind: 'error'; name: string; message: string };

/**
 * Ask for a raw pointer lock. Must be called from a user gesture; the request itself is
 * made synchronously, before the first await.
 */
export function requestRawLock(element: HTMLElement): Promise<LockOutcome> {
  let pending: unknown;
  try {
    pending = element.requestPointerLock({ unadjustedMovement: true });
  } catch (error) {
    return Promise.resolve(describeLockError(error));
  }
  if (!(pending instanceof Promise)) return Promise.resolve({ kind: 'unverified' });
  return pending.then(
    (): LockOutcome => ({ kind: 'raw' }),
    (error: unknown): LockOutcome => describeLockError(error),
  );
}

function describeLockError(error: unknown): LockOutcome {
  const name = error instanceof Error ? error.name : 'Error';
  const message = error instanceof Error ? error.message : String(error);
  if (name === 'NotSupportedError') return { kind: 'unsupported', message };
  return { kind: 'error', name, message };
}

export interface ButtonInfo {
  type: 'down' | 'up';
  /** Timestamp of the event. */
  t: number;
  /** performance.now() when the handler ran. */
  now: number;
  /** Number of log entries delivered before this event. */
  logIndex: number;
}

const NO_EVENTS: readonly PointerLike[] = [];
const LEFT_BUTTON = 0;
const LEFT_BUTTON_MASK = 1;

export class Recorder {
  /** Events are read only while this is true; the runner sets it once lock and fullscreen are held. */
  enabled = false;
  onMove: ((move: MoveInfo) => void) | null = null;
  /** Left button only. */
  onButton: ((button: ButtonInfo) => void) | null = null;

  constructor(
    private readonly target: HTMLElement,
    readonly core: InputCore = new InputCore(),
  ) {
    target.addEventListener('pointermove', this.handleMove);
    target.addEventListener('pointerdown', this.handleDown);
    target.addEventListener('pointerup', this.handleUp);
  }

  dispose(): void {
    this.target.removeEventListener('pointermove', this.handleMove);
    this.target.removeEventListener('pointerdown', this.handleDown);
    this.target.removeEventListener('pointerup', this.handleUp);
  }

  private readonly handleMove = (event: PointerEvent): void => {
    const now = performance.now();
    if (!this.enabled) return;
    // With another button already held, the left button changing state arrives as a pointermove.
    if (event.button === LEFT_BUTTON) {
      this.emitButton((event.buttons & LEFT_BUTTON_MASK) !== 0 ? 'down' : 'up', event.timeStamp, now);
    }
    const subs = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : NO_EVENTS;
    const move = this.core.processMove(event, subs, now);
    this.onMove?.(move);
  };

  private readonly handleDown = (event: PointerEvent): void => {
    const now = performance.now();
    if (!this.enabled || event.button !== LEFT_BUTTON) return;
    this.emitButton('down', event.timeStamp, now);
  };

  private readonly handleUp = (event: PointerEvent): void => {
    const now = performance.now();
    if (!this.enabled || event.button !== LEFT_BUTTON) return;
    this.emitButton('up', event.timeStamp, now);
  };

  private emitButton(type: ButtonInfo['type'], t: number, now: number): void {
    this.onButton?.({ type, t, now, logIndex: this.core.log.length });
  }
}
