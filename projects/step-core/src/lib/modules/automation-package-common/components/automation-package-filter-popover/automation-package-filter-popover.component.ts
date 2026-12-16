import { AfterViewInit, Component, computed, EventEmitter, inject, signal } from '@angular/core';
import {
  AUTOMATION_PACKAGE_TABLE_PARAMS_TYPE,
  AugmentedAutomationPackagesService,
  AutomationPackage,
  AutomationPackageTableParameters,
  TableParameters,
} from '../../../../client/step-client-module';
import { entitySelectionStateProvider, EntitySelectionStateUpdatable } from '../../../entities-selection';
import { IDE_MODE } from '../../../basics/step-basics.module';
import {
  tablePersistenceConfigProvider,
  tableColumnsConfigProvider,
  TablePersistenceStateService,
} from '../../../table/table.module';
import { toObservable } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';

@Component({
  selector: 'step-automation-package-filter-popover',
  templateUrl: './automation-package-filter-popover.component.html',
  styleUrls: ['./automation-package-filter-popover.component.scss'],
  providers: [
    tableColumnsConfigProvider(null),
    tablePersistenceConfigProvider('automationPackageFilter', {
      storePagination: false,
      storeSort: false,
      storeSearch: false,
    }),
    TablePersistenceStateService,
    ...entitySelectionStateProvider<string, AutomationPackage>('id'),
  ],
  standalone: false,
})
export class AutomationPackageFilterPopoverComponent implements AfterViewInit {
  private _selectionState =
    inject<EntitySelectionStateUpdatable<string, AutomationPackage>>(EntitySelectionStateUpdatable);

  protected _dataSource = inject(AugmentedAutomationPackagesService).createDataSource();

  readonly selected$ = toObservable(this._selectionState.selectedKeys).pipe(map((selected) => Array.from(selected)));

  readonly cleared = new EventEmitter<void>();

  /**
   * The automation package whose dependencies are listed too, for tables showing their entities
   */
  readonly dependenciesOf = signal<string | undefined>(undefined);

  // In Step Studio, the automation packages are the dependencies of the open package, which has no id
  private _isIdeMode = inject(IDE_MODE);

  protected readonly tableParams = computed<TableParameters | undefined>(() => {
    const automationPackageId = this.dependenciesOf();
    if (automationPackageId) {
      return {
        type: AUTOMATION_PACKAGE_TABLE_PARAMS_TYPE,
        includeDependencies: false,
        automationPackageId,
      } as AutomationPackageTableParameters;
    } else if (this._isIdeMode) {
      return AugmentedAutomationPackagesService.INCLUDING_DEPENDENCIES_TABLE_PARAMS;
    } else {
      return undefined;
    }
  });

  private preselectedIds?: string[];
  private isInitialised = false;

  ngAfterViewInit(): void {
    this.isInitialised = true;
    if (this.preselectedIds) {
      this._selectionState.updateSelection({ keys: this.preselectedIds });
      this.preselectedIds = undefined;
    }
  }

  select(ids: string[]): void {
    if (!this.isInitialised) {
      this.preselectedIds = ids;
      return;
    }
    this._selectionState.updateSelection({ keys: ids });
  }

  protected clearSelection($event?: MouseEvent): void {
    if ($event) {
      $event.preventDefault();
    }

    this._selectionState.updateSelection({ keys: [] });
    setTimeout(() => {
      this.cleared.emit();
    }, 200);
  }
}
