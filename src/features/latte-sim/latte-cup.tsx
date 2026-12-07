import LatteStageAuto from './latte-stage-auto';
import type { LatteStageProps } from './latte-types';

export type { LatteInputs, LatteStageProps, LatteStats } from './latte-types';

/** Native: Skia is available synchronously. */
export function LatteCup(props: LatteStageProps) {
  return <LatteStageAuto {...props} />;
}
