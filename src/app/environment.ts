/** Facts about the browser and display for the info panel and the report (spec section 9.6). */
import { measureClockStepMs } from '../core/stats';
import type { Engine, GpuInfo } from '../render/engine';

export interface EnvironmentInfo {
  userAgent: string;
  language: string;
  crossOriginIsolated: boolean;
  devicePixelRatio: number;
  screen: {
    width: number;
    height: number;
    /** True when more than one display is active; null when the browser does not say. */
    isExtended: boolean | null;
  };
  /** Smallest step of performance.now(), in ms. */
  clockStepMs: number | null;
  gpu: GpuInfo | null;
  hardwareConcurrency: number;
}

export function collectEnvironment(engine: Engine | null): EnvironmentInfo {
  const extended = (window.screen as Screen & { isExtended?: boolean }).isExtended;
  return {
    userAgent: navigator.userAgent,
    language: navigator.language,
    crossOriginIsolated: window.crossOriginIsolated === true,
    devicePixelRatio: window.devicePixelRatio,
    screen: {
      width: window.screen.width,
      height: window.screen.height,
      isExtended: typeof extended === 'boolean' ? extended : null,
    },
    clockStepMs: measureClockStepMs(() => performance.now()),
    gpu: engine ? engine.gpuInfo() : null,
    hardwareConcurrency: navigator.hardwareConcurrency,
  };
}

/** True when the renderer string names Intel graphics and no dedicated card. */
export function isIntegratedIntelGpu(renderer: string): boolean {
  return /intel/i.test(renderer) && !/nvidia|geforce|radeon|\bamd\b/i.test(renderer);
}

/** True when the renderer is a software rasterizer, which cannot hold the display's refresh rate. */
export function isSoftwareGpu(renderer: string): boolean {
  return /swiftshader|llvmpipe|software|basic render/i.test(renderer);
}
