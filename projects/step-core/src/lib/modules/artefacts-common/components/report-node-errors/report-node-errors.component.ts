import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ReportNode } from '../../../../client/step-client-module';
import { ReportDetailsErrorComponent } from '../report-details-error/report-details-error.component';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { NodeErrorSummaryService } from '../../injectables/node-error-summary.service';
import { NODE_ERROR_PAGE_SIZE, NodeErrorSummaryComponent } from '../node-error-summary/node-error-summary.component';

@Component({
  selector: 'step-report-node-errors',
  imports: [NodeErrorSummaryComponent, ReportDetailsErrorComponent],
  templateUrl: './report-node-errors.component.html',
  styleUrl: './report-node-errors.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'execution-report-node-details', '[class.hidden]': '!visible()' },
})
export class ReportNodeErrorsComponent {
  private readonly _errorSummary = inject(NodeErrorSummaryService);

  readonly node = input<ReportNode>();

  protected readonly response = toSignal(
    toObservable(this.node).pipe(
      switchMap((node) => {
        const initial = { errors: this._errorSummary.ownErrors(node), loading: false, failed: false };
        return this._errorSummary.load(node).pipe(
          map((errors) => ({ ...initial, errors })),
          startWith({ ...initial, loading: true }),
          catchError(() => of({ ...initial, failed: true })),
        );
      }),
    ),
    { initialValue: { errors: [], loading: false, failed: false } },
  );

  protected readonly errorWithoutMessage = computed(() => {
    const node = this.node();
    return !!node?.error && !node.error.msg;
  });

  protected readonly visible = computed(() => {
    const { errors, loading, failed } = this.response();
    const errorWithoutMessage = this.errorWithoutMessage();
    return !!errors.length || loading || failed || errorWithoutMessage;
  });
  protected readonly page = linkedSignal({ source: this.response, computation: () => 0 });
  protected readonly errors = computed(() => {
    const { errors } = this.response();
    const page = this.page();
    const start = page * NODE_ERROR_PAGE_SIZE;
    return errors.slice(start, start + NODE_ERROR_PAGE_SIZE);
  });
  protected readonly hasMore = computed(() => {
    const { errors } = this.response();
    const page = this.page();
    return (page + 1) * NODE_ERROR_PAGE_SIZE < errors.length;
  });
}
