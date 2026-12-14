import { Injectable } from '@angular/core';
import type uPlot from 'uplot';
import { TooltipContextData } from './tooltip-context-data';
import { TSChartSeries } from '../types/ts-chart-series';
import { TimeSeriesChartComponent } from '../components/time-series-chart/time-series-chart.component';

@Injectable()
export class CustomTooltipPlugin {
  /**
   * Execution link can also be displayed in the tooltip. Settings and metadata have to be configured for these links.
   */
  createPlugin(ref: TimeSeriesChartComponent): uPlot.Plugin {
    let over: HTMLDivElement;
    let cursorIsOnChartArea = false; // will be changed by onmouseleave and onmouseenter events
    let tooltipActive = false;

    const hideTooltip = (): void => {
      if (tooltipActive) {
        tooltipActive = false;
        ref.tooltipEvents.emit({ type: 'HIDE' });
      }
    };

    const chartIsLocked = (chart: uPlot): boolean => !!(chart.cursor as uPlot.Cursor & { _lock?: boolean })._lock;

    return {
      hooks: {
        init: (u: uPlot) => {
          over = u.over;

          // since the charts are synchronized, the events are called in each chart, so we don't know if we're
          // hovering on one or on the other, so the following events keep track of the active chart.
          over.onclick = () => {
            ref.lockState.set(chartIsLocked(u));
          };

          over.onmouseenter = () => {
            cursorIsOnChartArea = true;
            tooltipActive = true;
          };

          over.onmouseleave = () => {
            cursorIsOnChartArea = false;
            if (!chartIsLocked(u)) {
              hideTooltip();
            }
          };
        },
        destroy: () => {
          hideTooltip();
          ref.lockState.set(false);
        },
        // this event is called on mouse move, and it manipulates the display
        setCursor: (u: uPlot) => {
          // this is called for all linked charts
          if (!u.over.isConnected || chartIsLocked(u)) {
            return;
          }
          if (!cursorIsOnChartArea) {
            // cursor moving on another chart
            hideTooltip();
            return;
          }
          const { left, top, idxs } = u.cursor;
          // idxs is a custom calculation function for which points to highlight.
          const idx = idxs![0];
          if (!top || top < 0 || idx === null || left === undefined) {
            // some weird uPlot behaviour. it happens to be -10 many times
            return;
          }
          const idY = u.posToVal(top!, 'y');
          const contextData: TooltipContextData = {
            series: u.series.slice(1) as TSChartSeries[], // skip x series
            idx: idx,
            idY: idY,
            xValues: u.data[0] as number[],
            chartRef: u,
            parentRef: ref,
          };

          // Emit event to parent, which will handle positioning using cdkOverlay
          ref.tooltipEvents.emit({
            type: 'POSITION_CHANGED',
            payload: {
              x: left,
              y: top,
              data: contextData,
              over: over,
            },
          });
        },
      },
    };
  }
}
