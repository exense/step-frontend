import { Component, computed, inject, signal } from '@angular/core';
import {
  AugmentedParametersService,
  CustomComponent,
  STORE_ALL,
  tableColumnsConfigProvider,
  tablePersistenceConfigProvider,
  TablePersistenceStateService,
} from '@exense/step-core';
import { ParameterModule } from '../../../parameter/parameter.module';
import { AutomationPackageDependencyLinkComponent } from '../automation-package-dependency-link/automation-package-dependency-link.component';
import { AutomationPackageDependenciesToggleComponent } from '../automation-package-dependencies-toggle/automation-package-dependencies-toggle.component';
import { AutomationPackageEntitiesScopeService } from '../../injectables/automation-package-entities-scope.service';
import { StepCommonModule } from '../../../_common/step-common.module';

@Component({
  selector: 'step-table-parameters',
  imports: [
    AutomationPackageDependenciesToggleComponent,
    AutomationPackageDependencyLinkComponent,
    StepCommonModule,
    ParameterModule,
  ],
  templateUrl: './table-parameters.component.html',
  styleUrl: './table-parameters.component.scss',
  providers: [
    tablePersistenceConfigProvider('automationPackageParameters', STORE_ALL),
    TablePersistenceStateService,
    tableColumnsConfigProvider({
      entityTableRemoteId: 'automationPackageParameters',
      entityScreenDefaultVisibleFields: ['attributes.name'],
      customColumnOptions: ['noEditorLink', 'noDescriptionHint'],
    }),
  ],
})
export class TableParametersComponent implements CustomComponent {
  private _parametersApi = inject(AugmentedParametersService);

  private readonly automationPackageId = signal<string | undefined>(undefined);

  // Set by the dialog showing the entities of an automation package, absent elsewhere
  private _scope = inject(AutomationPackageEntitiesScopeService, { optional: true });

  /**
   * The automation packages whose entities are shown: the one of the context, and its dependencies if the dialog
   * shows them
   */
  private readonly automationPackageIds = computed(() => {
    const automationPackageId = this.automationPackageId();
    const scopeIds = this._scope?.automationPackageIds();
    if (!automationPackageId) {
      return [];
    }
    return scopeIds?.includes(automationPackageId) ? scopeIds : [automationPackageId];
  });

  protected readonly tableParams = computed(() => this._scope?.tableParams());

  protected readonly dataSource = computed(() => {
    const automationPackageIds = this.automationPackageIds();
    if (!automationPackageIds.length) {
      return undefined;
    }
    return this._parametersApi.createDataSource(automationPackageIds);
  });

  context?: string;

  contextChange(previousContext?: string, currentContext?: string): void {
    this.automationPackageId.set(currentContext);
  }
}
