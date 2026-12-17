import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ClampFadeDirective } from '../../../../directives/clamp-fade.directive';
import { AceMode } from '../../../rich-editor/types/ace-mode.enum';
import { RichEditorDialogService } from '../../../rich-editor/injectables/rich-editor-dialog.service';
import { StepIconsModule } from '../../../step-icons/step-icons.module';

export const NODE_ERROR_PAGE_SIZE = 5;

export interface NodeErrorSummaryItem {
  id: string;
  message: string;
  name?: string;
  count?: number;
}

@Component({
  selector: 'step-node-error-summary',
  imports: [MatButtonModule, MatTooltipModule, ClampFadeDirective, StepIconsModule],
  templateUrl: './node-error-summary.component.html',
  styleUrl: './node-error-summary.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'execution-report-node-details' },
})
export class NodeErrorSummaryComponent {
  private _richEditorDialogs = inject(RichEditorDialogService);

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

  protected showError(message: string): void {
    this._richEditorDialogs.editText(message, {
      isReadOnly: true,
      title: 'Error message',
      predefinedMode: AceMode.TEXT,
      wrapText: true,
    });
  }
}
