import { inject, Injectable } from '@angular/core';
import { AugmentedControllerService, ReportNode } from '../../../client/step-client-module';
import { defer, EMPTY, expand, map, Observable, of, reduce, take } from 'rxjs';
import { NodeErrorSummaryItem } from '../components/node-error-summary/node-error-summary.component';

const ERROR_BATCH_SIZE = 100;

export function summarizeNodeErrors(...sources: Record<string, number>[]): NodeErrorSummaryItem[] {
  const counts = new Map<string, number>();
  for (const source of sources) {
    for (const [message, count] of Object.entries(source)) {
      if (message && count > 0) {
        counts.set(message, (counts.get(message) ?? 0) + count);
      }
    }
  }
  return Array.from(counts, ([message, count]) => ({ id: message, message, count })).sort(
    (a, b) => b.count - a.count || a.message.localeCompare(b.message),
  );
}

@Injectable({ providedIn: 'root' })
export class NodeErrorSummaryService {
  private readonly _controller = inject(AugmentedControllerService);

  ownErrors(node?: ReportNode): NodeErrorSummaryItem[] {
    const message = node?.error?.msg;
    return message ? [{ id: message, message, count: 1 }] : [];
  }

  load(node?: ReportNode): Observable<NodeErrorSummaryItem[]> {
    if (!node?.id || (node.status !== 'FAILED' && node.status !== 'TECHNICAL_ERROR')) {
      return of(this.ownErrors(node));
    }
    const id = node.id;
    const loadPage = (skip: number): Observable<{ nodes: ReportNode[]; skip: number }> =>
      this._controller.getReportNodesWithErrors(id, { skip, limit: ERROR_BATCH_SIZE }).pipe(
        take(1),
        map((nodes) => ({ nodes, skip })),
      );
    return defer(() => {
      const initialCounts = new Map(this.ownErrors(node).map(({ message }) => [message, 1]));
      return loadPage(0).pipe(
        expand(({ nodes, skip }) => (nodes.length === ERROR_BATCH_SIZE ? loadPage(skip + nodes.length) : EMPTY)),
        reduce((counts, { nodes }) => {
          for (const child of nodes) {
            const message = child.error?.msg;
            if (message && child.id !== id) {
              counts.set(message, (counts.get(message) ?? 0) + 1);
            }
          }
          return counts;
        }, initialCounts),
        map((counts) => summarizeNodeErrors(Object.fromEntries(counts))),
      );
    });
  }
}
