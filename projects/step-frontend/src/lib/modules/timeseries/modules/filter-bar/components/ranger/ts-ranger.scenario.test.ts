import { fakeAsync, flushMicrotasks, TestBed, tick } from '@angular/core/testing';
import { resizeObserverMock } from '@exense/step-core/testing';
import { TSRangerComponent } from './ts-ranger.component';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';

jest.mock('../../../_common/types/uPlot', () => ({}));

describe('navigator selection', () => {
  it('can select the same range again after reset, including a release before the next animation frame', fakeAsync(() => {
    const canvas = new Proxy(
      { measureText: () => ({ width: 12 }) },
      {
        get: (target, key) => Reflect.get(target, key) ?? jest.fn(),
      },
    );
    jest
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(canvas as unknown as CanvasRenderingContext2D);
    const path = { lineTo: jest.fn(), moveTo: jest.fn(), rect: jest.fn(), closePath: jest.fn() };
    const originalPath = globalThis.Path2D;
    globalThis.Path2D = jest.fn(() => path) as unknown as typeof Path2D;
    try {
      TestBed.configureTestingModule({
        imports: [TSRangerComponent],
        providers: [provideHttpClient(), provideHttpClientTesting()],
      });
      const fixture = TestBed.createComponent(TSRangerComponent);
      const host = fixture.nativeElement as HTMLElement;
      resizeObserverMock.resize(host.parentElement!, { width: 600, height: 104 });
      fixture.componentRef.setInput('settings', { xValues: [0, 60000, 120000], series: [{ data: [1, 2, 1] }] });
      fixture.componentRef.setInput('syncKey', 'range-test');
      fixture.detectChanges();
      flushMicrotasks();
      const grip = host.querySelector('.u-grip-r')!;
      const ranges = jest.fn();
      fixture.componentInstance.rangeChange.subscribe(ranges);
      const moveGrip = (waitForFrame: boolean): void => {
        grip.dispatchEvent(new MouseEvent('mousedown', { clientX: 500, bubbles: true }));
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: 400, bubbles: true }));
        if (waitForFrame) tick(20);
        document.dispatchEvent(new MouseEvent('mouseup', { clientX: 400, bubbles: true }));
        tick(20);
      };
      moveGrip(true);
      expect(ranges).toHaveBeenCalledTimes(1);
      const firstRange = ranges.mock.calls[0][0];
      expect(firstRange.to).toBeLessThan(120000);
      fixture.componentInstance.resetSelect();
      tick(60);
      moveGrip(false);
      expect(ranges).toHaveBeenCalledTimes(2);
      expect(ranges).toHaveBeenLastCalledWith(firstRange);
      fixture.destroy();
    } finally {
      globalThis.Path2D = originalPath;
      jest.restoreAllMocks();
    }
  }));
});
