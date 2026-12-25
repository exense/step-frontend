import { Component, computed, ElementRef, inject, signal, untracked } from '@angular/core';
import { SplitComponent } from '../split/split.component';
import { SplitAreaComponent } from '../split-area/split-area.component';

@Component({
  selector: 'step-split-gutter',
  templateUrl: './split-gutter.component.html',
  styleUrls: ['./split-gutter.component.scss'],
  host: {
    role: 'separator',
    'aria-orientation': 'vertical',
    '[class.active]': 'active()',
    '(mousedown)': 'handleMouseDown($event)',
    '(window:mousemove)': 'handleMouseMove($event)',
    '(window:mouseup)': 'handleMouseUp()',
  },
})
export class SplitGutterComponent {
  private _splitComponent = inject(SplitComponent);
  private readonly _elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private eventX?: number;
  private leftAreaWidth?: number;
  private rightAreaWidth?: number;

  protected readonly active = signal(false);

  private readonly allGutters = computed(() => this._splitComponent.gutters());
  private readonly allAreas = computed(() => this._splitComponent.areas());

  private readonly gutterIndex = computed(() => {
    const gutters = this.allGutters() ?? [];
    return gutters.indexOf(this);
  });

  private readonly leftArea = computed(() => {
    const areas = this.allAreas();
    const gutterIndex = this.gutterIndex();
    let result: SplitAreaComponent | undefined = undefined;
    if (!areas.length || gutterIndex < 0) {
      return result;
    }
    for (let i = gutterIndex; i >= 0; i--) {
      if (!areas[i].isFixed) {
        result = areas[i];
        break;
      }
    }
    return result;
  });

  private readonly rightArea = computed(() => {
    const areas = this.allAreas();
    const gutterIndex = this.gutterIndex();
    let result: SplitAreaComponent | undefined = undefined;
    if (!areas.length || gutterIndex < 0) {
      return result;
    }
    for (let i = gutterIndex + 1; i < areas.length; i++) {
      if (!areas[i].isFixed) {
        result = areas[i];
        break;
      }
    }
    return result;
  });

  updateSizes(): void {
    const leftArea = untracked(() => this.leftArea());
    const rightArea = untracked(() => this.rightArea());

    if (!leftArea || !rightArea) {
      return;
    }
    this.leftAreaWidth = leftArea.width;
    this.rightAreaWidth = rightArea.width;

    this.setAreaWidths(leftArea, rightArea, this.leftAreaWidth, this.rightAreaWidth);
  }

  protected handleMouseDown(event: MouseEvent): void {
    event.preventDefault();

    this.active.set(true);
    this.eventX = event.clientX;

    const gutters = untracked(() => this.allGutters());

    if (!gutters.length) {
      return;
    }

    gutters.forEach((gutter) => gutter.updateSizes());
  }

  protected handleMouseMove(event: MouseEvent): void {
    const leftArea = untracked(() => this.leftArea());
    const rightArea = untracked(() => this.rightArea());
    if (
      this.eventX === undefined ||
      !leftArea ||
      !rightArea ||
      this.leftAreaWidth === undefined ||
      this.rightAreaWidth === undefined
    ) {
      return;
    }

    const totalWidth = this.leftAreaWidth + this.rightAreaWidth;
    const minLeftWidth = Math.max(0, leftArea.minWidth() ?? 0, totalWidth - (rightArea.maxWidth() ?? Infinity));
    const maxLeftWidth = Math.min(
      totalWidth,
      leftArea.maxWidth() ?? Infinity,
      totalWidth - (rightArea.minWidth() ?? 0),
    );
    if (minLeftWidth > maxLeftWidth) {
      return;
    }

    const leftAreaWidth = Math.min(
      maxLeftWidth,
      Math.max(minLeftWidth, this.leftAreaWidth + event.clientX - this.eventX),
    );
    this.setAreaWidths(leftArea, rightArea, leftAreaWidth, totalWidth - leftAreaWidth);
  }

  protected handleMouseUp(): void {
    this.active.set(false);
    delete this.eventX;
    delete this.leftAreaWidth;
    delete this.rightAreaWidth;
  }

  private setAreaWidths(
    leftArea: SplitAreaComponent,
    rightArea: SplitAreaComponent,
    leftWidth: number,
    rightWidth: number,
  ): void {
    const leftIsPercent = leftArea.sizeType() === 'percent';
    const rightIsPercent = rightArea.sizeType() === 'percent';
    const convertPercentWidths =
      (leftIsPercent || rightIsPercent) &&
      this.allAreas().some((area) => area.minWidth() !== undefined || area.maxWidth() !== undefined);
    const splitWidth = convertPercentWidths ? this.getSplitContentWidth() : undefined;
    if (splitWidth === 0) {
      return;
    }

    leftArea.setSize(leftIsPercent && splitWidth !== undefined ? (leftWidth / splitWidth) * 100 : leftWidth);
    rightArea.setSize(rightIsPercent && splitWidth !== undefined ? (rightWidth / splitWidth) * 100 : rightWidth);
  }

  private getSplitContentWidth(): number {
    const split = this._elementRef.nativeElement.parentElement;
    if (!split) {
      return 0;
    }

    const { paddingLeft, paddingRight, borderLeftWidth, borderRightWidth } = getComputedStyle(split);
    const horizontalInsets = [paddingLeft, paddingRight, borderLeftWidth, borderRightWidth].reduce(
      (total, value) => total + (Number.parseFloat(value) || 0),
      0,
    );
    return Math.max(0, split.getBoundingClientRect().width - horizontalInsets);
  }
}
