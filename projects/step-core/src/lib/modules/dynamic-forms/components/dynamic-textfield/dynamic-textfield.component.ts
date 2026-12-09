import { Component, computed, inject, input, viewChild, ViewEncapsulation } from '@angular/core';
import { NgControl } from '@angular/forms';
import { DynamicValueInteger, DynamicValueString } from '../../../../client/step-client-module';
import { DynamicValueBaseComponent } from '../dynamic-value-base/dynamic-value-base.component';
import { DYNAMIC_EXPRESSION_TOGGLE_TOOLTIP } from '../../../basics/step-basics.module';
import { NUMBER_CHARS_POSITIVE_ONLY, NUMBER_CHARS_WITH_NEGATIVE } from '../../shared/constants';
import { PLAIN_VALUE_HELP } from '../../shared/dynamic-forms-help.token';
import { AceMode, RichEditorDialogService, TextCompletionDirective } from '../../../rich-editor';
import { DynamicValueSuggestionsService } from '../../services/dynamic-value-suggestions.service';

@Component({
  selector: 'step-dynamic-textfield',
  templateUrl: './dynamic-textfield.component.html',
  encapsulation: ViewEncapsulation.None,
  standalone: false,
  providers: [DynamicValueSuggestionsService],
})
export class DynamicTextfieldComponent extends DynamicValueBaseComponent<DynamicValueString | DynamicValueInteger> {
  private readonly _richEditorDialogs = inject(RichEditorDialogService);
  private readonly _suggestions = inject(DynamicValueSuggestionsService);

  readonly isNumber = input(false);
  readonly isNegativeNumberAllowed = input(false);
  readonly isPassword = input(false);
  readonly predefinedRichEditorMode = input<AceMode>();
  readonly allowedRichEditorModes = input<AceMode[]>();

  protected readonly _plainValueHelp = inject(PLAIN_VALUE_HELP);
  protected readonly _toggleTooltip = inject(DYNAMIC_EXPRESSION_TOGGLE_TOOLTIP);
  protected readonly plainCompletion = viewChild(TextCompletionDirective);
  protected readonly completionSource = computed(() => this._suggestions.source(this._ngControl.name, false));
  protected readonly allowedChars = computed(() => {
    const negativeAllowed = this.isNegativeNumberAllowed();
    return negativeAllowed ? NUMBER_CHARS_WITH_NEGATIVE : NUMBER_CHARS_POSITIVE_ONLY;
  });

  constructor() {
    super(inject(NgControl));
  }

  protected override defaultConstantValue(): string | number {
    return '';
  }

  protected override convertValueToExpression(value?: string | number): string {
    if (value) {
      return value.toString();
    }
    return '';
  }

  protected override convertExpressionToValue(expression: string): string | number {
    return this.parseValue(expression);
  }

  protected editConstantValue(): void {
    const hasCompletion = !this.isNumber() && !this.isPassword();
    this._richEditorDialogs
      .editText(this.value.toString(), {
        predefinedMode: this.predefinedRichEditorMode(),
        allowedModes: this.allowedRichEditorModes(),
        completionSource: hasCompletion ? this.completionSource() : undefined,
      })
      .subscribe((value) => {
        this.value = this.parseValue(value);
        this.emitChanges();
      });
  }

  private parseValue(value: string): string | number {
    if (this.isNumber()) {
      let numValue = parseFloat(value);
      numValue = isNaN(numValue) ? 0 : numValue;
      return numValue;
    } else {
      return value;
    }
  }
}
