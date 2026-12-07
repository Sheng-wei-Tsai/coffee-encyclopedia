import LatteStage, { type LatteStageProps } from './latte-stage';

export type { LatteInputs, LatteStageProps, LatteStats } from './latte-stage';

/** Native: Skia is available synchronously. */
export function LatteCup(props: LatteStageProps) {
  return <LatteStage {...props} />;
}
