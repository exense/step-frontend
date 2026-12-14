import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  ViewEncapsulation,
} from '@angular/core';
import { TextCompletionService } from '../../injectables/text-completion.service';

@Component({
  selector: 'step-text-completions',
  templateUrl: './text-completions.component.html',
  styleUrl: './text-completions.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class TextCompletionsComponent {
  readonly completion = input.required<TextCompletionService>();
  private readonly _element = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly activeOptionEffect = effect(() => {
    const completion = this.completion();
    const activeId = completion.activeId();
    if (activeId) {
      this._element.nativeElement.querySelector<HTMLElement>(`#${activeId}`)?.scrollIntoView({ block: 'nearest' });
    }
  });
}
