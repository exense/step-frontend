import {
  afterNextRender,
  AfterRenderRef,
  ComponentRef,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  untracked,
  ViewContainerRef,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TextCompletionService } from '../injectables/text-completion.service';
import { TextCompletionEdit, TextCompletionSource } from '../types/text-completion';
import { TextCompletionPreviewComponent } from '../components/text-completion-preview/text-completion-preview.component';

@Directive({
  selector: 'input[stepTextCompletion]',
  exportAs: 'TextCompletion',
  providers: [TextCompletionService],
  host: {
    '(input)': 'update()',
    '(focus)': 'update()',
    '(click)': 'update()',
    '(keyup)': 'handleKeyUp($event)',
    '(select)': 'update()',
    '(compositionstart)': 'completion.composing.set(true)',
    '(compositionend)': 'completion.composing.set(false)',
    '(keydown)': 'handleKey($event)',
    '[attr.role]': 'completion.suggestions().length ? "combobox" : null',
    '[attr.aria-autocomplete]': 'completion.suggestions().length ? "both" : null',
    '[attr.aria-expanded]': 'completion.suggestions().length ? "true" : null',
    '[attr.aria-controls]': 'completion.suggestions().length ? completion.listId : null',
    '[attr.aria-activedescendant]': 'completion.activeId()',
    '[class.step-completion-preview-active]': '!!completion.preview()',
  },
})
export class TextCompletionDirective {
  readonly source = input<TextCompletionSource | undefined>(undefined, { alias: 'stepTextCompletion' });
  readonly enabled = input(false, { alias: 'stepTextCompletionEnabled' });
  // eslint-disable-next-line step-lint/underscore-injectable -- exported completion state shared with the suggestion list.
  readonly completion = inject(TextCompletionService);
  private readonly _element = inject<ElementRef<HTMLInputElement>>(ElementRef);
  private readonly _injector = inject(Injector);
  private readonly _viewContainer = inject(ViewContainerRef);
  private pendingCaretRestore?: AfterRenderRef;
  private previewComponent?: ComponentRef<TextCompletionPreviewComponent>;

  private readonly previewEffect = effect(() => {
    const preview = this.completion.preview();
    untracked(() => {
      if (!preview) {
        this.previewComponent?.destroy();
        this.previewComponent = undefined;
        return;
      }
      const component = this.previewComponent ?? this._viewContainer.createComponent(TextCompletionPreviewComponent);
      this.previewComponent = component;
      component.setInput('inputElement', this._element.nativeElement);
      component.setInput('preview', preview);
    });
  });

  private readonly sourceEffect = effect(() => {
    const source = this.source();
    const enabled = this.enabled();
    const input = this._element.nativeElement;
    this.completion.source.set(source);
    this.completion.enabled.set(enabled && !input.disabled && !input.readOnly);
    untracked(() => this.update());
  });

  private readonly editsSubscription = this.completion.edits$
    .pipe(takeUntilDestroyed())
    .subscribe((edit) => this.insert(edit));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.pendingCaretRestore?.destroy());
  }

  private insert({ start, end, text, caretOffset = text.length, continueCompletion }: TextCompletionEdit): void {
    const input = this._element.nativeElement;
    const value = input.value.slice(0, start) + text + input.value.slice(end);
    const caret = start + caretOffset;
    this.pendingCaretRestore?.destroy();
    input.value = value;
    input.focus();
    input.setSelectionRange(caret, caret);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    this.pendingCaretRestore = afterNextRender(
      () => {
        this.pendingCaretRestore = undefined;
        if (input.ownerDocument.activeElement === input && input.value === value) {
          input.setSelectionRange(caret, caret);
          this.update();
          if (!continueCompletion) {
            this.completion.dismiss();
          }
        }
      },
      { injector: this._injector },
    );
  }

  protected update(): void {
    const input = this._element.nativeElement;
    this.completion.update(
      input.value,
      input.selectionStart ?? input.value.length,
      input.selectionEnd ?? input.value.length,
    );
  }

  protected handleKey(event: KeyboardEvent): void {
    this.completion.handleKey(event);
  }

  protected handleKeyUp(event: KeyboardEvent): void {
    this.completion.handleKeyUp(event);
    this.update();
  }
}
