import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  model,
  signal,
  viewChild,
} from '@angular/core';
import {
  AceMode,
  AugmentedKeywordEditorService,
  CanLeaveComponent,
  convertScriptLanguageToAce,
  DialogsService,
  Keyword,
  KeywordExecutorService,
  ReloadableDirective,
  RichEditorChangeStatus,
  RichEditorComponent,
  ScriptLanguage,
} from '@exense/step-core';
import { filter, map, Observable, of, switchMap, tap } from 'rxjs';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FunctionScript } from '../../types/function-script.interface';

@Component({
  selector: 'step-script-editor',
  templateUrl: './script-editor.component.html',
  styleUrls: ['./script-editor.component.scss'],
  hostDirectives: [ReloadableDirective],
  standalone: false,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScriptEditorComponent implements AfterViewInit, CanLeaveComponent {
  private _keywordEditorApi = inject(AugmentedKeywordEditorService);
  private _keywordExecutor = inject(KeywordExecutorService);
  private _dialogsService = inject(DialogsService);
  private _activatedRoute = inject(ActivatedRoute);
  private _destroyRef = inject(DestroyRef);

  private readonly richEditor = viewChild(RichEditorComponent);

  protected readonly keyword = toSignal(this._activatedRoute.data.pipe(map((data) => data['keyword'] as Keyword)));
  private readonly keywordId = computed(() => this.keyword()?.id);
  private keywordId$ = toObservable(this.keywordId);
  private readonly initialScript = signal('');

  protected readonly keywordName = computed(() => this.keyword()?.attributes?.['name'] ?? '');
  protected readonly syntaxMode = computed(() => {
    const keyword = this.keyword();
    const lang = (keyword as FunctionScript)?.scriptLanguage?.value as ScriptLanguage;
    return convertScriptLanguageToAce(lang) ?? AceMode.JAVASCRIPT;
  });

  /**
   * The reason why the keyword is read-only, e.g. for a keyword of an automation package dependency. Undefined if it
   * is editable
   */
  protected readonly readOnlyReason = computed(() => {
    const customFields = this.keyword()?.customFields;
    if (customFields?.['readOnly'] === true) {
      return (customFields['readOnlyReason'] as string | undefined) || 'This keyword is read-only.';
    } else if (customFields?.['automationPackageDependency'] === true) {
      return 'This keyword belongs to an automation package dependency and is read-only.';
    } else {
      return undefined;
    }
  });

  protected readonly keywordScript = model('');
  protected readonly hasChanges = computed(() => {
    const initialScript = this.initialScript();
    const keywordScript = this.keywordScript();
    return initialScript !== keywordScript;
  });

  protected readonly isAfterSave = signal(false);

  private effectResetAfterSaveFlag = effect(() => {
    const script = this.keywordScript();
    this.isAfterSave.set(false);
  });

  protected readonly changeStatus = computed<RichEditorChangeStatus>(() => {
    const isAfterSave = this.isAfterSave();
    const hasChanges = this.hasChanges();
    if (isAfterSave) {
      return RichEditorChangeStatus.SAVED;
    }
    return hasChanges ? RichEditorChangeStatus.PENDING_CHANGES : RichEditorChangeStatus.NO_CHANGES;
  });

  ngAfterViewInit(): void {
    this.setupScriptInitialize();
  }

  save(): void {
    this.saveInternal().subscribe();
  }

  execute(): void {
    const keywordId = this.keywordId();
    if (!keywordId) {
      return;
    }
    this.saveInternal().subscribe((isSuccess) => {
      if (!isSuccess) {
        return;
      }
      this._keywordExecutor.executeKeyword(keywordId);
    });
  }

  canLeave(): boolean | Observable<boolean> {
    if (!this.hasChanges()) {
      return true;
    }

    return this._dialogsService.showWarning('You have unsaved changes. Do you want to navigate anyway?');
  }

  private setupScriptInitialize(): void {
    this.keywordId$
      .pipe(
        filter((id) => !!id),
        switchMap((id) => this._keywordEditorApi.getFunctionScript(id!)),
        takeUntilDestroyed(this._destroyRef),
      )
      .subscribe((keywordScript) => {
        this.initialScript.set(keywordScript);
        this.keywordScript.set(keywordScript);
        this.richEditor()?.focusOnText();
      });
  }

  private saveInternal(): Observable<boolean> {
    const keywordId = this.keywordId();
    const script = this.keywordScript();
    if (!keywordId) {
      return of(false);
    }
    // A read-only keyword is executed as it is
    if (this.readOnlyReason()) {
      return of(true);
    }
    return this._keywordEditorApi.saveFunctionScript(keywordId, script).pipe(
      tap(() => {
        this.isAfterSave.set(true);
        this.initialScript.set(script);
      }),
      map(() => true),
    );
  }
}
