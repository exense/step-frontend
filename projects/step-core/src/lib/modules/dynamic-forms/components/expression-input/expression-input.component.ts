import { Component, computed, inject, input, output, ViewEncapsulation } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { AceMode, RichEditorDialogService } from '../../../rich-editor';
import { DYNAMIC_EXPRESSION_HELP } from '../../shared/dynamic-forms-help.token';
import { CONSTANT_VALUE_TOGGLE_TOOLTIP } from '../../../basics/step-basics.module';
import { DynamicValueSuggestionsService } from '../../services/dynamic-value-suggestions.service';

type OnChange = (expression?: string) => void;
type OnTouch = () => void;

@Component({
  selector: 'step-expression-input',
  templateUrl: './expression-input.component.html',
  styleUrls: ['./expression-input.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: false,
  providers: [DynamicValueSuggestionsService],
})
export class ExpressionInputComponent implements ControlValueAccessor {
  readonly label = input<string>();
  readonly tooltip = input<string>();
  readonly placeholder = input<string>();
  readonly isParentInvalid = input<boolean>();
  readonly isParentTouched = input<boolean>();
  readonly isParentDisabled = input<boolean>();
  readonly showRequiredMarker = input<boolean>();

  readonly toggleConstantValue = output<void>();
  // eslint-disable-next-line @angular-eslint/no-output-native -- preserves the existing field blur API.
  readonly blur = output<void>();

  private readonly _richEditorDialogs = inject(RichEditorDialogService);
  private readonly _suggestions = inject(DynamicValueSuggestionsService);
  private readonly _parentControl = inject(NgControl, { skipSelf: true, optional: true });
  protected readonly _ngControl = inject(NgControl);
  private onChange?: OnChange;
  private onTouch?: OnTouch;

  protected readonly _expressionHelp = inject(DYNAMIC_EXPRESSION_HELP);
  protected readonly _constantToggleTooltip = inject(CONSTANT_VALUE_TOGGLE_TOOLTIP);
  protected readonly completionSource = computed(() =>
    this._suggestions.source(this._ngControl.name || this._parentControl?.name, true),
  );
  protected expression: string = '';
  protected isDisabled: boolean = false;

  constructor() {
    const _control = inject(NgControl);
    _control.valueAccessor = this;
  }

  writeValue(expression?: string): void {
    this.expression = expression ?? '';
  }

  registerOnChange(onChange: OnChange): void {
    this.onChange = onChange;
  }

  registerOnTouched(onTouch: OnTouch): void {
    this.onTouch = onTouch;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled = isDisabled;
  }

  protected onExpressionChange(expression: string): void {
    this.expression = expression;
    this.onChange?.(expression);
  }

  protected onBlur(): void {
    this.onTouch?.();
    this.blur.emit();
  }

  protected editDynamicExpression(): void {
    this._richEditorDialogs
      .editText(this.expression, {
        predefinedMode: AceMode.GROOVY,
        title: 'Free text editor',
        completionSource: this.completionSource(),
      })
      .subscribe((expression) => {
        this.expression = expression;
        this.onChange?.(expression);
      });
  }
}
