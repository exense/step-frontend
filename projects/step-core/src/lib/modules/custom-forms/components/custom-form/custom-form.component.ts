import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  OnDestroy,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { AugmentedScreenService, Input as StInput, ScreenInput } from '../../../../client/step-client-module';
import { ObjectUtilsService, ScreenDataMetaService } from '../../../basics/step-basics.module';
import { StandardCustomFormInputComponent } from '../custom-form-input/standard-custom-form-input.component';
import { DynamicLabelCustomFormInputComponent } from '../custom-form-input/dynamic-label-custom-form-input.component';
import { CustomFormInputModelPipe } from '../../pipes/custom-form-input-model.pipe';
import { CUSTOM_FORMS_COMMON_IMPORTS } from '../../types/custom-from-common-imports.contant';
import { ActivatedRoute } from '@angular/router';
import {
  BehaviorSubject,
  catchError,
  debounce,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  groupBy,
  map,
  mergeMap,
  Observable,
  of,
  race,
  take,
  tap,
  timer,
} from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';

interface CustomFormInputsSchema {
  ids: string[];
  inputs: Record<string, StInput>;
  activeExpressionInputsKeys: Set<string>;
}

@Component({
  selector: 'step-custom-forms',
  templateUrl: './custom-form.component.html',
  styleUrls: ['./custom-form.component.scss'],
  imports: [
    CUSTOM_FORMS_COMMON_IMPORTS,
    StandardCustomFormInputComponent,
    DynamicLabelCustomFormInputComponent,
    CustomFormInputModelPipe,
  ],
  host: {
    '[class.editable-label-mode]': 'stEditableLabelMode()',
    '[class.inline]': `stInline()`,
  },
})
export class CustomFormComponent implements OnInit, OnDestroy {
  private _screensService = inject(AugmentedScreenService);
  private _activatedRoute = inject(ActivatedRoute);
  private _screenDataMeta = inject(ScreenDataMetaService);
  private _objectUtils = inject(ObjectUtilsService);
  private _destroyRef = inject(DestroyRef);

  private readonly valueChange$ = new BehaviorSubject<
    { inputId: string; type: StInput['type']; value: string } | undefined
  >(undefined);
  private readonly valueChangeDebounced$ = this.valueChange$.pipe(
    groupBy((value) => value?.inputId),
    mergeMap((group) => group.pipe(debounce((change) => this.changeDelay(change?.type)))),
  );

  private pendingChanges = new Set<string | undefined>([undefined]);
  private changeInProgressState$ = new BehaviorSubject(true);
  // eslint-disable-next-line step-lint/component-public-fields -- Preserve the public form readiness API.
  readonly changeInProgress$ = this.changeInProgressState$.pipe(distinctUntilChanged());
  // eslint-disable-next-line step-lint/component-public-fields -- Preserve the public form readiness API.
  readonly changeInProgress = toSignal(this.changeInProgress$, { initialValue: false });

  readonly stEditableLabelMode = input(false);
  readonly stInline = input(false);
  readonly stDisabled = input(false);
  readonly stMenuClosed = input<Observable<unknown>>();
  readonly required = input(false);
  readonly stScreen = input.required<string>();
  readonly stModel = input.required<Record<string, unknown>>();
  readonly stExcludeFields = input<string[]>([]);
  readonly stIncludeFieldsOnly = input<string[] | undefined>();

  readonly stModelChange = output<Record<string, unknown | string>>();
  readonly customInputTouch = output<void>();
  readonly loadingChange = output<boolean>();

  protected readonly activationFailed = signal(false);

  private activeExpressionInputsKeys = new Set<string>();
  private readonly orderedIds = signal<string[]>([]);
  private readonly originalInputs = signal<Record<string, StInput>>({});
  private readonly visibilityFlags = signal<Record<string, boolean> | undefined>(undefined);
  private readonly screenTemplateLoading = signal(false);

  private readonly internalModel = linkedSignal(() => this.stModel());

  // eslint-disable-next-line step-lint/component-public-fields -- Parent templates use the visible input count.
  readonly inputs = computed(() => {
    const orderedIds = this.orderedIds();
    const originalInputs = this.originalInputs();
    const visibilityFlags = this.visibilityFlags();
    if (!visibilityFlags) {
      return [];
    }

    return orderedIds.reduce((res, id) => {
      if (visibilityFlags[id] === false) {
        return res;
      }
      const item = { ...originalInputs[id] } as StInput;
      if (item.options) {
        item.options = item.options.filter((option) => {
          const optionKey = `${id}.${option.value}`;
          return visibilityFlags[optionKey] !== false;
        });
      }
      res.push(item);
      return res;
    }, [] as StInput[]);
  });

  ngOnInit(): void {
    this._screenDataMeta.checkMetaInformationAboutScreenInRoute(this.stScreen(), this._activatedRoute);
    this.initializeFields();
  }

  ngOnDestroy(): void {
    this.valueChange$.complete();
    this.changeInProgressState$.complete();
  }

  // eslint-disable-next-line step-lint/component-public-fields -- Submit handlers wait for the form through this API.
  readyToProceed(): Observable<void> {
    if (!this.changeInProgress()) {
      return of(undefined);
    }

    return this.changeInProgress$.pipe(
      filter((inProgress) => !inProgress),
      take(1),
      map(() => undefined),
    );
  }

  protected onInputValueChange(input: StInput, value: string): void {
    if (this.activeExpressionInputsKeys.size) {
      this.startScreenTemplateLoading();
    }

    const inputId = input.id!;
    this.pendingChanges.add(inputId);
    this.changeInProgressState$.next(true);
    this.valueChange$.next({ inputId, type: input.type, value });
  }

  protected onCustomInputTouched(): void {
    this.customInputTouch.emit();
  }

  protected retryActivation(): void {
    this.startScreenTemplateLoading();
    this.pendingChanges.add(undefined);
    this.changeInProgressState$.next(true);
    this.valueChange$.next(undefined);
  }

  private changeDelay(type: StInput['type']): Observable<unknown> {
    const menuClosed = this.stMenuClosed();
    if (!menuClosed) {
      return timer(500);
    }
    return type === 'TEXT' ? race(timer(500), menuClosed) : of(undefined);
  }

  private determineCustomFormInputSchema(screenInputs: ScreenInput[]): CustomFormInputsSchema {
    return screenInputs.reduce(
      (res, item) => {
        res.ids.push(item.id!);
        if (item?.input?.activationExpression) {
          res.activeExpressionInputsKeys.add(item.id!);
        }

        if (item?.input?.options) {
          item.input.options.forEach((opt) => {
            if (opt.activationExpression) {
              res.activeExpressionInputsKeys.add(`${item.id!}.${opt.value}`);
            }
          });
        }
        res.inputs[item.id!] = item.input!;
        return res;
      },
      {
        ids: [],
        inputs: {},
        activeExpressionInputsKeys: new Set<string>(),
      } as CustomFormInputsSchema,
    );
  }

  private determineCustomFormInputVisibilityFlags(
    activeExpressionInputsKeys: Set<string>,
    screenInputs: ScreenInput[],
  ): Record<string, boolean> {
    const result: Record<string, boolean> = {};
    activeExpressionInputsKeys.forEach((key) => (result[key] = false));
    return screenInputs.reduce((res, item) => {
      if (res[item.id!] !== undefined) {
        res[item.id!] = true;
      }
      item?.input?.options?.forEach((option) => {
        const optionKey = `${item.id!}.${option.value}`;
        if (res[optionKey] === undefined) {
          return;
        }
        res[optionKey] = true;
      });
      return res;
    }, result);
  }

  private initializeFields(): void {
    this.startScreenTemplateLoading();
    this._screensService
      .getScreenInputsByScreenIdWithCache(this.stScreen())
      .pipe(
        map((screenInputs) => this.filterScreenInputs(screenInputs)),
        map((screenInputs) => this.determineCustomFormInputSchema(screenInputs)),
        takeUntilDestroyed(this._destroyRef),
      )
      .subscribe({
        next: (schema) => {
          this.orderedIds.set(schema.ids);
          this.originalInputs.set(schema.inputs);
          this.activeExpressionInputsKeys = schema.activeExpressionInputsKeys;
          if (!this.activeExpressionInputsKeys.size) {
            this.setDefaultValues(schema.ids.map((id) => ({ input: schema.inputs[id] })));
            this.visibilityFlags.set({});
            this.setupValueChange();
            this.finishScreenTemplateLoading();
            return;
          }
          const visibilityFlags: Record<string, boolean> = {};
          this.activeExpressionInputsKeys.forEach((key) => (visibilityFlags[key] = false));
          this.visibilityFlags.set(visibilityFlags);
          this.setupVisibilityUpdate();
        },
        error: () => this.finishScreenTemplateLoading(),
      });
  }

  private setupValueChange(): void {
    this.valueChangeDebounced$.pipe(takeUntilDestroyed(this._destroyRef)).subscribe((valueChange) => {
      if (valueChange) {
        const changedModel = this._objectUtils.setObjectFieldValue(
          this.internalModel(),
          valueChange.inputId,
          valueChange.value,
        );
        this.internalModel.set(changedModel);
        this.stModelChange.emit(changedModel);
      }
      this.pendingChanges.delete(valueChange?.inputId);
      this.changeInProgressState$.next(!!this.pendingChanges.size);
    });
  }

  private setupVisibilityUpdate(): void {
    this.valueChangeDebounced$
      .pipe(
        map((valueChange) => {
          this.pendingChanges.delete(valueChange?.inputId);
          if (!valueChange) {
            return undefined;
          }
          const changedModel = this._objectUtils.setObjectFieldValue(
            this.internalModel(),
            valueChange!.inputId,
            valueChange!.value,
          );
          this.internalModel.set(changedModel);
          this.stModelChange.emit(changedModel);
          return changedModel;
        }),
        switchMap((changedModel) => {
          this.startScreenTemplateLoading();
          this.activationFailed.set(false);
          return this._screensService
            .getActivatedScreenInputs(this.stScreen(), changedModel ?? this.internalModel())
            .pipe(
              finalize(() => this.finishScreenTemplateLoading()),
              catchError(() => {
                this.activationFailed.set(true);
                return EMPTY;
              }),
            );
        }),
        map((screenInputs) => this.filterScreenInputs(screenInputs)),
        tap((screenInputs) => this.setDefaultValues(screenInputs)),
        map((screenInputs) =>
          this.determineCustomFormInputVisibilityFlags(this.activeExpressionInputsKeys, screenInputs),
        ),
        takeUntilDestroyed(this._destroyRef),
      )
      .subscribe((visibilityFlags) => {
        this.visibilityFlags.set(visibilityFlags);
        this.changeInProgressState$.next(!!this.pendingChanges.size);
      });
  }

  private startScreenTemplateLoading(): void {
    if (!this.screenTemplateLoading()) {
      this.screenTemplateLoading.set(true);
      this.loadingChange.emit(true);
    }
  }

  private finishScreenTemplateLoading(): void {
    if (this.screenTemplateLoading()) {
      this.screenTemplateLoading.set(false);
      this.loadingChange.emit(false);
    }
  }

  private setDefaultValues(screenInputs: ScreenInput[]): void {
    const inputs = screenInputs
      .map((item) => item.input as StInput)
      .filter(
        (input) => !!input && this._objectUtils.getObjectFieldValue(this.internalModel(), input.id!) === undefined,
      );

    let valueHasBeenChanged = false;
    let model = this.internalModel();
    for (let item of inputs) {
      const defaultValue = item.type === 'CHECKBOX' ? (item.defaultValue ?? 'false') : item.defaultValue;
      if (defaultValue !== null && defaultValue !== undefined && defaultValue !== '') {
        model = this._objectUtils.setObjectFieldValue(model, item.id!, defaultValue);
        valueHasBeenChanged = true;
      }
    }

    if (valueHasBeenChanged) {
      this.internalModel.set(model);
      this.stModelChange.emit(model);
    }
  }

  private filterScreenInputs(screenInputs: ScreenInput[]): ScreenInput[] {
    const excludeFields = new Set(this.stExcludeFields());
    let result = screenInputs.filter((item) => !!item.input && !excludeFields.has(item.input.id!));
    if (this.stIncludeFieldsOnly()) {
      const includeFields = new Set(this.stIncludeFieldsOnly()!);
      result = result.filter((item) => includeFields.has(item.input!.id!));
    }
    return result;
  }
}
