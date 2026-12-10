import { Observable } from 'rxjs';

export interface TextCompletionItem {
  expression: string;
  returnType?: string;
  expandable?: boolean;
  indexable?: boolean;
}

export interface TextCompletionRange {
  start: number;
  end: number;
  prefix: string;
  allowFollowingSeparator?: boolean;
  insertText(expression: string, options?: { continuePath: boolean }): string;
}

export interface TextCompletionSource {
  autoContinue?: boolean;
  lookup(parentExpression?: string): Observable<readonly TextCompletionItem[]>;
  getRange(value: string, start: number, end: number): TextCompletionRange | undefined;
}

export interface TextCompletionEdit {
  start: number;
  end: number;
  text: string;
  caretOffset?: number;
  continueCompletion?: boolean;
}

export interface TextCompletionPreview {
  before: string;
  text: string;
  after: string;
  position: number;
}
