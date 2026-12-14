import {
  Component,
  ElementRef,
  forwardRef,
  inject,
  input,
  OnDestroy,
  OnInit,
  untracked,
  ViewEncapsulation,
} from '@angular/core';
import { FormBuilder, FormControl } from '@angular/forms';
import {
  map,
  Observable,
  of,
  switchMap,
  combineLatest,
  distinctUntilChanged,
  Subject,
  takeUntil,
  BehaviorSubject,
  merge,
} from 'rxjs';
import {
  arrayToRegex,
  BaseFilterComponent,
  PopoverOverlayService,
  regexToArray,
} from '../../../basics/step-basics.module';
import { AutomationPackageFilterPopoverComponent } from '../automation-package-filter-popover/automation-package-filter-popover.component';
import { EntityAutomationPackageService } from '../../injectables/entity-automation-package.service';
import { AuthService } from '../../../auth';
import { AutomationPackagePermission } from '../../types/automation-package-permission.enum';
import { toSignal } from '@angular/core/rxjs-interop';

type PopoverOverlay = PopoverOverlayService<AutomationPackageFilterPopoverComponent>;

const DEFAULT_TOOLTIP = 'Filter by package name';

@Component({
  selector: 'step-automation-package-filter',
  templateUrl: './automation-package-filter.component.html',
  styleUrls: ['./automation-package-filter.component.scss'],
  providers: [
    {
      provide: BaseFilterComponent,
      useExisting: forwardRef(() => AutomationPackageFilterComponent),
    },
    PopoverOverlayService,
  ],
  host: {
    '[class.disabled]': '!isEnabled() && !selectedIds.length',
  },
  encapsulation: ViewEncapsulation.None,
  standalone: false,
})
export class AutomationPackageFilterComponent
  extends BaseFilterComponent<string, string[]>
  implements OnInit, OnDestroy
{
  private popoverStreamsTerminator$?: Subject<void>;
  private refreshTooltip$ = new BehaviorSubject<unknown>(undefined);

  private _elRef = inject(ElementRef);
  private _popoverOverlay = inject<PopoverOverlay>(PopoverOverlayService);
  private _entityAutomationPackageService = inject(EntityAutomationPackageService);
  private _auth = inject(AuthService);

  /**
   * The automation package whose dependencies can be selected too, for tables showing their entities
   */
  readonly dependenciesOf = input<string | undefined>(undefined);

  protected selectedIds: string[] = [];
  protected tooltipText$: Observable<string> = of(DEFAULT_TOOLTIP);

  protected readonly isEnabled = toSignal(this._auth.hasRight$(AutomationPackagePermission.READ));

  protected get selectedIdsBadge(): number | null {
    return this.selectedIds.length || null;
  }

  override ngOnInit(): void {
    super.ngOnInit();
    this.setupTooltip();
  }

  override ngOnDestroy(): void {
    super.ngOnDestroy();
    this.terminatePopoverStreams();
    this.refreshTooltip$.complete();
  }

  // eslint-disable-next-line step-lint/component-public-fields
  override assignValue(value?: string): void {
    super.assignValue(value);
    this.selectedIds = this.filterControl.value;
    this.refreshTooltip$.next(undefined);
    this._cd.detectChanges();
  }

  protected showPopover(): void {
    if (!this.isEnabled()) {
      if (this.selectedIds.length) {
        this.filterControl.setValue([]);
        this.selectedIds = [];
      }
      return;
    }

    this.terminatePopoverStreams();

    const component = this._popoverOverlay.open(AutomationPackageFilterPopoverComponent, this._elRef).getComponent();

    if (!component) {
      return;
    }

    this.popoverStreamsTerminator$ = new Subject<void>();

    component.dependenciesOf.set(this.dependenciesOf());
    component.select(this.filterControl.value as string[]);
    component.selected$.pipe(takeUntil(this.popoverStreamsTerminator$)).subscribe((selectedIds) => {
      if (this.compareArrays<string>(this.selectedIds, selectedIds) === false) {
        this.filterControl.setValue(selectedIds);
        this.selectedIds = selectedIds;
        this._cd.detectChanges();
      }
    });
    component.cleared.subscribe(() => this._popoverOverlay.close());

    this._popoverOverlay
      .getCloseStream$()
      ?.pipe(takeUntil(this.popoverStreamsTerminator$))
      .subscribe(() => {
        this.terminatePopoverStreams();
      });
  }

  private compareArrays<T>(arrayA: T[], arrayB: T[]): boolean {
    if (arrayA.length !== arrayB.length) return false;

    const setB = new Set(arrayB);
    for (const v of arrayA) {
      if (!setB.has(v)) return false;
    }
    return true;
  }

  protected createControl(fb: FormBuilder): FormControl<string[]> {
    return fb.nonNullable.control<string[]>([]);
  }

  protected override createControlChangeStream(control: FormControl<string[]>): Observable<string> {
    return control.valueChanges.pipe(map((value) => arrayToRegex(value)));
  }

  protected override transformFilterValueToControlValue(value?: string): string[] {
    return !value ? [] : regexToArray(value);
  }

  private setupTooltip(): void {
    const currentSelection$ = merge(
      this.refreshTooltip$.pipe(map(() => this.filterControl.value)),
      this.filterControl.valueChanges,
    );

    this.tooltipText$ = currentSelection$.pipe(
      switchMap((ids) => {
        const isEnabled = untracked(() => this.isEnabled());
        if (!ids.length || !isEnabled) {
          return of([]);
        }
        const packageNames$ = ids.map((id) => {
          return this._entityAutomationPackageService.getEntityPackageById(id).pipe(
            map((automationPackage) => automationPackage?.attributes?.['name']),
            distinctUntilChanged(),
          );
        });
        return combineLatest(packageNames$);
      }),
      map((packageNames) => packageNames.filter((name) => !!name).join(', ')),
      map((tooltip) => (tooltip ? 'Currently filtering: ' + tooltip : DEFAULT_TOOLTIP)),
    );
  }

  private terminatePopoverStreams(): void {
    this.popoverStreamsTerminator$?.next();
    this.popoverStreamsTerminator$?.complete();
    this.popoverStreamsTerminator$ = undefined;
  }
}
