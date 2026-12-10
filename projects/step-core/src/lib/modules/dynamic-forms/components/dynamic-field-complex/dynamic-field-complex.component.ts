import { ChangeDetectionStrategy, Component, input, OnDestroy, TemplateRef, ViewEncapsulation } from '@angular/core';
import { DynamicFieldBaseComponent } from '../dynamic-field-base/dynamic-field-base.component';
import { DynamicComplexValue } from '../../../../client/step-client-module';
import { ComplexFieldContext, ComplexFieldContextService } from '../../services/complex-field-context.service';
import { AceMode } from '../../../rich-editor';
import { SchemaField, JsonFieldType } from '../../../json-forms';
import { DynamicValueSuggestionsService } from '../../services/dynamic-value-suggestions.service';

@Component({
  selector: 'step-dynamic-field-complex',
  templateUrl: './dynamic-field-complex.component.html',
  styleUrl: './dynamic-field-complex.component.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
  providers: [DynamicValueSuggestionsService],
})
export class DynamicFieldComplexComponent
  extends DynamicFieldBaseComponent<DynamicComplexValue>
  implements ComplexFieldContextService, OnDestroy
{
  protected fieldContext?: ComplexFieldContextService = this as ComplexFieldContextService;

  readonly fieldObjectTemplate = input<TemplateRef<ComplexFieldContext> | undefined>();

  readonly fieldArrayTemplate = input<TemplateRef<ComplexFieldContext> | undefined>();

  readonly fieldSchema = input<SchemaField | undefined>();

  ngOnDestroy(): void {
    this.fieldContext = undefined;
  }

  protected readonly DynamicFieldType = JsonFieldType;
  protected readonly AceMode = AceMode;
}
