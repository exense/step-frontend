/* eslint step-lint/component-public-fields: ["warn", { "exclusions": ["focusOnText", "resize", "clearSelection", "scrollTop", "scrollBottom", "scrollToRowUpEdge", "scrollToRowBottomEdge"] }] -- editor controls used by parent components. */
import {
  AfterViewInit,
  Component,
  effect,
  ElementRef,
  forwardRef,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { StepBasicsModule } from '../../../basics/step-basics.module';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { CdkConnectedOverlay, ConnectedPosition } from '@angular/cdk/overlay';
import * as ace from 'ace-builds';
import 'ace-builds/src-min-noconflict/theme-chrome.js';
import 'ace-builds/src-min-noconflict/mode-javascript.js';
import 'ace-builds/src-min-noconflict/mode-groovy.js';
import 'ace-builds/src-min-noconflict/mode-json.js';
import 'ace-builds/src-min-noconflict/mode-xml.js';
import 'ace-builds/src-min-noconflict/mode-java.js';
import 'ace-builds/src-min-noconflict/mode-yaml.js';
import 'ace-builds/src-min-noconflict/ext-searchbox';
import { AceMode } from '../../types/ace-mode.enum';
import { debounceTime, map, Subject } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TextCompletionService } from '../../injectables/text-completion.service';
import { TextCompletionsComponent } from '../text-completions/text-completions.component';

type OnChange = (value?: string) => void;
type OnTouch = () => void;

export interface RichEditorVerticalScroll {
  firstRow: number;
  lastRow: number;
}

@Component({
  selector: 'step-rich-editor',
  imports: [StepBasicsModule, CdkConnectedOverlay, TextCompletionsComponent],
  templateUrl: './rich-editor.component.html',
  styleUrl: './rich-editor.component.scss',
  encapsulation: ViewEncapsulation.None,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => RichEditorComponent),
      multi: true,
    },
  ],
  host: {
    '[class.is-disabled]': 'isDisabled()',
  },
})
export class RichEditorComponent implements AfterViewInit, OnDestroy, ControlValueAccessor {
  readonly syntaxMode = input<AceMode | string>('');
  readonly wrapText = input(false, { transform: (value?: boolean) => !!value });
  readonly rowNumbers = input(true, { transform: (value?: boolean) => !!value });
  readonly printMargin = input(true, { transform: (value?: boolean) => !!value });
  readonly fontSize = input(12);
  readonly firstLineNumber = input(1);
  readonly verticalScroll = output<RichEditorVerticalScroll>();
  readonly completion = input<TextCompletionService>();

  private onChange?: OnChange;
  private onTouch?: OnTouch;

  private readonly editorElement = viewChild('editor', { read: ElementRef<HTMLDivElement> });
  private editor?: ace.Ace.Editor;
  private tabMovesFocus = false;
  private scrollTopChange$ = new Subject<number>();
  private scrollTopChangeSubscription = this.scrollTopChange$
    .pipe(
      debounceTime(300),
      map(() => {
        const firstLineNumber = this.firstLineNumber();
        const firstRow = firstLineNumber + (this.editor?.getFirstVisibleRow?.() ?? 0);
        const lastRow = firstLineNumber + (this.editor?.getLastVisibleRow?.() ?? 0);
        return { firstRow, lastRow } as RichEditorVerticalScroll;
      }),
      takeUntilDestroyed(),
    )
    .subscribe((event) => this.verticalScroll.emit(event));

  private initialValue: string = '';

  protected readonly isDisabled = signal(false);
  protected readonly completionInView = signal(true);
  protected readonly completionOrigin = signal(
    { x: 0, y: 0, height: 0 },
    {
      equal: (previous, current) =>
        previous.x === current.x && previous.y === current.y && previous.height === current.height,
    },
  );
  protected readonly completionPositions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 2 },
    { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -2 },
  ];

  private updateCompletionPosition = (): void => {
    const editor = this.editor;
    if (!editor || !this.completion()?.source()) {
      return;
    }
    const cursor = editor.getCursorPosition();
    const position = editor.renderer.textToScreenCoordinates(cursor.row, cursor.column);
    const origin = {
      x: position.pageX,
      y: position.pageY,
      height: editor.renderer.lineHeight,
    };
    const bounds = editor.renderer.scroller.getBoundingClientRect();
    this.completionInView.set(
      !bounds.width ||
        !bounds.height ||
        (origin.x >= bounds.left &&
          origin.x <= bounds.right &&
          origin.y + origin.height > bounds.top &&
          origin.y < bounds.bottom),
    );
    this.completionOrigin.set(origin);
  };

  private handleChanges = (): void => {
    this.onChange?.(this.editor?.getValue() ?? '');
    this.updateCompletion();
  };
  private handleBlur = (): void => {
    this.tabMovesFocus = false;
    this.onTouch?.();
    this.completion()?.enabled.set(false);
  };
  private handleFocus = (): void => {
    this.completion()?.enabled.set(!this.isDisabled());
    this.updateCompletion();
  };
  private handleSelection = (): void => this.updateCompletion();
  private handleCompletionKey = (event: KeyboardEvent): void => {
    if (
      this.tabMovesFocus &&
      event.key === 'Tab' &&
      !event.isComposing &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      this.tabMovesFocus = false;
      // Leave the browser's focus navigation intact while bypassing Ace's indentation handler.
      event.stopImmediatePropagation();
      return;
    }
    if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
      this.tabMovesFocus = false;
    }
    if (this.completionInView() && this.completion()?.handleKey(event)) {
      this.tabMovesFocus = event.key === 'Escape';
      event.stopImmediatePropagation();
    }
  };
  private handleCompletionKeyUp = (event: KeyboardEvent): void => {
    if (this.completion()?.handleKeyUp(event)) {
      event.stopImmediatePropagation();
    }
  };
  private handleScrollTopChange = (scrollTop: number): void => this.scrollTopChange$.next(scrollTop);
  private handleCompositionStart = (): void => this.completion()?.composing.set(true);
  private handleCompositionEnd = (): void => this.completion()?.composing.set(false);

  private readonly completionPreviewEffect = effect(() => {
    const preview = this.completion()?.preview();
    const editor = this.editor;
    if (!editor) {
      return;
    }
    if (preview) {
      editor.setGhostText(preview.text, editor.session.getDocument().indexToPosition(preview.position, 0));
    } else {
      editor.removeGhostText();
    }
  });

  private effectSyntaxModeChange = effect(() => {
    const syntaxMode = this.syntaxMode() ?? '';
    this.editor?.session?.setMode?.(syntaxMode);
  });
  private effectWrapTextChange = effect(() => {
    const wrapText = this.wrapText();
    this.editor?.setOption?.('wrap', wrapText);
  });
  private effectRowNumbersChange = effect(() => {
    const showNumbers = this.rowNumbers();
    this.editor?.setOption?.('showLineNumbers', showNumbers);
    this.editor?.setOption?.('showGutter', showNumbers);
  });
  private effectPrintMarginChange = effect(() => {
    const showPrintMargin = this.printMargin();
    this.editor?.setOption?.('showPrintMargin', showPrintMargin);
  });
  private effectFirstLineNumberChange = effect(() => {
    const firstLineNumber = this.firstLineNumber();
    this.editor?.setOption?.('firstLineNumber', firstLineNumber);
  });
  private effectFontSizeChange = effect(() => {
    const fontSize = this.fontSize();
    this.editor?.setOption?.('fontSize', fontSize);
  });

  private readonly completionEffect = effect((onCleanup) => {
    const completion = this.completion();
    if (!completion) {
      return;
    }
    const subscription = completion.edits$.subscribe(({ start, end, text, caretOffset = text.length }) => {
      const editor = this.editor;
      if (!editor || this.isDisabled()) {
        return;
      }
      const document = editor.session.getDocument();
      const from = document.indexToPosition(start, 0);
      const to = document.indexToPosition(end, 0);
      const Range = ace.require('ace/range').Range as typeof ace.Range;
      editor.session.replace(new Range(from.row, from.column, to.row, to.column), text);
      const caret = document.indexToPosition(start + caretOffset, 0);
      editor.moveCursorTo(caret.row, caret.column);
      editor.clearSelection();
      editor.focus();
    });
    onCleanup(() => subscription.unsubscribe());
  });

  private readonly completionAriaEffect = effect(() => {
    const completion = this.completion();
    const suggestions = completion?.suggestions();
    const activeId = completion?.activeId();
    const inView = this.completionInView();
    const textarea = this.editorElement()?.nativeElement.querySelector('textarea');
    if (!textarea || !completion) {
      return;
    }
    if (suggestions?.length && completion && inView) {
      textarea.setAttribute('role', 'combobox');
      textarea.setAttribute('aria-autocomplete', 'both');
      textarea.setAttribute('aria-expanded', 'true');
      textarea.setAttribute('aria-controls', completion.listId);
    } else {
      ['role', 'aria-autocomplete', 'aria-expanded', 'aria-controls'].forEach((attribute) =>
        textarea.removeAttribute(attribute),
      );
    }
    if (activeId && inView) {
      textarea.setAttribute('aria-activedescendant', activeId);
    } else {
      textarea.removeAttribute('aria-activedescendant');
    }
  });

  private updateCompletion(): void {
    const editor = this.editor;
    const completion = this.completion();
    if (!editor || !completion?.source()) {
      return;
    }
    const selection = editor.getSelectionRange();
    const document = editor.session.getDocument();
    completion.update(
      editor.getValue(),
      document.positionToIndex(selection.start),
      document.positionToIndex(selection.end),
    );
  }

  writeValue(value: string): void {
    if (this.editor) {
      this.editor.setValue(value);
      return;
    }
    this.initialValue = value;
  }

  registerOnChange(fn: OnChange): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: OnTouch): void {
    this.onTouch = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.editor?.setReadOnly(isDisabled);
    this.isDisabled.set(isDisabled);
  }

  ngAfterViewInit(): void {
    ace.require('ace/ext/language_tools');
    this.editor = ace.edit(this.editorElement()!.nativeElement);
    this.editor.session.setUseWorker(false);
    this.editor.setTheme('ace/theme/chrome');
    this.editor.session.setMode(this.syntaxMode() ?? '');
    if (this.initialValue) {
      this.editor.setValue(this.initialValue);
      this.initialValue = '';
    }
    const isDisabled = this.isDisabled();
    if (isDisabled !== undefined) {
      this.editor.setReadOnly(isDisabled);
      setTimeout(() => this.clearSelection(), 100);
    }
    this.editor.setOption('wrap', this.wrapText());
    const showNumbers = this.rowNumbers();
    this.editor.setOption('showLineNumbers', showNumbers);
    this.editor.setOption('showGutter', showNumbers);
    this.editor.setOption('showPrintMargin', this.printMargin());
    const firstLineNumber = this.firstLineNumber();
    this.editor.setOption('firstLineNumber', firstLineNumber);
    this.editor.setOption('fontSize', this.fontSize());
    this.editor.on('change', this.handleChanges);
    this.editor.on('blur', this.handleBlur);
    this.editor.on('focus', this.handleFocus);
    this.editor.selection.on('changeSelection', this.handleSelection);
    this.editor.selection.on('changeCursor', this.handleSelection);
    this.editor.renderer.on('afterRender', this.updateCompletionPosition);
    this.editorElement()!.nativeElement.addEventListener('keydown', this.handleCompletionKey, true);
    this.editorElement()!.nativeElement.addEventListener('keyup', this.handleCompletionKeyUp, true);
    this.editorElement()!.nativeElement.addEventListener('compositionstart', this.handleCompositionStart);
    this.editorElement()!.nativeElement.addEventListener('compositionend', this.handleCompositionEnd);
    this.editor.session.on('changeScrollTop', this.handleScrollTopChange);
  }

  ngOnDestroy(): void {
    this.editor?.off('change', this.handleChanges);
    this.editor?.off('blur', this.handleBlur);
    this.editor?.off('focus', this.handleFocus);
    this.editor?.selection.off('changeSelection', this.handleSelection);
    this.editor?.selection.off('changeCursor', this.handleSelection);
    this.editor?.renderer.off('afterRender', this.updateCompletionPosition);
    this.editorElement()?.nativeElement.removeEventListener('keydown', this.handleCompletionKey, true);
    this.editorElement()?.nativeElement.removeEventListener('keyup', this.handleCompletionKeyUp, true);
    this.editorElement()?.nativeElement.removeEventListener('compositionstart', this.handleCompositionStart);
    this.editorElement()?.nativeElement.removeEventListener('compositionend', this.handleCompositionEnd);
    this.editor?.session?.off?.('changeScrollTop', this.handleScrollTopChange);
    this.editor?.destroy();
    this.scrollTopChange$.complete();
  }

  focusOnText(): void {
    this.editor?.focus();
  }

  resize(): void {
    this.editor?.resize();
  }

  clearSelection(): void {
    this.editor?.clearSelection();
  }

  scrollTop(): void {
    this.editor?.navigateFileStart?.();
    this.editor?.scrollToRow?.(0);
  }

  scrollBottom(): void {
    this.editor?.navigateFileEnd?.();
    const lastRow = this.editor?.getCursorPosition?.()?.row ?? 0;
    this.editor?.scrollToRow?.(lastRow);
  }

  scrollToRowUpEdge(row: number): void {
    this.editor?.scrollToRow?.(row);
  }

  scrollToRowBottomEdge(row: number): void {
    const firstVisibleRow = this.editor?.getFirstVisibleRow?.() ?? 0;
    const lastVisibleRow = this.editor?.getLastVisibleRow?.() ?? 0;
    const displayedLines = lastVisibleRow - firstVisibleRow - 1;
    this.editor?.scrollToRow?.(row - displayedLines);
  }
}
