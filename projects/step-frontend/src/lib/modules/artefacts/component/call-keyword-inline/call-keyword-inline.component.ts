import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  ArtefactInlineItem,
  ArtefactInlineItemsBuilderService,
  ArtefactInlineItemSource,
  ArtefactInlineItemUtilsService,
  BaseInlineArtefactComponent,
  DynamicValueString,
  DynamicValuesUtilsService,
  IS_PRINTING,
} from '@exense/step-core';
import { KeywordArtefact } from '../../types/keyword.artefact';
import { KeywordReportNode } from '../../types/keyword.report-node';
import { hasAltExecutionReportDetail } from '../../../execution/shared/alt-execution-report-details';

@Component({
  selector: 'step-call-keyword-inline',
  templateUrl: './call-keyword-inline.component.html',
  styleUrl: './call-keyword-inline.component.scss',
  host: {
    class: 'execution-report-node-inline-details',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class CallKeywordInlineComponent extends BaseInlineArtefactComponent<KeywordArtefact, KeywordReportNode> {
  protected readonly _isPrinting = inject(IS_PRINTING, { optional: true });
  private _artefactInlineUtils = inject(ArtefactInlineItemUtilsService);
  private _dynamicValueUtils = inject(DynamicValuesUtilsService);
  private _itemsBuilderService = inject(ArtefactInlineItemsBuilderService);

  private inputItemsBuilder = this._itemsBuilderService
    .builder<KeywordArtefact, KeywordReportNode>()
    .extractReportNodeItems(() => this.reportInputItems())
    .extractArtefactItems((artefact) => this.getArtefactInputs(artefact));

  private outputItemsBuilder = this._itemsBuilderService
    .builder<KeywordArtefact, KeywordReportNode>()
    .extractReportNodeItems(() => this.reportOutputItems())
    .extractArtefactItems(() => undefined);

  protected readonly inputItems = computed(() => this.inputItemsBuilder.build(this.currentContext()));

  protected readonly outputItems = computed(() => this.outputItemsBuilder.build(this.currentContext()));
  protected readonly details = computed(() => this.currentContext()?.details);
  protected readonly showFullInputsOutputs = computed(() =>
    hasAltExecutionReportDetail(this.details(), 'fullInputsOutputs'),
  );
  protected readonly showAgentRouting = computed(() => hasAltExecutionReportDetail(this.details(), 'agentRouting'));
  protected readonly showFullDescription = computed(() =>
    hasAltExecutionReportDetail(this.details(), 'fullDescription'),
  );
  protected readonly reportNode = computed(
    () => this.currentContext()?.aggregatedInfo?.singleInstanceReportNode ?? this.currentContext()?.reportInfo,
  );
  private readonly reportInput = computed(() => this.reportNode()?.input);
  private readonly reportArgument = computed(() => this.reportNode()?.resolvedArtefact?.argument?.value);
  private readonly reportOutput = computed(() => this.reportNode()?.output);
  protected readonly description = computed(() => {
    const ctx = this.currentContext();
    return ctx?.aggregatedInfo?.originalArtefact?.description ?? ctx?.reportInfo?.resolvedArtefact?.description;
  });
  protected readonly hasDescription = computed(() => !!this.description());
  protected readonly routingItems = computed(() => this.getRoutingItems(this.reportNode()));
  protected readonly assertionErrors = computed(() => this.reportNode()?.contributingErrors ?? []);
  protected readonly hasAssertionErrors = computed(() => !!this.assertionErrors().length);

  private getArtefactInputs(artefact?: KeywordArtefact): ArtefactInlineItem[] | undefined {
    const keywordInputs = this._dynamicValueUtils.parseJson<DynamicValueString>(artefact?.argument?.value);
    if (!keywordInputs) {
      return undefined;
    }
    const inputs: ArtefactInlineItemSource = Object.entries(keywordInputs).map(([label, value]) => [label, value]);

    return this._artefactInlineUtils.convert(inputs);
  }

  private readonly reportInputItems = computed(() => {
    const artefactInputs = this._dynamicValueUtils.parseJson<DynamicValueString>(this.reportArgument());
    const resolvedInputs = this._dynamicValueUtils.parseJson(this.reportInput());
    if (!resolvedInputs) {
      return undefined;
    }
    const inputValues: ArtefactInlineItemSource = Object.entries(resolvedInputs).map(([label, value]) => {
      const valueExplicitExpression = artefactInputs?.[label]?.expression;
      return {
        label,
        value,
        valueExplicitExpression,
      };
    });

    return this._artefactInlineUtils.convert(inputValues);
  });

  private readonly reportOutputItems = computed(() => {
    const outputParams = this._dynamicValueUtils.parseJson(this.reportOutput());
    if (!outputParams) {
      return undefined;
    }
    const outputValues: ArtefactInlineItemSource = Object.entries(outputParams).map(([key, value]) => [key, value]);
    return this._artefactInlineUtils.convert(outputValues);
  });

  private getRoutingItems(reportNode?: KeywordReportNode): ArtefactInlineItem[] | undefined {
    if (!reportNode) {
      return undefined;
    }

    const items: ArtefactInlineItem[] = [];
    if (reportNode.agentUrl) {
      items.push({
        label: { value: 'Agent', isResolved: true },
        value: { value: reportNode.agentUrl, isResolved: true },
      });
    }
    if (reportNode.tokenId) {
      items.push({
        label: { value: 'Token ID', isResolved: true },
        value: { value: reportNode.tokenId, isResolved: true },
      });
    }
    return items.length ? items : undefined;
  }
}
