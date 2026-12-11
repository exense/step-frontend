import { BehaviorSubject, distinctUntilChanged, map } from 'rxjs';

export class TableRegexFilterValidation {
  private readonly invalidCount$ = new BehaviorSubject(0);
  readonly hasInvalidFilter$ = this.invalidCount$.pipe(
    map((count) => count > 0),
    distinctUntilChanged(),
  );

  registerInvalidFilter(): () => void {
    this.invalidCount$.next(this.invalidCount$.value + 1);
    return () => this.invalidCount$.next(this.invalidCount$.value - 1);
  }

  destroy(): void {
    this.invalidCount$.complete();
  }
}
