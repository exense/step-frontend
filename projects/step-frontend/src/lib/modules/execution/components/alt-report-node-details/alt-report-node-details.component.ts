import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import {
  ArtefactService,
  AugmentedControllerService,
  CLICK_STRATEGY,
  ClickStrategyType,
  ReportNode,
} from '@exense/step-core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { AggregatedReportViewTreeStateService } from '../../services/aggregated-report-view-tree-state.service';
import { KeyValue } from '@angular/common';
import { AltExecutionTreePartialComponent } from '../alt-execution-tree-partial/alt-execution-tree-partial.component';
import { AltReportNodeDetailsDirective } from '../../directives/alt-report-node-details.directive';
import { OpenIterationsEvent } from '../../services/alt-execution-dialogs.service';
import { DrilldownPartialTreeStateDirective } from '../../directives/drilldown-partial-tree-state.directive';
import { TEST_CASE_ERRORS_PAGE_SIZE, TestCaseError } from '../test-case-errors/test-case-errors.component';

@Component({
  selector: 'step-alt-report-node-details',
  templateUrl: './alt-report-node-details.component.html',
  styleUrl: './alt-report-node-details.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: CLICK_STRATEGY,
      useValue: ClickStrategyType.DOUBLE_CLICK,
    },
  ],
  standalone: false,
  hostDirectives: [
    {
      directive: AltReportNodeDetailsDirective,
      inputs: ['node'],
    },
    DrilldownPartialTreeStateDirective,
  ],
})
export class AltReportNodeDetailsComponent {
  private _controllerService = inject(AugmentedControllerService);
  private _artefactService = inject(ArtefactService);
  private _treeState = inject(AggregatedReportViewTreeStateService);
  private _nodeDetailsDirective = inject(AltReportNodeDetailsDirective);

  readonly showArtefact = input(false);

  private readonly partialTree = viewChild('partialTree', { read: AltExecutionTreePartialComponent });

  protected readonly reportNode = computed(() => {
    const reportNode = this._nodeDetailsDirective.reportNode();
    return reportNode as ReportNode;
  });

  readonly openIterations = output<OpenIterationsEvent>();
  readonly openDetails = output<ReportNode>();
  readonly openPartialTree = output<ReportNode>();

  private readonly errorPageSize = TEST_CASE_ERRORS_PAGE_SIZE;
  protected readonly errorPage = linkedSignal({ source: () => this.reportNode().id, computation: () => 0 });

  private readonly errorRequest = computed(() => ({ node: this.reportNode(), page: this.errorPage() }));

  private children$ = toObservable(this.errorRequest).pipe(
    switchMap(({ node, page }) => {
      const empty = { children: [] as ReportNode[], loading: false, failed: false };
      if (node.status !== 'FAILED' && node.status !== 'TECHNICAL_ERROR') {
        return of(empty);
      }
      const artefactClass = node.resolvedArtefact?._class;
      const meta = artefactClass ? this._artefactService.getArtefactType(artefactClass) : undefined;
      if (artefactClass !== 'TestCase' && meta?.reportDetailsComponent) {
        return of(empty);
      }
      const ownErrorCount = node.error?.msg ? 1 : 0;
      const options =
        artefactClass === 'TestCase'
          ? {
              skip: Math.max(0, page * this.errorPageSize - ownErrorCount),
              limit: this.errorPageSize + 1 - (page === 0 ? ownErrorCount : 0),
            }
          : undefined;
      return this._controllerService.getReportNodesWithErrors(node.id!, options).pipe(
        map((children) => ({ ...empty, children })),
        startWith({ ...empty, loading: true }),
        catchError(() => of({ ...empty, failed: true })),
      );
    }),
  );

  protected readonly errorResponse = toSignal(this.children$, {
    initialValue: { children: [] as ReportNode[], loading: false, failed: false },
  });

  private readonly pageErrors = computed(() => {
    const node = this.reportNode();
    const page = this.errorPage();
    const children = this.errorResponse().children;
    return page === 0 && node.error?.msg ? [node, ...children] : children;
  });

  protected readonly testCaseErrors = computed<TestCaseError[]>(() => {
    const node = this.reportNode();
    const errors = this.pageErrors();
    return errors.slice(0, this.errorPageSize).map((error) => ({
      id: error.id!,
      message: error.error?.msg ?? '',
      name: error.id !== node.id ? error.name : undefined,
    }));
  });
  protected readonly hasMoreErrors = computed(() => this.pageErrors().length > this.errorPageSize);

  protected searchFor($event: string): void {
    const tree = untracked(() => this.partialTree());
    tree?.focusAndSearch?.($event);
  }

  private readonly aggregatedNode = computed(() => {
    const reportNode = this.reportNode();
    const isTreeInitialized = this._treeState.isInitialized();
    if (!isTreeInitialized) {
      return undefined;
    }
    const treeNodes = this._treeState.findNodesByArtefactId(reportNode.artefactID);
    const treeNode =
      treeNodes.length === 1 ? treeNodes[0] : treeNodes.find((node) => node.artefactHash === reportNode.artefactHash);
    return treeNode;
  });

  protected readonly children = computed(() => this.errorResponse().children);
  protected readonly artefactClass = computed(() => this.reportNode().resolvedArtefact?._class);

  /**
   * todo: As tree has been moved to a separate component, rootCauseErrors will never work
   * Later the new REST endpoint should appear, to retrieve it
   * **/
  protected readonly rootCauseErrors = computed(() => {
    const treeNode = this.aggregatedNode();
    const artefactClass = this.artefactClass();
    if (!treeNode || (artefactClass !== 'TestCase' && artefactClass !== 'TestSet')) {
      return undefined;
    }

    const result: KeyValue<string, number>[] = [];

    if (treeNode.countByErrorMessage) {
      const items = Object.entries(treeNode.countByErrorMessage).map(([key, value]) => ({ key, value }));
      result.push(...items);
    }

    if (treeNode.countByChildrenErrorMessage) {
      const items = Object.entries(treeNode.countByChildrenErrorMessage).map(([key, value]) => ({ key, value }));
      result.push(...items);
    }

    return !result.length ? undefined : result;
  });

  protected readonly isTestCase = computed(() => {
    const artefactClass = this.artefactClass();
    return artefactClass === 'TestCase';
  });

  protected readonly detailsComponent = computed(() => {
    const artefactClass = this.artefactClass();
    const meta = artefactClass ? this._artefactService.getArtefactType(artefactClass) : undefined;
    return meta?.reportDetailsComponent;
  });

  protected readonly artefactHashContainer = computed(() => {
    const reportNode = this.reportNode();
    const aggregatedNode = this.aggregatedNode();
    const artefactHash = (aggregatedNode?.artefactHash || reportNode.artefactHash)!;
    return { artefactHash };
  });
}
