import { APP_INITIALIZER, FactoryProvider, inject, Injector, runInInjectionContext } from '@angular/core';
import {
  EDITOR_PATH,
  AP_ENTITY_ID,
  AP_ICON,
  AP_DEPENDENCY_ICON,
  AP_LABEL_ENTITY,
  LABEL_MENU,
  AP_LIST_PATH,
  REGEX_EDITOR,
  AP_RESOURCE_LIBRARY_ENTITY_ID,
  AP_RESOURCE_LIBRARY_LABEL_ENTITY,
  AP_RESOURCE_ICON,
  AP_RESOURCE_LIBRARY_EDITOR_PATH,
  AP_RESOURCE_LIBRARY_REGEX_EDITOR,
  AP_RESOURCE_LIBRARY_LIST_PATH,
} from './types/constants';
import {
  AugmentedAutomationPackagesService,
  AugmentedResourcesService,
  AutomationPackage,
  AutomationPackageEntityTableRegistryService,
  AuthService,
  checkEntityGuardFactory,
  dialogRoute,
  EntityRegistry,
  EntityTypeResolver,
  InfoBannerService,
  MultipleProjectsService,
  SimpleOutletComponent,
  ViewRegistryService,
} from '@exense/step-core';
import { AutomationPackageListComponent } from './components/automation-package-list/automation-package-list.component';
import { AutomationPackageUploadDialogComponent } from './components/automation-package-upload-dialog/automation-package-upload-dialog.component';
import { ActivatedRouteSnapshot } from '@angular/router';
import { AutomationPackageExecutionDialogComponent } from './components/automation-package-execution-dialog/automation-package-execution-dialog.component';
import { AutomationPackageEntitiesDialogComponent } from './components/automation-package-entities-dialog/automation-package-entities-dialog.component';
import { AutomationPackageEntityKey } from './types/automation-package-entity-key.enum';
import { TablePlansComponent } from './components/table-plans/table-plans.component';
import { TableKeywordsComponent } from './components/table-keywords/table-keywords.component';
import { TableParametersComponent } from './components/table-parameters/table-parameters.component';
import { TableTasksComponent } from './components/table-tasks/table-tasks.component';
import { AutomationPackagesBulkOperationsRegisterService } from './injectables/automation-packages-bulk-operations-register.service';
import { AutomationPackageLibraryListComponent } from './components/automation-package-library-list/automation-package-library-list.component';
import { AutomationPackageLibraryUploadDialogComponent } from './components/automation-package-library-upload-dialog/automation-package-library-upload-dialog.component';

const registerEntities = (): void => {
  const _entityRegistry = inject(EntityRegistry);
  _entityRegistry.register(AP_ENTITY_ID, AP_LABEL_ENTITY, { icon: AP_ICON });
  _entityRegistry.register(AP_RESOURCE_LIBRARY_ENTITY_ID, AP_RESOURCE_LIBRARY_LABEL_ENTITY, { icon: AP_RESOURCE_ICON });

  // The automation package dependencies get their own icon, unless the project of the entity is shown instead
  inject(EntityTypeResolver).registerFallbackResolver((entity, entityType) => {
    if (entityType?.type === AP_ENTITY_ID && (entity as AutomationPackage).dependencyInfo) {
      return { icon: AP_DEPENDENCY_ICON, tooltip: 'Automation package dependency' };
    }
    return undefined;
  });
};

const registerRoutes = (): void => {
  const _viewRegistry = inject(ViewRegistryService);
  _viewRegistry.registerRoute({
    path: 'automation-package',
    component: SimpleOutletComponent,
    children: [
      {
        path: '',
        redirectTo: 'list',
        pathMatch: 'full',
      },
      {
        path: 'list',
        component: AutomationPackageListComponent,
        children: [
          {
            path: 'upload',
            component: SimpleOutletComponent,
            children: [
              dialogRoute({
                path: 'new',
                dialogComponent: AutomationPackageUploadDialogComponent,
              }),
              dialogRoute({
                path: ':id',
                dialogComponent: AutomationPackageUploadDialogComponent,
                canActivate: [
                  checkEntityGuardFactory({
                    entityType: AP_ENTITY_ID,
                    getEntity: (id) => inject(AugmentedAutomationPackagesService).getAutomationPackageCached(id),
                    getEditorUrl: (id) => `${EDITOR_PATH}/${id}`,
                    isMatchEditorUrl: (url) => REGEX_EDITOR.test(url),
                    getListUrl: () => AP_LIST_PATH,
                  }),
                ],
                resolve: {
                  automationPackage: (route: ActivatedRouteSnapshot) =>
                    inject(AugmentedAutomationPackagesService).getAutomationPackageCached(route.params['id']),
                },
                canDeactivate: [
                  () => {
                    inject(AugmentedAutomationPackagesService).clearCache();
                    inject(MultipleProjectsService).cleanupProjectMessage();
                    return true;
                  },
                ],
              }),
            ],
          },
          dialogRoute({
            path: 'execute/:id',
            dialogComponent: AutomationPackageExecutionDialogComponent,
            resolve: {
              automationPackage: (route: ActivatedRouteSnapshot) =>
                inject(AugmentedAutomationPackagesService).getAutomationPackage(route.params['id']),
            },
          }),
          dialogRoute(
            {
              path: 'entities/:id',
              dialogComponent: AutomationPackageEntitiesDialogComponent,
              resolve: {
                automationPackageId: (route: ActivatedRouteSnapshot) => route.params['id'],
                initialTab: (route: ActivatedRouteSnapshot) => route.queryParams['tab'],
              },
            },
            {
              minWidth: '20rem',
              width: '40%',
            },
          ),
        ],
      },
      {
        path: 'libraries',
        component: AutomationPackageLibraryListComponent,
        children: [
          {
            path: 'upload',
            component: SimpleOutletComponent,
            children: [
              dialogRoute({
                path: 'new',
                dialogComponent: AutomationPackageLibraryUploadDialogComponent,
              }),
              dialogRoute({
                path: ':id',
                dialogComponent: AutomationPackageLibraryUploadDialogComponent,
                canActivate: [
                  checkEntityGuardFactory({
                    entityType: 'resource',
                    getEntity: (id) => inject(AugmentedResourcesService).getResource(id),
                    getEditorUrl: (id) => `${AP_RESOURCE_LIBRARY_EDITOR_PATH}/${id}`,
                    isMatchEditorUrl: (url) => AP_RESOURCE_LIBRARY_REGEX_EDITOR.test(url),
                    getListUrl: () => AP_RESOURCE_LIBRARY_LIST_PATH,
                  }),
                ],
                resolve: {
                  automationPackageLibrary: (route: ActivatedRouteSnapshot) =>
                    inject(AugmentedResourcesService).getResourceCached(route.params['id']),
                },
                canDeactivate: [
                  () => {
                    inject(AugmentedResourcesService).cleanupCache();
                    inject(MultipleProjectsService).cleanupProjectMessage();
                    return true;
                  },
                ],
              }),
            ],
          },
        ],
      },
    ],
  });
};

const registerMenuEntries = (): void => {
  const _auth = inject(AuthService);
  const _viewRegistry = inject(ViewRegistryService);
  _viewRegistry.registerMenuEntry(LABEL_MENU, 'automation-package', AP_ICON, {
    parentId: 'automation-root',
    weight: 100,
    isEnabledFunction: () => _auth.hasRight('automation-package-read'),
  });
};

const registerInfoBanners = (): void => {
  const _infoBannerService = inject(InfoBannerService);
};

const registerEntityTables = (): void => {
  const _entityTableRegistry = inject(AutomationPackageEntityTableRegistryService);
  _entityTableRegistry.register(AutomationPackageEntityKey.PLANS, 'Plans', TablePlansComponent);
  _entityTableRegistry.register(AutomationPackageEntityKey.KEYWORDS, 'Keywords', TableKeywordsComponent);
  _entityTableRegistry.register(AutomationPackageEntityKey.PARAMETERS, 'Parameters', TableParametersComponent);
  _entityTableRegistry.register(AutomationPackageEntityKey.SCHEDULES, 'Tasks', TableTasksComponent);
};

const registerBulkOperations = (): void => inject(AutomationPackagesBulkOperationsRegisterService).register();

export const AUTOMATION_PACKAGE_INITIALIZER: FactoryProvider = {
  provide: APP_INITIALIZER,
  useFactory: () => {
    const _injector = inject(Injector);
    return () => {
      runInInjectionContext(_injector, registerBulkOperations);
      runInInjectionContext(_injector, registerEntities);
      runInInjectionContext(_injector, registerRoutes);
      runInInjectionContext(_injector, registerMenuEntries);
      runInInjectionContext(_injector, registerInfoBanners);
      runInInjectionContext(_injector, registerEntityTables);
    };
  },
  multi: true,
};
