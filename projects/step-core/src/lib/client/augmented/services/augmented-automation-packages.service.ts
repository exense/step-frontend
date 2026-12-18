import { inject, Injectable } from '@angular/core';
import {
  AsyncTaskStatusTableBulkOperationReport,
  AutomationPackage,
  AutomationPackagesService,
  ExecutiontTaskParameters,
  Plan,
  TableBulkOperationRequest,
  TableParameters,
} from '../../generated';
import {
  StepDataSource,
  TableApiWrapperService,
  TableCollectionFilter,
  TableRemoteDataSourceFactoryService,
} from '../../table';
import { map, Observable, of, OperatorFunction, tap } from 'rxjs';
import { CompareCondition } from '../../../modules/basics/types/compare-condition.enum';
import { HttpClient, HttpEvent, HttpHeaders } from '@angular/common/http';
import { uploadWithProgress } from '../shared/pipe-operators';
import { catchError } from 'rxjs/operators';
import { HttpOverrideResponseInterceptor } from '../shared/http-override-response-interceptor';
import { HttpOverrideResponseInterceptorService } from './http-override-response-interceptor.service';
import { HttpRequestContextHolderService } from './http-request-context-holder.service';
import { Keyword } from '../shared/keyword';
import { extendTableBulkOperationRequest } from '../shared/extend-table-bulk-operation-request';
import { downloadFile } from '../shared/download-file';

export interface AutomationPackageParams {
  id?: string;
  apMavenSnippet?: string;
  apResourceId?: string;
  apLibraryMavenSnippet?: string;
  apLibraryResourceId?: string;
  versionName?: string;
  activationExpression?: string;
  allowUpdateOfOtherPackages?: boolean;
  plansAttributes?: Partial<Plan>;
  functionsAttributes?: Partial<Keyword>;
  tokenSelectionCriteria?: any;
  executeFunctionsLocally?: boolean;
  dependenciesProjectName?: string;
}

export interface AutomationPackageResourceParams {
  id?: string;
  resourceType: string;
  mavenSnippet?: string;
  resourceFile?: File;
  managedLibraryName?: string;
}

export const AUTOMATION_PACKAGE_TABLE_PARAMS_TYPE = 'step.automation.packages.AutomationPackageTableParameters';

/**
 * The type of the table parameters naming an automation package, for the tables of plans, keywords, parameters and
 * resources. They then also return the entities of the dependencies of this automation package.
 */
export const AUTOMATION_PACKAGE_SCOPED_TABLE_PARAMS_TYPE = 'step.core.table.AutomationPackageScopedTableParameters';

export type AutomationPackageTableParameters = TableParameters & {
  includeDependencies: boolean;
  /**
   * The automation package whose dependencies are shown, ignored with includeDependencies
   */
  automationPackageId?: string;
};

@Injectable({
  providedIn: 'root',
})
export class AugmentedAutomationPackagesService
  extends AutomationPackagesService
  implements HttpOverrideResponseInterceptor
{
  static readonly AUTOMATION_PACKAGE_TABLE_ID = 'automationPackages';
  /**
   * The table parameters showing the automation package dependencies too. Without them, the table hides them
   */
  static readonly INCLUDING_DEPENDENCIES_TABLE_PARAMS: TableParameters =
    Object.freeze<AutomationPackageTableParameters>({
      type: AUTOMATION_PACKAGE_TABLE_PARAMS_TYPE,
      includeDependencies: true,
    });

  private _http = inject(HttpClient);
  private _tableRest = inject(TableApiWrapperService);
  private _dataSourceFactory = inject(TableRemoteDataSourceFactoryService);
  private _interceptorOverride = inject(HttpOverrideResponseInterceptorService);
  private _requestContextHolder = inject(HttpRequestContextHolderService);

  private cachedAutomationPackage?: AutomationPackage;

  clearCache(): void {
    this.cachedAutomationPackage = undefined;
  }

  overrideInterceptor(override: OperatorFunction<HttpEvent<any>, HttpEvent<any>>): this {
    this._interceptorOverride.overrideInterceptor(override);
    return this;
  }

  override bulkDeleteAutomationPackageResource(
    requestBody?: TableBulkOperationRequest,
    filter?: string,
  ): Observable<AsyncTaskStatusTableBulkOperationReport> {
    return super.bulkDeleteAutomationPackageResource(extendTableBulkOperationRequest(requestBody, filter));
  }

  override bulkRefreshAutomationPackageResource(
    requestBody?: TableBulkOperationRequest,
    filter?: string,
  ): Observable<AsyncTaskStatusTableBulkOperationReport> {
    return super.bulkRefreshAutomationPackageResource(extendTableBulkOperationRequest(requestBody, filter));
  }

  createDataSource(): StepDataSource<AutomationPackage> {
    return this._dataSourceFactory.createDataSource(AugmentedAutomationPackagesService.AUTOMATION_PACKAGE_TABLE_ID, {
      name: 'attributes.name',
      fileName: 'customFields.automationPackageFileName',
      libraryName: 'automationPackageLibraryResourceObj.attributes.name',
      actions: '',
    });
  }

  searchByIDs(ids: string[]): Observable<AutomationPackage[]> {
    const idsFilter: TableCollectionFilter = {
      collectionFilter: {
        type: CompareCondition.OR,
        children: ids.map((expectedValue) => ({
          type: CompareCondition.EQUALS,
          field: 'id',
          expectedValue,
        })),
      },
    };

    return this._tableRest
      .requestTable<ExecutiontTaskParameters>(AugmentedAutomationPackagesService.AUTOMATION_PACKAGE_TABLE_ID, {
        filters: [idsFilter],
        tableParameters: AugmentedAutomationPackagesService.INCLUDING_DEPENDENCIES_TABLE_PARAMS,
      })
      .pipe(map((response) => response.data));
  }

  searchPackageIDsByName(packageName: string): Observable<string[]> {
    return this._tableRest
      .requestTable<AutomationPackage>(AugmentedAutomationPackagesService.AUTOMATION_PACKAGE_TABLE_ID, {
        filters: [
          {
            field: 'attributes.name',
            value: packageName,
            regex: true,
          },
        ],
        tableParameters: AugmentedAutomationPackagesService.INCLUDING_DEPENDENCIES_TABLE_PARAMS,
      })
      .pipe(
        map((response) => response?.data ?? []),
        map((packages) => packages.map((item) => item.id).filter((id) => !!id) as string[]),
        catchError((err) => {
          console.log(err);
          return of([]);
        }),
      );
  }

  getAutomationPackageCached(id: string): Observable<AutomationPackage> {
    if (this.cachedAutomationPackage && this.cachedAutomationPackage.id === id) {
      return of(this.cachedAutomationPackage);
    }
    return super.getAutomationPackage(id).pipe(
      tap((automationPackage) => {
        this.cachedAutomationPackage = automationPackage;
      }),
    );
  }

  createOrUpdateAutomationPackageResource({
    id,
    resourceType,
    resourceFile,
    mavenSnippet,
    managedLibraryName,
  }: AutomationPackageResourceParams): ReturnType<typeof uploadWithProgress> {
    const url = !id ? 'rest/automation-packages/resources' : `rest/automation-packages/resources/${id}`;

    const body = new FormData();
    body.set('resourceType', resourceType);
    if (resourceFile) {
      body.set('file', resourceFile);
    } else if (mavenSnippet) {
      body.set('mavenSnippet', mavenSnippet);
    }

    if (managedLibraryName) {
      if (!id) {
        body.set('managedLibraryName', managedLibraryName);
      } else {
        body.set('newManagedLibraryName', managedLibraryName);
      }
    }

    const headers = new HttpHeaders({ enctype: 'multipart/form-data' });

    const request$ = this._http.request(
      'POST',
      url,
      this._requestContextHolder.decorateRequestOptions({
        headers,
        body,
        observe: 'events',
        responseType: 'arraybuffer',
        reportProgress: true,
      }),
    );

    return uploadWithProgress(request$);
  }

  private getDownloadAutomationPackageResourceUrl(apId: string, path: string, inline?: boolean): string {
    let result = `rest/automation-packages/ap-resources/content?apId=${encodeURIComponent(apId)}&path=${encodeURIComponent(path)}`;
    if (inline) {
      result += '&inline=true';
    }
    return result;
  }

  downloadAutomationPackageResource(apId: string, path: string, fileName: string): void {
    const url = this.getDownloadAutomationPackageResourceUrl(apId, path);
    downloadFile(url, fileName);
  }

  automationPackageCreateOrUpdate({
    id,
    apMavenSnippet,
    apResourceId,
    versionName,
    activationExpression,
    apLibraryMavenSnippet,
    apLibraryResourceId,
    allowUpdateOfOtherPackages,
    plansAttributes,
    functionsAttributes,
    tokenSelectionCriteria,
    executeFunctionsLocally,
    dependenciesProjectName,
  }: AutomationPackageParams): ReturnType<typeof uploadWithProgress> {
    const method = !!id ? 'PUT' : 'POST';
    let url = 'rest/automation-packages';
    if (!!id) {
      url = `${url}/${id}`;
    }

    const body = new FormData();

    if (apMavenSnippet) {
      body.set('apMavenSnippet', apMavenSnippet);
    } else if (apResourceId) {
      body.set('apResourceId', apResourceId);
    }

    if (apLibraryMavenSnippet) {
      body.set('apLibraryMavenSnippet', apLibraryMavenSnippet);
    } else if (apLibraryResourceId) {
      body.set('apLibraryResourceId', apLibraryResourceId);
    }

    if (plansAttributes?.attributes) {
      body.set('plansAttributes', JSON.stringify(plansAttributes!.attributes));
    }
    if (functionsAttributes?.attributes) {
      body.set('functionsAttributes', JSON.stringify(functionsAttributes!.attributes));
    }
    if (tokenSelectionCriteria && !executeFunctionsLocally) {
      body.set('tokenSelectionCriteria', JSON.stringify(tokenSelectionCriteria));
    }
    if (executeFunctionsLocally) {
      body.set('executeFunctionsLocally', JSON.stringify(executeFunctionsLocally));
    }
    if (dependenciesProjectName) {
      body.set('dependenciesProjectName', dependenciesProjectName);
    }

    if (versionName) {
      body.set('versionName', versionName);
    }
    if (activationExpression) {
      body.set('activationExpr', activationExpression);
    }
    if (allowUpdateOfOtherPackages) {
      body.set('allowUpdateOfOtherPackages', 'true');
    }

    let headers: HttpHeaders;
    headers = new HttpHeaders({ enctype: 'multipart/form-data' });

    const request$ = this._http.request(
      method,
      url,
      this._requestContextHolder.decorateRequestOptions({
        headers,
        body,
        observe: 'events',
        responseType: 'arraybuffer',
        reportProgress: true,
      }),
    );

    return uploadWithProgress(request$);
  }
}
