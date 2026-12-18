import { Component, computed, effect, forwardRef, inject, OnInit, signal, viewChild } from '@angular/core';
import {
  AUTOMATION_PACKAGE_TABLE_PARAMS_TYPE,
  AugmentedAutomationPackagesService,
  AutomationPackage,
  AutomationPackageTableParameters,
  DateFormat,
  DialogParentService,
  EntityRefDirective,
  entitySelectionStateProvider,
  StepCoreModule,
  STORE_ALL,
  tableColumnsConfigProvider,
  TableComponent,
  tablePersistenceConfigProvider,
  AutomationPackagePermission,
} from '@exense/step-core';
import { AP_ENTITY_ID } from '../../types/constants';
import { AutomationPackagesActionsService } from '../../injectables/automation-packages-actions.service';
import { map, Observable, of } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { fromPromise } from 'rxjs/internal/observable/innerFrom';
import { ExecutionModule } from '../../../execution/execution.module';

@Component({
  selector: 'step-automation-package-list',
  templateUrl: './automation-package-list.component.html',
  styleUrls: ['./automation-package-list.component.scss'],
  providers: [
    tableColumnsConfigProvider({
      entityTableRemoteId: AugmentedAutomationPackagesService.AUTOMATION_PACKAGE_TABLE_ID,
    }),
    tablePersistenceConfigProvider('automationPackagesList', STORE_ALL),
    // The automation package dependencies are managed through the packages declaring them: no bulk operation
    ...entitySelectionStateProvider<string, AutomationPackage>(
      'id',
      (automationPackage) => !automationPackage.dependencyInfo,
    ),
    {
      provide: DialogParentService,
      useExisting: forwardRef(() => AutomationPackageListComponent),
    },
  ],
  imports: [StepCoreModule, ExecutionModule, EntityRefDirective],
})
export class AutomationPackageListComponent implements OnInit, DialogParentService {
  private _actions = inject(AutomationPackagesActionsService);
  private _router = inject(Router);
  private _activatedRoute = inject(ActivatedRoute);

  readonly _dataSource = inject(AugmentedAutomationPackagesService).createDataSource();

  readonly ENTITY_ID = AP_ENTITY_ID;

  readonly AutomationPackagePermission = AutomationPackagePermission;

  protected isReady = false;

  protected readonly showDependencies = signal(false);

  protected readonly tableParams = computed<AutomationPackageTableParameters>(() => ({
    type: AUTOMATION_PACKAGE_TABLE_PARAMS_TYPE,
    includeDependencies: this.showDependencies(),
  }));

  protected readonly dependencyRowClass = (automationPackage: AutomationPackage): string | undefined =>
    automationPackage.dependencyInfo ? 'dependency-row' : undefined;

  private automationPackageName?: string;

  private readonly table = viewChild('table', { read: TableComponent<AutomationPackage> });

  private effectTableChange = effect(() => {
    const table = this.table();
    if (table && this.automationPackageName) {
      // An exact match, shown in the search field of the name column, which can reset it
      table?.onSearch('name', this.automationPackageName, false);
      this.automationPackageName = undefined;
    }
  });

  readonly returnParentUrl = this._actions.rootUrl;

  dialogSuccessfullyClosed(): void {
    this._dataSource.reload();
  }

  ngOnInit(): void {
    this.getAutomationPackageNameFilter().subscribe(({ automationPackageName, showDependencies }) => {
      this.automationPackageName = automationPackageName;
      this.showDependencies.set(showDependencies);
      this.isReady = true;
    });
  }

  protected createPackage(): void {
    this._actions.createAutomationPackage();
  }

  protected executePackage(automationPackage: AutomationPackage): void {
    this._actions.executeAutomationPackage(automationPackage);
  }

  protected editPackage(automationPackage: AutomationPackage): void {
    this._actions.editAutomationPackage(automationPackage);
  }

  protected showEntities(automationPackage: AutomationPackage, tab?: string): void {
    this._actions.showAutomationPackageEntities(automationPackage, tab);
  }

  protected deletePackage(automationPackage: AutomationPackage): void {
    this._actions.deleteAutomationPackage(automationPackage).subscribe((isSuccess) => {
      if (isSuccess) {
        this._dataSource.reload();
      }
    });
  }

  protected refreshPackage(automationPackage: AutomationPackage): void {
    this._actions.refreshAutomationPackage(automationPackage).subscribe((isSuccess) => {
      if (isSuccess) {
        this._dataSource.reload();
      }
    });
  }

  protected openLibraries(): void {
    this._router.navigate(['..', 'libraries'], { relativeTo: this._activatedRoute });
  }

  private getAutomationPackageNameFilter(): Observable<{
    automationPackageName?: string;
    showDependencies: boolean;
  }> {
    const queryParams = this._activatedRoute.snapshot.queryParams;
    const automationPackageName = queryParams?.['automationPackageName'];
    const showDependencies = queryParams?.['showDependencies'] === 'true';
    if (!automationPackageName) {
      return of({ showDependencies });
    }
    return fromPromise(
      this._router.navigate([], {
        queryParams: { automationPackageName: undefined, showDependencies: undefined },
        queryParamsHandling: 'merge',
        relativeTo: this._activatedRoute,
      }),
    ).pipe(map(() => ({ automationPackageName, showDependencies })));
  }

  protected readonly DateFormat = DateFormat;
}
