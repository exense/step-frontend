import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  AugmentedControllerService,
  CustomRegistriesModule,
  DialogsService,
  PlansService,
  PrivateApplicationService,
  ReportNode,
  ReportNodeErrorsComponent,
} from '@exense/step-core';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { ArtefactsModule } from '../../../artefacts/artefacts.module';
import { AltReportNodeListSortDirective } from '../../directives/alt-report-node-list-sort.directive';
import { AltExecutionNodesHelperService } from '../../services/alt-execution-nodes-helper.service';
import { AltReportNodeDetailsComponent } from './alt-report-node-details.component';

describe('Node error details', () => {
  let fixture: ComponentFixture<AltReportNodeDetailsComponent>;
  let getReportNodesWithErrors: jest.Mock;

  const testCase = (id: string, overrides: Partial<ReportNode> = {}): ReportNode => ({
    id,
    _class: 'step.artefacts.reports.TestCaseReportNode',
    name: id,
    status: 'FAILED',
    artefactHash: `hash-${id}`,
    resolvedArtefact: { _class: 'TestCase' },
    ...overrides,
  });

  const selectNode = (node: ReportNode): void => {
    fixture.componentRef.setInput('node', node);
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
  };

  beforeEach(() => {
    getReportNodesWithErrors = jest.fn(() => of([]));
    TestBed.configureTestingModule({
      imports: [
        CommonModule,
        CustomRegistriesModule,
        ArtefactsModule,
        AltReportNodeListSortDirective,
        ReportNodeErrorsComponent,
      ],
      declarations: [AltReportNodeDetailsComponent],
      providers: [
        provideNoopAnimations(),
        { provide: AugmentedControllerService, useValue: { getReportNodesWithErrors } },
        { provide: AltExecutionNodesHelperService, useValue: { getReportNodeUpdatable: () => EMPTY } },
        { provide: PlansService, useValue: { getArtefactTypes: () => of(['TestCase']) } },
        { provide: PrivateApplicationService, useValue: { getAllRepositoriesCanonicalParameters: () => of([]) } },
        { provide: DialogsService, useValue: { showErrorMsg: () => of(undefined) } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(AltReportNodeDetailsComponent);
  });

  afterEach(() => fixture.destroy());

  it('shows the selected test case error without a tree and previews only truncated messages on hover', fakeAsync(() => {
    const message = `Assertion failed\n${'Expected response body to contain the requested value. '.repeat(30)}`;
    selectNode(testCase('failed-case', { error: { msg: message } }));

    const error = fixture.debugElement.query(By.css('.node-error'));
    expect(error).not.toBeNull();
    expect(error.nativeElement.textContent).toContain(message);
    expect(error.query(By.css('button'))).toBeNull();
    const preview = error.nativeElement.querySelector('.error-message');
    const trigger = error.nativeElement.querySelector('.trigger-wrapper');
    Object.defineProperty(preview, 'clientHeight', { value: 40 });
    Object.defineProperty(preview, 'scrollHeight', { value: 160 });
    trigger.click();
    expect(document.querySelector('.error-popover')).toBeNull();
    trigger.dispatchEvent(new MouseEvent('mouseenter'));
    tick(350);
    fixture.detectChanges();
    expect(document.querySelector('.error-popover')?.textContent).toContain(message);
    trigger.dispatchEvent(new MouseEvent('mouseleave'));
    tick(450);
    expect(document.querySelector('.error-popover')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.node-error')).toHaveLength(1);

    getReportNodesWithErrors.mockReturnValueOnce(throwError(() => new Error('Additional details unavailable')));
    selectNode(testCase('technical-case', { status: 'TECHNICAL_ERROR', error: { msg: 'Connection refused' } }));
    fixture.nativeElement.querySelector('.node-error .trigger-wrapper').dispatchEvent(new MouseEvent('mouseenter'));
    tick(350);
    fixture.detectChanges();
    expect(document.querySelector('.error-popover')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Connection refused');
    expect(fixture.nativeElement.textContent).not.toContain('Assertion failed');

    selectNode(testCase('passed-case', { status: 'PASSED' }));
    expect(fixture.nativeElement.querySelector('.node-error')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Connection refused');
  }));

  it('shows available contributing errors and clears them when selecting another test case', fakeAsync(() => {
    const firstErrors = new Subject<ReportNode[]>();
    const nextErrors = new Subject<ReportNode[]>();
    getReportNodesWithErrors.mockReturnValueOnce(firstErrors).mockReturnValueOnce(nextErrors);
    selectNode(testCase('first-case', { status: 'TECHNICAL_ERROR' }));
    expect(getReportNodesWithErrors).toHaveBeenCalledWith('first-case', expect.objectContaining({ skip: 0 }));
    expect(fixture.nativeElement.querySelector('.node-error')).toBeNull();

    firstErrors.next([
      { _class: 'Assert', id: 'assert-1', name: 'Check response', error: { msg: 'Value mismatch' } },
      { _class: 'Assert', id: 'assert-2', name: 'Check response again', error: { msg: 'Value mismatch' } },
      { _class: 'CallKeyword', id: 'technical', name: 'Request', error: { msg: 'Connection reset' } },
    ]);
    fixture.detectChanges();
    const errors = fixture.debugElement.queryAll(By.css('.node-error'));
    expect(errors).toHaveLength(2);
    expect(errors[0].nativeElement.querySelector('.error-count').textContent).toBe('2x');
    expect(errors[1].nativeElement.querySelector('.error-count')).toBeNull();
    expect(errors[0].nativeElement.textContent).toContain('Value mismatch');
    expect(errors[1].nativeElement.textContent).toContain('Connection reset');

    selectNode(testCase('next-case'));
    expect(getReportNodesWithErrors).toHaveBeenCalledWith('next-case', expect.objectContaining({ skip: 0 }));
    expect(fixture.nativeElement.textContent).not.toContain('Value mismatch');
    firstErrors.next([{ _class: 'Assert', id: 'late', error: { msg: 'Stale response' } }]);
    nextErrors.next([{ _class: 'Check', id: 'sibling-check', error: { msg: 'Sibling-only failure' } }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Errors');
    expect(fixture.nativeElement.textContent).toContain('Sibling-only failure');
    expect(fixture.nativeElement.textContent).not.toContain('Stale response');
    expect(fixture.nativeElement.textContent).not.toContain('Connection reset');
    expect(fixture.nativeElement.querySelectorAll('.node-error')).toHaveLength(1);

    selectNode(testCase('passed-case', { status: 'PASSED' }));
    expect(fixture.nativeElement.textContent).not.toContain('Sibling-only failure');
    expect(fixture.nativeElement.querySelector('.node-error')).toBeNull();
  }));

  it('groups all descendant pages before paging distinct messages and preserves direct errors on failure', fakeAsync(() => {
    const descendants = Array.from(
      { length: 205 },
      (_, index): ReportNode => ({
        id: `error-${index}`,
        _class: 'Assert',
        error: { msg: index < 200 ? 'Repeated failure' : `Failure ${index}` },
      }),
    );
    getReportNodesWithErrors.mockImplementation((_id: string, options: { skip: number; limit: number }) =>
      of(descendants.slice(options.skip, options.skip + options.limit)),
    );
    selectNode(testCase('many-errors', { error: { msg: 'Repeated failure' } }));
    expect(fixture.nativeElement.querySelectorAll('.node-error')).toHaveLength(5);
    expect(fixture.nativeElement.querySelector('.error-count').textContent).toBe('201x');
    expect(fixture.nativeElement.textContent).not.toContain('Failure 204');

    const requests = getReportNodesWithErrors.mock.calls.length;
    fixture.debugElement.query(By.css('[aria-label="Next errors"]')).triggerEventHandler('click');
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.node-error')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Failure 204');
    expect(getReportNodesWithErrors).toHaveBeenCalledTimes(requests);
    expect(fixture.nativeElement.querySelector('[aria-label="Next errors"]').disabled).toBe(true);

    getReportNodesWithErrors.mockReturnValue(throwError(() => new Error('Additional errors unavailable')));
    selectNode(testCase('another-case', { error: { msg: 'Direct error' } }));
    expect(fixture.nativeElement.textContent).toContain('Direct error');
    expect(fixture.nativeElement.textContent).toContain('Could not load additional errors.');
    expect(fixture.nativeElement.textContent).not.toContain('Failure 204');
    expect(fixture.nativeElement.querySelectorAll('.node-error')).toHaveLength(1);
  }));

  it('shows grouped technical and descendant errors in a loop and isolates a selected iteration', fakeAsync(() => {
    const errorsByNode: Record<string, ReportNode[]> = {
      loop: [
        { _class: 'Assert', id: 'check-1', error: { msg: 'Value mismatch' } },
        { _class: 'Assert', id: 'check-2', error: { msg: 'Value mismatch' } },
        { _class: 'CallKeyword', id: 'technical', error: { msg: 'Connection refused' } },
      ],
      'iteration-2': [{ _class: 'Assert', id: 'iteration-check', error: { msg: 'Iteration 2 only' } }],
      sibling: [{ _class: 'Assert', id: 'sibling-check', error: { msg: 'Sibling only' } }],
    };
    getReportNodesWithErrors.mockImplementation((id: string) => of(errorsByNode[id]));
    selectNode({
      ...testCase('loop', { status: 'TECHNICAL_ERROR', error: { msg: 'Loop error' } }),
      resolvedArtefact: { _class: 'For', dataSource: {} } as ReportNode['resolvedArtefact'],
    });
    expect(fixture.nativeElement.querySelector('step-for-report-details')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.node-error')).toHaveLength(3);
    expect(fixture.nativeElement.textContent).toContain('Loop error');
    expect(fixture.nativeElement.textContent).toContain('Connection refused');
    expect(fixture.nativeElement.querySelector('.error-count').textContent).toBe('2x');
    expect(fixture.nativeElement.textContent).not.toContain('Sibling only');

    selectNode(testCase('iteration-2', { artefactHash: 'shared-iteration-hash' }));
    expect(getReportNodesWithErrors).toHaveBeenLastCalledWith('iteration-2', expect.objectContaining({ skip: 0 }));
    expect(fixture.nativeElement.querySelectorAll('.node-error')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Iteration 2 only');
    expect(fixture.nativeElement.textContent).not.toContain('Loop error');
    expect(fixture.nativeElement.textContent).not.toContain('Value mismatch');
    expect(fixture.nativeElement.textContent).not.toContain('Sibling only');
  }));
});
