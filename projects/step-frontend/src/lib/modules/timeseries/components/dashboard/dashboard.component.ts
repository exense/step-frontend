import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  input,
  OnDestroy,
  OnInit,
  output,
  viewChild,
  viewChildren,
} from '@angular/core';
import {
  AugmentedTimeSeriesService,
  AuthService,
  type ColumnSelection,
  DashboardItem,
  DashboardsService,
  DashboardView,
  Execution,
  ExecutiontTaskParameters,
  MetricAggregation,
  MetricAttribute,
  MetricType,
  Plan,
  TimeRange,
  TimeSeriesFilterItem,
} from '@exense/step-core';
import {
  COMMON_IMPORTS,
  FilterBarItem,
  FilterUtils,
  PipelineAggregationService,
  TimeSeriesConfig,
  TimeSeriesContext,
  TimeSeriesContextsFactory,
  TsFilteringMode,
  TsFilteringSettings,
} from '../../modules/_common';
import { ActivatedRoute, Router } from '@angular/router';
import { DashboardFilterBarComponent, PerformanceViewTimeSelectionComponent } from '../../modules/filter-bar';
import { ChartDashletComponent } from '../chart-dashlet/chart-dashlet.component';
import {
  DashboardUrlParams,
  DashboardUrlParamsService,
} from '../../modules/_common/injectables/dashboard-url-params.service';
import { TableDashletComponent } from '../table-dashlet/table-dashlet.component';
import { ChartDashlet } from '../../modules/_common/types/chart-dashlet';
import { DashboardStateEngine } from './dashboard-state-engine';
import { catchError, defaultIfEmpty, forkJoin, map, merge, Observable, of, Subscription, switchMap, tap } from 'rxjs';

//@ts-ignore
import { DashboardState } from './dashboard-state';
import { TimeSeriesEntityService } from '../../modules/_common';
import { DashboardTimeRangeSettings } from './dashboard-time-range-settings';
import { ChartAggregation } from '../../modules/_common/types/chart-aggregation';
import { TimeRangePickerComponent } from '../../modules/_common/components/time-range-picker/time-range-picker.component';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatTooltip } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';

@Component({
  selector: 'step-timeseries-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss'],
  providers: [DashboardUrlParamsService],
  host: {
    '(window:keyup.escape)': 'handleEscape()',
  },
  standalone: true,
  imports: [
    COMMON_IMPORTS,
    DashboardFilterBarComponent,
    TimeRangePickerComponent,
    MatProgressSpinner,
    PerformanceViewTimeSelectionComponent,
    MatTooltip,
    ChartDashletComponent,
    TableDashletComponent,
  ],
})
export class DashboardComponent implements OnInit, OnDestroy {
  protected readonly DASHLET_HEIGHT = 300;

  protected readonly dashlets = viewChildren<ChartDashlet>('chart');
  protected readonly compareDashlets = viewChildren<ChartDashlet>('compareChart');
  protected readonly filterBar = viewChild('filterBar', { read: DashboardFilterBarComponent });
  protected readonly timeRanger = viewChild('timeSelection', { read: PerformanceViewTimeSelectionComponent });
  protected readonly compareTimeRanger = viewChild('compareTimeSelection', {
    read: PerformanceViewTimeSelectionComponent,
  });
  protected readonly compareFilterBar = viewChild('compareFilterBar', { read: DashboardFilterBarComponent });

  private _timeSeriesService = inject(AugmentedTimeSeriesService);
  private _timeSeriesEntityService = inject(TimeSeriesEntityService);
  private _timeSeriesContextFactory = inject(TimeSeriesContextsFactory);
  private _dashboardService = inject(DashboardsService);
  private _route: ActivatedRoute = inject(ActivatedRoute);
  private _router: Router = inject(Router);
  private _authService: AuthService = inject(AuthService);
  private _urlParamsService: DashboardUrlParamsService = inject(DashboardUrlParamsService);
  private _changeDetectorRef = inject(ChangeDetectorRef);
  private _destroyRef = inject(DestroyRef);
  private _pipelineAggregationService = inject(PipelineAggregationService);
  private _matDialog = inject(MatDialog);

  readonly id = input.required<string>(); // dashboard id
  readonly storageId = input<string>(); // for persistence across views
  readonly editable = input(true);
  readonly hiddenFilters = input<FilterBarItem[]>([]);
  readonly hiddenFiltersOQL = input<string>();
  readonly disabledFilterOptions = input<string[]>([]);
  readonly showExecutionLinks = input(true);
  readonly initialTimeRange = input.required<TimeRange>();

  protected timeRangeOptions = TimeSeriesConfig.ANALYTICS_TIME_SELECTION_OPTIONS;

  protected fullRangeSelected: boolean = true;

  /** @Output **/
  readonly contextSettingsChanged = output<TimeSeriesContext>(); // used to detect any change, useful for url updates
  readonly contextSettingsInit = output<TimeSeriesContext>(); // emit only first time when the context is created
  readonly zoomChange = output<TimeRange>();
  readonly zoomReset = output<void>();
  readonly fullRangeUpdateRequest = output<TimeRange>();
  readonly dashboardUpdate = output<DashboardView>();

  private exportInProgress = false;
  protected dashboard!: DashboardView;
  protected dashboardBackup!: DashboardView;
  protected compareModeEnabled = false;
  protected resolution?: number;
  protected editMode = false;
  protected metricTypes?: MetricType[];
  protected hasWritePermission = false;
  protected emptyItemIds = new Set<string>();

  protected mainEngine!: DashboardStateEngine;
  protected compareEngine?: DashboardStateEngine;
  protected compareModeChangesSubscription?: Subscription;

  // eslint-disable-next-line step-lint/component-public-fields -- Imperative API used by dashboard container components.
  public updateFullTimeRange(
    timeRange: TimeRange,
    opts: { actionType: 'manual' | 'auto'; resetSelection?: boolean },
  ): void {
    this.mainEngine.state.lastChangeType = opts.actionType;
    this.mainEngine?.state.context.updateFullTimeRange(timeRange, opts.resetSelection);
  }

  // eslint-disable-next-line step-lint/component-public-fields -- Imperative API used by dashboard container components.
  public getSelectedTimeRange(): TimeRange {
    return this.mainEngine.state.context.timeRangeSettings.selectedRange;
  }

  ngOnInit(): void {
    const dashboardId = this.id();
    const urlParams: DashboardUrlParams = this._urlParamsService.collectUrlParams();
    this.resolution = urlParams.resolution;
    this.removeOneTimeUrlParams();
    this.hasWritePermission = this._authService.hasRight('dashboard-write');
    const metrics$ = this._timeSeriesService.getMetricTypes();
    const dashboard$ = this._dashboardService.getDashboardById(dashboardId);
    forkJoin([metrics$, dashboard$])
      .pipe(
        switchMap(([metrics, dashboard]) => {
          this.metricTypes = metrics;
          return this.initState(urlParams, dashboard);
        }),
      )
      .subscribe((context) => this.contextSettingsInit.emit(context));
  }

  /**
   * This method is used to notify the parent component that the user wants to change the full time-range, to his current sub-selection
   * @protected
   */
  protected emitFullRangeUpdateRequest(): void {
    if (!this.fullRangeSelected) {
      this.mainEngine.state.lastChangeType = 'manual';
      this.fullRangeUpdateRequest.emit(this.mainEngine.state.context.getSelectedTimeRange());
    }
  }

  protected handleMainFullRangeChangeRequest(range: TimeRange): void {
    this.fullRangeUpdateRequest.emit(range);
  }

  protected handleCompareFullRangeChange(range: TimeRange): void {
    this.compareEngine?.state.context.updateFullRangeAndSelection(range);
  }

  /**
   * Parameters of the dashboard are combined from 3 places, in the following order:
   * 1. URL
   * 2. Stored state
   * 3. Dashboard object
   */
  private initState(urlParams: DashboardUrlParams, dashboard: DashboardView): Observable<TimeSeriesContext> {
    this.dashboard = dashboard;
    const storageId = this.storageId();
    const existingContext = storageId ? this._timeSeriesContextFactory.getContext(storageId) : undefined;
    const context$: Observable<TimeSeriesContext> = existingContext
      ? of(existingContext)
      : this.createContext(this.dashboard, urlParams, existingContext);
    return context$.pipe(
      tap((context) => {
        this.initStateFromContext(context, urlParams?.editMode);
        context.settingsChange$.pipe(takeUntilDestroyed(this._destroyRef)).subscribe(() => {
          this.contextSettingsChanged.emit(context);
          this.fullRangeSelected = context.isFullRangeSelected();
        });
        merge(
          context.onGroupingChange(),
          context.onFilteringChange(),
          context.onChartsResolutionChange(),
          context.onTimeSelectionChange(),
          context.onFullRangeChange(),
        )
          .pipe(takeUntilDestroyed(this._destroyRef))
          .subscribe(() => this.emptyItemIds.clear());
        this.contextSettingsInit.emit(context);
        context.onTimeSelectionChange().subscribe((range) => {
          this.zoomChange.emit(range);
        });
      }),
    );
  }

  protected handleGroupingChange(engine: DashboardStateEngine, groupDimensions: string[]): void {
    engine.state.lastChangeType = 'manual';
    engine.state.context.updateGrouping(groupDimensions);
  }

  protected handleFiltersChange(engine: DashboardStateEngine, filters: TsFilteringSettings): void {
    engine.state.lastChangeType = 'manual';
    engine.state.context.setFilteringSettings(filters);
  }

  protected handleZoomReset(): void {
    this.zoomReset.emit();
    this.mainEngine.state.context.resetZoom();
  }

  private initStateFromContext(context: TimeSeriesContext, editMode?: boolean): void {
    this.resolution = context.getChartsResolution();
    const state: DashboardState = {
      context: context,
      getFilterBar: () => this.filterBar()!,
      getDashlets: () => Array.from(this.dashlets()),
      getRanger: () => this.timeRanger()!,
      refreshInProgress: false,
      lastChangeType: 'manual', // to trigger loading
    };
    this.mainEngine = new DashboardStateEngine(state);
    this.mainEngine.subscribeForContextChange();

    if (editMode && this.hasWritePermission && this.editable()) {
      this.enableEditMode();
    }
  }

  protected handleResolutionChange(resolution: number): void {
    if (resolution > 0 && resolution < 1000) {
      // minimum value should be one second
      return;
    }
    this.mainEngine.state.lastChangeType = 'manual';
    this.mainEngine.state.context.updateChartsResolution(resolution);
    if (this.compareEngine) {
      this.compareEngine.state.lastChangeType = 'manual';
      this.compareEngine.state.context.updateChartsResolution(resolution);
    }
  }

  protected enableEditMode(): void {
    this.dashboardBackup = JSON.parse(JSON.stringify(this.dashboard));
    this.editMode = true;
  }

  protected handleEscape(): void {
    if (!this.editMode || this._matDialog.openDialogs.length > 0) {
      return;
    }
    this.cancelEditMode();
  }

  protected cancelEditMode(): void {
    this.dashboard = { ...this.dashboardBackup };
    this.editMode = false;
  }

  protected saveEditChanges(): void {
    this.editMode = false;
    this.dashboard.grouping = this.mainEngine.state.context.getGroupDimensions();
    this.dashboard.resolution = this.resolution;
    this.dashboard.filters =
      this.filterBar()?._internalFilters.map((item) => {
        const apiFilter = FilterUtils.convertToApiFilterItem(item);
        apiFilter.removable = false; // make all the fields not removable once saved
        return apiFilter;
      }) || [];

    this.dashboardUpdate.emit(this.dashboard);
  }

  protected addTableDashlet(metric: MetricType): void {
    let tableItem: DashboardItem = {
      id: 'table-' + new Date().getTime(),
      type: 'TABLE',
      name: metric.displayName,
      attributes: metric.attributes || [],
      grouping: metric.defaultGroupingAttributes || [],
      metricKey: metric.name!,
      filters: [],
      size: 2,
      inheritGlobalGrouping: true,
      inheritGlobalFilters: true,
      readonlyAggregate: true,
      readonlyGrouping: true,
      inheritSpecificFiltersOnly: false,
      specificFiltersToInherit: [],
      tableSettings: {
        columns: this.getInitialTableColumns(),
        aggregation: this.getInitialTableAggregation(metric),
      },
    };
    this.filterBar()!.addUniqueFilterItems(
      tableItem.attributes.map((attribute) => FilterUtils.createFilterItemFromAttribute(attribute)),
    );
    this.dashboard.dashlets.push(tableItem);
    this.mainEngine.state.context.updateDashlets(this.dashboard.dashlets);
  }

  /**
   * Only two-stage aggregations are kept at table level. Single-stage ones are already covered by the columns,
   * each of them displaying its own aggregation.
   */
  private getInitialTableAggregation(metric: MetricType): MetricAggregation | undefined {
    const defaultAggregation = metric.defaultAggregation;
    return this._pipelineAggregationService.getTwoStageAggregation(defaultAggregation) ? defaultAggregation : undefined;
  }

  private getInitialTableColumns(): ColumnSelection[] {
    return [
      { selected: true, column: 'COUNT', aggregation: { type: ChartAggregation.COUNT } },
      { selected: true, column: 'SUM', aggregation: { type: ChartAggregation.SUM } },
      { selected: true, column: 'AVG', aggregation: { type: ChartAggregation.AVG } },
      { selected: true, column: 'MIN', aggregation: { type: ChartAggregation.MIN } },
      { selected: true, column: 'MAX', aggregation: { type: ChartAggregation.MAX } },
      { selected: true, column: 'PCL_1', aggregation: { type: ChartAggregation.PERCENTILE, params: { pclValue: 80 } } },
      { selected: true, column: 'PCL_2', aggregation: { type: ChartAggregation.PERCENTILE, params: { pclValue: 90 } } },
      { selected: true, column: 'PCL_3', aggregation: { type: ChartAggregation.PERCENTILE, params: { pclValue: 99 } } },
      { selected: true, column: 'TPS', aggregation: { type: ChartAggregation.RATE, params: { rateUnit: 's' } } },
      { selected: true, column: 'TPH', aggregation: { type: ChartAggregation.RATE, params: { rateUnit: 'h' } } },
    ];
  }

  protected addChartDashlet(metric: MetricType): void {
    const newDashlet: DashboardItem = {
      id: 'chart-' + new Date().getTime(),
      name: metric.displayName,
      type: 'CHART',
      size: 1,
      metricKey: metric.name!,
      filters: [],
      grouping: metric.defaultGroupingAttributes || [],
      attributes: metric.attributes || [],
      readonlyAggregate: false,
      readonlyGrouping: false,
      inheritGlobalFilters: true,
      inheritGlobalGrouping: true,
      inheritSpecificFiltersOnly: false,
      specificFiltersToInherit: [],
      chartSettings: {
        primaryAxes: {
          aggregation: metric.defaultAggregation!,
          unit: metric.unit!,
          displayType: 'LINE',
          colorizationType: 'STROKE',
          renderingSettings: metric.renderingSettings,
        },
      },
    };
    this.filterBar()!.addUniqueFilterItems(
      newDashlet.attributes.map((item) => FilterUtils.createFilterItemFromAttribute(item)),
    );
    this.dashboard.dashlets.push(newDashlet);
    this.mainEngine.state.context.updateAttributes(this.collectAllAttributes());
  }

  private computeInitialTimeRangeSettings(
    existingSettings: DashboardTimeRangeSettings | undefined,
    urlParams: DashboardUrlParams,
  ): DashboardTimeRangeSettings {
    // priority of time ranges property: 1. URL, 2. existingCustomSelection 3. Default full selection
    if (existingSettings) {
      return existingSettings!;
    } else {
      return {
        fullRange: this.initialTimeRange()!,
        selectedRange: urlParams.selectedTimeRange || this.initialTimeRange()!,
      };
    }
  }

  private createContext(
    dashboard: DashboardView,
    urlParams: DashboardUrlParams,
    existingContext?: TimeSeriesContext,
  ): Observable<TimeSeriesContext> {
    const timeRangeSettings: DashboardTimeRangeSettings = this.computeInitialTimeRangeSettings(
      existingContext?.getTimeRangeSettings(),
      urlParams,
    );
    const metricAttributes: MetricAttribute[] = this.dashboard.dashlets.flatMap((d) => d.attributes || []);
    const urlFilters = FilterUtils.convertUrlKnownFilters(urlParams.filters, metricAttributes).filter(
      FilterUtils.filterItemIsValid,
    );

    let visibleFilters: FilterBarItem[] = this.mergeAndExcludeHiddenFilters(
      urlFilters,
      dashboard.filters,
      this.hiddenFilters(),
    );
    let disabledFilterOptions: string[] = this.disabledFilterOptions();
    disabledFilterOptions.forEach((disabledAttribute) => {
      visibleFilters = visibleFilters.filter((f) => f.attributeName !== disabledAttribute);
    });
    return this.fetchFilterEntities(visibleFilters).pipe(
      map((empty) => {
        return this._timeSeriesContextFactory.createContext(
          {
            id: dashboard.id!,
            dashlets: this.dashboard.dashlets,
            timeRangeSettings: timeRangeSettings,
            selectedTimeRange: urlParams.selectedTimeRange,
            attributes: metricAttributes,
            grouping: urlParams.grouping || dashboard.grouping || [],
            filteringSettings: {
              mode: TsFilteringMode.STANDARD,
              filterItems: visibleFilters,
              hiddenFilters: this.hiddenFilters(),
              hiddenFiltersOql: this.hiddenFiltersOQL(),
            },
            resolution: this.resolution,
            metrics: this.metricTypes,
            refreshInterval:
              urlParams.refreshInterval !== undefined ? urlParams.refreshInterval : this.dashboard.refreshInterval,
          },
          this.storageId(),
        );
      }),
    );
  }

  private mergeAndExcludeHiddenFilters(
    urlFilters: FilterBarItem[],
    dashboardFilters: TimeSeriesFilterItem[],
    hiddenFilters: FilterBarItem[],
  ): FilterBarItem[] {
    // url filters are excluded from the dashboard filters
    const dashboardConvertedFilters =
      dashboardFilters
        ?.filter((filter) => {
          const foundUrlFilter = urlFilters.find((f) => f.attributeName === filter.attribute);
          if (foundUrlFilter) {
            foundUrlFilter.removable = filter.removable; // keep the removable flag when deleting duplicates
          }
          return !foundUrlFilter;
        })
        ?.map(FilterUtils.convertApiFilterItem) || [];
    let visibleFilters = [...urlFilters, ...dashboardConvertedFilters];
    hiddenFilters.forEach((f) => {
      f.isHidden = true;
      visibleFilters = visibleFilters.filter((v) => v.attributeName !== f.attributeName);
    });
    return visibleFilters;
  }

  private fetchFilterEntities(items: FilterBarItem[]): Observable<any> {
    const entitiesByAttributes: Record<string, string[]> = {};
    const entityFilterItems = items.filter((item) => item.searchEntities?.length);
    entityFilterItems.forEach((item) => {
      item.searchEntities.forEach((entity) => {
        if (entity.searchValue && !entity.entity) {
          const existingEntitiesForAttribute = entitiesByAttributes[item.attributeName] || [];
          existingEntitiesForAttribute.push(entity.searchValue);
          entitiesByAttributes[item.attributeName] = existingEntitiesForAttribute;
        }
      });
    });
    if (entityFilterItems.length === 0) {
      return of(undefined);
    }
    return this.fetchAllEntities(entitiesByAttributes).pipe(
      tap((indexedEntities) => {
        entityFilterItems.forEach((item) => {
          const entitiesByType = indexedEntities[item.attributeName];
          item.searchEntities.forEach((entity) => {
            if (entity.searchValue && !entity.entity) {
              entity.entity = entitiesByType[entity.searchValue];
            }
          });
        });
      }),
    );
  }

  /**
   * This method will grab all the entities using different requests for each required type. the result is merged and grouped into
   * an indexed object: first level by entity type (exec/plan/task), and then each entity by its id.
   */
  private fetchAllEntities(
    entitiesByAttributes: Record<string, string[]>,
  ): Observable<Record<string, Record<string, Execution | Plan | ExecutiontTaskParameters>>> {
    const requests$: Observable<(Execution | Plan | ExecutiontTaskParameters)[]>[] = [];
    const requestsAttributes: string[] = [];
    Object.keys(entitiesByAttributes).forEach((attribute) => {
      requestsAttributes.push(attribute);
      switch (attribute) {
        case TimeSeriesConfig.EXECUTION_ID_ATTRIBUTE:
          requests$.push(
            this._timeSeriesEntityService.getExecutions(entitiesByAttributes[TimeSeriesConfig.EXECUTION_ID_ATTRIBUTE]),
          );
          break;
        case TimeSeriesConfig.PLAN_ID_ATTRIBUTE:
          requests$.push(
            this._timeSeriesEntityService.getPlans(entitiesByAttributes[TimeSeriesConfig.PLAN_ID_ATTRIBUTE]),
          );
          break;
        case TimeSeriesConfig.TASK_ID_ATTRIBUTE:
          requests$.push(
            this._timeSeriesEntityService.getTasks(entitiesByAttributes[TimeSeriesConfig.TASK_ID_ATTRIBUTE]),
          );
          break;
        default:
          throw new Error('Unhandled entities by attribute: ' + attribute);
      }
    });
    return forkJoin(requests$).pipe(
      map((responses) => {
        const indexedEntities: Record<string, Record<string, Execution | Plan | ExecutiontTaskParameters>> = {};
        requestsAttributes.forEach((entity, i) => {
          // indexed by entity type, then by id

          const response = responses[i];
          indexedEntities[entity] = response.reduce(
            (obj: Record<string, any>, current: Execution | Plan | ExecutiontTaskParameters) => {
              obj[current.id!] = current;
              return obj;
            },
            {} as Record<string, any>,
          );
        });
        return indexedEntities;
      }),
    );
  }

  protected handleDashletEmptyState(id: string, isEmpty: boolean): void {
    if (isEmpty) {
      this.emptyItemIds.add(id);
    } else {
      this.emptyItemIds.delete(id);
    }
  }

  protected handleChartDelete(index: number): void {
    const itemToDelete = this.dashboard.dashlets[index];
    this.dashboard.dashlets.splice(index, 1);
    this.mainEngine.state.context.updateAttributes(this.collectAllAttributes());
    if (itemToDelete.type === 'TABLE') {
      this.dashboard.dashlets
        .filter((dashboardItem) => dashboardItem.masterChartId === itemToDelete.id)
        .forEach((dashboardItem) => (dashboardItem.masterChartId = undefined));
    }
    this.mainEngine.state.context.updateDashlets(this.dashboard.dashlets);
  }

  protected handleChartShiftLeft(index: number): void {
    const listLength = this.dashboard.dashlets.length;
    let swapIndex = index - 1;
    if (index === 0) {
      // first element
      swapIndex = listLength - 1;
    }
    [this.dashboard.dashlets[index], this.dashboard.dashlets[swapIndex]] = [
      this.dashboard.dashlets[swapIndex],
      this.dashboard.dashlets[index],
    ];
  }

  protected handleChartShiftRight(index: number): void {
    const listLength = this.dashboard.dashlets.length;
    let swapIndex = index + 1;
    if (index === listLength - 1) {
      // last element
      swapIndex = 0;
    }
    [this.dashboard.dashlets[index], this.dashboard.dashlets[swapIndex]] = [
      this.dashboard.dashlets[swapIndex],
      this.dashboard.dashlets[index],
    ];
  }

  protected toggleCompareMode(): void {
    this.compareModeEnabled = !this.compareModeEnabled;
    if (this.compareModeEnabled) {
      this.enableCompareMode();
    } else {
      this.disableCompareMode();
    }
    // Resize after Angular updates the DOM, since the layout shifts between 100% and 50% column width
    setTimeout(() => this.timeRanger()?.resizeRanger());
  }

  private disableCompareMode(): void {
    if (this.compareModeChangesSubscription) {
      this.compareModeChangesSubscription.unsubscribe();
      this.compareModeChangesSubscription = undefined;
    }
    this.compareEngine?.destroy();
    this.compareEngine = undefined;
    this.mainEngine.state.context.disableCompareMode();
    this.dashlets().forEach((d) => {
      if (d.getType() === 'TABLE') {
        (d as TableDashletComponent).disableCompareMode();
      }
    });
  }

  private createCompareModeFilters(): TsFilteringSettings {
    const clonedSettings: TsFilteringSettings = JSON.parse(
      JSON.stringify(this.mainEngine.state.context.getFilteringSettings()),
    );
    const hiddenFilters = clonedSettings.hiddenFilters || [];
    clonedSettings.filterItems = [...hiddenFilters, ...clonedSettings.filterItems]; // make everything visible in compare mode
    clonedSettings.filterItems.forEach((item) => {
      item.isHidden = false;
      item.updateTimeSelectionOnFilterChange = true;
      if (item.attributeName === TimeSeriesConfig.EXECUTION_ID_ATTRIBUTE) {
        item.menuOpenOnInit = FilterUtils.filterItemIsValid(item); // if there is an execution filter, we open the menu in compare for a faster comparison
        item.textValues = [];
        item.searchEntities = [];
        item.freeTextValues = [];
      }
    });
    clonedSettings.hiddenFilters = [];
    return clonedSettings;
  }

  private enableCompareMode(): void {
    if (this.compareModeChangesSubscription) {
      this.compareModeChangesSubscription.unsubscribe();
      this.compareModeChangesSubscription = undefined;
    }
    const mainState = this.mainEngine.state;
    mainState.lastChangeType = 'manual';
    const mainTimeSettings = mainState.context.getTimeRangeSettings();
    const compareModeContext = this._timeSeriesContextFactory.createContext({
      dashlets: JSON.parse(JSON.stringify(this.dashboard.dashlets)), // clone
      timeRangeSettings: {
        timeRangeSelection: { type: 'ABSOLUTE', absoluteSelection: mainTimeSettings.fullRange },
        fullRange: mainTimeSettings.fullRange,
        selectedRange: mainTimeSettings.selectedRange,
      },
      id: new Date().getTime().toString(),
      attributes: this.mainEngine.state.context.getAllAttributes(),
      grouping: mainState.context.getGroupDimensions(),
      filteringSettings: this.createCompareModeFilters(),
      colorsPool: mainState.context.colorsPool,
      syncGroups: mainState.context.getSyncGroups(),
      resolution: mainState.context.getChartsResolution(),
      metrics: this.metricTypes,
    });
    const state: DashboardState = {
      context: compareModeContext,
      getDashlets: () => Array.from(this.compareDashlets()),
      getFilterBar: () => this.compareFilterBar()!,
      getRanger: () => this.compareTimeRanger()!,
      refreshInProgress: false,
      lastChangeType: 'auto',
    };

    this.compareModeChangesSubscription = compareModeContext.settingsChange$
      .pipe(
        switchMap(() => {
          const tableRefreshes$ = this.dashlets()
            .filter((d) => d.getType() === 'TABLE')
            .map((d) => (d as TableDashletComponent).refreshCompareData().pipe(defaultIfEmpty(undefined)));
          return (tableRefreshes$.length ? forkJoin(tableRefreshes$) : of([])).pipe(catchError(() => of([])));
        }),
      )
      .subscribe();

    this.compareEngine = new DashboardStateEngine(state);
    this.compareEngine.subscribeForContextChange();
    mainState.context.enableCompareMode(compareModeContext);
    this.dashlets().forEach((d) => {
      if (d.getType() === 'TABLE') {
        (d as TableDashletComponent).enableCompareMode(compareModeContext);
      }
    });
  }

  private collectAllAttributes(): MetricAttribute[] {
    return this.dashboard.dashlets.flatMap((d) => d.attributes);
  }

  private removeOneTimeUrlParams(): void {
    const currentParams = { ...this._route.snapshot.queryParams };
    currentParams[TimeSeriesConfig.DASHBOARD_URL_PARAMS_PREFIX + 'edit'] = null;

    this._router.navigate([], {
      relativeTo: this._route,
      replaceUrl: true,
      queryParams: currentParams,
      queryParamsHandling: 'merge',
    });
  }

  protected resetDashboard(): void {
    this._timeSeriesContextFactory.destroyContext(this.storageId());
    this.dashboard = undefined as any;
    this.dashboardBackup = undefined as any;
    this.compareModeEnabled = false;
    this.resolution = undefined;
    this.mainEngine = undefined as any;
    this.compareEngine?.destroy();
    this.compareEngine = undefined;

    this._changeDetectorRef.detectChanges();

    this._dashboardService
      .getDashboardById(this.id())
      .pipe(switchMap((dashboard) => this.initState({ filters: [] }, dashboard)))
      .subscribe((context) => this.contextSettingsChanged.emit(context));
  }

  protected exportRawData(): void {
    if (this.exportInProgress || !this.mainEngine.state.context) {
      return;
    }
    this.exportInProgress = true;
    const oqlFilter = this.mainEngine.state.context.buildActiveOQL(true, true);
    this._timeSeriesService.exportRawMeasurementsAsCSV(oqlFilter).subscribe({
      complete: () => (this.exportInProgress = false),
    });
  }

  ngOnDestroy(): void {
    this.mainEngine?.destroy();
    this.compareEngine?.destroy();
    this.compareModeChangesSubscription?.unsubscribe();
    if (!this.storageId()) {
      this.mainEngine?.state?.context?.destroy?.();
      this.compareEngine?.state?.context?.destroy?.();
    }
  }
}
