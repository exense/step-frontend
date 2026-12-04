import { DebugElement } from '@angular/core';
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
import { of } from 'rxjs';
import { CallKeywordInlineComponent } from './call-keyword-inline.component';

describe('Keyword details during report refresh', () => {
  it('keeps unchanged fields mounted and updates changed values and input expressions independently', fakeAsync(() => {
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
