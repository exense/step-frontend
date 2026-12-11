import { Component, model } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { EditableLabelComponent } from './editable-label.component';

@Component({
  imports: [EditableLabelComponent, FormsModule],
  template: '<step-editable-label multiline [(ngModel)]="description" />',
})
class DescriptionEditorHost {
  readonly description = model('"Existing note\n\nInterrupted by operator"');
}

describe('multiline editable label', () => {
  it('keeps existing line breaks and lets Enter add another line before applying the edit', fakeAsync(() => {
    const fixture = TestBed.createComponent(DescriptionEditorHost);
    const host = fixture.componentInstance;
    const original = host.description();
    const element: HTMLElement = fixture.nativeElement;
    fixture.detectChanges();
    tick();
    fixture.detectChanges();

    element.querySelector<HTMLElement>('.editable-label')!.click();
    tick();
    const editor = element.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
    expect(editor.value).toBe(original);

    editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    fixture.detectChanges();
    expect(element.contains(editor)).toBe(true);
    const edited = original + '\nNext step: <maintenance> (literal \\n)';
    editor.value = edited;
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    element.querySelector<HTMLButtonElement>('step-editable-actions button')!.click();
    tick();
    fixture.detectChanges();

    expect(host.description()).toBe(edited);
    expect(element.querySelector('.editable-label-value')!.textContent).toBe(edited);
  }));
});
