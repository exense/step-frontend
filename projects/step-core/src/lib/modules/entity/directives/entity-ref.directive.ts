import { Directive, effect, forwardRef, inject, Injector, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';
import { EntityRefService } from '../injectables/entity-ref.service';

@Directive({
  selector: '[stepEntityRef]',
  // Explains the actions disabled on a read-only entity: a disabled button shows no tooltip of its own
  hostDirectives: [MatTooltip],
  providers: [
    {
      provide: EntityRefService,
      useExisting: forwardRef(() => EntityRefDirective),
    },
  ],
  exportAs: 'EntityRef',
})
export class EntityRefDirective<E extends { attributes?: Record<string, string> }> implements EntityRefService<E> {
  readonly _injector = inject(Injector);
  readonly entity = input<E>(undefined, { alias: 'stepEntityRef' });

  readonly currentEntity = this.entity;

  private _tooltip = inject(MatTooltip, { self: true });

  private effectReadOnlyTooltip = effect(() => {
    const customFields = (this.entity() as { customFields?: Record<string, unknown> } | undefined)?.customFields;
    if (customFields?.['readOnly'] === true) {
      const reason = customFields['readOnlyReason'] as string | undefined;
      this._tooltip.message = reason ? `Read-only. ${reason}` : 'This entity is read-only.';
    } else {
      this._tooltip.message = '';
    }
  });

  constructor() {
    // Above, so that it does not cover the tooltips of the actions, shown below
    this._tooltip.position = 'above';
  }
}
