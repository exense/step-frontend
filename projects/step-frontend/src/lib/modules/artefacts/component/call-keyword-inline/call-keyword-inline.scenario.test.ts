import { Component, DebugElement } from '@angular/core';
import { fakeAsync, flushMicrotasks, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  ARTEFACTS_COMMON_EXPORTS,
  ArtefactInlineDetailsComponent,
  ArtefactInlineFieldComponent,
  ArtefactService,
  AttachmentDialogsService,
  AugmentedResourcesService,
  AuthService,
  BaseHttpRequest,
  RichEditorDialogService,
  StepBasicsModule,
} from '@exense/step-core';
import { resizeObserverMock } from '@exense/step-core/testing';
import { of } from 'rxjs';
import { ReportRowRenderDirective } from '../../../execution/directives/report-row-render.directive';
import { ReportRowRenderQueueService } from '../../../execution/services/report-row-render-queue.service';
import { CallKeywordInlineComponent } from './call-keyword-inline.component';

@Component({
  imports: [ReportRowRenderDirective, ArtefactInlineDetailsComponent],
  providers: [ReportRowRenderQueueService],
  template: `
    @for (node of nodes; track node.id) {
      <div stepReportRowRender #row="stepReportRowRender" [selected]="node.id === 'selected'">
        @if (row.ready()) {
          <step-artefact-inline-details [reportInfo]="node" [details]="['fullInputsOutputs', 'agentRouting']" />
        }
      </div>
    }
  `,
})
class PrintableKeywordRows {
  protected readonly nodes = ['selected', 'offscreen'].map((id) => ({
    id,
    input: JSON.stringify({ customer: id + ' input' }),
    output: JSON.stringify({ result: id + ' output' }),
    agentUrl: id + '-agent',
    resolvedArtefact: { _class: 'CallKeyword' },
  }));
}

describe('Keyword details during report refresh', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [CallKeywordInlineComponent],
      imports: [StepBasicsModule, ...ARTEFACTS_COMMON_EXPORTS],
      providers: [
        { provide: BaseHttpRequest, useValue: {} },
        { provide: AugmentedResourcesService, useValue: {} },
        {
          provide: ArtefactService,
          useValue: { getArtefactType: () => ({ inlineComponent: CallKeywordInlineComponent }) },
        },
        { provide: AuthService, useValue: { hasRight: () => true, hasRight$: () => of(true) } },
        { provide: AttachmentDialogsService, useValue: {} },
        { provide: RichEditorDialogService, useValue: {} },
      ],
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('includes selected and unvisited keyword values when the browser takes its print snapshot', fakeAsync(() => {
    jest.spyOn(window, 'IntersectionObserver').mockImplementation(() => ({
      root: null,
      rootMargin: '0px',
      thresholds: [0],
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
      takeRecords: () => [],
    }));
    const fixture = TestBed.createComponent(PrintableKeywordRows);
    resizeObserverMock.resize(fixture.nativeElement, { width: 800, height: 400 });
    fixture.detectChanges();
    flushMicrotasks();
    expect(fixture.nativeElement.textContent).not.toContain('offscreen input');

    window.dispatchEvent(new Event('beforeprint'));
    for (const id of ['selected', 'offscreen']) {
      expect(fixture.nativeElement.textContent).toContain(id + ' input');
      expect(fixture.nativeElement.textContent).toContain(id + ' output');
      expect(fixture.nativeElement.textContent).toContain(id + '-agent');
    }
    window.dispatchEvent(new Event('afterprint'));
    fixture.destroy();
  }));

  it('keeps unchanged fields mounted and updates changed values and input expressions independently', fakeAsync(() => {
    const fixture = TestBed.createComponent(ArtefactInlineDetailsComponent);
    const refresh = (input: string, output: string, expression = 'customer.id', attachmentName?: string): void => {
      fixture.componentRef.setInput('reportInfo', {
        id: 'call',
        input: JSON.stringify({ customer: input }),
        output: JSON.stringify({ result: output }),
        attachments: attachmentName ? [{ id: 'log', name: attachmentName, mimeType: 'application/zip' }] : [],
        resolvedArtefact: { _class: 'CallKeyword', argument: { value: JSON.stringify({ customer: { expression } }) } },
      });
      fixture.detectChanges();
      flushMicrotasks();
      fixture.detectChanges();
    };
    const fields = (): DebugElement[] =>
      fixture.debugElement
        .queryAll(By.directive(ArtefactInlineFieldComponent))
        .filter((field) => !field.nativeElement.closest('.invisible-items'));

    refresh('first customer', 'first result');
    const [input, output] = fields();
    expect(input.nativeElement.textContent).toContain('first customer');
    expect(output.nativeElement.textContent).toContain('first result');
    refresh('first customer', 'first result', 'customer.id', 'customer-log.zip');
    expect(fixture.nativeElement.textContent).toContain('customer-log.zip');
    expect(fields()[0].nativeElement === input.nativeElement).toBe(true);
    expect(fields()[1].nativeElement === output.nativeElement).toBe(true);

    refresh('first customer', 'updated result');
    expect(fixture.nativeElement.textContent).not.toContain('customer-log.zip');
    const updatedOutput = fields()[1].nativeElement;
    expect(fields()[0].nativeElement === input.nativeElement).toBe(true);
    expect(updatedOutput.textContent).toContain('updated result');
    refresh('first customer', 'updated result', 'selectedCustomer.id');
    expect((fields()[0].componentInstance as ArtefactInlineFieldComponent).getItem().value?.expression).toBe(
      'selectedCustomer.id',
    );
    refresh('second customer', 'updated result', 'selectedCustomer.id');
    expect(fields()[0].nativeElement.textContent).toContain('second customer');
    expect(fields()[1].nativeElement === updatedOutput).toBe(true);
  }));
});
