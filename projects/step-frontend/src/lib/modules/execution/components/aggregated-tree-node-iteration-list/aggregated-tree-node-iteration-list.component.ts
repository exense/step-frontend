import {
  AfterViewInit,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  Renderer2,
  signal,
  untracked,
  ViewEncapsulation,
  viewChild,
  DestroyRef,
} from '@angular/core';
import { AltExecutionStateService } from '../../services/alt-execution-state.service';
import {
  AugmentedExecutionsService,
  DateUtilsService,
  FilterConditionFactoryService,
  ItemsPerPageService,
  SearchValue,
  TableRemoteDataSourceFactoryService,
  TableSearch,
  ReportNode,
  STORE_ALL,
  tablePersistenceConfigProvider,
  TablePersistenceStateService,
  TableStorageService,
  TableMemoryStorageService,
  TableDataSource,
  AlertType,
  TableIndicatorMode,
  PopoverMode,
} from '@exense/step-core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatSort, SortDirection } from '@angular/material/sort';
import { FormBuilder } from '@angular/forms';
import { debounceTime, map, startWith, switchMap, Observable, of } from 'rxjs';
import { Status } from '../../../_common/shared/status.enum';
import { getAvailableIterationStatuses, ITERATION_FILTER_STATUSES } from '../../shared/iteration-filter-statuses';
import { AltExecutionReportSettingsService } from '../../services/alt-execution-report-settings.service';
import { hasAltExecutionReportDetail } from '../../shared/alt-execution-report-details';
import { AltAggregatedNodeDetailsDirective } from '../../directives/alt-aggregated-node-details.directive';
import { AggregatedReportViewTreeStateContextService } from '../../services/aggregated-report-view-tree-state.service';
import { TEST_CASE_ERRORS_PAGE_SIZE, TestCaseError } from '../test-case-errors/test-case-errors.component';

const PAGE_SIZE = 25;
const PAGE_SIZE_OPTIONS = [PAGE_SIZE, 50, 100, 250];

@Component({
  selector: 'step-aggregated-tree-node-iteration-list',
  templateUrl: './aggregated-tree-node-iteration-list.component.html',
  styleUrl: './aggregated-tree-node-iteration-list.component.scss',
  providers: [
    {
      provide: ItemsPerPageService,
      useExisting: AggregatedTreeNodeIterationListComponent,
    },
    {
      provide: TableStorageService,
      useClass: TableMemoryStorageService,
    },
    TablePersistenceStateService,
    tablePersistenceConfigProvider('aggregatedIterationList', STORE_ALL),
  ],
  encapsulation: ViewEncapsulation.None,
  standalone: false,
  hostDirectives: [
    {
      directive: AltAggregatedNodeDetailsDirective,
      inputs: ['node'],
    },
  ],
})
export class AggregatedTreeNodeIterationListComponent implements AfterViewInit, ItemsPerPageService {
  private _fb = inject(FormBuilder).nonNullable;
  private _el = inject<ElementRef<HTMLElement>>(ElementRef);
  private _renderer = inject(Renderer2);
  private _executionState = inject(AltExecutionStateService);
  private _reportSettings = inject(AltExecutionReportSettingsService);
  private _filterConditionFactory = inject(FilterConditionFactoryService);
  private _dataSourceFactory = inject(TableRemoteDataSourceFactoryService);
  private _dateUtils = inject(DateUtilsService);
  private _destroyRef = inject(DestroyRef);
  private _nodeDetailsDirective = inject(AltAggregatedNodeDetailsDirective);
  private _treeStateContext = inject(AggregatedReportViewTreeStateContextService);

  protected readonly tableSearch = viewChild('table', { read: TableSearch });

  private readonly matSort = viewChild(MatSort);

  protected readonly sort = signal<SortDirection>('desc');

  private readonly effectSort = effect(() => {
    const sort = this.sort();
    const mastSort = this.matSort();
    mastSort?.sort({ id: 'executionTime', start: sort, disableClear: true });
  });

  protected readonly selectedReportNode = signal<ReportNode | undefined>(undefined);

  protected readonly aggregatedNode = this._nodeDetailsDirective.aggregatedNode;
  readonly statusFilter = input<Status[] | undefined>();
  readonly statusFilterChange = output<Status[]>();
  readonly partialTreeRootNodeId = input<string | undefined>(undefined);
  readonly showDetails = output<ReportNode>();

  private readonly statusFilter$ = toObservable(this.statusFilter);
  private readonly artefactHash = computed(() => this.aggregatedNode().artefactHash);
  readonly openTreeView = output<ReportNode>();
  protected readonly details = this._reportSettings.details('executionTree');
  protected readonly showFullDescription = computed(() =>
    hasAltExecutionReportDetail(this.details(), 'fullDescription'),
  );

  protected readonly dataSource = computed(() => {
    const artefactHash = this.artefactHash();
    const partialTreeRootNodeId = this.partialTreeRootNodeId();
    return this.getReportNodeDataSource(artefactHash, partialTreeRootNodeId);
  });

  private dataSource$ = toObservable(this.dataSource);
  private totalItems$ = this.dataSource$.pipe(
    switchMap((dataSource) => dataSource.totalFiltered$),
    map((totalItems) => totalItems ?? 0),
  );
  private displayedItems$ = this.dataSource$.pipe(
    switchMap((dataSource) => dataSource.connect(undefined)),
    map((items) => items.length),
  );

  protected readonly totalItems = toSignal(this.totalItems$, { initialValue: 0 });
  private readonly displayedItems = toSignal(this.displayedItems$, { initialValue: 0 });

  protected readonly keywordParameters = toSignal(
    this._executionState.keywordParameters$.pipe(
      // omit test case selection in case of tree
      map((keywordParameters) => ({ ...keywordParameters, testcases: undefined })),
    ),
  );

  protected readonly searchCtrl = this._fb.control('');

  private readonly searchCtrlValue = toSignal(this.searchCtrl.valueChanges, {
    initialValue: this.searchCtrl.value,
  });

  private initialTimeRangeLoadPending = true;

  protected readonly currentAggregatedNode = computed(() => {
    const node = this.aggregatedNode();
    const treeState = this._treeStateContext.getState();
    return treeState.findNodeById(node.id) ?? node;
  });

  protected readonly errorSummary = computed<TestCaseError[]>(() => {
    const node = this.currentAggregatedNode();
    if (node.originalArtefact?._class !== 'TestCase') {
      return [];
    }
    const counts = new Map<string, number>();
    for (const [message, count] of [
      ...Object.entries(node.countByErrorMessage ?? {}),
      ...Object.entries(node.countByChildrenErrorMessage ?? {}),
    ]) {
      counts.set(message, (counts.get(message) ?? 0) + count);
    }
    return Array.from(counts, ([message, count]) => ({ id: message, message, count }))
      .filter(({ count }) => count > 0)
      .sort((a, b) => b.count - a.count || a.message.localeCompare(b.message));
  });

  protected readonly errorPage = linkedSignal({ source: this.errorSummary, computation: () => 0 });
  protected readonly visibleErrors = computed(() => {
    const errors = this.errorSummary();
    const page = this.errorPage();
    const start = page * TEST_CASE_ERRORS_PAGE_SIZE;
    return errors.slice(start, start + TEST_CASE_ERRORS_PAGE_SIZE);
  });
  protected readonly hasMoreErrors = computed(() => {
    const errors = this.errorSummary();
    const page = this.errorPage();
    return (page + 1) * TEST_CASE_ERRORS_PAGE_SIZE < errors.length;
  });

  protected readonly statusOptions = computed(() => {
    const availableStatuses = getAvailableIterationStatuses(this.currentAggregatedNode().countByStatus);
    return ITERATION_FILTER_STATUSES.filter((status) => availableStatuses.includes(status));
  });

  protected readonly dropdownStatuses = computed(() => this.statusFilter() ?? this.statusOptions());

  private readonly expectedCount = computed(() => {
    const countByStatus = this.currentAggregatedNode().countByStatus ?? {};
    const statusFilter = this.statusFilter();
    const statusesToCount = statusFilter ?? Object.keys(countByStatus);
    return statusesToCount.reduce((sum, status) => sum + (countByStatus[status] ?? 0), 0);
  });

  protected readonly showCountWarning = computed(() => {
    const search = this.searchCtrlValue();
    const totalItems = this.totalItems();
    const displayedItems = this.displayedItems();
    const expectedCount = this.expectedCount();

    if (!!search || (expectedCount === 0 && totalItems === 0)) {
      return false;
    }
    if (expectedCount <= PAGE_SIZE_OPTIONS[0] && expectedCount !== displayedItems) {
      return true;
    }
    return expectedCount !== totalItems;
  });

  ngAfterViewInit(): void {
    const treeNodeName = this._el.nativeElement.closest<HTMLElement>('step-tree-node-name');
    if (treeNodeName) {
      this._renderer.addClass(treeNodeName, 'not-selectable');
    }
    this.setupSearchSubscriptions();
  }

  // eslint-disable-next-line step-lint/component-public-fields
  getItemsPerPage(): Observable<number[]> {
    return of(PAGE_SIZE_OPTIONS);
  }

  // eslint-disable-next-line step-lint/component-public-fields
  getDefaultPageSizeItem(): Observable<number> {
    return of(PAGE_SIZE);
  }

  protected openNodeDetails(node: ReportNode): void {
    this.selectedReportNode.set(node);
    this.showDetails.emit(node);
  }

  protected toggleSort(): void {
    this.sort.update((sort) => (sort === 'asc' ? 'desc' : 'asc'));
  }

  protected handleStatusChange(statuses: Status[]): void {
    this.statusFilterChange.emit(statuses ?? []);
  }

  private getReportNodeDataSource(artefactHash?: string, partialTreeRootNodeId?: string): TableDataSource<ReportNode> {
    let filters: Record<string, string | string[] | SearchValue> | undefined = undefined;
    if (artefactHash) {
      filters = filters ?? {};
      filters['artefactHash'] = artefactHash;
    }
    if (partialTreeRootNodeId) {
      filters = filters ?? {};
      filters['ancestorIds'] = this._filterConditionFactory.includesFilterCondition(partialTreeRootNodeId);
    }
    return this._dataSourceFactory.createDataSource(
      AugmentedExecutionsService.REPORTS_TABLE_ID,
      {
        name: 'name',
        status: 'status',
        executionTime: 'executionTime',
      },
      filters,
    );
  }

  private setupSearchSubscriptions(): void {
    this.searchCtrl.valueChanges
      .pipe(
        startWith(this.searchCtrl.value),
        debounceTime(200),
        map((value) => this._filterConditionFactory.reportNodeFilterCondition((value ?? '').trim())),
        takeUntilDestroyed(this._destroyRef),
      )
      .subscribe((filterCondition) => untracked(() => this.tableSearch())?.onSearch?.('name', filterCondition));

    this.statusFilter$
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((statuses) =>
        untracked(() => this.tableSearch())?.onSearch?.(
          'status',
          this._filterConditionFactory.inFilterCondition(statuses ?? []),
        ),
      );

    this._executionState.timeRange$.pipe(takeUntilDestroyed(this._destroyRef)).subscribe((timeRange) => {
      const dateRange = this._dateUtils.timeRange2DateRange(timeRange);
      const filterCondition = this._filterConditionFactory.dateRangeFilterCondition(dateRange);
      const isInitialTimeRangeLoad = this.initialTimeRangeLoadPending;
      const isManualChange = !!timeRange?.isManualChange;
      const isForce = isInitialTimeRangeLoad || isManualChange;
      const hideProgress = !isForce;
      untracked(() => this.tableSearch())?.onSearch?.('executionTime', filterCondition, { isForce, hideProgress });
      this.initialTimeRangeLoadPending = false;
    });
  }

  protected readonly AlertType = AlertType;
  protected readonly TableIndicatorMode = TableIndicatorMode;
  protected readonly PopoverMode = PopoverMode;
}
