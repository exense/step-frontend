import { CommonModule } from '@angular/common';
import { Component, forwardRef, NO_ERRORS_SCHEMA } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import {
  DialogsService,
  ExecutionCustomPanelRegistryService,
  GridItemDirective,
  GridLayoutComponent,
  GridPersistenceStateService,
  IS_SMALL_SCREEN,
  provideGridLayoutConfig,
  WidgetsPersistenceStateService,
} from '@exense/step-core';
import { of } from 'rxjs';
import { DashboardUrlParamsService } from '../../../timeseries/modules/_common/injectables/dashboard-url-params.service';
import { AggregatedTreeNodeDialogHooksService } from '../../services/aggregated-tree-node-dialog-hooks.service';
import { AltExecutionRefreshActivityService } from '../../services/alt-execution-refresh-activity.service';
import { AltExecutionStateService } from '../../services/alt-execution-state.service';
import { AltKeywordNodesStateService } from '../../services/alt-keyword-nodes-state.service';
import { AltTestCasesNodesStateService } from '../../services/alt-test-cases-nodes-state.service';
import { AltExecutionRefreshActivity } from '../../shared/alt-execution-refresh-activity.enum';
import { AltExecutionTreeWidgetComponent } from '../alt-execution-tree-widget/alt-execution-tree-widget.component';
import { AltReportNodeTestcasesWidgetComponent } from '../alt-report-node-testcases-widget/alt-report-node-testcases-widget.component';
import { AltExecutionReportComponent } from './alt-execution-report.component';

@Component({
  selector: 'step-alt-execution-tree-widget',
  template: '',
  providers: [{ provide: AltExecutionTreeWidgetComponent, useExisting: forwardRef(() => TreeWidget) }],
})
class TreeWidget {}

@Component({
  selector: 'step-alt-report-node-testcases-widget',
  template: '',
  providers: [{ provide: AltReportNodeTestcasesWidgetComponent, useExisting: forwardRef(() => TestCasesWidget) }],
})
class TestCasesWidget {}

describe('Execution report tree refresh', () => {
  it('enables the tree for its widgets, pauses it on a Steps-only layout and leaves drilldown refresh available', fakeAsync(() => {
    const layouts = { steps: ['keywordsList'], tree: ['keywordsList', 'executionTree'], testCases: ['testCases'] };
    TestBed.configureTestingModule({
      declarations: [AltExecutionReportComponent],
      imports: [CommonModule, GridItemDirective, GridLayoutComponent, TreeWidget, TestCasesWidget],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideRouter([]),
        AltExecutionRefreshActivityService,
        { provide: ActivatedRoute, useValue: { snapshot: { data: {} } } },
        {
          provide: AltExecutionStateService,
          useValue: { testCases$: of([{}, {}]), timeRangeSelection$: of({ type: 'FULL' }) },
        },
        ...provideGridLayoutConfig(
          'report',
          ['keywordsList', 'executionTree', 'testCases'].map((widgetType, weight) => ({
            widgetType,
            title: widgetType,
            weight,
            widthInCells: 1,
            heightInCells: 1,
          })),
        ),
        {
          provide: GridPersistenceStateService,
          useValue: {
            getGridPresets: () => of(Object.keys(layouts).map((key) => ({ key, value: key }))),
            getGridPreferredPresetSelection: () => of('steps'),
            getGridDefaultPresetSelection: () => of('steps'),
            setGridSelectedPresetSelection: jest.fn(),
            load: (_grid: string, id: keyof typeof layouts) =>
              of({
                id,
                layout: {
                  widgets: layouts[id].map((widgetType, i) => ({
                    widgetType,
                    position: { column: 1, row: i + 1, widthInCells: 1, heightInCells: 1 },
                  })),
                },
              }),
          },
        },
        { provide: IS_SMALL_SCREEN, useValue: of(false) },
        { provide: ExecutionCustomPanelRegistryService, useValue: { getItemInfos: () => [] } },
        {
          provide: AggregatedTreeNodeDialogHooksService,
          useValue: { useStrategy: jest.fn(), cleanupStrategy: jest.fn() },
        },
        { provide: DashboardUrlParamsService, useValue: { patchUrlParams: jest.fn() } },
        { provide: DialogsService, useValue: {} },
        { provide: AltKeywordNodesStateService, useValue: {} },
        { provide: AltTestCasesNodesStateService, useValue: {} },
      ],
    });
    const activity = TestBed.inject(AltExecutionRefreshActivityService);
    const tree = AltExecutionRefreshActivity.TREE;
    const steps = AltExecutionRefreshActivity.KEYWORDS_TABLE;
    activity.setupRefreshActivity(tree, steps);
    let treeActive = false;
    let stepsActive = false;
    activity.isActive$(tree).subscribe((active) => (treeActive = active));
    activity.isActive$(steps).subscribe((active) => (stepsActive = active));
    const fixture = TestBed.createComponent(AltExecutionReportComponent);
    const setLayout = (id: keyof typeof layouts): void => {
      TestBed.inject(WidgetsPersistenceStateService).selectPreset(id);
      fixture.detectChanges();
      tick(20);
      fixture.detectChanges();
    };

    setLayout('steps');
    expect(stepsActive).toBe(true);
    expect(treeActive).toBe(false);
    setLayout('tree');
    expect(treeActive).toBe(true);
    setLayout('testCases');
    expect(treeActive).toBe(true);
    setLayout('steps');
    expect(treeActive).toBe(false);
    fixture.destroy();
    activity.setupRefreshActivity(tree, steps);
    expect(treeActive).toBe(true);
  }));
});
