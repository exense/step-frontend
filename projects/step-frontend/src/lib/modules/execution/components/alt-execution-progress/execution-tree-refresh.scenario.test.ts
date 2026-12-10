import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, Data, provideRouter } from '@angular/router';
import {
  AggregatedReport,
  ArtefactService,
  AugmentedControllerService,
  AugmentedExecutionsService,
  AugmentedPlansService,
  AugmentedTimeSeriesService,
  DialogsService,
  ExecutionReportStaticLayoutRegistryService,
  GridEditableService,
  IDE_MODE,
  IS_SMALL_SCREEN,
  SPLIT_EXPORTS,
  SystemService,
  TableRemoteDataSourceFactoryService,
  TimeRangeSelection,
  TreeNodeUtilsService,
  ViewRegistryService,
} from '@exense/step-core';
import { resizeObserverMock } from '@exense/step-core/testing';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { DashboardUrlParamsService } from '../../../timeseries/modules/_common/injectables/dashboard-url-params.service';
import { ActiveExecutionContextService } from '../../services/active-execution-context.service';
import { ActiveExecutionsService } from '../../services/active-executions.service';
import { AggregatedReportViewTreeNodeUtilsService } from '../../services/aggregated-report-view-tree-node-utils.service';
import {
  AGGREGATED_TREE_WIDGET_STATE,
  AggregatedReportViewTreeStateContextService,
  AggregatedReportViewTreeStateService,
} from '../../services/aggregated-report-view-tree-state.service';
import { AggregatedTreeDataLoaderService } from '../../services/aggregated-tree-data-loader.service';
import { AltExecutionDialogsService } from '../../services/alt-execution-dialogs.service';
import { AltExecutionDrilldownNavigationUtilsService } from '../../services/alt-execution-drilldown-navigation-utils.service';
import { AltExecutionNodesHelperService } from '../../services/alt-execution-nodes-helper.service';
import { AltExecutionRefreshActivityService } from '../../services/alt-execution-refresh-activity.service';
import { AltExecutionReportSettingsService } from '../../services/alt-execution-report-settings.service';
import { AltExecutionStateService } from '../../services/alt-execution-state.service';
import { AltExecutionTabsService } from '../../services/alt-execution-tabs.service';
import { EXECUTION_ID } from '../../services/execution-id.token';
import { AltExecutionRefreshActivity } from '../../shared/alt-execution-refresh-activity.enum';
import { DrilldownRootType } from '../../shared/drilldown-root-type';
import { DrillDownStackItemType } from '../../shared/drilldown-stack-item';
import { TestCasesDisplayMode } from '../../shared/test-cases-display-mode';
import { AggregatedTreeNodeDrilldownComponent } from '../aggregated-tree-node-drilldown/aggregated-tree-node-drilldown.component';
import { AltExecutionProgressComponent } from './alt-execution-progress.component';

jest.mock('../../../timeseries/modules/_common/types/uPlot', () => ({
  __esModule: true,
  default: jest.requireActual('uplot'),
}));

describe('Aggregate tree on demand', () => {
  it('keeps the current test case available on return and waits for a fresh tree after a range change', fakeAsync(() => {
    const execution = new BehaviorSubject({ id: 'execution', status: 'RUNNING' });
    const selection = new BehaviorSubject<TimeRangeSelection>({ type: 'FULL' });
    const routeData = new Subject<Data>();
    const report = (name: string): AggregatedReport => ({
      aggregatedReportView: { artefact: { id: 'root', _class: 'TestCase', attributes: { name } } },
    });
    const pending = new Subject<AggregatedReport>();
    const latest = new Subject<AggregatedReport>();
    const fullTree = jest
      .fn()
      .mockReturnValueOnce(of(report('First result')))
      .mockReturnValueOnce(pending);
    const rangedTree = jest.fn().mockReturnValue(latest);
    TestBed.configureTestingModule({
      declarations: [AltExecutionProgressComponent, AggregatedTreeNodeDrilldownComponent],
      imports: [SPLIT_EXPORTS],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideRouter([]),
        provideNoopAnimations(),
        AltExecutionRefreshActivityService,
        AltExecutionTabsService,
        AltExecutionNodesHelperService,
        AggregatedTreeDataLoaderService,
        AggregatedReportViewTreeNodeUtilsService,
        AggregatedReportViewTreeStateContextService,
        { provide: AGGREGATED_TREE_WIDGET_STATE, useClass: AggregatedReportViewTreeStateService },
        { provide: TreeNodeUtilsService, useExisting: AggregatedReportViewTreeNodeUtilsService },
        { provide: AltExecutionStateService, useValue: { testCasesDisplayMode$: of(TestCasesDisplayMode.AGGREGATED) } },
        { provide: AltExecutionReportSettingsService, useValue: { details: () => signal([]) } },
        { provide: AltExecutionDrilldownNavigationUtilsService, useValue: {} },
        { provide: ArtefactService, useValue: { getArtefactType: () => undefined } },
        { provide: ActivatedRoute, useValue: { data: routeData, snapshot: { url: [], data: {}, queryParams: {} } } },
        {
          provide: ActiveExecutionContextService,
          useValue: {
            executionId$: of('execution'),
            activeExecution$: of({ execution$: execution, timeRangeSelectionChange$: selection }),
            adjustAutoRefresh: jest.fn(),
          },
        },
        { provide: ActiveExecutionsService, useValue: { hasExecution: () => true } },
        {
          provide: AugmentedExecutionsService,
          useValue: {
            getFullAggregatedReportView: fullTree,
            getAggregatedReportView: rangedTree,
            getFlatAggregatedReportView: () => of({ aggregatedReportViews: [] }),
          },
        },
        {
          provide: AugmentedControllerService,
          useValue: { createDataSource: () => ({ sharable: () => ({ reload: jest.fn(), destroy: jest.fn() }) }) },
        },
        { provide: DashboardUrlParamsService, useValue: { patchUrlParams: jest.fn() } },
        { provide: GridEditableService, useValue: { editMode: signal(false) } },
        { provide: ViewRegistryService, useValue: { getDashlets: () => [] } },
        { provide: EXECUTION_ID, useValue: () => 'execution' },
        { provide: IDE_MODE, useValue: false },
        { provide: IS_SMALL_SCREEN, useValue: of(false) },
        ...[
          DialogsService,
          AltExecutionDialogsService,
          AugmentedPlansService,
          AugmentedTimeSeriesService,
          SystemService,
          TableRemoteDataSourceFactoryService,
        ].map((provide) => ({ provide, useValue: {} })),
        ExecutionReportStaticLayoutRegistryService,
      ],
    })
      .overrideComponent(AltExecutionProgressComponent, { set: { template: '', providers: [], hostDirectives: [] } })
      .overrideComponent(AggregatedTreeNodeDrilldownComponent, { set: { providers: [] } });
    const tree = TestBed.inject(AGGREGATED_TREE_WIDGET_STATE);
    TestBed.inject(AggregatedReportViewTreeStateContextService).setState(tree);
    const activity = TestBed.inject(AltExecutionRefreshActivityService);
    const fixture = TestBed.createComponent(AltExecutionProgressComponent);
    fixture.detectChanges();
    tick(500);
    expect(fullTree).not.toHaveBeenCalled();
    activity.setupRefreshActivity(AltExecutionRefreshActivity.TREE);
    tick(500);
    const nodeId = tree.rootNodeId()!;
    expect(tree.findNodeById(nodeId)?.name).toBe('First result');
    execution.next({ ...execution.value });
    tick(250);
    expect(pending.observed).toBe(true);

    // The report guard runs before the layout exposes its Test Cases widget.
    activity.setupReportRefreshActivity();
    activity.setupReportRefreshActivity(true);
    expect(tree.findNodesByArtefactId('root').map((node) => node.id)).toEqual([nodeId]);

    activity.setupRefreshActivity();
    const range = { from: 100, to: 200 };
    selection.next({ type: 'ABSOLUTE', absoluteSelection: range });
    expect(tree.findNodesByArtefactId('root')).toEqual([]);
    execution.next({ ...execution.value });
    tick(500);
    expect(pending.observed).toBe(false);
    expect(rangedTree).not.toHaveBeenCalled();
    activity.setupRefreshActivity(AltExecutionRefreshActivity.TREE);
    const drilldown = TestBed.createComponent(AggregatedTreeNodeDrilldownComponent);
    resizeObserverMock.resize(drilldown.nativeElement, { width: 1200, height: 700 });
    drilldown.autoDetectChanges();
    routeData.next({
      drilldownState: [
        { type: DrillDownStackItemType.ROOT, rootType: DrilldownRootType.TESTCASES, nodeId: 'root' },
        { type: DrillDownStackItemType.AGGREGATED_REPORT_NODE, nodeId },
      ],
    });
    const iterations = (): (HTMLElement & { node: { name: string }; partialTreeRootNodeId?: string }) | null =>
      drilldown.nativeElement.querySelector('step-aggregated-tree-node-iteration-list');
    tick(250);
    expect(iterations()).toBeNull();
    expect(rangedTree).toHaveBeenCalledTimes(1);
    expect(rangedTree).toHaveBeenCalledWith('execution', { range });
    latest.next({ ...report('Latest result'), partialTreeRootNodeId: 'current-subtree' });
    latest.complete();
    tick();
    drilldown.detectChanges();
    expect(iterations()?.node?.name).toBe('Latest result');
    expect(iterations()?.partialTreeRootNodeId).toBe('current-subtree');

    const relative: TimeRangeSelection = {
      type: 'RELATIVE',
      relativeSelection: { timeInMs: 100 },
      absoluteSelection: range,
    };
    rangedTree.mockReturnValue(of(report('Relative window')));
    selection.next(relative);
    tick(250);
    expect(rangedTree).toHaveBeenLastCalledWith('execution', { range });
    // The picker can reuse a relative option and replace its resolved bounds.
    relative.absoluteSelection = { from: 200, to: 300 };
    selection.next(relative);
    tick(250);
    expect(rangedTree).toHaveBeenLastCalledWith('execution', { range: relative.absoluteSelection });
  }));
});
