import { computed, Injectable, linkedSignal, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, defer, map, of, startWith, Subject, switchMap } from 'rxjs';
import {
  TextCompletionEdit,
  TextCompletionItem,
  TextCompletionPreview,
  TextCompletionRange,
  TextCompletionSource,
} from '../types/text-completion';

let nextListId = 0;

@Injectable()
export class TextCompletionService {
  readonly listId = `step-text-completions-${nextListId++}`;
  readonly source = signal<TextCompletionSource | undefined>(undefined);
  readonly enabled = signal(false);
  readonly composing = signal(false);
  readonly edits$ = new Subject<TextCompletionEdit>();
  private readonly selection = signal({ value: '', start: 0, end: 0 });
  private readonly dismissed = signal(false);
  private escapeHandled = false;

  private readonly range = computed(() => {
    const source = this.source();
    const { value, start, end } = this.selection();
    return source?.getRange(value, start, end);
  });

  private readonly parentExpression = computed(() => {
    const range = this.range();
    const prefix = range?.prefix ?? '';
    return prefix.slice(0, Math.max(0, prefix.lastIndexOf('.')));
  });

  private readonly request = computed(() => {
    const enabled = this.enabled();
    const source = this.source();
    const parentExpression = this.parentExpression();
    return enabled && source ? { source, parentExpression } : undefined;
  });

  private readonly result = toSignal(
    toObservable(this.request).pipe(
      switchMap((request) =>
        request
          ? defer(() => request.source.lookup(request.parentExpression || undefined)).pipe(
              map((items) => ({ ...request, items })),
              catchError(() => of(undefined)),
              startWith(undefined),
            )
          : of(undefined),
      ),
    ),
  );

  readonly suggestions = computed(() => {
    const enabled = this.enabled();
    const dismissed = this.dismissed();
    const composing = this.composing();
    const source = this.source();
    const result = this.result();
    const range = this.range();
    const parentExpression = this.parentExpression();
    if (
      !enabled ||
      dismissed ||
      composing ||
      !range ||
      !result ||
      result.source !== source ||
      result.parentExpression !== parentExpression
    ) {
      return [];
    }
    return result.items.filter((item) => item.expression.toLowerCase().startsWith(range.prefix.toLowerCase()));
  });

  readonly unknownProperties = computed(() => {
    const enabled = this.enabled();
    const dismissed = this.dismissed();
    const composing = this.composing();
    const source = this.source();
    const result = this.result();
    const parentExpression = this.parentExpression();
    return (
      enabled &&
      !dismissed &&
      !composing &&
      !!parentExpression &&
      result?.source === source &&
      result?.parentExpression === parentExpression &&
      result.items.length === 0
    );
  });

  readonly activeIndex = linkedSignal({
    source: this.suggestions,
    computation: (suggestions): number => (suggestions.length ? 0 : -1),
  });
  readonly activeId = computed(() => {
    const index = this.activeIndex();
    return index >= 0 ? `${this.listId}-${index}` : null;
  });

  readonly preview = computed((): TextCompletionPreview | undefined => {
    const suggestions = this.suggestions();
    const activeIndex = this.activeIndex();
    const range = this.range();
    const source = this.source();
    const { value, start, end } = this.selection();
    const suggestion = suggestions[activeIndex];
    if (!suggestion || !range || start !== end) {
      return undefined;
    }
    const edit = this.createEdit(suggestion, range, value, !!source?.autoContinue);
    const replacement = edit.text;
    const typed = value.slice(range.start, start);
    const remaining = value.slice(start, edit.end);
    if (!replacement.startsWith(typed) || !replacement.endsWith(remaining)) {
      return undefined;
    }
    const text = replacement.slice(typed.length, replacement.length - remaining.length);
    return text ? { before: value.slice(0, start), text, after: value.slice(start), position: start } : undefined;
  });

  update(value: string, start: number, end: number): void {
    const previous = this.selection();
    if (previous.value === value && previous.start === start && previous.end === end) {
      return;
    }
    this.selection.set({ value, start, end });
    this.dismissed.set(false);
  }

  dismiss(): void {
    this.dismissed.set(true);
  }

  select(item: TextCompletionItem): void {
    const range = this.range();
    if (!range || !this.suggestions().includes(item)) {
      return;
    }
    const edit = this.createEdit(item, range, this.selection().value, !!this.source()?.autoContinue);
    this.edits$.next(edit);
    if (!edit.continueCompletion) {
      this.dismiss();
    }
  }

  handleKey(event: KeyboardEvent): boolean {
    this.escapeHandled = false;
    const items = this.suggestions();
    if (
      (!items.length && !this.unknownProperties()) ||
      event.isComposing ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      if (event.key === 'Tab') {
        this.dismiss();
      }
      return false;
    }
    const index = this.activeIndex();
    if (event.key === 'Escape') {
      this.escapeHandled = true;
      this.dismiss();
    } else if ((event.key === 'Enter' || event.key === 'Tab') && items[index]) {
      this.select(items[index]);
    } else if (event.key === 'Tab') {
      this.dismiss();
      return false;
    } else if (items.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      const next =
        index < 0
          ? event.key === 'ArrowDown'
            ? 0
            : items.length - 1
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      this.activeIndex.set(next);
    } else {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    return true;
  }

  private createEdit(
    item: TextCompletionItem,
    range: TextCompletionRange,
    value: string,
    autoContinue: boolean,
  ): TextCompletionEdit {
    const continuePath = autoContinue && !!item.expandable;
    const separator = item.indexable ? /^\s*\[/ : /^\s*(?:\?\.|\*\.|\.)/;
    const existingSeparator =
      continuePath && range.allowFollowingSeparator !== false ? separator.exec(value.slice(range.end))?.[0] : undefined;
    const suffix = continuePath ? (existingSeparator ?? (item.indexable ? '[]' : '.')) : '';
    const text = range.insertText(item.expression + suffix, { continuePath });
    const closingBrace = continuePath && text.endsWith('}') ? 1 : 0;
    const closingBracket = continuePath && item.indexable && !existingSeparator ? 1 : 0;
    return {
      start: range.start,
      end: range.end + (existingSeparator?.length ?? 0),
      text,
      caretOffset: text.length - closingBrace - closingBracket,
      continueCompletion: continuePath,
    };
  }

  handleKeyUp(event: KeyboardEvent): boolean {
    if (event.key !== 'Escape' || !this.escapeHandled) {
      return false;
    }
    this.escapeHandled = false;
    // Step's modal window closes on keyup, so a dismissed completion must consume both events.
    event.preventDefault();
    event.stopPropagation();
    return true;
  }
}
