import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { StepCoreModule } from '@exense/step-core';
import { AutomationPackageEntitiesScopeService } from '../../injectables/automation-package-entities-scope.service';

/**
 * A plan, keyword or parameter, linked to its automation package
 */
interface AutomationPackageEntity {
  readonly customFields?: { automationPackageId?: string };
}

/**
 * Cell of the entity tables in the dialog showing the entities of an automation package: for an entity of one of its
 * dependencies, the name of this dependency. A click shows the entities of the dependency in the dialog.
 */
@Component({
  selector: 'step-automation-package-dependency-link',
  imports: [StepCoreModule],
  templateUrl: './automation-package-dependency-link.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationPackageDependencyLinkComponent {
  // Set by the dialog showing the entities of an automation package, absent elsewhere
  private _scope = inject(AutomationPackageEntitiesScopeService, { optional: true });

  readonly entity = input<AutomationPackageEntity | undefined>();

  protected readonly dependency = computed(() => {
    const automationPackageId = this.entity()?.customFields?.automationPackageId;
    if (!automationPackageId || automationPackageId === this._scope?.automationPackageId()) {
      return undefined;
    }
    return this._scope?.dependencies().find((dependency) => dependency.id === automationPackageId);
  });

  protected open(): void {
    const dependency = this.dependency();
    if (dependency) {
      this._scope?.requestOpen(dependency);
    }
  }
}
