import { computed, inject, Injectable, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  AUTOMATION_PACKAGE_SCOPED_TABLE_PARAMS_TYPE,
  AugmentedAutomationPackagesService,
  AutomationPackage,
  TableParameters,
} from '@exense/step-core';
import { catchError, Observable, of, Subject, switchMap } from 'rxjs';

export type AutomationPackageScopedTableParameters = TableParameters & {
  automationPackageId: string;
};

/**
 * The automation package whose entities are shown, and whether the entities of its dependencies are shown too.
 * Provided by the dialog showing the entities, read by the entity tables.
 */
@Injectable()
export class AutomationPackageEntitiesScopeService {
  private _automationPackagesApi = inject(AugmentedAutomationPackagesService);

  readonly automationPackageId = signal<string | undefined>(undefined);
  readonly showDependencies = signal(false);

  readonly automationPackage = toSignal(
    toObservable(this.automationPackageId).pipe(
      switchMap((id) =>
        id ? this._automationPackagesApi.getAutomationPackage(id).pipe(catchError(() => of(undefined))) : of(undefined),
      ),
    ),
    { initialValue: undefined as AutomationPackage | undefined },
  );

  readonly dependencyIds = computed(() => {
    const automationPackage = this.automationPackage();
    return automationPackage?.automationPackageDependencyIds ?? [];
  });

  /**
   * The dependencies of the automation package the user can read, to show which one an entity comes from
   */
  readonly dependencies = toSignal(
    toObservable(this.automationPackage).pipe(
      switchMap((automationPackage) =>
        automationPackage?.id && automationPackage.automationPackageDependencyIds?.length
          ? this._automationPackagesApi
              .getAutomationPackageDependencies(automationPackage.id)
              .pipe(catchError(() => of([] as AutomationPackage[])))
          : of([] as AutomationPackage[]),
      ),
    ),
    { initialValue: [] as AutomationPackage[] },
  );

  private readonly openRequests = new Subject<AutomationPackage>();

  /**
   * The automation packages the entity tables ask the dialog to show instead
   */
  readonly openRequest$: Observable<AutomationPackage> = this.openRequests.asObservable();

  requestOpen(automationPackage: AutomationPackage): void {
    this.openRequests.next(automationPackage);
  }

  /**
   * The automation packages whose entities are shown
   */
  readonly automationPackageIds = computed(() => {
    const automationPackageId = this.automationPackageId();
    const dependencyIds = this.dependencyIds();
    const showDependencies = this.showDependencies();
    if (!automationPackageId) {
      return [];
    }
    return showDependencies ? [automationPackageId, ...dependencyIds] : [automationPackageId];
  });

  /**
   * The table parameters letting the tables return the entities of the dependencies of the automation package. The
   * tables hide the entities of dependencies otherwise, also when the automation package is itself a dependency.
   */
  readonly tableParams = computed<AutomationPackageScopedTableParameters | undefined>(() => {
    const automationPackageId = this.automationPackageId();
    if (!automationPackageId) {
      return undefined;
    }
    return { type: AUTOMATION_PACKAGE_SCOPED_TABLE_PARAMS_TYPE, automationPackageId };
  });
}
