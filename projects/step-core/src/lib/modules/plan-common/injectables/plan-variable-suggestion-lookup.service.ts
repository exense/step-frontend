import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import {
  InterpolationSuggestion,
  InterpolationSuggestionLookup,
  InterpolationSuggestionRequest,
} from '../../dynamic-forms/shared/interpolation-suggestions';
import { PlanContext } from '../types/plan-context.interface';
import { PlanEditorService } from './plan-editor.service';

export function getInterpolationPlanId(context?: PlanContext): string | undefined {
  if (!context?.plan) {
    return undefined;
  }
  return context.plan.id || (context.entityType === 'plans' ? context.id : undefined);
}

@Injectable()
export class PlanVariableSuggestionLookupService implements InterpolationSuggestionLookup {
  private readonly _http = inject(HttpClient);
  private readonly _planEditor = inject(PlanEditorService);

  lookup(request: InterpolationSuggestionRequest): Observable<readonly InterpolationSuggestion[]> {
    const context = this._planEditor.planContext();
    if (!request.field.trim() || request.planId !== getInterpolationPlanId(context)) {
      return of([]);
    }
    return this._http.post<readonly InterpolationSuggestion[]>('rest/plans/variables/autocomplete', {
      ...request,
      plan: context!.plan,
      executionParameterNames: Object.keys(this._planEditor.targetExecutionParameters()),
    });
  }
}
