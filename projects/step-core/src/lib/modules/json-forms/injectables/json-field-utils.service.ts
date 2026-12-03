import { inject, Injectable } from '@angular/core';
import { JsonFieldType } from '../types/json-field-type.enum';
import { SchemaArrayField, SchemaField, SchemaObjectField, SchemaSimpleField } from '../types/json-field-schema';
import { DynamicValuesUtilsService } from '../../basics/step-basics.module';
import { DynamicValue } from '../../../client/augmented/models/dynamic-value-complex-types';

interface FieldMetaParameters {
  fieldSchema?: SchemaField;
  fieldType?: JsonFieldType;
  tooltip?: string;
  enumItems: string[];
}

@Injectable({
  providedIn: 'root',
})
export class JsonFieldUtilsService {
  private _dynamicValueUtils = inject(DynamicValuesUtilsService);

  determineFieldMetaParameters(fieldDescription: SchemaField = {}): FieldMetaParameters {
    let fieldSchema: SchemaField | undefined;
    let fieldType: JsonFieldType | undefined;
    let enumItems: string[] = [];
    const tooltip = fieldDescription.description;

    if ((fieldDescription as SchemaSimpleField).enum) {
      fieldType = JsonFieldType.ENUM;
      enumItems = (fieldDescription as SchemaSimpleField).enum!;
    } else {
      switch (fieldDescription.type) {
        case 'string':
          fieldType = JsonFieldType.STRING;
          break;
        case 'number':
        case 'integer':
          fieldType = JsonFieldType.NUMBER;
          break;
        case 'boolean':
          fieldType = JsonFieldType.BOOLEAN;
          break;
        case 'array':
          fieldType = JsonFieldType.ARRAY;
          fieldSchema = fieldDescription.items;
          break;
        case 'object':
          fieldType = JsonFieldType.OBJECT;
          fieldSchema = fieldDescription.properties;
          break;
        default:
          break;
      }
    }

    return { fieldSchema, fieldType, enumItems, tooltip };
  }

  determineDynamicFieldMetaParameters(
    fieldDescription: SchemaField = {},
    value?: DynamicValue,
  ): FieldMetaParameters & { fieldType: JsonFieldType } {
    const declared = this.determineFieldMetaParameters(fieldDescription);
    const fieldType = declared.fieldType ?? this.inferFieldType(value?.value);
    let fieldSchema: SchemaField | undefined;

    if (fieldType === JsonFieldType.OBJECT) {
      const { properties, required } = fieldDescription as Partial<SchemaObjectField>;
      if (required?.length || (properties && Object.keys(properties).length)) {
        fieldSchema = { type: 'object', properties: properties ?? {}, required };
      }
    } else if (fieldType === JsonFieldType.ARRAY) {
      fieldSchema = declared.fieldSchema ?? (fieldDescription as SchemaArrayField).items;
    }

    return { ...declared, fieldType, fieldSchema };
  }

  private inferFieldType(value: DynamicValue['value']): JsonFieldType {
    if (Array.isArray(value)) {
      return JsonFieldType.ARRAY;
    }
    if (value !== null && typeof value === 'object') {
      return JsonFieldType.OBJECT;
    }
    if (typeof value === 'number') {
      return JsonFieldType.NUMBER;
    }
    if (typeof value === 'boolean') {
      return JsonFieldType.BOOLEAN;
    }
    return JsonFieldType.STRING;
  }

  readonly areDynamicValuesEqual = (left?: DynamicValue | null, right?: DynamicValue | null): boolean => {
    if (
      left?.dynamic !== right?.dynamic ||
      left?.expression !== right?.expression ||
      left?.expressionType !== right?.expressionType
    ) {
      return false;
    }

    const leftValue = left?.value;
    const rightValue = right?.value;
    if (leftValue === rightValue) {
      return true;
    }
    if (Array.isArray(leftValue) || Array.isArray(rightValue)) {
      return (
        Array.isArray(leftValue) &&
        Array.isArray(rightValue) &&
        this.areArraysEqual(leftValue, rightValue, this.areDynamicValuesEqual)
      );
    }
    return (
      !!leftValue &&
      !!rightValue &&
      typeof leftValue === 'object' &&
      typeof rightValue === 'object' &&
      this.areObjectsEqual(leftValue, rightValue, this.areDynamicValuesEqual)
    );
  };

  areObjectsEqual<T>(
    objectA?: Record<string, T> | null,
    objectB?: Record<string, T> | null,
    areValuesEqual: (valueA?: T | null, valueB?: T | null) => boolean = (valueA, valueB) => valueA === valueB,
  ): boolean {
    if (objectA === objectB) {
      return true;
    }
    if (!objectA || !objectB) {
      return false;
    }
    const keysA = Object.keys(objectA || {});
    const keysB = Object.keys(objectB || {});
    if (keysA.length !== keysB.length) {
      return false;
    }
    const keysEqual = keysA.every((key) => keysB.includes(key));
    if (!keysEqual) {
      return false;
    }
    for (let key of keysA) {
      const fieldA = objectA?.[key];
      const fieldB = objectB?.[key];
      if (!areValuesEqual(fieldA, fieldB)) {
        return false;
      }
    }
    return true;
  }

  areArraysEqual<T>(
    arrayA?: T[] | null,
    arrayB?: T[] | null,
    areValuesEqual: (valueA?: T | null, valueB?: T | null) => boolean = (valueA, valueB) => valueA === valueB,
  ): boolean {
    if (arrayA === arrayB) {
      return true;
    }
    if (!arrayA || !arrayB) {
      return false;
    }
    if (arrayA.length !== arrayB.length) {
      return false;
    }
    for (let i = 0; i < arrayA.length; i++) {
      const itemA = arrayA[i];
      const itemB = arrayB[i];
      if (!areValuesEqual(itemA, itemB)) {
        return false;
      }
    }
    return true;
  }

  getDefaultValueForDynamicModel(field?: SchemaField): DynamicValue['value'] {
    if (!field || !field.default) {
      return undefined;
    }

    if (field.type === 'array') {
      const items = field.default as (string | number | boolean)[];
      return items.map((item) => this._dynamicValueUtils.convertSimpleValueToDynamicValue(item));
    }

    if (field.type === 'object') {
      const objContainer = field.default as Record<string, string | number | boolean>;
      return Object.entries(objContainer).reduce(
        (res, [key, value]) => {
          res[key] = this._dynamicValueUtils.convertSimpleValueToDynamicValue(value);
          return res;
        },
        {} as Record<string, DynamicValue>,
      );
    }

    return field.default;
  }
}
