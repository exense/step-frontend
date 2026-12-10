import { computed, Directive, effect, inject, input, model, output, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, NgControl } from '@angular/forms';
import { DynamicValue } from '../../../../client/augmented/models/dynamic-value-complex-types';
import { AceMode, RichEditorDialogService, TextCompletionDirective } from '../../../rich-editor';
import { JsonFieldType } from '../../../json-forms';
import { CONSTANT_VALUE_TOGGLE_TOOLTIP, DYNAMIC_EXPRESSION_TOGGLE_TOOLTIP } from '../../../basics/step-basics.module';
import { DynamicValueSuggestionsService } from '../../services/dynamic-value-suggestions.service';
import { DYNAMIC_EXPRESSION_HELP, PLAIN_VALUE_HELP } from '../../shared/dynamic-forms-help.token';

type OnChange<T extends DynamicValue> = (dynamicValue?: T) => void;
type OnTouch = () => void;

const SIMPLE_TYPES = new Set(['string', 'number', 'boolean']);

@Directive()
export abstract class DynamicFieldBaseComponent<T extends DynamicValue> implements ControlValueAccessor {
  readonly _ngControl = inject(NgControl, { optional: true });
  private _richEditorDialogs = inject(RichEditorDialogService);
  private readonly _expressionToggleTooltip = inject(DYNAMIC_EXPRESSION_TOGGLE_TOOLTIP);
  private readonly _constantToggleTooltip = inject(CONSTANT_VALUE_TOGGLE_TOOLTIP);
  private readonly _suggestions = inject(DynamicValueSuggestionsService);
  private readonly _parentControl = inject(NgControl, { skipSelf: true, optional: true });
  protected readonly _plainValueHelp = inject(PLAIN_VALUE_HELP);
  protected readonly _expressionHelp = inject(DYNAMIC_EXPRESSION_HELP);
  protected readonly inputCompletion = viewChild(TextCompletionDirective);

  private onChange?: OnChange<T>;
  private onTouch?: OnTouch;

  readonly tabIndex = input<number | undefined>();

  readonly hasLabel = input(true);

  readonly canEditLabel = input(false, {
    transform: (value: boolean | undefined) => value ?? false,
  });

  readonly tooltip = input<string | undefined>();

  readonly label = input<string | undefined>();

  readonly labelChange = output<string | undefined>();

  protected readonly labelModel = model<string | undefined>();

  private effSyncLabel = effect(() => {
    const inputLabel = this.label();
    this.labelModel.set(inputLabel);
  });

  /** @Input() **/
  readonly fieldType = input(JsonFieldType.STRING);

  /** @Input() **/
  readonly canRemove = input(false, {
    transform: (value?: boolean) => value ?? false,
  });

  /** @Output() **/
  readonly remove = output();

  /** @Input() **/
  readonly elementRefMapKey = input<string | undefined>();

  protected readonly forceFocus = signal(false);
  readonly isDisabled = signal(false);
  protected readonly internalValue = signal<T | undefined>(undefined);

  readonly value = computed(() => this.internalValue()?.value);
  protected readonly expression = computed(() => this.internalValue()?.expression);
  protected readonly dynamic = computed(() => this.internalValue()?.dynamic);
  protected readonly completionField = computed(() => this._ngControl?.name || this._parentControl?.name);
  protected readonly plainCompletionSource = computed(() => this._suggestions.source(this.completionField(), false));
  protected readonly expressionCompletionSource = computed(() =>
    this._suggestions.source(this.completionField(), true),
  );
  protected readonly toggleTooltip = computed(() => {
    const dynamic = this.dynamic();
    return dynamic ? this._constantToggleTooltip : this._expressionToggleTooltip;
  });

  constructor() {
    if (this._ngControl) {
      this._ngControl.valueAccessor = this;
    }
  }

  registerOnChange(onChange: OnChange<T>): void {
    this.onChange = onChange;
  }

  registerOnTouched(onTouch: OnTouch): void {
    this.onTouch = onTouch;
  }

  setDisabledState(isDisabled: boolean): void {
    this.isDisabled.set(isDisabled);
  }

  writeValue(value?: T): void {
    this.internalValue.set(value);
  }

  handleBlur(): void {
    this.onTouch?.();
  }

  handleValueChange(value: T['value']): void {
    const internalValue = { ...this.internalValue(), value } as T;
    this.internalValue.set(internalValue);
    this.onChange?.(internalValue);
  }

  handleExpressionChange(expression: string): void {
    const internalValue = { ...this.internalValue(), expression } as T;
    this.internalValue.set(internalValue);
    this.onChange?.(internalValue);
  }

  toggleDynamic(): void {
    const dynamic = !this.dynamic();

    let expression = '';
    let value: T['value'] | undefined = '';

    if (dynamic) {
      expression = this.valueToString(this.value()).valueStr;
    } else {
      value = this.parseValue(this.expression());
    }

    const internalValue = { ...this.internalValue(), value, expression, dynamic } as T;
    this.internalValue.set(internalValue);
    this.onChange?.(internalValue);
  }

  editValueInModal(predefinedMode?: AceMode): void {
    const value = this.value();
    const { valueStr, isComplexType } = this.valueToString(value);

    this._richEditorDialogs
      .editText(valueStr, {
        predefinedMode,
        completionSource:
          this.fieldType() === JsonFieldType.NUMBER || this.fieldType() === JsonFieldType.BOOLEAN
            ? undefined
            : this.plainCompletionSource(),
      })
      .subscribe((result) => {
        if (result && isComplexType) {
          result = JSON.parse(result);
        }
        this.handleValueChange(result);
      });
  }

  editExpressionInModal(): void {
    const text = this.expression() ?? '';
    this._richEditorDialogs
      .editText(text, {
        predefinedMode: AceMode.GROOVY,
        completionSource: this.expressionCompletionSource(),
      })
      .subscribe((expression) => {
        this.handleExpressionChange(expression);
      });
  }

  protected fixLabelFocus($event: MouseEvent): void {
    $event.preventDefault();
    $event.stopPropagation();
    $event.stopImmediatePropagation();
  }

  private valueToString(value?: T['value']): { valueStr: string; isComplexType: boolean } {
    const valueType = typeof value;
    let valueStr = '';
    let isComplexType = false;

    if (!value) {
      valueStr = '';
    } else if (SIMPLE_TYPES.has(valueType)) {
      valueStr = value.toString();
    } else {
      isComplexType = true;
      valueStr = JSON.stringify(value, undefined, 2);
    }
    return { valueStr, isComplexType };
  }

  private parseValue(valueStr?: string): T['value'] | undefined {
    const fieldType = this.fieldType();
    if (!valueStr) {
      return undefined;
    }
    if (fieldType === JsonFieldType.OBJECT || fieldType === JsonFieldType.ARRAY) {
      try {
        return JSON.parse(valueStr) as T['value'];
      } catch {
        return undefined;
      }
    }
    return valueStr as T['value'];
  }
}
