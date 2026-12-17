import { Component, inject, input } from '@angular/core';
import { EntityAutomationPackageService } from '../../injectables/entity-automation-package.service';
import { of, combineLatest, map, switchMap } from 'rxjs';
import { AutomationPackage } from '../../../../client/generated';
import { AutomationPackageChildEntity } from '../../types/automation-package-child-entity';
import { Router } from '@angular/router';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AuthService } from '../../../auth';
import { AutomationPackagePermission } from '../../types/automation-package-permission.enum';
import { STUDIO_DEPENDENCIES_ROUTE, STUDIO_DEPENDENCY_NAME_QUERY_PARAM } from '../../types/studio-dependencies-route';
import { IDE_MODE } from '../../../basics/step-basics.module';

@Component({
  selector: 'step-automation-package-ref-icon',
  templateUrl: './automation-package-ref-icon.component.html',
  styleUrls: ['./automation-package-ref-icon.component.scss'],
  standalone: false,
})
export class AutomationPackageRefIconComponent<T extends AutomationPackageChildEntity> {
  private _router = inject(Router);
  private _entityAutomationPackageService = inject(EntityAutomationPackageService);
  private _auth = inject(AuthService);
  private _isIdeMode = inject(IDE_MODE);

  readonly entity = input<T | undefined>();

  private readonly entity$ = toObservable(this.entity);
  private readonly isReadPackageAvailable$ = this._auth
    .hasRight$(AutomationPackagePermission.READ)
    .pipe(takeUntilDestroyed());

  private readonly automationPackage$ = combineLatest([this.entity$, this.isReadPackageAvailable$]).pipe(
    switchMap(([entity, isReadPackageAvailable]) => {
      if (!entity || !isReadPackageAvailable) {
        return of(undefined);
      }
      return this._entityAutomationPackageService.getEntityPackage(entity);
    }),
  );

  protected readonly automationPackage = toSignal(this.automationPackage$, { initialValue: undefined });

  protected openPackageList(automationPackage?: AutomationPackage): void {
    const automationPackageName = automationPackage?.attributes?.['name'];
    if (!automationPackageName) {
      return;
    }
    // In Step Studio, the automation packages of the entities are the dependencies of the open package
    if (this._isIdeMode) {
      this._router.navigate([STUDIO_DEPENDENCIES_ROUTE], {
        queryParams: { [STUDIO_DEPENDENCY_NAME_QUERY_PARAM]: automationPackageName },
      });
      return;
    }
    // The list hides the automation package dependencies unless asked to show them
    const showDependencies = automationPackage?.dependencyInfo ? true : undefined;
    this._router.navigate(['automation-package', 'list'], {
      queryParams: { automationPackageName, showDependencies },
    });
  }
}
