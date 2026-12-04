import { OverlayContainer } from '@angular/cdk/overlay';
import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TSChartSettings } from '../../types/ts-chart-settings';

import { TimeSeriesChartComponent } from './time-series-chart.component';
import { TooltipContentDirective } from './tooltip-content.directive';

jest.mock('../../../_common/types/uPlot', () => ({}));
jest.mock('uplot', () => {
  return class TestPlot {
    readonly over = document.createElement('div');
    readonly cursor = { left: 10, top: 20, idxs: [0], _lock: false };
    readonly series = [];
    private readonly hooks: Record<'init' | 'setCursor' | 'destroy', (plot: TestPlot) => void>;

    constructor(
      options: { plugins: { hooks: TestPlot['hooks'] }[] },
      readonly data: number[][],
      container: HTMLElement,
    ) {
      this.hooks = options.plugins[0].hooks;
      container.appendChild(this.over);
      this.hooks.init(this);
    }

    setCursor(): void {
      this.hooks.setCursor(this);
    }

    posToVal(position: number): number {
      return position;
    }

    destroy(): void {
      this.over.remove();
      this.hooks.destroy(this);
    }
  };
});

@Component({
  imports: [TimeSeriesChartComponent, TooltipContentDirective],
  template: `
    <button (click)="settings = selectedRangeSettings">Select range</button>
    <step-timeseries-chart [settings]="settings">
      <ng-template tooltipContent>Response time</ng-template>
    </step-timeseries-chart>
  `,
})
class ChartHostComponent {
  protected settings: TSChartSettings = {
    title: 'Performance Overview',
    axes: [],
    series: [],
    xAxesSettings: { values: [0, 10] },
    tooltipOptions: { enabled: true, useExecutionLinks: true },
  };
  protected readonly selectedRangeSettings: TSChartSettings = { ...this.settings, xAxesSettings: { values: [2, 5] } };
}

describe('Time-series chart tooltips', () => {
  let fixture: ComponentFixture<ChartHostComponent>;
  let chart: TimeSeriesChartComponent;
  let overlays: HTMLElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(ChartHostComponent);
    fixture.detectChanges();
    chart = fixture.debugElement.query(By.directive(TimeSeriesChartComponent)).componentInstance;
    overlays = TestBed.inject(OverlayContainer).getContainerElement();
  });

  function hoverPlot(plot: TimeSeriesChartComponent['uplot']): void {
    plot.over.dispatchEvent(new MouseEvent('mouseenter'));
    plot.setCursor({ left: 10, top: 20 });
  }

  it('releases the old tooltip and pin when a new range replaces the plot', () => {
    hoverPlot(chart.uplot);
    chart.lockState.set(true);
    expect(overlays.querySelector('step-tooltip-container')).not.toBeNull();

    fixture.debugElement.query(By.css('button')).nativeElement.click();
    fixture.detectChanges();

    expect(overlays.querySelector('step-tooltip-container')).toBeNull();
    expect(chart.lockState()).toBe(false);
    hoverPlot(chart.uplot);
    expect(overlays.querySelector('step-tooltip-container')).not.toBeNull();
  });

  it('ignores a final cursor event from a plot removed during range selection', () => {
    const plot = chart.uplot;
    hoverPlot(plot);
    expect(overlays.querySelector('step-tooltip-container')).not.toBeNull();

    fixture.destroy();
    expect(overlays.querySelector('step-tooltip-container')).toBeNull();
    plot.setCursor({ left: 10, top: 20 });
    expect(overlays.querySelector('step-tooltip-container')).toBeNull();
  });
});
