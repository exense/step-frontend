import { ActivatedRouteSnapshot, CanActivateFn, Router, RouterStateSnapshot } from '@angular/router';
import { map, Observable } from 'rxjs';
import { inject, Injector, runInInjectionContext } from '@angular/core';
import {
  CheckLoadErrorsConfig,
  EntityEditLink,
  MultipleProjectsService,
  ProjectScopeWarningService,
} from '../modules/basics/step-basics.module';
import { EntityRegistry } from '../modules/entity/injectables/entity-registry';
import { AuthService } from '../modules/auth';
import { DEFAULT_PAGE } from '../modules/routing';
import { escapeHtml } from '../modules/basics/utils/escape-html';

export interface CheckProjectGuardConfig {
  entityType: string;
  idParameterName?: string;
  idExtractor?: (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => string;
  getListUrl?: () => string;
  isMatchEditorUrl?: (url: string) => boolean;
  getEditorUrl: (id: string, route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => EntityEditLink;
  getEntity: (id: string) => Observable<unknown>;
  disableEntityMessage?: boolean;
}

export const checkEntityGuardFactory =
  (config: CheckProjectGuardConfig): CanActivateFn =>
  (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => {
    const _auth = inject(AuthService);
    const _multipleProjects = inject(MultipleProjectsService);
    const _entityRegistry = inject(EntityRegistry);
    const _injector = inject(Injector);
    const _router = inject(Router);
    const _defaultPage = inject(DEFAULT_PAGE);
    const _projectScopeWarning = inject(ProjectScopeWarningService, { optional: true });

    const idParameterName = config.idParameterName ?? 'id';
    const id = config.idExtractor ? config.idExtractor(route, state) : route.params[idParameterName];

    if (!id) {
      const path = route.pathFromRoot
        .flatMap((item) => item.url)
        .filter((item) => !!item)
        .join('/');
      console.warn(`Entity id of type "${config.entityType}" not found for route ${path}`);
      return false;
    }

    const entity$ = runInInjectionContext(_injector, () => config.getEntity(id)) as Observable<{
      attributes?: Record<string, string>;
    }>;

    let isMatchEditorUrl: CheckLoadErrorsConfig['isMatchEditorUrl'] = undefined;
    if (config.isMatchEditorUrl) {
      isMatchEditorUrl = (url) => runInInjectionContext(_injector, () => config.isMatchEditorUrl!(url));
    }

    let getListUrl: CheckLoadErrorsConfig['getListUrl'] = undefined;
    if (config.getListUrl) {
      getListUrl = () => runInInjectionContext(_injector, () => config.getListUrl!());
    }

    const loadErrorsConfig: CheckLoadErrorsConfig = {
      entityType: config.entityType,
      entityId: id,
      routerState: state,
      isMatchEditorUrl,
      getListUrl,
    };

    return entity$.pipe(
      _multipleProjects.checkLoadErrors(loadErrorsConfig),
      map((entityOrUrl) => {
        if (!entityOrUrl) {
          if (getListUrl) {
            return _router.parseUrl(getListUrl());
          }
          return false;
        }

        if (typeof entityOrUrl === 'string') {
          return _router.parseUrl(entityOrUrl);
        }

        const entity = entityOrUrl;
        const entityLabel = (
          _entityRegistry.getEntities().find((entity) => entity.type === config.entityType)?.label ?? config.entityType
        ).toLowerCase();

        const showWarning = (message: string, action?: { url: string; label: string }): void => {
          if (_projectScopeWarning) {
            _projectScopeWarning.show({
              icon: 'alert-triangle',
              message,
              action,
            });
          } else {
            const messageHtml = action
              ? `${escapeHtml(message)} <a href="${escapeHtml(action.url)}">${escapeHtml(action.label)}</a>`
              : escapeHtml(message);
            _multipleProjects.showProjectMessage({
              icon: 'alert-triangle',
              message: messageHtml,
            });
          }
        };

        // The automation package dependencies are managed through the automation packages declaring them
        if (
          (entity as { customFields?: Record<string, unknown> }).customFields?.['automationPackageDependency'] === true
        ) {
          showWarning(`This ${entityLabel} belongs to an automation package dependency and is read-only.`);
          return true;
        }

        if (_auth.hasRight('admin-no-multitenancy')) {
          return true;
        }

        if (_multipleProjects.isEntityBelongsToCurrentProject(entity) || config.disableEntityMessage) {
          return true;
        }

        const entityEditLink = runInInjectionContext(_injector, () => config.getEditorUrl(id, route, state));

        const targetProject = _multipleProjects.getProject(entity);

        let openUrl = '';
        if (targetProject) {
          openUrl = _multipleProjects.getUrlForProject(
            targetProject,
            typeof entityEditLink === 'string' ? { url: entityEditLink } : entityEditLink,
          );
        }
        const writableEntityText = config.entityType !== 'execution' ? ' and is read-only' : '';
        const message = `This ${entityLabel} doesn't belong to the currently selected project${writableEntityText}.`;
        const action = openUrl
          ? {
              url: `#${openUrl}`,
              label: `Open in "${targetProject!.name!}".`,
            }
          : undefined;

        showWarning(message, action);

        return true;
      }),
      map((result) => {
        const emptyUrls = ['', '/', '/login'];
        const previousUrl = _router.getCurrentNavigation()?.previousNavigation?.finalUrl?.toString().split('?')[0];
        const currentUrl = _router.url.split('?')[0];
        if (!result && emptyUrls.includes(previousUrl ?? currentUrl)) {
          return _router.parseUrl(_defaultPage());
        }
        return result;
      }),
    );
  };
