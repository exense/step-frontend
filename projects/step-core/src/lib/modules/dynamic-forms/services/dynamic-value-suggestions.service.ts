import { computed, inject, Injectable } from '@angular/core';
import { TextCompletionSource } from '../../rich-editor/types/text-completion';
import { INTERPOLATION_SUGGESTION_CONTEXT, InterpolationSuggestionLookup } from '../shared/interpolation-suggestions';
import { getExpressionRange, getInterpolationRange } from '../shared/interpolation-completion';

@Injectable()
export class DynamicValueSuggestionsService {
  private readonly _lookup = inject(InterpolationSuggestionLookup, { optional: true });
  private readonly _context = inject(INTERPOLATION_SUGGESTION_CONTEXT, { optional: true });
  private readonly context = computed(() => this._context?.(), {
    equal: (previous, current) => previous?.planId === current?.planId && previous?.nodeId === current?.nodeId,
  });

  source(field: string | number | null | undefined, expression: boolean): TextCompletionSource | undefined {
    const context = this.context();
    const lookup = this._lookup;
    if (!lookup || !context || typeof field !== 'string' || !field.trim()) {
      return undefined;
    }
    return {
      autoContinue: !expression,
      lookup: (parentExpression) => lookup.lookup({ ...context, field, parentExpression }),
      getRange: expression ? getExpressionRange : getInterpolationRange,
    };
  }
}
