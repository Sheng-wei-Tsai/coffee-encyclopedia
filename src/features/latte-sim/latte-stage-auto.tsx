import { useCallback, useState } from 'react';

import LatteStage from './latte-stage';
import LatteStageGpu from './latte-stage-gpu';
import type { LatteStageProps } from './latte-types';

/** GPU solver when the device can run it, the CPU solver otherwise. */
export default function LatteStageAuto(props: LatteStageProps) {
  const [engine, setEngine] = useState<'gpu' | 'cpu'>('gpu');
  const onUnsupported = useCallback((reason: string) => {
    console.warn(`Latte GPU solver unavailable, using CPU: ${reason}`);
    setEngine('cpu');
  }, []);
  if (engine === 'cpu') return <LatteStage {...props} />;
  return <LatteStageGpu {...props} onUnsupported={onUnsupported} />;
}
