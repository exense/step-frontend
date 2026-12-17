import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  PrivateApplicationService,
  RichEditorDialogService,
  TableRemoteDataSourceFactoryService,
} from '@exense/step-core';
import { EMPTY, of } from 'rxjs';
import { ReportNodeDurationPipe } from '../../pipes/report-node-duration.pipe';
import { AltExecutionNodesHelperService } from '../../services/alt-execution-nodes-helper.service';
import { AltExecutionReportSettingsService } from '../../services/alt-execution-report-settings.service';
import { AltExecutionStateService } from '../../services/alt-execution-state.service';
import { AggregatedReportViewTreeStateContextService } from '../../services/aggregated-report-view-tree-state.service';
import { AggregatedTreeNode, AggregatedTreeNodeType } from '../../shared/aggregated-tree-node';
import { NodeErrorSummaryComponent } from '@exense/step-core';
import { AggregatedTreeNodeIterationListComponent } from './aggregated-tree-node-iteration-list.component';

describe('Repeated test case error summary', () => {
  it('summarizes the selected test case above its iterations and follows refreshed counts and node selection', fakeAsync(() => {
    const node: AggregatedTreeNode = {
      id: 'repeated-case',
      name: 'Repeated test case',
      icon: 'box',
      expandable: true,
      isSkipped: false,
      nodeType: AggregatedTreeNodeType.AGGREGATED_INFO,
      originalArtefact: { _class: 'TestCase' },
      artefactHash: 'case-hash',
      countByStatus: { FAILED: 3 },
      countByErrorMessage: { 'Value mismatch': 1 },
      countByChildrenErrorMessage: { 'Value mismatch': 2, 'Connection refused': 1 },
    };
    const refreshedNode = signal(node);
    const editText = jest.fn(() => of(undefined));
    TestBed.configureTestingModule({
      imports: [CommonModule, NodeErrorSummaryComponent],
      declarations: [AggregatedTreeNodeIterationListComponent, ReportNodeDurationPipe],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        provideNoopAnimations(),
        { provide: PrivateApplicationService, useValue: { getAllRepositoriesCanonicalParameters: () => of([]) } },
        { provide: RichEditorDialogService, useValue: { editText } },
        { provide: AltExecutionNodesHelperService, useValue: { getAggregatedNode: () => EMPTY } },
        { provide: AltExecutionReportSettingsService, useValue: { details: () => signal([]) } },
        {
          provide: AltExecutionStateService,
          useValue: { keywordParameters$: of({}), timeRange$: EMPTY },
        },
        {
          provide: AggregatedReportViewTreeStateContextService,
          useValue: {
            getState: () => ({
              findNodeById: (id: string) => (refreshedNode().id === id ? refreshedNode() : undefined),
            }),
          },
        },
        {
          provide: TableRemoteDataSourceFactoryService,
          useValue: { createDataSource: () => ({ totalFiltered$: of(3), connect: () => of([]) }) },
        },
      ],
    });
    const fixture = TestBed.createComponent(AggregatedTreeNodeIterationListComponent);
    fixture.componentRef.setInput('node', node);
    fixture.detectChanges();
    tick(200);
    fixture.detectChanges();

    const summary = fixture.debugElement.query(By.directive(NodeErrorSummaryComponent));
    expect(summary).not.toBeNull();
    expect(summary.nativeElement.querySelectorAll('.error-message')).toHaveLength(2);
    expect(summary.nativeElement.textContent).toContain('(3x)');
    const titles = Array.from(fixture.nativeElement.querySelectorAll('.container-title'), (el: Element) =>
      el.textContent?.trim(),
    );
    expect(titles).toEqual(['Errors', 'Iterations']);
    summary.query(By.css('.error-message')).triggerEventHandler('click');
    expect(editText).toHaveBeenCalledWith('Value mismatch', expect.objectContaining({ isReadOnly: true }));

    refreshedNode.set({ ...node, countByErrorMessage: {}, countByChildrenErrorMessage: { 'Value mismatch': 1 } });
    fixture.detectChanges();
    expect(summary.nativeElement.querySelectorAll('.error-message')).toHaveLength(1);
    expect(summary.nativeElement.textContent).toContain('Value mismatch');
    expect(summary.nativeElement.textContent).not.toContain('(3x)');
    expect(summary.nativeElement.textContent).not.toContain('Connection refused');

    fixture.componentRef.setInput('node', {
      ...node,
      id: 'another-case',
      originalArtefact: { _class: 'CallKeyword' },
      countByErrorMessage: {},
      countByChildrenErrorMessage: { 'Sibling-only failure': 200 },
    });
    fixture.detectChanges();
    tick(200);
    fixture.detectChanges();
    expect(summary.nativeElement.textContent).toContain('(200x)');
    expect(summary.nativeElement.querySelectorAll('.error-message')).toHaveLength(1);
    expect(summary.nativeElement.textContent).not.toContain('Value mismatch');

    fixture.componentRef.setInput('node', {
      ...node,
      id: 'passed-case',
      countByStatus: { PASSED: 3 },
      countByErrorMessage: {},
      countByChildrenErrorMessage: {},
    });
    fixture.detectChanges();
    tick(200);
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.directive(NodeErrorSummaryComponent))).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Iterations');
    fixture.destroy();
  }));
});
