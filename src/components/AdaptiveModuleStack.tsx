import type { ReactNode } from 'react';
import { Fragment } from 'react';
import type { UiAdaptationState } from '../types/fitness';
import { sortItemsByUiAdaptation } from '../utils/adaptiveUiEngine';

export interface AdaptiveModuleStackItem {
  id: string;
  node: ReactNode;
}

interface AdaptiveModuleStackProps {
  items: AdaptiveModuleStackItem[];
  adaptation?: UiAdaptationState | null;
  className?: string;
}

/**
 * Reorders sibling module cards inside a tab according to the user's
 * behavioral UI adaptation state (enabled / lockedLayout / personal score).
 * Preserves each item's React key so local component state stays intact.
 */
export function AdaptiveModuleStack({
  items,
  adaptation,
  className = 'space-y-6',
}: AdaptiveModuleStackProps) {
  const ordered = sortItemsByUiAdaptation(items, (item) => item.id, adaptation);

  return (
    <div className={className}>
      {ordered.map((item) => (
        <Fragment key={item.id}>{item.node}</Fragment>
      ))}
    </div>
  );
}
