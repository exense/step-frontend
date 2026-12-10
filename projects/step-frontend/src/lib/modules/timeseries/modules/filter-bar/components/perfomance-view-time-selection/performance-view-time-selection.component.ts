import {
  Component,
  DestroyRef,
  inject,
  input,
  OnInit,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { Observable, switchMap, tap } from 'rxjs';
import { TimeRange, TimeSeriesAPIResponse, TimeSeriesService } from '@exense/step-core';
import {
  COMMON_IMPORTS,
  TimeSeriesConfig,
  TimeSeriesContext,
  TimeSeriesUtils,
  TsFilteringSettings,
} from '../../../_common';
import { DashletRequest } from '../../../_common/types/dashlet-request';
import { TSRangerSettings } from '../ranger/ts-ranger-settings';
import { TSRangerComponent } from '../ranger/ts-ranger.component';
import { FindBucketsRequestBuilder } from '../../types/find-buckets-request-builder';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'step-execution-time-selection',
  templateUrl: './performance-view-time-selection.component.html',
  styleUrls: ['./performance-view-time-selection.component.scss'],
  encapsulation: ViewEncapsulation.None,
  imports: [COMMON_IMPORTS, TSRangerComponent],
  standalone: true,
})
export class PerformanceViewTimeSelectionComponent implements OnInit {
  readonly context = input.required<TimeSeriesContext>();
  readonly showSpinnerWhileLoading = input<boolean>(false);

  readonly rangerLoaded = output<void>();

  protected readonly rangerSettings = signal<TSRangerSettings | undefined>(undefined);
  private readonly rangerComponent = viewChild<TSRangerComponent>('rangerComponent');

  private _timeSeriesService = inject(TimeSeriesService);
  private _destroyRef = inject(DestroyRef);

  protected readonly request = new DashletRequest();

  ngOnInit(): void {
    const context = this.context();
    if (!context) {
      throw new Error('Context input is required');
    }
    this.createRanger(this.context()).subscribe(() => this.rangerLoaded.emit());
    context
      .onTimeSelectionChange()
      .pipe(takeUntilDestroyed(this._destroyRef))
      .subscribe((selection) => {
        if (context.isFullRangeSelected()) {
          this.rangerComponent()?.resetSelect();
        } else {
          this.rangerComponent()?.selectRange(selection);
        }
      });
    this.context()
      .onFullRangeChange()
      .pipe(
        takeUntilDestroyed(this._destroyRef),
        switchMap(() => this.createRanger(context)),
      )
      .subscribe();
  }

  // eslint-disable-next-line step-lint/component-public-fields -- The dashboard resizes its navigator through this method.
  resizeRanger(): void {
    this.rangerComponent()?.resizeChart();
  }

  // eslint-disable-next-line step-lint/component-public-fields -- The dashboard includes the navigator in manual refreshes.
  refreshRanger(): Observable<TimeSeriesAPIResponse> {
    return this.createRanger(this.context());
  }

  private createRanger(context: TimeSeriesContext): Observable<TimeSeriesAPIResponse> {
    return this.request.run(
      {
        widget: 'Navigator',
        metric: TimeSeriesConfig.METRIC_TYPE_RESPONSE_TIME,
        range: context.getFullTimeRange(),
        resolution: TimeSeriesConfig.MAX_BUCKETS_IN_CHART + ' buckets',
        operation: 'POST time-series/buckets',
      },
      () => this.fetchRanger(context),
    );
  }

  private fetchRanger(context: TimeSeriesContext): Observable<TimeSeriesAPIResponse> {
    const customFiltering = JSON.parse(JSON.stringify(this.context().getFilteringSettings())) as TsFilteringSettings;

    customFiltering.filterItems = []; // ignore visible filters.
    const request = new FindBucketsRequestBuilder()
      .withRange(context.getFullTimeRange())
      .addAttribute(TimeSeriesConfig.METRIC_TYPE_KEY, TimeSeriesConfig.METRIC_TYPE_RESPONSE_TIME)
      .withFilteringSettings(customFiltering)
      .withNumberOfBuckets(TimeSeriesConfig.MAX_BUCKETS_IN_CHART)
      .withFilterAttributesMask(TimeSeriesConfig.RANGER_FILTER_FIELDS)
      .withSkipCustomOQL(true)
      .build();
    return this._timeSeriesService.fetchBuckets(request).pipe(
      tap((response) => {
        const timeLabels = TimeSeriesUtils.createTimeLabels(response.start, response.end, response.interval);
        let avgData: (number | null)[] = response.matrix[0]?.map((b) => b?.throughputPerHour || 0) || [];
        const customSelection = context.isFullRangeSelected() ? undefined : context.getSelectedTimeRange();
        this.rangerSettings.set({
          xValues: timeLabels,
          selection: customSelection,
          series: [
            {
              id: 'avg',
              label: 'Response Time',
              labelItems: ['Response Time'],
              data: avgData,
              legendName: 'Ranger',
            },
          ],
        });
      }),
    );
  }

  protected onRangerSelectionChange(event: TimeRange): void {
    // check for full range selection
    this.context().updateSelectedRange(event);
    // the linked charts are automatically updated by the uplot sync feature. if that will be replaced, the charts must subscribe to the state change
  }

  protected onRangerZoomReset(): void {
    this.context().resetZoom();
  }
}
