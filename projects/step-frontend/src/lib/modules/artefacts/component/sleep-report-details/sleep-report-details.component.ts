import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import {
  ArtefactInlineItemUtilsService,
  BaseReportDetailsComponent,
  ItemType,
  ReportNodeWithArtefact,
  TimeUnitDictKey,
} from '@exense/step-core';
import { SleepArtefact } from '../../types/sleep.artefact';

@Component({
  selector: 'step-sleep-report-details',
  templateUrl: './sleep-report-details.component.html',
  styleUrl: './sleep-report-details.component.scss',
  host: {
    class: 'execution-report-node-details',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class SleepReportDetailsComponent extends BaseReportDetailsComponent<ReportNodeWithArtefact<SleepArtefact>> {
  private _artefactInlineService = inject(ArtefactInlineItemUtilsService);

  protected readonly items = computed(() => {
    const artefact = this.node()?.resolvedArtefact;
    if (!artefact) {
      return undefined;
    }

    const { duration, unit, releaseTokens } = artefact;

    return this._artefactInlineService.convert([
      {
        label: 'sleep',
        value: duration,
        timeValueUnit: unit.value as TimeUnitDictKey,
        itemType: ItemType.CONFIGURATION,
      },
      { label: 'release token', value: releaseTokens, itemType: ItemType.CONFIGURATION },
    ]);
  });
}
