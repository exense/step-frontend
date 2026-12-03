import { Component, ElementRef, forwardRef, inject, input, OnInit, signal } from '@angular/core';
import { FormBuilder, FormControl } from '@angular/forms';
import { filter, merge, Observable, of } from 'rxjs';
import { BaseFilterComponent } from '../base-filter/base-filter.component';

@Component({
  selector: 'step-input-filter',
  templateUrl: './input-filter.component.html',
  styleUrls: ['./input-filter.component.scss'],
  providers: [
    {
      provide: BaseFilterComponent,
      useExisting: forwardRef(() => InputFilterComponent),
    },
  ],
  standalone: false,
})
export class InputFilterComponent extends BaseFilterComponent<string> implements OnInit {
  readonly externalSearchValue = input<string>();

  private readonly _elRef = inject<ElementRef<HTMLElement>>(ElementRef);

  protected useRegexSwitcher = signal(false);

  override ngOnInit(): void {
    const value = this.externalSearchValue();
    if (value) {
      this.filterControl.setValue(value);
    }
    super.ngOnInit();
    // The attribute check has been used instead of injection, because
    // attempt to inject FilterConnect inside InputFilter will cause DI cycle, as
    // InputFilter has been already injected in FilterConnect directive
    this.useRegexSwitcher.set(this._elRef.nativeElement.hasAttribute('stepfilterconnect'));
  }

  /*
  This is the part of SED-3233
  ngOnChanges(changes: SimpleChanges): void {
    const cExternalSearchValue = changes['externalSearchValue'];
    if (
      cExternalSearchValue?.previousValue !== cExternalSearchValue?.currentValue &&
      cExternalSearchValue?.firstChange
    ) {
      const value = cExternalSearchValue?.currentValue;
      if (value) {
        this.filterControl.setValue(value);
      }
    }
  }
*/

  protected override createControlChangeStream(control: FormControl<string>): Observable<string> {
    const initialValue$ = of(control.value).pipe(filter((value) => !!value));
    return merge(initialValue$, control.valueChanges);
  }

  protected override handleChange(value: string): void {
    if (this.filterControl.invalid) {
      return;
    }
    super.handleChange(value);
  }

  protected createControl(fb: FormBuilder): FormControl<string> {
    return fb.nonNullable.control('');
  }
}
