export interface VizEngine {
  resize: () => void;
  start: (asStill?: boolean) => void;
  stop: () => void;
  destroy?: () => void;
}

export interface VizModule {
  readonly make?: (...args: Array<never>) => VizEngine | void;
}

export function boot(
  canvas: HTMLCanvasElement,
  modulePromise: Promise<VizModule>,
  onReady: () => void,
  isActive: () => boolean
): Promise<VizEngine | null>;
