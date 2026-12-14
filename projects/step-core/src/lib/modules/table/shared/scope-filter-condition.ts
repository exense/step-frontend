import { TextFilterCondition } from './text-filter-condition';
import { TableRequestFilter } from '../../../client/step-client-module';
import { CompareCondition } from '../../basics/types/compare-condition.enum';
import { FilterConditionType } from './filter-condition-type.enum';

export class ScopeFilterCondition extends TextFilterCondition {
  override readonly filterConditionType = FilterConditionType.SCOPE;

  override toRequestFilterInternal(field: string): TableRequestFilter[] {
    if (this.isEmpty()) {
      return [];
    }

    const expression = this.searchPattern;
    return [
      {
        collectionFilter: {
          type: CompareCondition.OR,
          children: [
            {
              type: CompareCondition.REGEX,
              field: 'scope',
              expression,
              caseSensitive: false,
            },
            {
              type: CompareCondition.REGEX,
              field: 'scopeEntity',
              expression,
              caseSensitive: false,
            },
          ],
        },
      },
    ];
  }
}
