import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { AceMode, RichEditorDialogService, StepCoreModule } from '@exense/step-core';

export const TEST_CASE_ERRORS_PAGE_SIZE = 5;

export interface TestCaseError {
  id: string;
  message: string;
  name?: string;
  count?: number;
}

@Component({
  selector: 'step-test-case-errors',
  imports: [StepCoreModule],
  templateUrl: './test-case-errors.component.html',
  styleUrl: './test-case-errors.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'execution-report-node-details' },
})
export class TestCaseErrorsComponent {
  private _richEditorDialogs = inject(RichEditorDialogService);

  readonly errors = input.required<TestCaseError[]>();
  readonly page = input(0);
  readonly hasMore = input(false);
  readonly loading = input(false);
  readonly failed = input(false);
  readonly pageChange = output<number>();

  protected readonly rangeStart = computed(() => this.page() * TEST_CASE_ERRORS_PAGE_SIZE + 1);
  protected readonly rangeEnd = computed(() => {
    const start = this.rangeStart();
    const errors = this.errors();
    return start + errors.length - 1;
  });

  protected showError(message: string): void {
    this._richEditorDialogs.editText(message, {
      isReadOnly: true,
      title: 'Error message',
      predefinedMode: AceMode.TEXT,
      wrapText: true,
    });
  }
}
