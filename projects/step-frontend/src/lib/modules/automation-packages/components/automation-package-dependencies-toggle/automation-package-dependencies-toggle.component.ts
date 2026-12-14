import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { StepCoreModule } from '@exense/step-core';
import { AutomationPackageEntitiesScopeService } from '../../injectables/automation-package-entities-scope.service';

/**
 * Toggle of the dialog showing the entities of an automation package: shows the entities of its dependencies too.
 * Placed in the filter row of the entity tables, shown only for an automation package declaring dependencies.
 */
@Component({
  selector: 'step-automation-package-dependencies-toggle',
  imports: [StepCoreModule],
  templateUrl: './automation-package-dependencies-toggle.component.html',
  styleUrl: './automation-package-dependencies-toggle.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationPackageDependenciesToggleComponent {
  // Set by the dialog showing the entities of an automation package, absent elsewhere
  protected readonly _scope = inject(AutomationPackageEntitiesScopeService, { optional: true });
}
