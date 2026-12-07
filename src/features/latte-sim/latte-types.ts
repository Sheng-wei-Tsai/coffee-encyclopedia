export interface LatteInputs {
  /** Pitcher height 0 (low) – 1 (high). */
  height: number;
  /** Flow 0–1. */
  flow: number;
  /** Cup tilt as gravity on the surface, cup-widths/s². */
  gravity: { x: number; y: number };
}

export interface LatteStats {
  fps: number;
  /** Average simulation + draw-call time per frame on the JS thread, ms. */
  simMs: number;
  fill: number;
  full: boolean;
  /** Which solver is running. */
  engine: 'gpu' | 'cpu';
}

export interface LatteStageProps {
  /** Read every frame; mutate `.current` instead of re-rendering. */
  inputs: { current: LatteInputs };
  /** Change to start a new cup. */
  resetToken: number;
  onStats: (stats: LatteStats) => void;
  /** Page colour behind the cup (the GPU stage paints it around the liquid). */
  background: string;
}

/** Outer lip radius for a stage of this size; leaves room for the table shadow. */
export function cupLayout(width: number, height: number) {
  const rim = Math.max(Math.min(width, height) / 2 / 1.2, 0);
  const wallR = rim * 0.9;
  return { cx: width / 2, cy: height / 2, rim, wallR, streamR: Math.max(wallR * 0.045, 4) };
}

/** The surface rises up the wall as the cup fills. */
export const surfaceRadius = (wallR: number, fill: number) => wallR * (0.8 + 0.2 * fill);
