import {
  defaultIfEmpty,
  finalize,
  forkJoin,
  merge,
  Observable,
  of,
  skip,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import { TimeSeriesUtils } from '../../modules/_common';
import { TimeRange, TimeRangeSelection, TimeSeriesAPIResponse } from '@exense/step-core';
import { DashboardState } from './dashboard-state';
import { DashboardTimeRangeSettings } from './dashboard-time-range-settings';
import { TimeRangeType } from './time-range-type';
import { TimeRangePickerSelection } from '../../modules/_common/types/time-selection/time-range-picker-selection';

export class DashboardStateEngine {
  private terminator$ = new Subject<void>();
  state: DashboardState;

  constructor(state: DashboardState) {
    this.state = state;
  }

  destroy(): void {
    this.terminator$.next();
    this.terminator$.complete();
  }

  subscribeForContextChange(): void {
    const context = this.state.context;
    merge(
      context.onGroupingChange(),
      context.onFilteringChange(),
      context.onChartsResolutionChange(),
      context.onTimeSelectionChange(),
      context.onFullRangeChange(),
    )
      .pipe(takeUntil(this.terminator$))
      .subscribe(() => {
        this.refreshAllCharts(false, true);
      });
  }

  handleTimeRangePickerChange(selection: TimeRangePickerSelection): void {
    let timeRange: TimeRange;
    switch (selection.type) {
      case 'ABSOLUTE':
        timeRange = selection.absoluteSelection!;
        break;
      case 'RELATIVE':
        const now = new Date().getTime();
        timeRange = { from: now - selection.relativeSelection!.timeInMs, to: now };
        break;
      default:
        throw new Error('Unsupported type ' + selection.type);
    }
    const timeRangeSettings: DashboardTimeRangeSettings = {
      timeRangeSelection: selection,
      fullRange: timeRange,
      selectedRange: timeRange,
    };
    this.state.lastChangeType = 'manual';
    this.state.context.updateTimeRangeSettings(timeRangeSettings);
  }

  triggerRefresh(force: boolean = false): void {
    const state = this.state;
    if (state.context.compareModeChange$.getValue().enabled) {
      // refresh is not enabled on compare mode
      return;
    }
    if ((state.refreshInProgress || state.context.getChartsLockedState()) && !force) {
      return;
    }
    // TODO make sure the selected range is smaller or equal to full range
    this.refreshAllCharts(true, force);
  }

  /**
   * @param refreshRanger. Set true if ranger data has to be updated
   * @param force. If set to false (default), the refresh will be skipped if there is a refresh in progress.
   * @private
   */
  public refreshAllCharts(refreshRanger = false, force = false): void {
    const state = this.state;
    state.refreshSubscription?.unsubscribe();
    state.refreshInProgress = true;
    state.refreshSubscription = of(null)
      .pipe(
        tap(() => (state.refreshInProgress = true)),
        switchMap(() => {
          const dashlets$ = state.getDashlets().map((dashlet) => dashlet.refresh());
          // eslint-disable-next-line step-lint/redundant-if
          if (refreshRanger) {
            dashlets$.push(this.refreshRanger());
          }
          return forkJoin(dashlets$.map((request) => request.pipe(defaultIfEmpty(undefined))));
        }),
        takeUntil(this.terminator$),
        finalize(() => (state.refreshInProgress = false)),
      )
      .subscribe();
  }

  refreshRanger(): Observable<TimeSeriesAPIResponse> {
    return this.state.getRanger()?.refreshRanger();
  }
}
