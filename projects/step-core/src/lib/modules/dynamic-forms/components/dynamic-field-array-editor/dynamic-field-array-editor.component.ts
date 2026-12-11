import { Component, effect, inject, input, OnDestroy, output, signal, TemplateRef, untracked } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { debounceTime, Subject, takeUntil } from 'rxjs';
import { DynamicValue } from '../../../../client/step-client-module';
import { DynamicFieldArrayValue } from '../../shared/dynamic-field-group-value';
import { ComplexFieldContext } from '../../services/complex-field-context.service';
import { v4 } from 'uuid';
import { JsonFieldMetaData, SchemaField, JsonFieldType, JsonFieldUtilsService } from '../../../json-forms';
import { DynamicValuesUtilsService } from '../../../basics/step-basics.module';

@Component({
  selector: 'step-dynamic-field-array-editor',
  templateUrl: './dynamic-field-array-editor.component.html',
  styleUrl: './dynamic-field-array-editor.component.scss',
  standalone: false,
})
export class DynamicFieldArrayEditorComponent implements OnDestroy {
  private _fb = inject(FormBuilder);
  private _fbNonNullable = this._fb.nonNullable;
  private _utils = inject(JsonFieldUtilsService);
  private _dynamicValueUtils = inject(DynamicValuesUtilsService);

  private terminator$?: Subject<void>;

  private schemaJson?: string;
  private lastFormValue?: DynamicFieldArrayValue;

  protected readonly DynamicFieldType = JsonFieldType;

  /** @Input() **/
  readonly addFieldBtnLabel = input('', {
    transform: (value: string | undefined) => value ?? '',
  });

  /** @Input() **/
  readonly complexObjectTemplate = input<TemplateRef<ComplexFieldContext>>();

  /** @Input() **/
  readonly complexArrayTemplate = input<TemplateRef<ComplexFieldContext>>();

  /** @Input() **/
  readonly isChildNode = input(false);

  /** @Input() **/
  readonly isDisabled = input(false);

  /** @Input() **/
  readonly schema = input<SchemaField | undefined>(undefined);

  /** @Input() **/
  readonly value = input<DynamicFieldArrayValue | undefined>(undefined);

  /** @Output() **/
  readonly valueChange = output<DynamicFieldArrayValue | undefined>();

  protected readonly fields = signal<JsonFieldMetaData<DynamicValue>[]>([]);
  protected form = this._fb.group({
    items: this._fbNonNullable.array<DynamicValue>([]),
  });
  private formItems = this.form.controls.items;

  private effDisable = effect(() => this.enableDisableForm(this.isDisabled()));

  private effHandleChanges = effect(() => {
    const schema = this.schema();
    const inputValue = this.value();
    const value = Array.isArray(inputValue) ? inputValue : [];

    untracked(() => {
      const schemaChanged = (JSON.stringify(schema) ?? '') !== this.schemaJson;
      if (schemaChanged) {
        this.buildForm(schema, value);
      } else if (!this._utils.areArraysEqual(value, this.lastFormValue, this._utils.areDynamicValuesEqual)) {
        this.assignValueToForm(schema, value);
      }
    });
  });

  ngOnDestroy(): void {
    this.destroyForm();
  }

  protected addField(): void {
    this.addFieldInternal(this.schema());
  }

  protected removeField(field: JsonFieldMetaData<DynamicValue>): void {
    const hasField = this.fields().includes(field);
    if (!hasField) {
      return;
    }
    this.fields.update((fields) => fields.filter((item) => item !== field));
    const formIndex = this.formItems.controls.indexOf(field.control);
    this.formItems.removeAt(formIndex);
  }

  private buildForm(schema: SchemaField | undefined, value: DynamicFieldArrayValue): void {
    this.schemaJson = JSON.stringify(schema) ?? '';
    this.destroyForm();
    value.forEach((item) => this.addFieldInternal(schema, item));
    this.enableDisableForm(this.isDisabled());
    this.lastFormValue = value;
    this.setupFormBehavior();
  }

  private assignValueToForm(schema: SchemaField | undefined, value: DynamicFieldArrayValue): void {
    this.terminate();
    for (let index = this.formItems.length - 1; index >= value.length; index--) {
      this.formItems.removeAt(index);
    }

    const retainedFields = this.fields()
      .slice(0, value.length)
      .map((field, index) => ({ ...field, ...this._utils.determineDynamicFieldMetaParameters(schema, value[index]) }));
    this.fields.set(retainedFields);
    value.slice(retainedFields.length).forEach((item) => this.addFieldInternal(schema, item));

    this.formItems.setValue(value);
    this.enableDisableForm(this.isDisabled());
    this.lastFormValue = value;
    this.setupFormBehavior();
  }

  private setupFormBehavior(): void {
    this.terminator$ = new Subject<void>();
    this.form.controls.items.valueChanges
      .pipe(debounceTime(300), takeUntil(this.terminator$))
      .subscribe((formValue: DynamicFieldArrayValue) => {
        this.lastFormValue = formValue;
        this.valueChange.emit(formValue);
      });
  }

  private addFieldInternal(fieldDescription?: SchemaField, value?: DynamicValue): void {
    const fieldValue: DynamicValue = value ?? this._dynamicValueUtils.createEmptyDynamicValue();
    if (fieldValue.value === undefined && value === undefined) {
      fieldValue.value = this._utils.getDefaultValueForDynamicModel(fieldDescription);
    }

    const control = this._fbNonNullable.control<DynamicValue>(fieldValue);

    const meta: JsonFieldMetaData<DynamicValue> = {
      trackId: `track_${v4()}`,
      key: `temp_${v4()}`,
      control,
      ...this._utils.determineDynamicFieldMetaParameters(fieldDescription, fieldValue),
    };

    this.formItems.push(meta.control);
    this.fields.update((fields) => fields.concat(meta));
  }

  private enableDisableForm(isDisabled?: boolean): void {
    if (isDisabled && this.form.enabled) {
      this.form.disable();
    } else if (!isDisabled && this.form.disabled) {
      this.form.enable();
    }
  }

  private destroyForm(): void {
    this.terminate();
    this.fields.set([]);
    this.formItems.clear();
  }

  private terminate(): void {
    this.terminator$?.next();
    this.terminator$?.complete();
    this.terminator$ = undefined;
  }
}
