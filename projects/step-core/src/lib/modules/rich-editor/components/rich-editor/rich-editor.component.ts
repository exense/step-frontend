import {
  AfterViewInit,
  ChangeDetectionStrategy,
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
import { LineEnding } from '../../types/line-ending.enum';
import { debounceTime, map, Subject } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

type OnChange = (value?: string) => void;
type OnTouch = () => void;

export interface RichEditorVerticalScroll {
  firstRow: number;
  lastRow: number;
}

@Component({
  selector: 'step-rich-editor',
  imports: [StepBasicsModule],
  templateUrl: './rich-editor.component.html',
  styleUrl: './rich-editor.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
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
  readonly lineEnding = input<LineEnding | undefined>(undefined);
  readonly lineEndingToggle = input(false, { transform: (value?: boolean) => !!value });
  readonly verticalScroll = output<RichEditorVerticalScroll>();

  private onChange?: OnChange;
  private onTouch?: OnTouch;

  private readonly editorElement = viewChild('editor', { read: ElementRef<HTMLDivElement> });
  private editor?: ace.Ace.Editor;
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
  protected readonly currentLineEnding = signal(LineEnding.LF);
  protected readonly LineEnding = LineEnding;

  private isLineEndingInitialized = false;
  private isLineEndingActive = false;
  private isConfiguredLineEndingPending = false;
  private lastEmittedValue?: string;

  private handleChanges = (): void => this.emitValue();
  private handleBlur = (): void => this.onTouch?.();
  private handleScrollTopChange = (scrollTop: number): void => this.scrollTopChange$.next(scrollTop);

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

  writeValue(value: string = ''): void {
    this.initializeLineEnding();
    this.detectLineEnding(value);
    if (this.editor) {
      this.applyLineEnding();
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
    this.editor?.setReadOnly?.(isDisabled);
    this.isDisabled.set(isDisabled);
  }

  ngAfterViewInit(): void {
    ace.require('ace/ext/language_tools');
    this.editor = ace.edit(this.editorElement()!.nativeElement);
    this.editor.session.setUseWorker(false);
    this.editor.setTheme('ace/theme/chrome');
    this.editor.session.setMode(this.syntaxMode() ?? '');
    this.initializeLineEnding();
    this.applyLineEnding();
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
    this.editor.session.on('changeScrollTop', this.handleScrollTopChange);
  }

  ngOnDestroy(): void {
    this.editor?.off('change', this.handleChanges);
    this.editor?.off('blur', this.handleBlur);
    this.editor?.session?.off?.('changeScrollTop', this.handleScrollTopChange);
    this.editor?.destroy();
    this.scrollTopChange$.complete();
  }

  protected changeLineEnding(lineEnding: LineEnding): void {
    if (this.isDisabled()) {
      return;
    }
    if (lineEnding === this.currentLineEnding()) {
      return;
    }
    this.currentLineEnding.set(lineEnding);
    this.applyLineEnding();
    this.emitValue();
  }

  private emitValue(): void {
    const value = this.editor?.getValue() ?? '';
    this.lastEmittedValue = value;
    this.onChange?.(value);
  }

  private initializeLineEnding(): void {
    if (this.isLineEndingInitialized) {
      return;
    }
    this.isLineEndingInitialized = true;
    const lineEnding = this.lineEnding();
    this.isLineEndingActive = !!lineEnding || this.lineEndingToggle();
    if (lineEnding) {
      this.currentLineEnding.set(lineEnding);
      this.isConfiguredLineEndingPending = true;
    }
  }

  private detectLineEnding(value: unknown): void {
    if (!this.isLineEndingActive || typeof value !== 'string') {
      return;
    }
    const firstLineBreak = /\r\n|\r|\n/.exec(value);
    if (!firstLineBreak) {
      return;
    }
    if (this.isConfiguredLineEndingPending) {
      this.isConfiguredLineEndingPending = false;
      return;
    }
    if (value === this.lastEmittedValue) {
      return;
    }
    this.currentLineEnding.set(firstLineBreak[0] === '\r\n' ? LineEnding.CRLF : LineEnding.LF);
  }

  private applyLineEnding(): void {
    if (!this.isLineEndingActive || !this.editor) {
      return;
    }
    this.editor.session.setNewLineMode(this.currentLineEnding());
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
