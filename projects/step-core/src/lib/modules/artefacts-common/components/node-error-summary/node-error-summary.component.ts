import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { PopoverMode, StepBasicsModule } from '../../../basics/step-basics.module';

export const NODE_ERROR_PAGE_SIZE = 5;

export interface NodeErrorSummaryItem {
  id: string;
  message: string;
  name?: string;
  count?: number;
}

@Component({
  selector: 'step-node-error-summary',
  imports: [StepBasicsModule],
  templateUrl: './node-error-summary.component.html',
  styleUrl: './node-error-summary.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'execution-report-node-details' },
})
export class NodeErrorSummaryComponent {
  protected readonly PopoverMode = PopoverMode;

  readonly errors = input.required<NodeErrorSummaryItem[]>();
  readonly page = input(0);
  readonly hasMore = input(false);
  readonly loading = input(false);
  readonly failed = input(false);
  readonly pageChange = output<number>();

  protected readonly rangeStart = computed(() => this.page() * NODE_ERROR_PAGE_SIZE + 1);
  protected readonly rangeEnd = computed(() => {
    const start = this.rangeStart();
    const errors = this.errors();
    return start + errors.length - 1;
  });
}
