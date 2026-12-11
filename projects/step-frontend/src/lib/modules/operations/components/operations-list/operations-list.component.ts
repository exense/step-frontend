import { Component, inject, input } from '@angular/core';
import {
  OperationDetails,
  STORE_ALL,
  SystemService,
  TableFetchLocalDataSource,
  TableIndicatorMode,
  tablePersistenceConfigProvider,
} from '@exense/step-core';
import { ExecutionViewServices } from '../../operations.module';

@Component({
  selector: 'step-operations-list',
  templateUrl: './operations-list.component.html',
  styleUrls: ['./operations-list.component.scss'],
  providers: [tablePersistenceConfigProvider('operationList', STORE_ALL)],
  standalone: false,
})
export class OperationsListComponent {
  private _systemService = inject(SystemService);

  readonly executionViewServices = input<ExecutionViewServices>();

  protected readonly dataSource = new TableFetchLocalDataSource<OperationDetails>(
    () => this._systemService.getCurrentOperationsList(),
    TableFetchLocalDataSource.configBuilder<OperationDetails>()
      .addTextFilter('tid', (item) => this.getThreadId(item)?.toString())
      .addTextFilter('planName', (item) => this.getPlanName(item))
      .addTextFilter('execution', (item) => this.getExecution(item))
      .addTextFilter('testcase', (item) => this.getTestcase(item))
      .addTextFilter('operation', (item) => this.getOperation(item))
      .addSortStringPredicate('tid', (item) => this.getThreadId(item)?.toString())
      .addSortStringPredicate('planName', (item) => this.getPlanName(item))
      .addSortStringPredicate('execution', (item) => this.getExecution(item))
      .addSortStringPredicate('testcase', (item) => this.getTestcase(item))
      .addSortStringPredicate('operation', (item) => this.getOperation(item))
      .build(),
  );

  protected triggerRefresh(): void {
    this.dataSource.reload();
  }

  private getThreadId(operationDetails: OperationDetails): number | undefined {
    return operationDetails.operation?.tid;
  }

  private getPlanName(operationDetails: OperationDetails): string | undefined {
    return operationDetails.planName;
  }

  private getExecution(operationDetails: OperationDetails): string | undefined {
    return operationDetails.execId;
  }

  private getTestcase(operationDetails: OperationDetails): string | undefined {
    return operationDetails.testcase;
  }

  private getOperation(operationDetails: OperationDetails): string | undefined {
    return operationDetails.operation?.name;
  }

  protected readonly TableIndicatorMode = TableIndicatorMode;
}
