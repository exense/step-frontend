import { DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpHeaders } from '@angular/common/http';
import { TimeRange } from '@exense/step-core';
import { catchError, defer, EMPTY, finalize, Observable, Subject, takeUntil } from 'rxjs';

export interface DashletRequestDetails {
  widget: string;
  metric: string;
  range: TimeRange;
  resolution: number | string;
  operation: string;
}

export class DashletRequest {
  private readonly _destroyRef = inject(DestroyRef);
  private readonly superseded$ = new Subject<void>();
  private sequence = 0;
  readonly loading = signal(false);
  readonly failed = signal(false);

  run<T>(details: DashletRequestDetails, load: () => Observable<T>): Observable<T> {
    return defer(() => {
      this.superseded$.next();
      this.loading.set(true);
      this.failed.set(false);
      const refreshId = ++this.sequence;
      return defer(load).pipe(
        takeUntil(this.superseded$),
        takeUntilDestroyed(this._destroyRef),
        catchError((cause: unknown) => {
          this.failed.set(true);
          this.reportError(cause, details, refreshId);
          return EMPTY;
        }),
        finalize(() => this.loading.set(false)),
      );
    });
  }

  private reportError(cause: unknown, details: DashletRequestDetails, refreshId: number): void {
    const error = cause as {
      name?: string;
      stack?: string;
      request?: { url?: string };
      status?: number;
      headers?: HttpHeaders;
    } | null;
    // The generated client's route template is safe to log. Its request and body can contain sensitive data.
    const route = error?.request?.url?.split('?')[0];
    const stack = error?.stack
      ?.split('\n')
      .filter((line) => /^\s+at /.test(line))
      .map((line) => line.replace(/https?:\/\/[^/\s)]+/g, '').replace(/[?#][^\s)]*/g, ''))
      .join('\n');
    console.error('Dashboard widget request failed', {
      ...details,
      refreshId,
      endpoint: route,
      status: error?.status,
      requestId: error?.headers instanceof HttpHeaders ? error.headers.get('X-Request-ID') : undefined,
      errorType: error?.name,
      stack,
    });
  }
}
