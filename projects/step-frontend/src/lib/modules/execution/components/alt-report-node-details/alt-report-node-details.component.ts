import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { ArtefactService, CLICK_STRATEGY, ClickStrategyType, ReportNode } from '@exense/step-core';
import { AggregatedReportViewTreeStateService } from '../../services/aggregated-report-view-tree-state.service';
import { AltReportNodeDetailsDirective } from '../../directives/alt-report-node-details.directive';
import { OpenIterationsEvent } from '../../services/alt-execution-dialogs.service';
import { DrilldownPartialTreeStateDirective } from '../../directives/drilldown-partial-tree-state.directive';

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
  private _artefactService = inject(ArtefactService);
  private _treeState = inject(AggregatedReportViewTreeStateService);
  private _nodeDetailsDirective = inject(AltReportNodeDetailsDirective);

  readonly showArtefact = input(false);

  protected readonly reportNode = computed(() => {
    const reportNode = this._nodeDetailsDirective.reportNode();
    return reportNode as ReportNode;
  });

  readonly openIterations = output<OpenIterationsEvent>();
  readonly openDetails = output<ReportNode>();
  readonly openPartialTree = output<ReportNode>();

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

  protected readonly artefactClass = computed(() => this.reportNode().resolvedArtefact?._class);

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
