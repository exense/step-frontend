import { DestroyRef, inject, Provider } from '@angular/core';
import { EntitySelectionState, EntitySelectionStateUpdatable } from './entity-selection-state';
import { EntitySelectionStateImpl } from './entity-selection-state-impl';

/**
 * @param isSelectable decides which entities can be selected, all by default
 */
export const entitySelectionStateProvider = <KEY, ENTITY>(
  selectionKeyProperty: string,
  isSelectable?: (entity: ENTITY) => boolean,
): Provider[] => [
  {
    provide: EntitySelectionStateUpdatable<KEY, ENTITY>,
    useFactory: () => {
      const destroyRef = inject(DestroyRef);
      const instance = new EntitySelectionStateImpl<KEY, ENTITY>();
      instance.setup(selectionKeyProperty, isSelectable);
      destroyRef.onDestroy(() => instance.ngOnDestroy());
      return instance;
    },
  },
  {
    provide: EntitySelectionState<KEY, ENTITY>,
    useExisting: EntitySelectionStateUpdatable<KEY, ENTITY>,
  },
];
