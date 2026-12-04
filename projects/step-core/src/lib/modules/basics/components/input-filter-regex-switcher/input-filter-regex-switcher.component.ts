import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  Renderer2,
  signal,
  viewChild,
} from '@angular/core';
import { MatMenu, MatMenuTrigger, MenuCloseReason } from '@angular/material/menu';
import { FilterRegexSwitcherService } from '../../injectables/filter-regex-switcher.service';

@Component({
  selector: 'step-input-filter-regex-switcher',
  templateUrl: './input-filter-regex-switcher.component.html',
  styleUrl: './input-filter-regex-switcher.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.menu-open]': 'menuOpen()' },
  standalone: false,
})
export class InputFilterRegexSwitcherComponent implements OnDestroy {
  protected readonly _regexSwitcher = inject(FilterRegexSwitcherService, { optional: true });
  private readonly _document = inject(DOCUMENT);
  private readonly _renderer = inject(Renderer2);
  private readonly trigger = viewChild.required(MatMenuTrigger);
  private readonly triggerButton = viewChild.required<ElementRef<HTMLButtonElement>>('triggerButton');
  private readonly menu = viewChild.required(MatMenu);

  readonly fieldInput = input.required<HTMLInputElement>();
  readonly focusInput = output<void>();
  protected readonly menuOpen = signal(false);
  private restoreAfterSelection = false;
  private stopListening: (() => void)[] = [];

  protected selectMode(regex: boolean): void {
    this.restoreAfterSelection = true;
    if (regex) {
      this._regexSwitcher?.switchToRegex();
    } else {
      this._regexSwitcher?.switchToText();
    }
  }

  protected onMenuOpened(): void {
    this.menuOpen.set(true);
    const closeOutside = (event: Event): void => {
      const target = event.target as Node | null;
      const panel = this._document.getElementById(this.menu().panelId);
      if (
        target !== this.fieldInput() &&
        !this.triggerButton().nativeElement.contains(target) &&
        !panel?.contains(target)
      ) {
        this.trigger().closeMenu();
      }
    };
    this.stopListening = [
      this._renderer.listen('document', 'pointerdown', closeOutside),
      this._renderer.listen('document', 'focusin', closeOutside),
    ];
  }

  protected onMenuClosed(reason: MenuCloseReason): void {
    this.removeListeners();
    if (this.restoreAfterSelection || reason === 'keydown') {
      this.focusInput.emit();
    } else if (reason === 'tab') {
      // Continue the browser's tab order from the trigger, which sits next to the input.
      this.triggerButton().nativeElement.focus({ preventScroll: true });
    }
    this.restoreAfterSelection = false;
    this.menuOpen.set(false);
  }

  ngOnDestroy(): void {
    this.removeListeners();
  }

  private removeListeners(): void {
    this.stopListening.forEach((stop) => stop());
    this.stopListening = [];
  }
}
