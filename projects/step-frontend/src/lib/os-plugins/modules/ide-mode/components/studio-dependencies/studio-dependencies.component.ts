import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import {
  DialogsService,
  FilePickerDataProviderService,
  FilePickerService,
  StepCoreModule,
  STORE_ALL,
  StudioDependency,
  StudioService,
  STUDIO_DEPENDENCY_NAME_QUERY_PARAM,
  TableComponent,
  TableLocalDataSource,
  tablePersistenceConfigProvider,
} from '@exense/step-core';
import { filter, switchMap } from 'rxjs';
import { IdeStateService } from '../../services/ide-state.service';
import { ApFsDataProviderService } from '../../services/ap-fs-data-provider.service';
import {
  StudioDependencyDialogComponent,
  StudioDependencyDialogData,
} from '../studio-dependency-dialog/studio-dependency-dialog.component';
import { AutomationPackageEntitiesDialogComponent } from '../../../../../modules/automation-packages/components/automation-package-entities-dialog/automation-package-entities-dialog.component';

const DEPLOYED = 'Deployed';
const FAILED = 'Failed';

/**
 * The dependencies declared by the package open in Step Studio, with the result of their deployment. They can be
 * added, edited and removed: the descriptor of the package is changed, and the dependencies are deployed again.
 */
@Component({
  selector: 'step-studio-dependencies',
  imports: [StepCoreModule],
  templateUrl: './studio-dependencies.component.html',
  styleUrl: './studio-dependencies.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    // The dependency dialog browses the local file system
    { provide: FilePickerDataProviderService, useExisting: ApFsDataProviderService },
    FilePickerService,
    tablePersistenceConfigProvider('studioDependencies', STORE_ALL),
  ],
})
export class StudioDependenciesComponent {
  private _studioApi = inject(StudioService);
  private _ideState = inject(IdeStateService);
  private _matDialog = inject(MatDialog);
  private _dialogs = inject(DialogsService);
  private _injector = inject(Injector);
  private _router = inject(Router);
  private _activatedRoute = inject(ActivatedRoute);

  private readonly dataSourceConfig = TableLocalDataSource.configBuilder<StudioDependency>()
    .addSearchStringPredicate('name', (dependency) => this.name(dependency))
    .addSearchStringRegexPredicate('project', (dependency) => dependency.project ?? '')
    .addSearchStringRegexPredicate('status', (dependency) => this.status(dependency))
    .addSortStringPredicate('name', (dependency) => this.name(dependency))
    .addSortStringPredicate('project', (dependency) => dependency.project)
    .addSortStringPredicate('status', (dependency) => this.status(dependency))
    .build();

  protected readonly statuses = [DEPLOYED, FAILED];
  protected readonly dependencies = signal<StudioDependency[]>([]);
  protected readonly dataSource = computed(() => new TableLocalDataSource(this.dependencies(), this.dataSourceConfig));
  protected readonly projects = computed(() => [
    ...new Set(this.dependencies().flatMap((dependency) => (dependency.project ? [dependency.project] : []))),
  ]);
  protected readonly hasPackage = computed(() => !!this._ideState.currentPackage());

  private readonly table = viewChild('table', { read: TableComponent<StudioDependency> });

  // The name to filter on when the view is opened from the automation package of an entity
  private dependencyName?: string = this.takeDependencyNameQueryParam();

  private effectTableChange = effect(() => {
    const table = this.table();
    if (table && this.dependencyName) {
      // Shown in the search field of the name column, which can reset it
      table.onSearch('name', this.dependencyName, false);
      this.dependencyName = undefined;
    }
  });

  // The open package changes when it is opened, closed or reloaded, e.g. after a change of its dependencies
  private effectPackageChange = effect(() => {
    if (this._ideState.currentPackage()) {
      this._studioApi.getDependencies().subscribe((dependencies) => this.dependencies.set(dependencies ?? []));
    } else {
      this.dependencies.set([]);
    }
  });

  protected add(): void {
    this.openDialog({});
  }

  protected edit(dependency: StudioDependency): void {
    this.openDialog({ dependency });
  }

  protected remove(dependency: StudioDependency): void {
    this._dialogs
      .showDeleteWarning(1, `Dependency "${dependency.displayReference}"`)
      .pipe(
        filter((confirmed) => confirmed),
        switchMap(() => this._studioApi.removeDependency(dependency.index!)),
      )
      .subscribe(() => this._ideState.refresh());
  }

  protected showEntities(dependency: StudioDependency): void {
    this._matDialog.open(AutomationPackageEntitiesDialogComponent, {
      data: { automationPackageId: dependency.automationPackageId },
      minWidth: '20rem',
      width: '40%',
    });
  }

  private name(dependency: StudioDependency): string | undefined {
    return dependency.name ?? dependency.displayReference;
  }

  /**
   * Returns the name to filter on and removes it from the URL, so that the filter of the table can be changed
   */
  private takeDependencyNameQueryParam(): string | undefined {
    const dependencyName: string | undefined =
      this._activatedRoute.snapshot.queryParams[STUDIO_DEPENDENCY_NAME_QUERY_PARAM];
    if (dependencyName) {
      this._router.navigate([], {
        queryParams: { [STUDIO_DEPENDENCY_NAME_QUERY_PARAM]: undefined },
        queryParamsHandling: 'merge',
        relativeTo: this._activatedRoute,
        replaceUrl: true,
      });
    }
    return dependencyName;
  }

  private status(dependency: StudioDependency): string {
    return dependency.error ? FAILED : DEPLOYED;
  }

  private openDialog(data: StudioDependencyDialogData): void {
    this._matDialog
      .open<StudioDependencyDialogComponent, StudioDependencyDialogData, boolean>(StudioDependencyDialogComponent, {
        data,
        injector: this._injector,
        width: '60rem',
        maxWidth: 'calc(100vw - 3.2rem)',
      })
      .afterClosed()
      .pipe(filter((changed) => !!changed))
      .subscribe(() => this._ideState.refresh());
  }
}
