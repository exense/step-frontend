import { Component, computed, inject, input, output, viewChild, ViewEncapsulation, effect } from '@angular/core';
import {
  AugmentedKeywordsService,
  BulkSelectionType,
  EntitySelectionState,
  entitySelectionStateProvider,
  Keyword,
  PlanEditorService,
  SelectionList,
  TableApiWrapperService,
  tableColumnsConfigProvider,
  TableRemoteDataSource,
} from '@exense/step-core';
import { catchError, filter, map, Observable, of, switchMap } from 'rxjs';
import { createActivatableEntitiesTableParams } from '../../injectables/activatable-entities-table-params';

@Component({
  selector: 'step-plan-function-list',
  templateUrl: './plan-function-list.component.html',
  encapsulation: ViewEncapsulation.None,
  providers: [
    ...entitySelectionStateProvider<string, Keyword>('id'),
    tableColumnsConfigProvider({
      entityTableRemoteId: 'planEditorFunctionTable',
      entityScreenId: 'keyword',
      entityScreenDefaultVisibleFields: ['attributes.name'],
      customColumnOptions: ['noEditorLink', 'noDescriptionHint'],
    }),
  ],
  host: {
    class: 'plan-editor-control-selections',
  },
  standalone: false,
})
export class PlanFunctionListComponent {
  readonly insertTargetName = input<string>();
  private _selectionState = inject<EntitySelectionState<string, Keyword>>(EntitySelectionState);
  private _tableApi = inject(TableApiWrapperService);
  private _planEditorService = inject(PlanEditorService);
  readonly dataSource = inject(
    AugmentedKeywordsService,
  ).createFilteredTableDataSource() as TableRemoteDataSource<Keyword>;

  private readonly selectionList = viewChild('selectionList', { read: SelectionList<string, Keyword> });

  private reloadTargetExecutionParametersEffect = effect(() => {
    this._planEditorService.targetExecutionParameters();
    this._planEditorService.automationPackageId();
    this.dataSource.reload({ immediateHideProgress: true });
  });

  // Within an automation package, the panel also lists the entities of its dependencies
  protected readonly automationPackageId = this._planEditorService.automationPackageId;

  protected readonly activatableEntitiesTableParams = computed(() =>
    createActivatableEntitiesTableParams({
      bindings: this._planEditorService.targetExecutionParameters(),
      automationPackageId: this._planEditorService.automationPackageId(),
    }),
  );
  readonly addKeywords = output<string[]>();

  protected addKeyword(id: string): void {
    this.addKeywords.emit([id]);
  }

  protected addSelectedKeywords(): void {
    of(this._selectionState.selectionType())
      .pipe(
        switchMap((selectionType) => {
          const isGetFromRemote =
            selectionType === BulkSelectionType.ALL || selectionType === BulkSelectionType.FILTERED;
          return isGetFromRemote
            ? this.requestKeywordIdsWithoutPagination()
            : of(Array.from(this._selectionState.selectedKeys()));
        }),
        filter((ids) => !!ids.length),
      )
      .subscribe((ids) => {
        this.selectionList()?.clearSelection?.();
        this.addKeywords.emit(ids);
      });
  }

  private requestKeywordIdsWithoutPagination(): Observable<string[]> {
    const tableId = this.dataSource.tableId;
    const request =
      this._selectionState.selectionType() === BulkSelectionType.ALL
        ? this.dataSource.getFilterRequest({ params: this.activatableEntitiesTableParams() })
        : this.dataSource.getCurrentRequest();
    if (!request) {
      return of([]);
    }
    request.skip = 0;
    request.limit = undefined;
    return this._tableApi.requestTable<Keyword>(tableId, request).pipe(
      map((data) => data?.data?.map((item) => item.id!)),
      catchError(() => of([])),
    );
  }
}
