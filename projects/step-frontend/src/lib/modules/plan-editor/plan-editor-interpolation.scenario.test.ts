import { ApplicationRef, Component } from '@angular/core';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import {
  AbstractArtefact,
  ArtefactService,
  AuthService,
  AugmentedPlansService,
  AugmentedScreenService,
  DRAG_DROP_EXPORTS,
  DynamicFormsModule,
  DynamicValueString,
  FunctionActionsService,
  LOCAL_STORAGE,
  PlanContext,
  PlanContextApiService,
  PlansService,
  PlanTreeComponent,
  provideTestStepApi,
  SCREEN_WIDTH,
} from '@exense/step-core';
import { EchoComponent } from '../artefacts/component/echo/echo.component';
import { EchoArtefact } from '../artefacts/types/echo.artefact';
import { SetArtefact } from '../artefacts/types/set.artefact';
import { PlanCommonTreeEditorFormComponent } from './components/plan-common-tree-editor-form/plan-common-tree-editor-form.component';
import { PlanEditorBaseComponent } from './components/plan-editor-base/plan-editor-base.component';

const EXECUTION_PARAMETER = 'env';
const KEYWORD_PRODUCT = 'output';
const PLAN_VARIABLE = 'myVar';
const KEYWORD_SCOPE = 'Inspect keyword output';
const FOLLOWING_SIBLING = 'Show order status';
const PLAIN_HELP = 'Use ${variable} to insert a variable value.';
const GROOVY_HELP = 'Groovy expression';
const FIXTURE_EXPRESSIONS = [EXECUTION_PARAMETER, KEYWORD_PRODUCT, PLAN_VARIABLE];

@Component({
  imports: [DynamicFormsModule, FormsModule],
  template: `
    <div data-testid="standalone-field">
      <step-dynamic-textfield label="Standalone text" [(ngModel)]="value" />
      <step-dynamic-textfield label="Number" [isNumber]="true" [ngModel]="number" />
      <step-dynamic-textfield label="Password" [isPassword]="true" [ngModel]="password" />
    </div>
  `,
})
class StandaloneFieldsComponent {
  protected value: DynamicValueString = { dynamic: false, value: '' };
  protected readonly number = { dynamic: false, value: 2 };
  protected readonly password = { dynamic: false, value: 'secret' };
}

function artefact(id: string, type: string, name: string): AbstractArtefact {
  return {
    id,
    _class: type,
    attributes: { name },
    dynamicName: { dynamic: false },
    useDynamicName: false,
    children: [],
  };
}

function echo(id: string, name: string, text: DynamicValueString): EchoArtefact {
  return { ...artefact(id, 'Echo', name), text };
}

function normalize(text: string | null): string {
  return (text ?? '').replace(/\s+/g, ' ').trim();
}

function visibleText(container: HTMLElement, text: string): HTMLElement | undefined {
  return Array.from(container.querySelectorAll<HTMLElement>('*')).find((element) => {
    if (element.closest('[hidden], [aria-hidden="true"]')) {
      return false;
    }
    return (
      normalize(element.textContent) === text &&
      !Array.from(element.children).some((child) => normalize(child.textContent) === text)
    );
  });
}

function describedPanel(input: HTMLInputElement, help: string): HTMLElement | undefined {
  return (input.getAttribute('aria-describedby') ?? '')
    .split(/\s+/)
    .map((id) => document.getElementById(id))
    .find((element): element is HTMLElement => !!element && normalize(element.textContent).includes(help));
}

function shownExpressions(container: HTMLElement): string[] {
  return FIXTURE_EXPRESSIONS.filter((expression) => !!visibleText(container, expression));
}

describe('Plan editor interpolation suggestions', () => {
  let fixture: ComponentFixture<PlanEditorBaseComponent>;
  let sibling: EchoArtefact;

  function respondToSuggestions(): void {
    const requests = TestBed.inject(HttpTestingController).match('rest/plans/variables/autocomplete');
    for (const request of requests) {
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toMatchObject({
        planId: 'checkout',
        field: 'text',
        plan: {
          id: 'checkout',
          root: { children: expect.arrayContaining([expect.objectContaining({ id: 'set-variable' })]) },
        },
        executionParameterNames: [],
      });
      const parentExpression = request.request.body.parentExpression;
      if (parentExpression) {
        request.flush(
          parentExpression === 'currentArtefact'
            ? [{ expression: 'currentArtefact.attributes', returnType: 'object', expandable: true }]
            : parentExpression === 'currentArtefact.attributes'
              ? [{ expression: 'currentArtefact.attributes.name', returnType: 'string', expandable: false }]
              : parentExpression === 'currentReport'
                ? [{ expression: 'currentReport.attachments', returnType: 'list', expandable: true, indexable: true }]
                : parentExpression === 'currentReport.attachments[0]'
                  ? [{ expression: 'currentReport.attachments[0].name', returnType: 'string', expandable: false }]
                  : [],
        );
        continue;
      }
      request.flush([
        { expression: EXECUTION_PARAMETER, returnType: 'string' },
        { expression: PLAN_VARIABLE, returnType: 'string' },
        { expression: 'currentArtefact', returnType: 'AbstractArtefact', expandable: true },
        { expression: 'currentReport', returnType: 'ReportNode', expandable: true },
        ...(request.request.body.nodeId === 'inspect-output'
          ? [{ expression: KEYWORD_PRODUCT, returnType: 'object', expandable: true }]
          : []),
      ]);
    }
  }

  function settle(): void {
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
    tick(500);
    respondToSuggestions();
    fixture.detectChanges();
    TestBed.inject(ApplicationRef).tick();
  }

  function selectNode(name: string): void {
    const node = visibleText(fixture.nativeElement, name);
    expect(node).toBeDefined();
    node!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    settle();
  }

  function textbox(): HTMLInputElement {
    const editor: HTMLElement = fixture.nativeElement;
    const textboxes = editor.querySelectorAll<HTMLInputElement>('input[type="text"]');
    expect(textboxes).toHaveLength(1);
    return textboxes[0];
  }

  function openPlan(text: DynamicValueString = { dynamic: false, value: '' }): HTMLInputElement {
    sibling = echo('show-order', FOLLOWING_SIBLING, text);
    const setVariable: SetArtefact = {
      ...artefact('set-variable', 'Set', 'Set plan variable'),
      key: { dynamic: false, value: PLAN_VARIABLE },
      value: { dynamic: false, value: 'available' },
    };
    const root = {
      ...artefact('checkout-root', 'Sequence', 'Checkout sequence'),
      children: [
        setVariable,
        {
          ...artefact('list-products', 'CallKeyword', 'List products'),
          after: { steps: [echo('inspect-output', KEYWORD_SCOPE, { dynamic: false, value: '' })] },
        },
        sibling,
      ],
    };
    const plan = { id: 'checkout', _class: 'Plan', root };
    fixture = TestBed.createComponent(PlanEditorBaseComponent);
    fixture.componentRef.setInput('initialPlanContext', { id: plan.id, entityType: 'plans', entity: plan, plan });
    settle();
    selectNode(FOLLOWING_SIBLING);
    settle();
    return textbox();
  }

  function focusWithCaret(input: HTMLInputElement, caret = input.value.length): void {
    input.setSelectionRange(caret, caret);
    input.focus();
    settle();
  }

  function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.setSelectionRange(value.length, value.length);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    settle();
  }

  function press(input: HTMLInputElement, key: string): void {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));
    settle();
  }

  function plainPanel(input: HTMLInputElement): HTMLElement {
    const panel = describedPanel(input, PLAIN_HELP);
    expect(panel).toBeDefined();
    return panel!;
  }

  function parameterOption(input: HTMLInputElement): HTMLElement {
    const option = visibleText(plainPanel(input), EXECUTION_PARAMETER);
    expect(option).toBeDefined();
    return option!;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [PlanEditorBaseComponent, PlanCommonTreeEditorFormComponent, EchoComponent],
      imports: [DRAG_DROP_EXPORTS, DynamicFormsModule, FormsModule, PlanTreeComponent, StandaloneFieldsComponent],
      providers: [
        provideTestStepApi(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        provideRouter([]),
        { provide: LOCAL_STORAGE, useValue: localStorage },
        { provide: SCREEN_WIDTH, useValue: of(1280) },
        { provide: AuthService, useValue: { hasRight: () => true } },
        { provide: FunctionActionsService, useValue: {} },
        { provide: PlansService, useValue: { getArtefactTypes: () => of(['Sequence', 'Echo', 'Set', 'CallKeyword']) } },
        { provide: AugmentedPlansService, useValue: { getArtefactTemplates: () => of(['Sequence']) } },
        { provide: AugmentedScreenService, useValue: { getDefaultParametersByScreenId: () => of({}) } },
        {
          provide: PlanContextApiService,
          useValue: {
            createContextDuplicate: (context: PlanContext): PlanContext => JSON.parse(JSON.stringify(context)),
            createRepositoryObjectReference: (): undefined => undefined,
            savePlan: (context: PlanContext) => of(context),
          },
        },
      ],
    })
      .overrideComponent(PlanEditorBaseComponent, {
        set: {
          template: `
            <section stepDragDropGroupContainer stepDropAreaId="planTree">
              <step-plan-common-tree-editor-form />
            </section>
          `,
        },
      })
      .compileComponents();

    const registry = TestBed.inject(ArtefactService);
    registry.register('Sequence', { icon: 'list' });
    registry.register('Set', { icon: 'list' });
    registry.register('CallKeyword', { icon: 'list' });
    registry.register('Echo', { icon: 'list', component: EchoComponent });
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.inject(HttpTestingController).verify();
  });

  it('AC-1: plain text shows help on focus and suggestions after starting an interpolation', fakeAsync(() => {
    const input = openPlan();
    expect(describedPanel(input, PLAIN_HELP)).toBeUndefined();

    focusWithCaret(input);
    expect(shownExpressions(plainPanel(input))).toEqual([]);
    type(input, '${');

    const panel = plainPanel(input);
    const option = parameterOption(input);
    const help = Array.from(panel.querySelectorAll('p')).find((paragraph) =>
      normalize(paragraph.textContent).includes(PLAIN_HELP),
    );
    expect(help).toBeDefined();
    expect(option.compareDocumentPosition(help!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(visibleText(panel, 'Learn more')).toBeDefined();
  }));

  it.each([
    { mode: 'Groovy', value: { dynamic: true, expression: 'en' }, help: GROOVY_HELP },
    { mode: 'plain text', value: { dynamic: false, value: '${en' }, help: PLAIN_HELP },
  ])('AC-1: $mode offers the same completion inline and in the expanded editor', ({ value, help }) =>
    fakeAsync(() => {
      const input = openPlan(value);
      focusWithCaret(input);
      const panel = describedPanel(input, help);
      expect(panel).toBeDefined();
      expect(shownExpressions(panel!)).toEqual([EXECUTION_PARAMETER]);

      type(input, value.dynamic ? 'currentAr' : '${currentAr}');
      if (!value.dynamic) {
        input.setSelectionRange(input.value.length - 1, input.value.length - 1);
        input.dispatchEvent(new Event('click', { bubbles: true }));
        settle();
      }
      press(input, 'Enter');
      expect(input.value).toBe(value.dynamic ? 'currentArtefact' : '${currentArtefact.}');
      expect(input.selectionStart).toBe(value.dynamic ? input.value.length : input.value.length - 1);
      if (value.dynamic) {
        expect(describedPanel(input, help)?.querySelector('[role="option"]')).toBeFalsy();
        type(input, 'currentArtefact.');
      }
      expect(visibleText(describedPanel(input, help)!, 'currentArtefact.attributes')).toBeDefined();
      press(input, 'Enter');
      expect(input.value).toBe(value.dynamic ? 'currentArtefact.attributes' : '${currentArtefact.attributes.}');
      if (value.dynamic) {
        type(input, 'currentArtefact.attributes.');
      }
      press(input, 'Enter');
      expect(input.value).toBe(
        value.dynamic ? 'currentArtefact.attributes.name' : '${currentArtefact.attributes.name}',
      );
      type(input, value.dynamic ? 'currentAr?.attributes.name' : '${currentAr.attributes.name}');
      const beforeSeparator = value.dynamic ? 'currentAr'.length : '${currentAr'.length;
      input.setSelectionRange(beforeSeparator, beforeSeparator);
      input.dispatchEvent(new Event('click', { bubbles: true }));
      settle();
      press(input, 'Enter');
      expect(input.value).toBe(
        value.dynamic ? 'currentArtefact?.attributes.name' : '${currentArtefact.attributes.name}',
      );
      expect(input.selectionStart).toBe(value.dynamic ? 'currentArtefact'.length : '${currentArtefact.'.length);
      type(input, value.dynamic ? 'currentReport.att' : '${currentReport.att}');
      focusWithCaret(input, input.value.length - (value.dynamic ? 0 : 1));
      input.dispatchEvent(new Event('click', { bubbles: true }));
      settle();
      press(input, 'Enter');
      expect(input.value).toBe(value.dynamic ? 'currentReport.attachments' : '${currentReport.attachments[]}');
      expect(input.selectionStart).toBe(
        value.dynamic ? 'currentReport.attachments'.length : '${currentReport.attachments['.length,
      );
      type(input, value.dynamic ? 'currentReport.attachments[0].na' : '${currentReport.attachments[0].na}');
      focusWithCaret(input, input.value.length - (value.dynamic ? 0 : 1));
      input.dispatchEvent(new Event('click', { bubbles: true }));
      settle();
      press(input, 'Enter');
      expect(input.value).toBe(
        value.dynamic ? 'currentReport.attachments[0].name' : '${currentReport.attachments[0].name}',
      );
      type(input, value.dynamic ? 'en' : '${en');

      const editor: HTMLElement = fixture.nativeElement;
      const editButton = Array.from(editor.querySelectorAll('button')).find((button) =>
        (button.getAttribute('aria-describedby') ?? '').split(/\s+/).some((id) => {
          const description = document.getElementById(id);
          return !!description && normalize(description.textContent) === 'Open texteditor';
        }),
      );
      expect(editButton).toBeDefined();
      editButton!.focus();
      editButton!.click();
      settle();

      let dialog = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).find((element) =>
        normalize(element.textContent).includes('Free text editor'),
      );
      expect(dialog).toBeDefined();
      expect(normalize(dialog!.textContent)).not.toContain(help);
      const textarea = dialog!.querySelector<HTMLTextAreaElement>('textarea')!;
      textarea.focus();
      settle();
      expect(shownExpressions(document.body)).toEqual([EXECUTION_PARAMETER]);
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
      );
      textarea.dispatchEvent(
        new KeyboardEvent('keyup', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
      );
      settle();
      expect(dialog!.isConnected).toBe(true);
      expect(shownExpressions(document.body)).toEqual([]);
      visibleText(dialog!, 'Cancel')!.click();
      settle();
      type(input, value.dynamic ? 'currentAr' : '${currentAr');
      editButton!.click();
      settle();
      dialog = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"]')).find((element) =>
        normalize(element.textContent).includes('Free text editor'),
      );
      for (const nextProperty of ['currentArtefact.attributes', 'currentArtefact.attributes.name', undefined]) {
        dialog!
          .querySelector<HTMLTextAreaElement>('textarea')!
          .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        settle();
        if (nextProperty) {
          if (value.dynamic) {
            const editorInput = dialog!.querySelector<HTMLTextAreaElement>('textarea')!;
            editorInput.setRangeText('.', editorInput.selectionStart, editorInput.selectionEnd, 'end');
            editorInput.dispatchEvent(new InputEvent('input', { bubbles: true, data: '.', inputType: 'insertText' }));
            settle();
          }
          expect(visibleText(document.body, nextProperty)).toBeDefined();
        }
      }
      visibleText(dialog!, 'Save')!.click();
      settle();
      expect(sibling.text).toMatchObject(
        value.dynamic
          ? { dynamic: true, expression: 'currentArtefact.attributes.name' }
          : { dynamic: false, value: '${currentArtefact.attributes.name}' },
      );
    })(),
  );

  it('AC-2: the keyword scope and following sibling offer different expressions and en filters the list', fakeAsync(() => {
    const input = openPlan();
    focusWithCaret(input);
    type(input, '${');
    const unfiltered = shownExpressions(plainPanel(input));

    type(input, '${en');
    const filtered = shownExpressions(plainPanel(input));

    selectNode(KEYWORD_SCOPE);
    const keywordInput = textbox();
    focusWithCaret(keywordInput);
    type(keywordInput, '${');
    const keywordExpressions = shownExpressions(plainPanel(keywordInput));

    expect({ unfiltered, filtered, keywordExpressions }).toEqual({
      unfiltered: [EXECUTION_PARAMETER, PLAN_VARIABLE],
      filtered: [EXECUTION_PARAMETER],
      keywordExpressions: expect.arrayContaining([KEYWORD_PRODUCT]),
    });
    expect(keywordExpressions).toContain(EXECUTION_PARAMETER);
    visibleText(plainPanel(keywordInput), KEYWORD_PRODUCT)!.click();
    settle();
    expect(keywordInput.value).toBe('${output.');
    expect(normalize(plainPanel(keywordInput).textContent)).toContain(
      'No known properties here. Enter a property name.',
    );
    press(keywordInput, 'Escape');
    expect(keywordInput.value).toBe('${output.');
    expect(describedPanel(keywordInput, PLAIN_HELP)).toBeUndefined();
  }));

  it('AC-3: the suggestion displays the expression and its return type together', fakeAsync(() => {
    const input = openPlan();
    focusWithCaret(input);
    type(input, '${');
    const option = parameterOption(input);
    const text = normalize(
      option.closest('button, [role="option"], [role="menuitem"]')?.textContent ?? option.parentElement!.textContent,
    );
    expect(text).toContain(EXECUTION_PARAMETER);
    expect(text).toMatch(/\bstring\b/i);
  }));

  it('AC-4 and AC-6: clicking a suggestion replaces the word and leaves the caret after the placeholder', fakeAsync(() => {
    const input = openPlan({ dynamic: false, value: 'Order ${en ready' });
    focusWithCaret(input, 'Order ${en'.length);

    parameterOption(input).click();
    settle();

    expect(input.value).toBe('Order ${env} ready');
    expect(sibling.text).toMatchObject({ dynamic: false, value: 'Order ${env} ready' });
    const afterBrace = 'Order ${env}'.length;
    expect(input.selectionStart).toBe(afterBrace);
    expect(input.selectionEnd).toBe(afterBrace);
  }));

  it.each(['', '}'])('AC-5: replaces the placeholder with closing text %j and preserves its neighbors', (closing) =>
    fakeAsync(() => {
      const beforeCaret = 'Start ${myVar} order ${en';
      const input = openPlan({ dynamic: false, value: `${beforeCaret}${closing} ready for \${host}` });
      focusWithCaret(input, beforeCaret.length);

      parameterOption(input).click();
      settle();

      const expected = 'Start ${myVar} order ${env} ready for ${host}';
      expect(input.value).toBe(expected);
      expect(sibling.text).toMatchObject({ dynamic: false, value: expected });
    })(),
  );

  it('AC-6: Enter accepts the initially selected matching suggestion', fakeAsync(() => {
    const input = openPlan();
    focusWithCaret(input);
    type(input, '${en');
    parameterOption(input);

    press(input, 'Enter');

    expect(input.value).toBe('${env}');
    expect(sibling.text).toMatchObject({ dynamic: false, value: '${env}' });
  }));

  it('AC-6: Escape dismisses suggestions without changing the field', fakeAsync(() => {
    const input = openPlan({ dynamic: false, value: '${en' });
    focusWithCaret(input);
    const wasOffered = !!visibleText(plainPanel(input), EXECUTION_PARAMETER);

    press(input, 'Escape');

    expect(describedPanel(input, PLAIN_HELP)).toBeUndefined();
    expect(input.value).toBe('${en');
    expect(sibling.text).toMatchObject({ dynamic: false, value: '${en' });
    expect(wasOffered).toBe(true);
  }));

  it('AC-6: typing a non-matching value keeps the existing help and bound editing available', fakeAsync(() => {
    const input = openPlan();
    focusWithCaret(input);
    type(input, '${');
    const wasOffered = !!visibleText(plainPanel(input), EXECUTION_PARAMETER);

    type(input, 'unmatchedExpression');

    const panel = plainPanel(input);
    expect(shownExpressions(panel)).toEqual([]);
    expect(visibleText(panel, 'Learn more')).toBeDefined();
    expect(sibling.text).toMatchObject({ dynamic: false, value: 'unmatchedExpression' });
    expect(wasOffered).toBe(true);
  }));

  it('AC-1 and AC-6: number and password keep their current behavior and contextless text still edits with help', fakeAsync(() => {
    const standalone = TestBed.createComponent(StandaloneFieldsComponent);
    standalone.detectChanges();
    tick();
    standalone.detectChanges();
    tick();
    standalone.detectChanges();

    const fields: HTMLElement = standalone.nativeElement.querySelector('[data-testid="standalone-field"]');
    const number = fields.querySelector<HTMLInputElement>('input[type="number"]')!;
    const password = fields.querySelector<HTMLInputElement>('input[type="password"]')!;
    const input = fields.querySelector<HTMLInputElement>('input[type="text"]')!;
    number.focus();
    expect(number.value).toBe('2');
    expect(number.getAttribute('aria-describedby')).toBeNull();
    password.focus();
    expect(password.value).toBe('secret');
    expect(password.getAttribute('aria-describedby')).toBeNull();

    input.focus();
    input.value = 'prev';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    standalone.detectChanges();
    tick(500);
    standalone.detectChanges();

    const help = plainPanel(input);
    expect(visibleText(help, 'Learn more')).toBeDefined();
    expect(shownExpressions(help)).toEqual([]);
    input.blur();
    input.focus();
    expect(input.value).toBe('prev');
    standalone.destroy();
  }));
});
