import { inject, Injectable } from '@angular/core';
import { TableRequestData } from '../shared/table-request-data';
import { TableResponseGeneric } from '../shared/table-response-generic';
import { catchError, map, Observable, pipe, tap } from 'rxjs';
import {
  AsyncTasksService,
  AsyncTaskStatusResource,
  type TableSettings,
  TableSettingsRequest,
  TablesService,
} from '../../generated';
import { pollAsyncTask, AsyncTaskStatus } from '../../async-task/async-task.module';
import { HttpClient } from '@angular/common/http';
import { FileDownloaderService } from '../../../modules/basics/injectables/file-downloader.service';

import { HttpOverrideResponseInterceptorService } from '../../augmented/services/http-override-response-interceptor.service';
import { rethrowTableRegexError } from '../shared/table-regex-error';

interface TableQueryOptions {
  includeGlobalEntities?: boolean;
  handleRegexErrors?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class TableApiWrapperService {
  private _httpClient = inject(HttpClient);
  private _tables = inject(TablesService);
  private readonly _errorOverride = inject(HttpOverrideResponseInterceptorService);
  private _asyncTaskService = inject(AsyncTasksService);
  private _fileDownloader = inject(FileDownloaderService);

  private proceedAsyncRequest = pipe(
    pollAsyncTask(this._asyncTaskService),
    map((status: AsyncTaskStatusResource) => {
      if (!status?.result?.id) {
        throw 'Invalid attachment id';
      }
      return status.result;
    }),
    tap((resource) => this.downloadDatasource(resource.id!, resource.resourceName!)),
    map((resourse) => resourse.id!),
  );

  getTableSettings(tableName: string): Observable<TableSettings> {
    return this._tables.getTableSettings(tableName);
  }

  saveTableSettings(tableName: string, tableSettingsRequest: TableSettingsRequest): Observable<TableSettings> {
    return this._tables.saveTableSettings(tableName, tableSettingsRequest);
  }

  requestTable<T>(
    tableId: string,
    tableRequest: TableRequestData,
    options: boolean | TableQueryOptions = true,
  ): Observable<TableResponseGeneric<T>> {
    const { includeGlobalEntities = true, handleRegexErrors } =
      typeof options === 'boolean' ? { includeGlobalEntities: options } : options;
    if (handleRegexErrors) {
      this._errorOverride.overrideInterceptor(catchError(rethrowTableRegexError));
    }
    const response$ = this._tables.request(tableId, includeGlobalEntities, tableRequest) as Observable<
      TableResponseGeneric<T>
    >;
    return handleRegexErrors ? response$.pipe(catchError(rethrowTableRegexError)) : response$;
  }

  exportTable(tableId: string, tableRequest: TableRequestData, fields: string[]): Observable<AsyncTaskStatus> {
    return this._tables.createExport(tableId, { tableRequest, fields });
  }

  exportAsCSV(tableId: string, fields: string[], tableRequest: TableRequestData = {}): Observable<string> {
    return this.exportTable(tableId, tableRequest, fields).pipe(this.proceedAsyncRequest);
  }

  exportAsCSVByUrl(url: string): Observable<string> {
    return this._httpClient.get(url).pipe(this.proceedAsyncRequest);
  }

  private downloadDatasource(id: string, fileName: string): void {
    const url = `rest/resources/${id}/content`;
    this._fileDownloader.download(url, fileName);
  }
}
