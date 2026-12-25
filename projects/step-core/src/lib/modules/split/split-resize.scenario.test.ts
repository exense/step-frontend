import { ChangeDetectionStrategy, Component } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { resizeObserverMock } from '@exense/step-core/testing';
import { SplitComponent } from './components/split/split.component';
import { SplitAreaComponent } from './components/split-area/split-area.component';
import { SplitGutterComponent } from './components/split-gutter/split-gutter.component';

@Component({
  selector: 'step-split-separator-test',
  imports: [SplitComponent, SplitAreaComponent, SplitGutterComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <step-split>
      <step-split-area aria-label="Left panel" [size]="240">Left</step-split-area>
      <step-split-gutter [attr.aria-label]="'Resize left panel'" />
      <step-split-area aria-label="Right panel" [size]="320">Right</step-split-area>
    </step-split>
  `,
})
class SplitSeparatorTestComponent {}

describe('Shared split separator', () => {
  it('AC-2 exposes a non-focusable separator and leaves widths unchanged on resize keys', fakeAsync(() => {
    const fixture = TestBed.createComponent(SplitSeparatorTestComponent);
    fixture.detectChanges();
    const split: HTMLElement = fixture.nativeElement;
    const left = split.querySelector<HTMLElement>('[aria-label="Left panel"]')!;
    const right = split.querySelector<HTMLElement>('[aria-label="Right panel"]')!;
    resizeObserverMock.resize(left, { width: 240, height: 100 });
    resizeObserverMock.resize(right, { width: 320, height: 100 });
    fixture.detectChanges();
    const gutter = split.querySelector<HTMLElement>('[aria-label="Resize left panel"]')!;
    for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End']) {
      gutter.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
      expect([left.style.flexBasis, right.style.flexBasis]).toEqual(['240px', '320px']);
    }
    expect(gutter.getAttribute('role')).toBe('separator');
    expect(gutter.tabIndex).toBeLessThan(0);
    expect(gutter.hasAttribute('tabindex')).toBe(false);
    tick(300);
    fixture.destroy();
  }));
});
