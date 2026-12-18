import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AugmentedAutomationPackagesService, AutomationPackage, StepCoreModule } from '@exense/step-core';
import { catchError, combineLatest, Observable, of, switchMap } from 'rxjs';

export enum AutomationPackageRelation {
  DEPENDENCIES = 'dependencies',
  CONSUMERS = 'consumers',
}

@Component({
  selector: 'step-automation-package-relation-list',
  imports: [StepCoreModule],
  templateUrl: './automation-package-relation-list.component.html',
  styleUrl: './automation-package-relation-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutomationPackageRelationListComponent {
  private _automationPackagesApi = inject(AugmentedAutomationPackagesService);

  readonly automationPackageId = input.required<string>();
  readonly relation = input.required<AutomationPackageRelation>();
  readonly openAutomationPackage = output<AutomationPackage>();

  protected readonly automationPackages = toSignal(
    combineLatest([toObservable(this.automationPackageId), toObservable(this.relation)]).pipe(
      switchMap(([automationPackageId, relation]) => this.loadRelatedPackages(automationPackageId, relation)),
    ),
    { initialValue: undefined },
  );

  private loadRelatedPackages(
    automationPackageId: string,
    relation: AutomationPackageRelation,
  ): Observable<AutomationPackage[]> {
    const request =
      relation === AutomationPackageRelation.DEPENDENCIES
        ? this._automationPackagesApi.getAutomationPackageDependencies(automationPackageId)
        : this._automationPackagesApi.getAutomationPackageConsumers(automationPackageId);
    return request.pipe(catchError(() => of([])));
  }
}
