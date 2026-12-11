import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { TextCompletionPreview } from '../../types/text-completion';

@Component({
  selector: 'step-text-completion-preview',
  templateUrl: './text-completion-preview.component.html',
  styleUrl: './text-completion-preview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { 'aria-hidden': 'true' },
})
export class TextCompletionPreviewComponent {
  readonly inputElement = input.required<HTMLInputElement>();
  readonly preview = input.required<TextCompletionPreview>();
  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly content = viewChild.required('content', { read: ElementRef<HTMLElement> });

  private readonly layoutEffect = afterRenderEffect((onCleanup) => {
    const input = this.inputElement();
    const content = this.content().nativeElement;
    this.preview();
    const host = this._element.nativeElement;
    const syncLayout = (): void => {
      const style = input.ownerDocument.defaultView!.getComputedStyle(input);
      const borderLeft = parseFloat(style.borderLeftWidth);
      const borderTop = parseFloat(style.borderTopWidth);
      // Match the native input's text box without changing its layout or caret.
      Object.assign(host.style, {
        left: `${input.offsetLeft + borderLeft}px`,
        top: `${input.offsetTop + borderTop}px`,
        width: `${input.offsetWidth - borderLeft - parseFloat(style.borderRightWidth)}px`,
        height: `${input.offsetHeight - borderTop - parseFloat(style.borderBottomWidth)}px`,
        padding: style.padding,
        font: style.font,
        letterSpacing: style.letterSpacing,
        textAlign: style.textAlign,
        direction: style.direction,
        color: style.color,
      });
      content.scrollLeft = input.scrollLeft;
    };
    syncLayout();
    const observer = new ResizeObserver(syncLayout);
    observer.observe(input);
    input.addEventListener('scroll', syncLayout);
    onCleanup(() => {
      observer.disconnect();
      input.removeEventListener('scroll', syncLayout);
    });
  });
}
