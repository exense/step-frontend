import { CommonModule } from '@angular/common';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  AugmentedControllerService,
  DialogsService,
  PlansService,
  PrivateApplicationService,
  ReportNode,
  RichEditorDialogService,
} from '@exense/step-core';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { ArtefactsModule } from '../../../artefacts/artefacts.module';
import { AltReportNodeListSortDirective } from '../../directives/alt-report-node-list-sort.directive';
import { AltExecutionNodesHelperService } from '../../services/alt-execution-nodes-helper.service';
import { TestCaseErrorsComponent } from '../test-case-errors/test-case-errors.component';
import { AltReportNodeDetailsComponent } from './alt-report-node-details.component';

describe('Test case error details', () => {
  let fixture: ComponentFixture<AltReportNodeDetailsComponent>;
  let getReportNodesWithErrors: jest.Mock;
  let editText: jest.Mock;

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
    editText = jest.fn(() => of(undefined));
    TestBed.configureTestingModule({
      imports: [CommonModule, ArtefactsModule, AltReportNodeListSortDirective, TestCaseErrorsComponent],
      declarations: [AltReportNodeDetailsComponent],
      providers: [
        provideNoopAnimations(),
        { provide: AugmentedControllerService, useValue: { getReportNodesWithErrors } },
        { provide: AltExecutionNodesHelperService, useValue: { getReportNodeUpdatable: () => EMPTY } },
        { provide: PlansService, useValue: { getArtefactTypes: () => of(['TestCase']) } },
        { provide: PrivateApplicationService, useValue: { getAllRepositoriesCanonicalParameters: () => of([]) } },
        { provide: DialogsService, useValue: { showErrorMsg: () => of(undefined) } },
        { provide: RichEditorDialogService, useValue: { editText } },
      ],
      schemas: [NO_ERRORS_SCHEMA],
    });
    fixture = TestBed.createComponent(AltReportNodeDetailsComponent);
  });

  afterEach(() => fixture.destroy());

  it('shows the selected test case error without a tree and opens the full message', fakeAsync(() => {
    const message = `Assertion failed\n${'Expected response body to contain the requested value. '.repeat(30)}`;
    selectNode(testCase('failed-case', { error: { msg: message } }));

    const error = fixture.debugElement.query(By.css('.test-case-error'));
    expect(error).not.toBeNull();
    expect(error.nativeElement.textContent).toContain(message);
    error.query(By.css('button')).triggerEventHandler('click');
    expect(editText).toHaveBeenCalledWith(message, expect.objectContaining({ isReadOnly: true, wrapText: true }));
    expect(fixture.nativeElement.querySelectorAll('.test-case-error')).toHaveLength(1);

    getReportNodesWithErrors.mockReturnValueOnce(throwError(() => new Error('Additional details unavailable')));
    selectNode(testCase('technical-case', { status: 'TECHNICAL_ERROR', error: { msg: 'Connection refused' } }));
    expect(fixture.nativeElement.textContent).toContain('Connection refused');
    expect(fixture.nativeElement.textContent).not.toContain('Assertion failed');

    selectNode(testCase('passed-case', { status: 'PASSED' }));
    expect(fixture.nativeElement.querySelector('.test-case-error')).toBeNull();
    expect(fixture.nativeElement.textContent).not.toContain('Connection refused');
  }));

  it('shows available contributing errors and clears them when selecting another test case', fakeAsync(() => {
    const firstErrors = new Subject<ReportNode[]>();
    const nextErrors = new Subject<ReportNode[]>();
    getReportNodesWithErrors.mockReturnValueOnce(firstErrors).mockReturnValueOnce(nextErrors);
    selectNode(testCase('first-case', { status: 'TECHNICAL_ERROR' }));
    expect(getReportNodesWithErrors).toHaveBeenCalledWith('first-case', { skip: 0, limit: 6 });
    expect(fixture.nativeElement.querySelector('.test-case-error')).toBeNull();

    firstErrors.next([
      { _class: 'Assert', id: 'assert-1', name: 'Check response', error: { msg: 'Value mismatch' } },
      { _class: 'Assert', id: 'assert-2', name: 'Check response again', error: { msg: 'Value mismatch' } },
      { _class: 'CallKeyword', id: 'technical', name: 'Request', error: { msg: 'Connection reset' } },
    ]);
    fixture.detectChanges();
    const errors = fixture.debugElement.queryAll(By.css('.test-case-error'));
    expect(errors).toHaveLength(3);
    expect(errors[0].nativeElement.textContent).toContain('Check response:');
    expect(errors[0].nativeElement.textContent).toContain('Value mismatch');
    expect(errors[2].nativeElement.textContent).toContain('Connection reset');

    selectNode(testCase('next-case'));
    expect(getReportNodesWithErrors).toHaveBeenCalledWith('next-case', { skip: 0, limit: 6 });
    expect(fixture.nativeElement.textContent).not.toContain('Value mismatch');
    firstErrors.next([{ _class: 'Assert', id: 'late', error: { msg: 'Stale response' } }]);
    nextErrors.next([{ _class: 'Check', id: 'sibling-check', error: { msg: 'Sibling-only failure' } }]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Errors');
    expect(fixture.nativeElement.textContent).toContain('Sibling-only failure');
    expect(fixture.nativeElement.textContent).not.toContain('Stale response');
    expect(fixture.nativeElement.textContent).not.toContain('Connection reset');
    expect(fixture.nativeElement.querySelectorAll('.test-case-error')).toHaveLength(1);

    selectNode(testCase('passed-case', { status: 'PASSED' }));
    expect(fixture.nativeElement.textContent).not.toContain('Sibling-only failure');
    expect(fixture.nativeElement.querySelector('.test-case-error')).toBeNull();
  }));

  it('pages errors within the selected test case and resets the page when switching nodes', fakeAsync(() => {
    const descendants = Array.from(
      { length: 5 },
      (_, index): ReportNode => ({
        id: `error-${index}`,
        _class: 'Assert',
        name: 'Repeated assertion',
        error: { msg: `Failure ${index}` },
      }),
    );
    getReportNodesWithErrors.mockReturnValueOnce(of(descendants));
    selectNode(testCase('many-errors', { error: { msg: 'Direct error' } }));
    expect(getReportNodesWithErrors).toHaveBeenLastCalledWith('many-errors', { skip: 0, limit: 5 });
    expect(fixture.nativeElement.querySelectorAll('.test-case-error')).toHaveLength(5);
    expect(fixture.nativeElement.textContent).toContain('Direct error');
    expect(fixture.nativeElement.textContent).not.toContain('Failure 4');

    const nextPage = new Subject<ReportNode[]>();
    getReportNodesWithErrors.mockReturnValueOnce(nextPage);
    fixture.debugElement.query(By.css('[aria-label="Next errors"]')).triggerEventHandler('click');
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(getReportNodesWithErrors).toHaveBeenLastCalledWith('many-errors', { skip: 4, limit: 6 });
    expect(fixture.nativeElement.textContent).not.toContain('Failure 0');
    nextPage.next([descendants[4]]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.test-case-error')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('Failure 4');
    expect(fixture.nativeElement.querySelector('[aria-label="Next errors"]').disabled).toBe(true);

    getReportNodesWithErrors.mockReturnValueOnce(of(descendants));
    fixture.debugElement.query(By.css('[aria-label="Previous errors"]')).triggerEventHandler('click');
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Direct error');

    getReportNodesWithErrors.mockReturnValueOnce(throwError(() => new Error('Page unavailable')));
    fixture.debugElement.query(By.css('[aria-label="Next errors"]')).triggerEventHandler('click');
    fixture.detectChanges();
    tick();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Could not load additional errors.');
    expect(fixture.nativeElement.querySelector('[aria-label="Previous errors"]').disabled).toBe(false);

    selectNode(testCase('another-case'));
    expect(getReportNodesWithErrors).toHaveBeenLastCalledWith('another-case', { skip: 0, limit: 6 });
    expect(fixture.nativeElement.textContent).not.toContain('Failure 4');
    expect(fixture.nativeElement.textContent).not.toContain('Could not load additional errors.');
  }));
});
