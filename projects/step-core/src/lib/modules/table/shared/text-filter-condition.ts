import { TableRequestFilter } from '../../../client/step-client-module';
import { FilterCondition } from './filter-condition';
import { FilterConditionType } from './filter-condition-type.enum';

export interface TextFilterConditionSource {
  readonly value: string;
  readonly mode: 'text' | 'regex';
}

export class TextFilterCondition extends FilterCondition<TextFilterConditionSource> {
  readonly filterConditionType: FilterConditionType = FilterConditionType.TEXT;
  declare readonly sourceObject: TextFilterConditionSource;

  constructor(source: TextFilterConditionSource | string = '') {
    // Older Scope and Value filters stored just the regex string.
    super(typeof source === 'string' ? { value: source, mode: 'regex' } : source);
  }

  override getSearchValue(): string {
    return this.sourceObject.value;
  }

  override isEmpty(): boolean {
    return this.sourceObject.value === '';
  }

  protected get searchPattern(): string {
    const { value, mode } = this.sourceObject;
    return mode === 'text' ? value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : value;
  }

  createMatcher(): (value: string) => boolean {
    try {
      const pattern = new RegExp(this.searchPattern, 'i');
      return (value) => pattern.test(value);
    } catch {
      return () => false;
    }
  }

  override toRequestFilterInternal(field: string): TableRequestFilter[] {
    if (this.isEmpty()) {
      return [];
    }
    return [{ field, value: this.searchPattern, regex: true }];
  }
}
