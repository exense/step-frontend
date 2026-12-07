import {
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  TemplateRef,
} from '@angular/core';
import { FormBuilder, NonNullableFormBuilder } from '@angular/forms';
import { debounceTime, Subject, takeUntil } from 'rxjs';
import { v4 } from 'uuid';
import { DynamicValue } from '../../../../client/step-client-module';
import { DynamicFieldObjectValue } from '../../shared/dynamic-field-group-value';
import { DYNAMIC_FIELD_VALIDATOR } from '../../shared/dynamic-field-validator';
import { ComplexFieldContext } from '../../services/complex-field-context.service';
import {
  JsonFieldMetaData,
  SchemaField,
  JsonFieldsSchema,
  JsonFieldType,
  JsonFieldUtilsService,
  SchemaObjectField,
} from '../../../json-forms';
import { DynamicValuesUtilsService } from '../../../basics/step-basics.module';

type ObjectField = Omit<JsonFieldMetaData<DynamicValue>, 'key'> & { key?: string; labelError?: string };

const NAME_REQUIRED = 'Name is required to save this change.';

@Component({
  selector: 'step-dynamic-field-object-editor',
  templateUrl: './dynamic-field-object-editor.component.html',
  styleUrls: ['./dynamic-field-object-editor.component.scss'],
  standalone: false,
})
export class DynamicFieldObjectEditorComponent implements OnChanges, OnDestroy, OnInit {
  private _fb = inject(FormBuilder);
  private _utils = inject(JsonFieldUtilsService);
  private _dynamicValueUtils = inject(DynamicValuesUtilsService);
  private terminator$?: Subject<void>;

  private readonly formBuilder: NonNullableFormBuilder = this._fb.nonNullable;
  private schemaJson = '';

  private lastFormValue?: DynamicFieldObjectValue;

  /* eslint-disable @angular-eslint/prefer-signals -- Preserve the writable inputs of the exported object editor. */
  @Input() primaryFieldsLabel?: string;
  @Input() optionalFieldsLabel?: string;
  @Input() primaryFieldsDescription?: string;
  @Input() optionalFieldsDescription?: string;
  @Input() addFieldBtnLabel?: string;
  /* eslint-disable step-lint/template-name-inputs -- Nested editors pass both recursive templates through these public inputs. */
  @Input() complexObjectTemplate?: TemplateRef<ComplexFieldContext>;
  @Input() complexArrayTemplate?: TemplateRef<ComplexFieldContext>;

  /* eslint-enable step-lint/template-name-inputs */

  @Input() isDisabled?: boolean;
  @Input() schema?: SchemaObjectField;
  @Input() allowNotSchemaFields: boolean = false;
  @Input() value?: DynamicFieldObjectValue;
  @Output() valueChange = new EventEmitter<DynamicFieldObjectValue | undefined>();

  @Input() isChildNode = false;
  /* eslint-enable @angular-eslint/prefer-signals */

  protected primaryFields: ObjectField[] = [];
  protected optionalFields: ObjectField[] = [];
  protected form = this.formBuilder.record<DynamicValue>({});
  protected possibleFieldsToAdd: string[] = [];

  ngOnInit(): void {
    if (!this.terminator$) {
      this.setupFormBehavior();
    }
  }

  ngOnDestroy(): void {
    this.destroyForm();
  }

  ngOnChanges(changes: SimpleChanges): void {
    const schema = this.schema;
    const schemaJson = schema ? JSON.stringify(schema) : '';
    const value = this.getObjectValue();
    if (schemaJson !== this.schemaJson) {
      this.schemaJson = schemaJson;
      this.buildForm(schema, value);
    } else if (
      changes['value'] &&
      !this._utils.areObjectsEqual(value, this.lastFormValue, this._utils.areDynamicValuesEqual)
    ) {
      this.assignValueToForm(value);
    }

    const cIsDisabled = changes['isDisabled'];
    if (cIsDisabled?.currentValue !== cIsDisabled?.previousValue || cIsDisabled?.firstChange) {
      this.enableDisableForm(cIsDisabled?.currentValue);
    }
  }

  private getObjectValue(): DynamicFieldObjectValue | undefined {
    const value = this.value;
    return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
  }

  protected updateLabel(field: ObjectField, label?: string): void {
    field.label = label;
    if (label === field.key && field.key !== undefined) {
      field.labelError = undefined;
      return;
    }

    if (!label?.trim()) {
      field.labelError = NAME_REQUIRED;
      return;
    }
    if ([...this.primaryFields, ...this.optionalFields].some((other) => other !== field && other.key === label)) {
      field.labelError = 'Name already exists. Choose a unique name to save this change.';
      return;
    }

    field.labelError = undefined;
    field.key = label;
    this.updateFieldValue(field, field.control.value);
    this.updatePossibleFieldsToAdd();
  }

  protected addOptionalField(fieldName?: string): void {
    const isAdditional = fieldName === undefined;
    if (fieldName !== undefined && !this.possibleFieldsToAdd.includes(fieldName)) {
      return;
    }
    this.addFieldInternal(this.schema, fieldName, undefined, { isAdditional });
    this.updatePossibleFieldsToAdd();
  }

  protected removeField(field: ObjectField): void {
    const fields = field.isRequired ? this.primaryFields : this.optionalFields;
    const index = fields.indexOf(field);
    if (index < 0) {
      return;
    }
    fields.splice(index, 1);
    this.form.removeControl(field.trackId);
    this.updatePossibleFieldsToAdd();
  }

  private destroyForm(): void {
    this.terminate();
    this.primaryFields = [];
    this.optionalFields = [];
    const controlNames = Object.keys(this.form.controls);
    controlNames.forEach((controlName) => this.form.removeControl(controlName));
  }

  private buildForm(schema?: JsonFieldsSchema, value?: DynamicFieldObjectValue): void {
    this.destroyForm();

    const allSchemaFields = Object.keys(schema?.properties || {});
    const valueFields = Object.keys(value || {});
    const requiredFields = new Set(schema?.required);
    const nonRequiredFields = allSchemaFields.filter((field) => !requiredFields.has(field));
    const additionalFields = valueFields.filter(
      (field) => !requiredFields.has(field) && !allSchemaFields.includes(field),
    );

    // add required fields
    requiredFields.forEach((field) => this.addFieldInternal(schema, field, value, { isRequired: true }));

    // for non required and additional fields add only those, which exist in value
    nonRequiredFields
      .filter((field) => valueFields.includes(field))
      .forEach((field) => this.addFieldInternal(schema, field, value));

    additionalFields.forEach((field) => this.addFieldInternal(schema, field, value, { isAdditional: true }));

    this.updatePossibleFieldsToAdd();
    this.enableDisableForm(this.isDisabled);
    this.lastFormValue = value;
    this.setupFormBehavior();
  }

  private terminate(): void {
    if (!this.terminator$) {
      return;
    }
    this.terminator$.next();
    this.terminator$.complete();
    this.terminator$ = undefined;
  }

  private setupFormBehavior(): void {
    this.terminator$ = new Subject<void>();

    this.form.valueChanges.pipe(debounceTime(300), takeUntil(this.terminator$)).subscribe((formValue) => {
      const entries = [...this.primaryFields, ...this.optionalFields].flatMap(({ key, trackId }) => {
        const value = formValue[trackId];
        return key !== undefined && value !== undefined ? [[key, value] as const] : [];
      });
      const result = Object.fromEntries(entries);
      this.lastFormValue = result;
      this.valueChange.emit(result);
    });
  }

  private assignValueToForm(value: DynamicFieldObjectValue = {}): void {
    this.terminate();

    // assign required inputs
    this.primaryFields.forEach((field) => {
      const key = field.key;
      const incomingValue = key !== undefined && Object.hasOwn(value, key) ? value[key] : undefined;
      this.updateFieldValue(field, incomingValue ?? this._dynamicValueUtils.createEmptyDynamicValue());
    });

    // add/remove optional inputs
    const fieldsToRemove: ObjectField[] = [];
    this.optionalFields.forEach((field) => {
      const key = field.key;
      if (key === undefined) {
        return;
      }
      if (Object.hasOwn(value, key)) {
        this.updateFieldValue(field, value[key]);
      } else {
        fieldsToRemove.push(field);
      }
    });

    fieldsToRemove.forEach((field) => this.removeField(field));

    // add possible new optional inputs
    [...this.possibleFieldsToAdd]
      .filter((fieldKey) => Object.hasOwn(value, fieldKey))
      .forEach((fieldKey) => this.addFieldInternal(this.schema, fieldKey, value));

    // add new additional inputs
    const formFieldKeys = [...this.primaryFields, ...this.optionalFields].map((field) => field.key);
    const newAdditionalInputs = Object.keys(value).filter((fieldKey) => !formFieldKeys.includes(fieldKey));

    newAdditionalInputs.forEach((fieldKey) =>
      this.addFieldInternal(this.schema, fieldKey, value, { isAdditional: true }),
    );

    this.updatePossibleFieldsToAdd();
    this.enableDisableForm(this.isDisabled);
    this.lastFormValue = value;
    this.setupFormBehavior();
  }

  private updateFieldValue(field: ObjectField, value: DynamicValue): void {
    const description = this.getSchemaField(this.schema, field.key);
    Object.assign(field, this.resolveFieldMeta(description, value, !!field.isAdditional));
    field.control.setValue(value);
  }

  private getSchemaField(schema: JsonFieldsSchema | undefined, key?: string): SchemaField | undefined {
    const properties = schema?.properties;
    return key !== undefined && properties && Object.hasOwn(properties, key) ? properties[key] : undefined;
  }

  private resolveFieldMeta(
    description: SchemaField | undefined,
    value: DynamicValue,
    isAdditional: boolean,
  ): ReturnType<JsonFieldUtilsService['determineDynamicFieldMetaParameters']> {
    const meta = this._utils.determineDynamicFieldMetaParameters(description, value);
    const missingTemplate =
      (meta.fieldType === JsonFieldType.OBJECT && !this.complexObjectTemplate) ||
      (meta.fieldType === JsonFieldType.ARRAY && !this.complexArrayTemplate);
    return isAdditional && missingTemplate
      ? { ...meta, fieldType: JsonFieldType.STRING, fieldSchema: undefined }
      : meta;
  }

  private addFieldInternal(
    schema: JsonFieldsSchema | undefined,
    field: string | undefined,
    value: DynamicFieldObjectValue = {},
    config?: { isRequired?: boolean; isAdditional?: boolean },
  ): void {
    const isRequired = !!config?.isRequired;
    const isAdditional = !!config?.isAdditional;

    const description = this.getSchemaField(schema, field);
    const incomingValue = field !== undefined && Object.hasOwn(value, field) ? value[field] : undefined;
    const fieldValue = incomingValue ?? this._dynamicValueUtils.createEmptyDynamicValue();
    if (incomingValue === undefined) {
      fieldValue.value = this._utils.getDefaultValueForDynamicModel(description);
    }

    const validator = isRequired ? DYNAMIC_FIELD_VALIDATOR : undefined;
    const control = this.formBuilder.control<DynamicValue>(fieldValue, validator);

    const meta: ObjectField = {
      trackId: `track_${v4()}`,
      key: field,
      label: field ?? '',
      labelError: field === undefined ? NAME_REQUIRED : undefined,
      control,
      ...this.resolveFieldMeta(description, fieldValue, isAdditional),
      isRequired,
      isAdditional,
    };
    this.form.addControl(meta.trackId, control);
    if (isRequired) {
      this.primaryFields.push(meta);
    } else {
      this.optionalFields.push(meta);
    }
  }

  private updatePossibleFieldsToAdd(): void {
    const usedKeys = new Set([...this.primaryFields, ...this.optionalFields].map((field) => field.key));
    this.possibleFieldsToAdd = Object.keys(this.schema?.properties ?? {}).filter((key) => !usedKeys.has(key));
  }

  private enableDisableForm(isDisabled?: boolean): void {
    if (isDisabled && this.form.enabled) {
      this.form.disable();
    } else if (!isDisabled && this.form.disabled) {
      this.form.enable();
    }
  }

  protected readonly JsonFieldType = JsonFieldType;
}
