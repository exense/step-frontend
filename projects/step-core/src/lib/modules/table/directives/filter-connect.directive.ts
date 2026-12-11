import {
  AfterViewInit,
  computed,
  DestroyRef,
  Directive,
  effect,
  forwardRef,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  untracked,
} from '@angular/core';
import { BaseFilterComponent, FilterRegexSwitcherService, isRegexValidator } from '../../basics/step-basics.module';
import { InputFilterComponent } from '../../basics/components/input-filter/input-filter.component';
import { SearchValue } from '../shared/search-value';
import { FilterCondition } from '../shared/filter-condition';
import { TextFilterCondition, TextFilterConditionSource } from '../shared/text-filter-condition';
import { TableLocalDataSource } from '../shared/table-local-data-source';
import { TableRemoteDataSource } from '../shared/table-remote-data-source';
import { TablePartDatasourceDirective } from './table-part-datasource.directive';
import { TablePartSearchDirective } from './table-part-search.directive';
import { distinctUntilChanged, map } from 'rxjs';
import { SearchColumnAccessor } from '../shared/search-column-accessor';
import { FilterConditionFactoryService } from '../services/filter-condition-factory.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

type CreateConditionFn<T> = (value: T, additionalParams?: any) => FilterCondition;

@Directive({
  selector: '[stepFilterConnect]',
  providers: [
    {
      provide: FilterRegexSwitcherService,
      useExisting: forwardRef(() => FilterConnectDirective),
    },
  ],
  standalone: false,
})
export class FilterConnectDirective<T = any, CV = T> implements AfterViewInit, OnDestroy, FilterRegexSwitcherService {
  private _destroyRef = inject(DestroyRef);
  private _filterConditionFactory = inject(FilterConditionFactoryService);
  private _searchCol = inject(SearchColumnAccessor, { optional: true });
  private _filter = inject<BaseFilterComponent<T, CV>>(BaseFilterComponent, { optional: true });
  private readonly _tableDatasource = inject(TablePartDatasourceDirective, { optional: true });
  private readonly _tableSearch = inject(TablePartSearchDirective, { optional: true });

  private readonly isInitialized = signal(false);
  private readonly selectedRegex = signal<boolean | undefined>(undefined);
  private disconnectColumnFilter?: () => void;

  private get isConnected(): boolean {
    return !!this._searchCol && !!this._filter;
  }

  /** @Input() **/
  readonly createConditionFn = input<CreateConditionFn<T> | undefined>(undefined);

  /** @Input() **/
  readonly conditionFnAdditionalParams = input<any>(undefined);
  readonly createTextConditionFn = input<(source: TextFilterConditionSource) => TextFilterCondition>();

  readonly useRegex = input<boolean>();
  readonly useRegexChange = output<boolean>();
  private readonly textFilterKind = computed(() =>
    this._searchCol ? this._tableDatasource?.getTextFilterKind(this._searchCol.searchColumnName) : undefined,
  );
  readonly canSwitch = computed(() => {
    const useRegex = this.useRegex();
    const createCondition = this.createConditionFn();
    const kind = this.textFilterKind();
    return this._filter?.constructor === InputFilterComponent && !!kind && useRegex === undefined && !createCondition;
  });

  readonly isRegex = computed(() => {
    const useRegex = this.useRegex();
    const selectedRegex = this.selectedRegex();
    const canSwitch = this.canSwitch();
    return useRegex ?? selectedRegex ?? !canSwitch;
  });

  readonly serverRejected = computed(() => {
    const dataSource = this._tableDatasource?.dataSource();
    const canSwitch = this.canSwitch();
    const isRegex = this.isRegex();
    return (
      canSwitch &&
      isRegex &&
      dataSource instanceof TableRemoteDataSource &&
      dataSource.isRegexFilterRejected(this._searchCol!.searchColumnName)
    );
  });

  private readonly suspendInvalidSearch = effect((onCleanup) => {
    const dataSource = this._tableDatasource?.dataSource();
    const canSwitch = this.canSwitch();
    const isRegex = this.isRegex();
    const localError = this._filter?.invalidFilterMessage();
    if (
      canSwitch &&
      isRegex &&
      localError &&
      (dataSource instanceof TableRemoteDataSource || dataSource instanceof TableLocalDataSource)
    ) {
      onCleanup(untracked(() => dataSource.registerInvalidRegexFilter()));
    }
  });

  readonly hasRegex = computed(() => {
    const isRegex = this.isRegex();
    const createCondition = this.createConditionFn();
    return isRegex && !createCondition;
  });
  switchToRegex(): void {
    this.setMode(true);
  }

  switchToText(): void {
    this.setMode(false);
  }

  ngAfterViewInit(): void {
    this.disconnectColumnFilter = this.connectColumnFilter();
    if (this.canSwitch()) {
      const column = this._searchCol!.searchColumnName;
      this.selectedRegex.set(this._tableSearch?.getTextFilterRegex(column));
    }
    this.setupValueChanges();
    this.setupFilterChanges();
    this.isInitialized.set(true);
  }

  ngOnDestroy(): void {
    this.disconnectColumnFilter?.();
    this.destroyFilterValidation();
  }

  private effectSetupFilterValidation = effect(() => {
    const isInitialized = this.isInitialized();
    const hasRegex = this.hasRegex();
    if (!isInitialized) {
      return;
    }
    if (!this.isConnected) {
      console.warn('[stepFilterConnect] not connected');
      return;
    }

    this.toggleValidator(hasRegex);
  });

  private connectColumnFilter(): (() => void) | undefined {
    const dataSource = this._tableDatasource?.dataSource();
    if (!this._searchCol) {
      return undefined;
    }
    const column = this._searchCol.searchColumnName;
    const kind = this.textFilterKind();
    if (kind && this.canSwitch() && !this.createTextConditionFn()) {
      return this._tableSearch?.connectColumnFilter(column, kind);
    }
    if (
      dataSource instanceof TableRemoteDataSource &&
      this.createConditionFn() === this._filterConditionFactory.arrayFilterCondition
    ) {
      return this._tableSearch?.connectColumnFilter(column, 'array');
    }
    return undefined;
  }

  private setupValueChanges(): void {
    if (!this.isConnected) {
      console.warn('[stepFilterConnect] not connected');
      return;
    }

    this._searchCol!.getSearchValue$()
      .pipe(
        distinctUntilChanged((previous, current) => this.canSwitch() && this.sameSearchValue(previous, current)),
        takeUntilDestroyed(this._destroyRef),
      )
      .subscribe((searchValue) => {
        const { value, regex } = this.convertToFilterValue(searchValue);
        if (regex !== undefined && this.useRegex() === undefined) {
          this.selectRegex(regex);
        }
        this.toggleValidator(this.hasRegex());
        this._filter!.assignValue(value);
      });
  }

  private setupFilterChanges(): void {
    if (!this.isConnected) {
      console.warn('[stepFilterConnect] not connected');
      return;
    }
    this._filter!.filterChange$.pipe(
      map((filterValue) => this.convertToSearchValue(filterValue)),
      takeUntilDestroyed(this._destroyRef),
    ).subscribe((searchValue) => this._searchCol!.search(searchValue));
  }

  private destroyFilterValidation(): void {
    if (!this.isConnected) {
      return;
    }
    this.toggleValidator(false);
  }

  private convertToSearchValue(value: T): SearchValue {
    const createConditionFn = this.createConditionFn();
    if (createConditionFn) {
      return createConditionFn.call(this._filterConditionFactory, value, this.conditionFnAdditionalParams());
    }

    const raw = value as string;
    if (this.canSwitch()) {
      const factory = this.createTextConditionFn() ?? this._filterConditionFactory.textFilterCondition;
      return factory.call(this._filterConditionFactory, { value: raw, mode: this.isRegex() ? 'regex' : 'text' });
    }
    return { value: raw, regex: this.hasRegex() };
  }

  private convertToFilterValue(value?: SearchValue): { value: T | undefined; regex?: boolean } {
    const canSwitch = this.canSwitch();
    if (value === undefined) {
      return { value: canSwitch ? ('' as T) : undefined };
    }
    if (typeof value === 'string') {
      return { value: value as T, regex: canSwitch ? false : undefined };
    }
    if (canSwitch && value instanceof TextFilterCondition) {
      return { value: value.getSearchValue() as T, regex: value.sourceObject.mode === 'regex' };
    }
    if (value instanceof FilterCondition) {
      const filterValue = value.getSearchValue();
      return { value: (canSwitch && Array.isArray(filterValue) ? filterValue.join(',') : filterValue) as T };
    }

    return { value: value.value as T, regex: canSwitch ? !!value.regex : value.regex };
  }

  private sameSearchValue(previous?: SearchValue, current?: SearchValue): boolean {
    if (previous === current) {
      return true;
    }
    if (previous instanceof TextFilterCondition && current instanceof TextFilterCondition) {
      return (
        previous.sourceObject.value === current.sourceObject.value &&
        previous.sourceObject.mode === current.sourceObject.mode
      );
    }
    if (
      !previous ||
      !current ||
      typeof previous === 'string' ||
      typeof current === 'string' ||
      previous instanceof FilterCondition ||
      current instanceof FilterCondition
    ) {
      return false;
    }
    return previous.value === current.value && previous.regex === current.regex;
  }

  private selectRegex(regex: boolean): void {
    const wasRegex = this.isRegex();
    this.selectedRegex.set(regex);
    if (this.canSwitch()) {
      this._tableSearch?.setTextFilterRegex(this._searchCol!.searchColumnName, regex);
    }
    if (wasRegex !== regex) {
      this.useRegexChange.emit(regex);
    }
  }

  private setMode(regex: boolean): void {
    if (!this.canSwitch() || this.isRegex() === regex) {
      return;
    }
    this.selectRegex(regex);
    this.toggleValidator(this.hasRegex());
    this._filter?.filterControl.updateValueAndValidity();
  }

  private toggleValidator(isActive: boolean): void {
    const filterControl = this._filter?.filterControl;
    if (!filterControl) {
      return;
    }
    if (isActive && !filterControl.hasValidator(isRegexValidator)) {
      filterControl.addValidators(isRegexValidator);
    } else if (!isActive && filterControl.hasValidator(isRegexValidator)) {
      filterControl.removeValidators(isRegexValidator);
    }
  }
}
