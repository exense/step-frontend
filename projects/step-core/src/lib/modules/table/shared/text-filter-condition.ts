import { TableRequestFilter } from '../../../client/step-client-module';
import { FilterCondition } from './filter-condition';
import { FilterConditionType } from './filter-condition-type.enum';

export interface TextFilterConditionSource {
  readonly value: string;
  readonly mode: 'text' | 'regex';
}

export class TextFilterCondition extends FilterCondition<TextFilterConditionSource> {
  readonly filterConditionType = FilterConditionType.TEXT;

  constructor(override readonly sourceObject: TextFilterConditionSource) {
    super(sourceObject);
  }

  override getSearchValue(): string {
    return this.sourceObject.value;
  }

  override isEmpty(): boolean {
    return this.sourceObject.value === '';
  }

  override toRequestFilterInternal(field: string): TableRequestFilter[] {
    if (this.isEmpty()) {
      return [];
    }
    const { value, mode } = this.sourceObject;
    const pattern = mode === 'text' ? value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : value;
    return [{ field, value: pattern, regex: true }];
  }
}
