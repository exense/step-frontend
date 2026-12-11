/* eslint-disable step-lint/component-public-fields -- the test host exposes its state to the scenarios */
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import * as ace from 'ace-builds';
import * as richEditorModule from '../../index';
import { RichEditorComponent } from './rich-editor.component';
import { RichEditorDialogService } from '../../injectables/rich-editor-dialog.service';

/*
 * Acceptance scenarios AC-1..AC-10 of SED-5081 (line ending toggle for the rich editor).
 *
 * The real ace-builds editor is used. The contract assumed by these tests is described in
 * specs/SED-5081-line-ending-toggle-for-script-editor/acceptance-tests.md:
 *   - enum `LineEnding` (members LF, CRLF) exported from the rich-editor module / @exense/step-core;
 *   - inputs `lineEnding` (LineEnding | undefined) and `lineEndingToggle` (boolean) on `step-rich-editor`;
 *   - label element `data-testid="rich-editor-line-ending"` showing "LF" / "CRLF";
 *   - menu items role="menuitem|menuitemradio" with text "LF" / "CRLF", current one has aria-checked="true".
 *
 * The enum is read dynamically so that the suite compiles (and fails on behavior) before the enum exists.
 */

type LineEndingName = 'LF' | 'CRLF';

const LineEnding: Partial<Record<LineEndingName, string>> =
  (richEditorModule as unknown as Record<string, Record<LineEndingName, string> | undefined>)['LineEnding'] ?? {};

const EOL: Record<LineEndingName, string> = { LF: '\n', CRLF: '\r\n' };
const LABEL_SELECTOR = '[data-testid="rich-editor-line-ending"]';
const MENU_ITEM_SELECTOR = '.cdk-overlay-container [role^="menuitem"]';

const lines = (eol: LineEndingName, ...parts: string[]): string => parts.join(EOL[eol]);

@Component({
  selector: 'step-line-ending-test-host',
  imports: [RichEditorComponent, ReactiveFormsModule],
  template: `<step-rich-editor [formControl]="control" [lineEndingToggle]="toggle()" [lineEnding]="lineEnding()" />`,
})
class HostComponent {
  readonly control = new FormControl<string>('', { nonNullable: true });
  readonly toggle = signal(true);
  readonly lineEnding = signal<string | undefined>(undefined);
}

interface CreateOptions {
  value?: string;
  toggle?: boolean;
  lineEnding?: LineEndingName;
  disabled?: boolean;
}

const create = (options: CreateOptions = {}): ComponentFixture<HostComponent> => {
  const fixture = TestBed.createComponent(HostComponent);
  const host = fixture.componentInstance;
  host.control.setValue(options.value ?? '');
  host.toggle.set(options.toggle ?? true);
  host.lineEnding.set(options.lineEnding ? LineEnding[options.lineEnding] : undefined);
  if (options.disabled) {
    host.control.disable();
  }
  fixture.detectChanges();
  return fixture;
};

const refresh = async (fixture: ComponentFixture<unknown>): Promise<void> => {
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
};

const getLabel = (fixture: ComponentFixture<unknown>): HTMLElement | null =>
  (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(LABEL_SELECTOR);

const labelText = (fixture: ComponentFixture<unknown>): string | null => getLabel(fixture)?.textContent?.trim() ?? null;

const itemText = (item: HTMLElement): string => {
  const clone = item.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('mat-icon').forEach((icon) => icon.remove());
  return clone.textContent?.trim() ?? '';
};

const menuItems = (): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR));

const findItem = (name: LineEndingName): HTMLElement | undefined => menuItems().find((item) => itemText(item) === name);

const openMenu = async (fixture: ComponentFixture<unknown>): Promise<void> => {
  getLabel(fixture)?.click();
  await refresh(fixture);
};

const pick = async (fixture: ComponentFixture<unknown>, name: LineEndingName): Promise<void> => {
  await openMenu(fixture);
  const item = findItem(name);
  if (!item) {
    throw new Error(`Menu item "${name}" was not found`);
  }
  item.click();
  await refresh(fixture);
};

const aceEditor = (fixture: ComponentFixture<unknown>): ace.Ace.Editor =>
  ace.edit((fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.ace_editor')!);

const typeAtEnd = (fixture: ComponentFixture<unknown>, text: string): void => {
  const editor = aceEditor(fixture);
  editor.navigateFileEnd();
  editor.insert(text);
};

describe('RichEditor line ending', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
  });

  afterEach(() => {
    TestBed.inject(MatDialog).closeAll();
  });

  it('AC-1: renders no line ending label when the toggle input is not enabled', async () => {
    const withoutToggle = create({ value: lines('CRLF', 'a', 'b'), toggle: false });
    await refresh(withoutToggle);
    expect(getLabel(withoutToggle)).toBeNull();

    const withInputOnly = create({ value: lines('LF', 'a', 'b'), toggle: false, lineEnding: 'CRLF' });
    await refresh(withInputOnly);
    expect(getLabel(withInputOnly)).toBeNull();
    expect(withInputOnly.componentInstance.control.value).toBe(lines('LF', 'a', 'b'));
  });

  it.each([
    ['CRLF', lines('CRLF', 'a', 'b', 'c'), 'CRLF'],
    ['LF', lines('LF', 'a', 'b', 'c'), 'LF'],
    ['CRLF first, mixed', 'a\r\nb\nc', 'CRLF'],
    ['LF first, mixed', 'a\nb\r\nc', 'LF'],
  ])('AC-2: detects the line ending from the first line break of the model (%s)', async (_, value, expected) => {
    const fixture = create({ value });
    await refresh(fixture);

    expect(labelText(fixture)).toBe(expected);

    typeAtEnd(fixture, '\nz');
    await refresh(fixture);
    expect(labelText(fixture)).toBe(expected);
    expect(fixture.componentInstance.control.value).toBe(
      `${value.split(/\r?\n/).join(EOL[expected as LineEndingName])}${EOL[expected as LineEndingName]}z`,
    );
  });

  it('AC-3: shows LF for an empty model or a model without line breaks and settles on a later value with CRLF', async () => {
    const fixture = create({ value: '' });
    await refresh(fixture);
    expect(labelText(fixture)).toBe('LF');

    fixture.componentInstance.control.setValue('single line');
    await refresh(fixture);
    expect(labelText(fixture)).toBe('LF');

    fixture.componentInstance.control.setValue('');
    await refresh(fixture);
    expect(labelText(fixture)).toBe('LF');

    fixture.componentInstance.control.setValue(lines('CRLF', 'first', 'second'));
    await refresh(fixture);
    expect(labelText(fixture)).toBe('CRLF');
    expect(fixture.componentInstance.control.value).toBe(lines('CRLF', 'first', 'second'));
  });

  it.each<[LineEndingName, LineEndingName]>([
    ['CRLF', 'LF'],
    ['LF', 'CRLF'],
  ])('AC-4: the line ending input %s wins over the first model value using %s', async (configured, modelEnding) => {
    const fixture = create({ value: lines(modelEnding, 'a', 'b', 'c'), lineEnding: configured });
    await refresh(fixture);
    expect(labelText(fixture)).toBe(configured);

    typeAtEnd(fixture, '\nz');
    await refresh(fixture);
    expect(labelText(fixture)).toBe(configured);
    expect(fixture.componentInstance.control.value).toBe(lines(configured, 'a', 'b', 'c', 'z'));
  });

  it('AC-5: clicking the label opens a menu with LF and CRLF, marks the current one and converts the model on pick', async () => {
    const fixture = create({ value: lines('CRLF', 'a', 'b', 'c') });
    await refresh(fixture);
    const control = fixture.componentInstance.control;
    expect(menuItems()).toHaveLength(0);
    expect(control.pristine).toBe(true);

    await openMenu(fixture);
    expect(menuItems().map(itemText)).toEqual(['LF', 'CRLF']);
    expect(findItem('CRLF')?.getAttribute('aria-checked')).toBe('true');
    expect(findItem('LF')?.getAttribute('aria-checked')).not.toBe('true');

    findItem('LF')!.click();
    await refresh(fixture);
    expect(labelText(fixture)).toBe('LF');
    expect(control.value).toBe(lines('LF', 'a', 'b', 'c'));
    expect(control.dirty).toBe(true);

    await openMenu(fixture);
    expect(findItem('LF')?.getAttribute('aria-checked')).toBe('true');
    expect(findItem('CRLF')?.getAttribute('aria-checked')).not.toBe('true');

    findItem('CRLF')!.click();
    await refresh(fixture);
    expect(labelText(fixture)).toBe('CRLF');
    expect(control.value).toBe(lines('CRLF', 'a', 'b', 'c'));
  });

  it.each<[string, LineEndingName, LineEndingName, 'detected' | 'configured' | 'picked']>([
    ['detected from the model', 'CRLF', 'LF', 'detected'],
    ['detected from the model', 'LF', 'CRLF', 'detected'],
    ['configured by the input', 'CRLF', 'LF', 'configured'],
    ['configured by the input', 'LF', 'CRLF', 'configured'],
    ['picked manually', 'CRLF', 'LF', 'picked'],
    ['picked manually', 'LF', 'CRLF', 'picked'],
  ])(
    'AC-6: the line ending %s (%s) switches to %s when a model value with another first line break is written',
    async (_, from, to, how) => {
      const fixture = create({
        value: lines(how === 'detected' ? from : to, 'a', 'b'),
        lineEnding: how === 'configured' ? from : undefined,
      });
      await refresh(fixture);
      if (how === 'picked') {
        await pick(fixture, from);
      }
      expect(labelText(fixture)).toBe(from);

      const control = fixture.componentInstance.control;
      const written = lines(to, 'x', 'y', 'z');
      control.setValue(written);
      await refresh(fixture);

      expect(labelText(fixture)).toBe(to);
      expect(control.value).toBe(written);

      typeAtEnd(fixture, '\nw');
      await refresh(fixture);
      expect(labelText(fixture)).toBe(to);
      expect(control.value).toBe(lines(to, 'x', 'y', 'z', 'w'));
    },
  );

  it.each<[string, 'detected' | 'configured' | 'picked']>([
    ['detected from the model', 'detected'],
    ['configured by the input', 'configured'],
    ['picked manually', 'picked'],
  ])('AC-6: the line ending (%s) is kept when a model value without line breaks is written', async (_, how) => {
    const fixture = create({
      value: how === 'picked' ? '' : lines(how === 'configured' ? 'LF' : 'CRLF', 'a', 'b'),
      lineEnding: how === 'configured' ? 'CRLF' : undefined,
    });
    await refresh(fixture);
    if (how === 'picked') {
      await pick(fixture, 'CRLF');
    }
    expect(labelText(fixture)).toBe('CRLF');

    const control = fixture.componentInstance.control;
    control.setValue('');
    await refresh(fixture);
    expect(labelText(fixture)).toBe('CRLF');

    control.setValue('single line');
    await refresh(fixture);
    expect(labelText(fixture)).toBe('CRLF');
    expect(control.value).toBe('single line');

    typeAtEnd(fixture, '\nz');
    await refresh(fixture);
    expect(labelText(fixture)).toBe('CRLF');
    expect(control.value).toBe(lines('CRLF', 'single line', 'z'));
  });

  it('AC-7: a disabled editor shows the current line ending but the label does not open the menu', async () => {
    const fixture = create({ value: lines('CRLF', 'a', 'b'), disabled: true });
    await refresh(fixture);

    expect(getLabel(fixture)).not.toBeNull();
    expect(labelText(fixture)).toBe('CRLF');

    await openMenu(fixture);
    expect(menuItems()).toHaveLength(0);

    fixture.componentInstance.control.enable();
    await refresh(fixture);
    expect(labelText(fixture)).toBe('CRLF');
    await openMenu(fixture);
    expect(menuItems().map(itemText)).toEqual(['LF', 'CRLF']);
  });

  it.each<[string, boolean, string | null]>([
    ['shows the toggle when opened editable', false, 'CRLF'],
    ['does not show the toggle when opened read-only', true, null],
  ])('AC-8: the text editor dialog %s', async (_, isReadOnly, expectedLabel) => {
    TestBed.inject(RichEditorDialogService)
      .editText(lines('CRLF', 'a', 'b'), { isReadOnly })
      .subscribe();
    const dialogs = TestBed.inject(MatDialog);
    expect(dialogs.openDialogs).toHaveLength(1);
    const dialogRef = dialogs.openDialogs[0];

    await new Promise((resolve) => setTimeout(resolve, 0));
    dialogRef.componentRef!.changeDetectorRef.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 0));
    dialogRef.componentRef!.changeDetectorRef.detectChanges();

    const dialogElement = document.querySelector('step-rich-editor-dialog')!;
    expect(dialogElement.querySelector('.ace_editor')).not.toBeNull();
    const label = dialogElement.querySelector<HTMLElement>(LABEL_SELECTOR);
    expect(label?.textContent?.trim() ?? null).toBe(expectedLabel);
  });

  it('AC-9: the enum is exported from the step-core public API with LF/CRLF mapped to ace unix/windows modes', async () => {
    const publicApi = require('@exense/step-core') as Record<string, Record<string, string> | undefined>;
    const exported = publicApi['LineEnding'];
    expect(exported).toBeDefined();

    const members = Object.keys(exported ?? {}).filter((key) => Number.isNaN(Number(key)));
    expect([...members].sort()).toEqual(['CRLF', 'LF']);
    members.forEach((member) => expect(member).toMatch(/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/));
    expect(exported!['LF']).not.toEqual(exported!['CRLF']);

    const unix = create({ value: lines('CRLF', 'a', 'b'), lineEnding: 'LF' });
    await refresh(unix);
    expect(aceEditor(unix).session.getNewLineMode()).toBe('unix');

    const windows = create({ value: lines('LF', 'a', 'b'), lineEnding: 'CRLF' });
    await refresh(windows);
    expect(aceEditor(windows).session.getNewLineMode()).toBe('windows');
  }, 60000);

  it.each([
    ['configured', 'CRLF' as LineEndingName, lines('LF', 'a', 'b'), 'LF' as LineEndingName],
    ['detected', undefined, lines('LF', 'a', 'b'), 'CRLF' as LineEndingName],
  ])(
    'AC-10: changing the line ending input after initialisation is ignored (%s)',
    async (_, initialInput, value, laterInput) => {
      const fixture = create({ value, lineEnding: initialInput });
      await refresh(fixture);
      const initialLabel = labelText(fixture) as LineEndingName;
      expect(initialLabel).toBe(initialInput ?? 'LF');

      fixture.componentInstance.lineEnding.set(LineEnding[initialInput === 'CRLF' ? 'LF' : laterInput]);
      await refresh(fixture);
      expect(labelText(fixture)).toBe(initialLabel);

      typeAtEnd(fixture, '\nz');
      await refresh(fixture);
      expect(labelText(fixture)).toBe(initialLabel);
      expect(fixture.componentInstance.control.value).toBe(lines(initialLabel, 'a', 'b', 'z'));

      fixture.componentInstance.control.setValue('single line');
      await refresh(fixture);
      expect(labelText(fixture)).toBe(initialLabel);
    },
  );
});
