import { ChangeDetectionStrategy, Component, computed, inject, signal, ViewEncapsulation } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { FormBuilder } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import {
  AceMode,
  AlertType,
  FilePickerService,
  HttpOverrideResponseInterceptorService,
  SelectionMode,
  StepCoreModule,
  StudioDependency,
  StudioDependencyRequest,
  StudioService,
} from '@exense/step-core';
import { catchError, defer, filter, finalize, map, Observable, of, startWith } from 'rxjs';

/**
 * How a package or a library is entered
 */
enum ReferenceMode {
  /**
   * Maven coordinates (mvn:groupId:artifactId:version) or a local path, on one line
   */
  REFERENCE = 'REFERENCE',
  MAVEN_SNIPPET = 'MAVEN_SNIPPET',
}

/**
 * Returns the mode of an existing package or library reference. A Maven snippet is XML.
 */
const modeOf = (reference?: string): ReferenceMode =>
  reference?.trim().startsWith('<') ? ReferenceMode.MAVEN_SNIPPET : ReferenceMode.REFERENCE;

/**
 * Returns the initial value of the field of a mode: the reference if it is entered in this mode, empty otherwise
 */
const valueFor = (fieldMode: ReferenceMode, referenceMode: ReferenceMode, reference?: string): string =>
  fieldMode === referenceMode ? (reference ?? '') : '';

export interface StudioDependencyDialogData {
  /**
   * The dependency to edit, undefined to add one
   */
  readonly dependency?: StudioDependency;
}

/**
 * Adds a dependency to the open package, or edits one of its dependencies. Closes with true once the change is saved.
 */
@Component({
  selector: 'step-studio-dependency-dialog',
  imports: [StepCoreModule],
  templateUrl: './studio-dependency-dialog.component.html',
  styleUrl: './studio-dependency-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class StudioDependencyDialogComponent {
  protected readonly _dialogRef = inject<MatDialogRef<StudioDependencyDialogComponent, boolean>>(MatDialogRef);
  private _data = inject<StudioDependencyDialogData>(MAT_DIALOG_DATA);
  private _studioApi = inject(StudioService);
  private _filePicker = inject(FilePickerService);
  private _interceptorOverride = inject(HttpOverrideResponseInterceptorService);
  private _fb = inject(FormBuilder).nonNullable;

  protected readonly AlertType = AlertType;
  protected readonly AceMode = AceMode;
  protected readonly ReferenceMode = ReferenceMode;

  protected readonly isEdit = !!this._data?.dependency;

  // A new package is a Maven snippet by default. An existing reference keeps the way it is written
  protected readonly packageMode = signal(
    this.isEdit ? modeOf(this._data.dependency?.packageReference) : ReferenceMode.MAVEN_SNIPPET,
  );
  protected readonly libraryMode = signal(modeOf(this._data?.dependency?.libraryReference));
  // The library is optional, so it is shown with the advanced settings, which are open when there is one
  protected readonly showAdvancedSettings = signal(!!this._data?.dependency?.libraryReference);

  protected readonly form = this._fb.group({
    packageReference: [valueFor(ReferenceMode.REFERENCE, this.packageMode(), this._data?.dependency?.packageReference)],
    packageSnippet: [
      valueFor(ReferenceMode.MAVEN_SNIPPET, this.packageMode(), this._data?.dependency?.packageReference),
    ],
    libraryReference: [valueFor(ReferenceMode.REFERENCE, this.libraryMode(), this._data?.dependency?.libraryReference)],
    librarySnippet: [
      valueFor(ReferenceMode.MAVEN_SNIPPET, this.libraryMode(), this._data?.dependency?.libraryReference),
    ],
  });

  private readonly submitted = signal(false);
  private readonly formValue = toSignal(this.form.valueChanges.pipe(startWith(this.form.value)));
  protected readonly packageMissing = computed(() => {
    this.formValue();
    return this.submitted() && !this.packageReference();
  });

  protected readonly saving = signal(false);
  protected readonly error = signal<string | undefined>(undefined);

  protected browsePackage(): void {
    // A package can be a file or a directory
    this.browse('Select the package', SelectionMode.BOTH, 'packageReference');
  }

  protected browseLibrary(): void {
    this.browse('Select the library', SelectionMode.FILE, 'libraryReference');
  }

  protected save(): void {
    this.submitted.set(true);
    const packageReference = this.packageReference();
    if (!packageReference) {
      return;
    }
    const { libraryReference, librarySnippet } = this.form.getRawValue();
    const request: StudioDependencyRequest = {
      packageReference,
      libraryReference: (this.libraryMode() === ReferenceMode.MAVEN_SNIPPET ? librarySnippet : libraryReference).trim(),
    };
    const index = this._data?.dependency?.index;
    this.saving.set(true);
    this.error.set(undefined);
    this.withInlineErrors(() =>
      index === undefined ? this._studioApi.addDependency(request) : this._studioApi.replaceDependency(index, request),
    )
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this._dialogRef.close(true),
        error: (error: unknown) => this.error.set(this.errorMessage(error)),
      });
  }

  /**
   * Returns the package entered in the active mode, undefined if it is blank
   */
  private packageReference(): string | undefined {
    const { packageReference, packageSnippet } = this.form.getRawValue();
    const value = this.packageMode() === ReferenceMode.MAVEN_SNIPPET ? packageSnippet : packageReference;
    return value.trim() || undefined;
  }

  private browse(title: string, selectionMode: SelectionMode, field: 'packageReference' | 'libraryReference'): void {
    this._filePicker
      .showFilePicker(title, { selectionMode, confirmButtonLabel: 'Select' })
      .pipe(filter((result) => !!result))
      .subscribe((result) => {
        this.form.controls[field].setValue(result!.filePath);
        this.form.controls[field].markAsDirty();
      });
  }

  /**
   * Shows the errors of the request in the dialog rather than in the global error dialog
   */
  private withInlineErrors<T>(request: () => Observable<T>): Observable<T> {
    return defer(() => {
      let requestError: unknown;
      this._interceptorOverride.overrideInterceptor(
        catchError((error: unknown) => {
          requestError = error;
          return of(new HttpResponse({ body: null }));
        }),
      );
      return request().pipe(
        map((result) => {
          if (requestError) {
            throw requestError;
          }
          return result;
        }),
      );
    });
  }

  private errorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const message: unknown = error.error?.errorMessage ?? error.error?.message ?? error.error;
      if (typeof message === 'string' && message) {
        return message;
      }
    }
    return error instanceof Error ? error.message : 'Unable to save the dependency. Please try again.';
  }
}
