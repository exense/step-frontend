import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  AugmentedKeywordsService,
  DynamicJsonComponent,
  DynamicValueString,
  JsonFieldsSchema,
  Keyword,
  PrivateApplicationService,
  ScreensService,
  StepCoreModule,
} from '@exense/step-core';
import { delay, NEVER, of } from 'rxjs';
import { KeywordArtefact } from '../../types/keyword.artefact';
import { CallKeywordComponent } from './call-keyword.component';

interface OpenKeywordOptions {
  schema?: JsonFieldsSchema;
  save?: (argument: DynamicValueString) => void;
}

function literal<T>(value: T): { dynamic: false; value: T } {
  return { dynamic: false, value };
}

function storedInputs(fields: Record<string, unknown>): DynamicValueString {
  return literal(JSON.stringify(fields));
}

function openKeyword(
  argument: DynamicValueString,
  { schema, save }: OpenKeywordOptions = {},
): ComponentFixture<CallKeywordComponent> {
  const keyword: Keyword = {
    id: 'keyword-id',
    type: 'junit',
    attributes: { name: 'Example Keyword' },
    schema: schema as unknown as Keyword['schema'],
  };
  TestBed.inject(AugmentedKeywordsService).lookupCallFunctionWithBindings = () => of(keyword).pipe(delay(0));

  const artefact: KeywordArtefact & { function: DynamicValueString } = {
    id: 'call-keyword-id',
    _class: 'CallKeyword',
    attributes: { name: 'Example Keyword' },
    dynamicName: literal('Example Keyword'),
    function: storedInputs({ name: literal('Example Keyword') }),
    description: '',
    resultMap: literal(''),
    remote: literal(false),
    token: storedInputs({}),
    argument,
  };
  const fixture = TestBed.createComponent(CallKeywordComponent);
  fixture.componentInstance.context = {
    artefact,
    artefactChange$: NEVER,
    readonly: false,
    save: () => save?.(artefact.argument),
  };
  settle(fixture);
  return fixture;
}

function settle(fixture: ComponentFixture<CallKeywordComponent>): void {
  fixture.detectChanges();
  tick(300);
  fixture.detectChanges();
  tick(300);
  fixture.detectChanges();
}

function inputEditor(fixture: ComponentFixture<CallKeywordComponent>): HTMLElement {
  return fixture.debugElement
    .queryAll(By.directive(DynamicJsonComponent))
    .find(({ componentInstance }) => componentInstance.label === 'Input')!.nativeElement;
}

function textboxes(editor: HTMLElement): HTMLInputElement[] {
  return Array.from(editor.querySelectorAll<HTMLInputElement>('input[type="text"]'));
}

function displayedInput(editor: HTMLElement, value: string): HTMLInputElement | undefined {
  return Array.from(editor.querySelectorAll('input')).find((input) => input.type !== 'radio' && input.value === value);
}

function numericValues(editor: HTMLElement): string[] {
  return Array.from(editor.querySelectorAll<HTMLInputElement>('input[type="number"]'), (input) => input.value);
}

function radio(editor: HTMLElement, name: string): HTMLInputElement | undefined {
  return Array.from(editor.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find((input) =>
    Array.from(input.labels ?? []).some((label) => label.textContent?.trim() === name),
  );
}

function button(editor: HTMLElement, name: string): HTMLButtonElement | undefined {
  return Array.from(editor.querySelectorAll('button')).find((element) => element.textContent?.trim() === name);
}

function enterValue(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('blur'));
}

describe('Call Keyword inputs with missing or incomplete schemas', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      declarations: [CallKeywordComponent],
      imports: [StepCoreModule],
      providers: [
        provideNoopAnimations(),
        { provide: AugmentedKeywordsService, useValue: {} },
        { provide: PrivateApplicationService, useValue: { getAllRepositoriesCanonicalParameters: () => of([]) } },
        { provide: ScreensService, useValue: { getInputsForScreenPost: () => of([]) } },
      ],
    });
  });

  it('AC-1 renders the stored literal types without a schema', fakeAsync(() => {
    const fixture = openKeyword(
      storedInputs({
        testStr: literal('string value'),
        numericText: literal('10'),
        testNum: literal(9.9),
        testBool: literal(true),
        testInt: literal(10),
        testArr: literal([literal('foo'), literal('bar'), literal('baz')]),
        testObj: literal({ x: literal('object x'), y: literal('object y'), z: literal('object z') }),
        testEnum: literal('foo'),
      }),
    );
    const editor = inputEditor(fixture);

    expect({
      text: textboxes(editor).map((input) => input.value),
      numbers: numericValues(editor).sort(),
      trueSelected: radio(editor, 'True')?.checked,
      falseSelected: radio(editor, 'False')?.checked,
      enumControl: editor.querySelector('[role="combobox"]'),
    }).toMatchObject({
      text: expect.arrayContaining(['string value', '10', 'foo', 'bar', 'baz', 'object x', 'object y', 'object z']),
      numbers: ['10', '9.9'],
      trueSelected: true,
      falseSelected: false,
      enumControl: null,
    });
  }));

  it('AC-2 honors declared types and enums and infers missing nested and mixed item types', fakeAsync(() => {
    const schema: JsonFieldsSchema = {
      properties: {
        declaredText: { type: 'string' },
        testEnum: { enum: ['foo', 'bar', 'bazz'] },
        nested: {
          type: 'object',
          properties: {
            describedNumber: { description: 'A nested value with no declared type' },
            mixed: { type: 'array', items: { description: 'An item with no declared type' } },
          },
        },
      },
    };
    const fixture = openKeyword(
      storedInputs({
        declaredText: literal(4.25),
        testEnum: literal('foo'),
        nested: literal({
          describedNumber: literal(6.25),
          undeclaredNumber: literal(7.25),
          mixed: literal([literal('mixed text'), literal(8.25), literal({ flag: literal(false) })]),
        }),
      }),
      { schema },
    );
    const editor = inputEditor(fixture);

    expect(displayedInput(editor, '4.25')?.type).toBe('text');
    expect(editor.querySelector('[role="combobox"]')).not.toBeNull();
    expect(displayedInput(editor, 'mixed text')?.type).toBe('text');
    expect(numericValues(editor)).toEqual(expect.arrayContaining(['6.25', '7.25', '8.25']));
    expect(radio(editor, 'False')?.checked).toBe(true);
  }));

  it('AC-3 preserves a nested numeric edit, siblings, array order and expressions after save and reopen', fakeAsync(() => {
    const schema: JsonFieldsSchema = { properties: { nested: { type: 'object', properties: {} } } };
    const calculation = { dynamic: true, expression: 'context.get("limit")' };
    const sibling = literal('unchanged');
    const orderedItems = [literal('first'), literal('second')];
    const original = storedInputs({
      nested: literal({ amount: literal(9.9), sibling, orderedItems: literal(orderedItems), calculation }),
    });
    let saved: DynamicValueString | undefined;
    const fixture = openKeyword(original, {
      schema,
      save(argument): void {
        saved = { ...argument };
      },
    });

    const amount = displayedInput(inputEditor(fixture), '9.9');
    expect(amount).toBeDefined();
    enterValue(amount!, '11.5');
    settle(fixture);

    const updatedAmount = displayedInput(inputEditor(fixture), '11.5');
    expect(updatedAmount).toBeDefined();
    enterValue(updatedAmount!, '12.75');
    settle(fixture);
    tick(300);
    fixture.detectChanges();

    expect(saved?.value).toBeDefined();
    expect(JSON.parse(saved!.value!)).toMatchObject({
      nested: literal({ amount: literal(12.75), sibling, orderedItems: literal(orderedItems), calculation }),
    });
    fixture.destroy();

    const reopened = inputEditor(openKeyword(saved!, { schema }));
    expect(displayedInput(reopened, '12.75')?.type).toBe('number');
    expect(displayedInput(reopened, 'unchanged')?.type).toBe('text');
    expect(
      textboxes(reopened)
        .map((input) => input.value)
        .filter((value) => value === 'first' || value === 'second'),
    ).toEqual(['first', 'second']);
    expect(displayedInput(reopened, calculation.expression)?.type).toBe('text');
  }));

  it('preserves an object through an invalid rename and saves a corrected name on reopen', fakeAsync(() => {
    const nested = literal({ items: literal([literal('first'), literal('second')]) });
    let saved: DynamicValueString | undefined;
    const save = (argument: DynamicValueString): void => {
      saved = { ...argument };
    };
    let fixture = openKeyword(storedInputs({ details: nested, title: literal('original title') }), { save });
    let editor = inputEditor(fixture);
    const name = displayedInput(editor, 'details')!;
    enterValue(name, 'title');
    settle(fixture);
    enterValue(displayedInput(editor, 'original title')!, 'updated title');
    settle(fixture);

    expect(JSON.parse(saved!.value!)).toEqual({ details: nested, title: literal('updated title') });
    expect(editor.textContent).toContain('Name already exists');
    expect(name.getAttribute('aria-invalid')).toBe('true');
    fixture.destroy();

    fixture = openKeyword(saved!, { save });
    editor = inputEditor(fixture);
    const reopenedName = displayedInput(editor, 'details')!;
    expect(displayedInput(editor, 'second')).toBeDefined();
    enterValue(reopenedName, '');
    settle(fixture);
    expect(editor.textContent).toContain('Name is required');
    enterValue(displayedInput(editor, 'updated title')!, 'final title');
    settle(fixture);
    expect(JSON.parse(saved!.value!)).toEqual({ details: nested, title: literal('final title') });

    enterValue(reopenedName, 'options');
    settle(fixture);
    expect(editor.textContent).not.toContain('Name is required');
    expect(JSON.parse(saved!.value!)).toEqual({ options: nested, title: literal('final title') });
    fixture.destroy();
    const reopened = inputEditor(openKeyword(saved!));
    expect(displayedInput(reopened, 'options')).toBeDefined();
    expect(displayedInput(reopened, 'first')).toBeDefined();
  }));

  it('keeps a new input pending until its name is unique and reopens it with its value', fakeAsync(() => {
    let saved: DynamicValueString | undefined;
    const fixture = openKeyword(storedInputs({ title: literal('original title') }), {
      save(argument): void {
        saved = { ...argument };
      },
    });
    const editor = inputEditor(fixture);
    const before = textboxes(editor);
    button(editor, 'Add input')!.click();
    settle(fixture);
    const [name, value] = textboxes(editor).filter((input) => !before.includes(input));
    expect(editor.textContent).toContain('Name is required');
    enterValue(value, 'pending value');
    settle(fixture);
    enterValue(name, 'title');
    settle(fixture);
    expect(editor.textContent).toContain('Name already exists');
    enterValue(displayedInput(editor, 'original title')!, 'updated title');
    settle(fixture);
    expect(JSON.parse(saved!.value!)).toEqual({ title: literal('updated title') });

    enterValue(name, 'subtitle');
    settle(fixture);
    expect(editor.textContent).not.toContain('Name already exists');
    expect(JSON.parse(saved!.value!).subtitle.value).toBe('pending value');
    fixture.destroy();

    const reopened = inputEditor(openKeyword(saved!));
    expect(displayedInput(reopened, 'subtitle')).toBeDefined();
    expect(displayedInput(reopened, 'pending value')).toBeDefined();
    expect(displayedInput(reopened, 'updated title')).toBeDefined();
  }));

  it('AC-4 offers the add actions for empty objects and arrays without a schema', fakeAsync(() => {
    const editor = inputEditor(openKeyword(storedInputs({ emptyObject: literal({}), emptyArray: literal([]) })));

    expect([button(editor, 'Add property')?.disabled, button(editor, 'Add item')?.disabled]).toEqual([false, false]);
  }));

  it('AC-4 opens an expression-only input in expression mode', fakeAsync(() => {
    const expression = 'context.get("value")';
    const editor = inputEditor(openKeyword(storedInputs({ calculated: { dynamic: true, expression } })));

    expect(displayedInput(editor, expression)).toMatchObject({ type: 'text', disabled: false });
  }));

  it('AC-4 uses text controls for a null value and a newly added input without a type', fakeAsync(() => {
    const fixture = openKeyword(storedInputs({ nullable: literal(null) }));
    const editor = inputEditor(fixture);
    expect(textboxes(editor).map((input) => input.value)).toEqual(expect.arrayContaining(['nullable', '']));

    const existingTextboxes = textboxes(editor);
    button(editor, 'Add input')!.click();
    settle(fixture);

    const addedTextboxes = textboxes(editor).filter((input) => !existingTextboxes.includes(input));
    expect(addedTextboxes).toHaveLength(2);
    expect(addedTextboxes.some((input) => input.value === '' && !input.disabled)).toBe(true);
  }));
});
