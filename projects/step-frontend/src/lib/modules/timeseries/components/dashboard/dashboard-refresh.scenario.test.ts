import { HttpErrorResponse, HttpHeaders, HttpRequest, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import {
  AugmentedExecutionsService,
  PlansService,
  SchedulerService,
  AppConfigContainerService,
  ErrorMessageHandlerService,
  DashboardItem,
  MetricType,
  TimeSeriesAPIResponse,
  TimeSeriesService,
} from '@exense/step-core';
import { of, Subject, throwError } from 'rxjs';
import { TimeSeriesContext, TimeSeriesEntityService } from '../../modules/_common';
import { TsFilteringMode } from '../../modules/_common/types/filter/ts-filtering-mode.enum';
import { TimeSeriesChartComponent } from '../../modules/chart';
import { ChartDashletComponent } from '../chart-dashlet/chart-dashlet.component';
import { HttpErrorInterceptor } from '../../../_common/interceptors/http-error.interceptor';
import { DashboardStateEngine } from './dashboard-state-engine';

jest.mock('../../modules/_common/types/uPlot', () => ({}));

describe('dashboard chart refresh', () => {
  let charts: ComponentFixture<ChartDashletComponent>[];
  let engine: DashboardStateEngine;
  let context: TimeSeriesContext;
  let requests: Subject<TimeSeriesAPIResponse>[];
  const response: TimeSeriesAPIResponse = {
    start: 0,
    end: 10000,
    interval: 5000,
    collectionResolution: 5000,
    collectionIgnoredAttributes: [],
    matrix: [],
    matrixKeys: [],
    higherResolutionUsed: false,
    truncated: false,
    ttlCovered: true,
  };

  beforeEach(async () => {
    requests = [];
    Object.assign(globalThis, { uPlot: { paths: { bars: jest.fn(), stepped: jest.fn() } } });
    await TestBed.configureTestingModule({
      imports: [ChartDashletComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AppConfigContainerService, useValue: {} },
        { provide: MatDialog, useValue: {} },
        { provide: TimeSeriesEntityService, useValue: {} },
        {
          provide: TimeSeriesService,
          useValue: {
            fetchBucketsWithFallback: () => {
              const request = new Subject<TimeSeriesAPIResponse>();
              requests.push(request);
              return request;
            },
          },
        },
      ],
    })
      .overrideComponent(ChartDashletComponent, {
        remove: { imports: [TimeSeriesChartComponent] },
        add: { schemas: [NO_ERRORS_SCHEMA] },
      })
      .compileComponents();
    const items = ['Overview', 'Throughput'].map(
      (name): DashboardItem => ({
        id: name,
        name,
        type: 'CHART',
        metricKey: 'response-time',
        attributes: [],
        filters: [],
        inheritSpecificFiltersOnly: false,
        specificFiltersToInherit: [],
        grouping: [],
        inheritGlobalFilters: true,
        inheritGlobalGrouping: true,
        readonlyGrouping: true,
        readonlyAggregate: true,
        size: 1,
        chartSettings: {
          primaryAxes: { aggregation: { type: 'AVG' }, displayType: 'LINE', unit: 'ms', colorizationType: 'STROKE' },
        },
      }),
    );
    const range = { from: 0, to: 10000 };
    context = new TimeSeriesContext({
      id: 'execution',
      dashlets: items,
      timeRangeSettings: { fullRange: range, selectedRange: range },
      metrics: [{ name: 'response-time', displayName: 'Response time' } as MetricType],
      grouping: [],
      resolution: 5000,
      filteringSettings: { mode: TsFilteringMode.STANDARD, filterItems: [] },
    });
    charts = items.map((item) => {
      const fixture = TestBed.createComponent(ChartDashletComponent);
      fixture.componentRef.setInput('item', item);
      fixture.componentRef.setInput('context', context);
      fixture.componentRef.setInput('height', 200);
      fixture.detectChanges();
      return fixture;
    });
    engine = new DashboardStateEngine({
      context,
      getDashlets: () => charts.map((fixture) => fixture.componentInstance),
      getRanger: () => undefined!,
      getFilterBar: () => undefined!,
      lastChangeType: 'manual',
      refreshInProgress: false,
    });
    engine.subscribeForContextChange();
  });

  afterEach(() => {
    engine?.destroy();
    Reflect.deleteProperty(globalThis, 'uPlot');
    jest.restoreAllMocks();
  });

  function finish(request: Subject<TimeSeriesAPIResponse>): void {
    request.next(response);
    request.complete();
  }

  function showsChart(fixture: ComponentFixture<ChartDashletComponent>): boolean {
    fixture.detectChanges();
    return !!fixture.nativeElement.querySelector('step-timeseries-chart');
  }

  it('renders healthy widgets, reports the failed request and recovers on the next range', () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    requests.forEach(finish);
    context.updateSelectedRange({ from: 1000, to: 7000 });
    expect(requests).toHaveLength(4);
    requests[2].error(Object.assign(new Error('Service unavailable'), { status: 503, body: 'private response' }));
    finish(requests[3]);
    expect(showsChart(charts[1])).toBe(true);
    charts[0].detectChanges();
    expect(charts[0].nativeElement.textContent).toContain('Unable to load');
    expect(charts[0].nativeElement.querySelector('step-chart-skeleton')).toBeNull();
    const diagnostics = JSON.stringify(log.mock.calls);
    for (const detail of ['Overview', 'response-time', '503', '1000', '7000', '5000', 'buckets']) {
      expect(diagnostics).toContain(detail);
    }
    expect(diagnostics).not.toContain('private response');
    context.resetZoom();
    requests.slice(4).forEach(finish);
    expect(charts.map(showsChart)).toEqual([true, true]);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('keeps a sibling subscribed when an optional widget disappears during refresh', () => {
    requests.forEach(finish);
    context.updateSelectedRange({ from: 1000, to: 7000 });
    charts[0].destroy();
    finish(requests[3]);
    expect(showsChart(charts[1])).toBe(true);
  });

  it('delivers one reset when the second click lands on the loading placeholder', () => {
    const reset = jest.fn();
    charts[0].componentInstance.zoomReset.subscribe(reset);
    const placeholder = charts[0].nativeElement.querySelector('step-chart-skeleton');
    placeholder.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(reset).toHaveBeenCalledTimes(1);
  });
});

describe('shared chart legend lookup', () => {
  it('delivers the lookup error to every waiting chart and allows a fresh lookup', () => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AugmentedExecutionsService, useValue: {} },
        { provide: PlansService, useValue: {} },
        { provide: SchedulerService, useValue: {} },
      ],
    });
    const service = TestBed.runInInjectionContext(() => new TimeSeriesEntityService());
    const failed = new Subject<Record<string, string>>();
    const lookup = jest
      .spyOn(service, 'getEntitiesNamesByIds')
      .mockReturnValueOnce(failed)
      .mockReturnValueOnce(of({ id: 'Bench' }));
    const first = jest.fn();
    const second = jest.fn();
    service.getEntityNames(['id'], 'execution').subscribe({ error: first });
    service.getEntityNames(['id'], 'execution').subscribe({ error: second });
    const error = new Error('Service unavailable');
    failed.error(error);
    expect(first).toHaveBeenCalledWith(error);
    expect(second).toHaveBeenCalledWith(error);
    const recovered = jest.fn();
    service.getEntityNames(['id'], 'execution').subscribe(recovered);
    expect(recovered).toHaveBeenCalledWith({ id: 'Bench' });
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});

describe('chart transport diagnostics', () => {
  it('keeps the endpoint, status and request ID while omitting request and response contents', () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const warn = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      TestBed.configureTestingModule({
        providers: [HttpErrorInterceptor, { provide: ErrorMessageHandlerService, useValue: { showError: jest.fn() } }],
      });
      const request = new HttpRequest('POST', 'rest/time-series/buckets/with-fallback?private-query', {
        privatePayload: true,
      });
      const error = new HttpErrorResponse({
        url: request.url,
        status: 500,
        headers: new HttpHeaders({ 'Content-Type': 'application/json', 'X-Request-ID': 'req-123' }),
        error: { errorMessage: { privateResponse: true } },
      });
      TestBed.inject(HttpErrorInterceptor)
        .intercept(request, { handle: () => throwError(() => error) })
        .subscribe({ error: () => undefined });
      const output = JSON.stringify([...log.mock.calls, ...warn.mock.calls]);
      for (const detail of ['time-series/buckets/with-fallback', '500', 'req-123']) expect(output).toContain(detail);
      expect(output).not.toMatch(/privatePayload|privateResponse|private-query/);
    } finally {
      jest.restoreAllMocks();
    }
  });
});
