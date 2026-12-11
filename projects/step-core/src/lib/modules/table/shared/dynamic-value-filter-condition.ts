import { TextFilterCondition } from './text-filter-condition';
import { TableCollectionFilter, TableRequestFilter } from '../../../client/step-client-module';
import { CompareCondition } from '../../basics/step-basics.module';
import { FilterConditionType } from './filter-condition-type.enum';

export class DynamicValueFilterCondition extends TextFilterCondition {
  override readonly filterConditionType = FilterConditionType.DYNAMIC_VALUE;

  override toRequestFilterInternal(field: string): TableRequestFilter[] {
    if (this.isEmpty()) {
      return [];
    }

    const expression = this.searchPattern;
    const filter: TableCollectionFilter = {
      collectionFilter: {
        type: CompareCondition.OR,
        children: [
          {
            type: CompareCondition.AND,
            children: [
              {
                type: CompareCondition.EQUALS,
                field: `${field}.dynamic`,
                expectedValue: false,
              },
              {
                type: CompareCondition.REGEX,
                field: `${field}.value`,
                expression,
                caseSensitive: false,
              },
            ],
          },
          {
            type: CompareCondition.AND,
            children: [
              {
                type: CompareCondition.EQUALS,
                field: `${field}.dynamic`,
                expectedValue: true,
              },
              {
                type: CompareCondition.REGEX,
                field: `${field}.expression`,
                expression,
                caseSensitive: false,
              },
            ],
          },
        ],
      },
    };

    return [filter];
  }
}
