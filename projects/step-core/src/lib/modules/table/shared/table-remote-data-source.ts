import { CollectionViewer } from '@angular/cdk/collections';
import { signal, untracked } from '@angular/core';
import {
  BehaviorSubject,
  catchError,
  concat,
  debounceTime,
  distinctUntilChanged,
  EMPTY,
  filter,
  finalize,
  map,
  Observable,
  of,
  shareReplay,
  startWith,
  Subject,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';
import {
  OQLFilter,
  SortDirection,
  StepDataSourceReloadOptions,
  TableApiWrapperService,
  TableParameters,
  TableRequestData,
  TableRequestFilter,
  TableResponseGeneric,
} from '../../../client/step-client-module';
import { TableDataSource, TableFilterOptions, TableGetDataOptions } from './table-data-source';
import { SearchValue } from './search-value';
import { FilterCondition } from './filter-condition';
import { RequestContainer } from '../types/request-container';
import { TableRegexError } from '../../../client/table/shared/table-regex-error';
import { TextFilterCondition } from './text-filter-condition';

interface RemoteTableRequest extends RequestContainer<TableRequestData> {
  regexPatterns?: ReadonlyMap<string, string>;
  filterContext?: string;
}

export class TableRequestInternal {
  columns: string[];
  searchBy?: { column: string; value: SearchValue }[];
  orderBy?: { column: string; order: 'asc' | 'desc' }[];
  start?: number;
  length?: number;
  filter?: string;
  calculateCounts?: boolean;
  params?: TableParameters;

  constructor(data?: Partial<TableRequestInternal>) {
    this.columns = data?.columns || [];
    this.searchBy = data?.searchBy || [];
    this.orderBy = data?.orderBy || undefined;
    this.start = data?.start || undefined;
    this.length = data?.length || undefined;
    this.filter = data?.filter || undefined;
    this.params = data?.params || undefined;
    this.calculateCounts = data?.calculateCounts || undefined;
  }
}

const convertFilter = (field: string, searchValue: SearchValue): Array<TableRequestFilter | undefined> => {
  if (!searchValue) {
    return [undefined];
  }

  if (typeof searchValue === 'string') {
    return [{ field, value: searchValue, regex: false }];
  }

  if (searchValue instanceof FilterCondition) {
    return searchValue.toRequestFilter(field);
  }

  const value: string = searchValue?.value || '';
  const regex: boolean = searchValue?.regex || false;

  if (!value) {
    return [undefined];
  }

  return [{ field, value, regex }];
};

const convertTableRequest = (req: TableRequestInternal): TableRequestData => {
  const columns = req.columns ?? [];
  const result: TableRequestData = {
    skip: req.start || 0,
    limit: req.length || 10,
    calculateCounts: req.calculateCounts ?? true,
  };

  const filters = (req.searchBy || [])
    .map(({ column, value }) => convertFilter(column, value))
    .reduce((result, filters) => [...result, ...filters], [])
    .filter((x) => !!x) as TableRequestFilter[];

  if (filters.length > 0) {
    result.filters = filters;
  }

  if (req.orderBy) {
    result.sort = req.orderBy.map(({ column, order }) => ({
      field: column,
      direction: order === 'asc' ? SortDirection.ASCENDING : SortDirection.DESCENDING,
    }));
  } else if (columns.length > 0) {
    result.sort = [
      {
        field: columns[0],
        direction: SortDirection.ASCENDING,
      },
    ];
  }

  if (req.filter) {
    const oql: OQLFilter = { oql: req.filter };
    result.filters = !!result.filters ? [...result.filters, oql] : [oql];
  }

  if (req.params) {
    result.tableParameters = req.params;
  }

  return result;
};

export class TableRemoteDataSource<T> implements TableDataSource<T> {
  private _terminator$ = new Subject<void>();
  private inProgressInternal$ = new BehaviorSubject<boolean>(false);
  readonly inProgress$ = this.inProgressInternal$.pipe(distinctUntilChanged());
  private isSharable = false;
  private isSkipOngoingRequest?: boolean;
  private currentRequestTerminator$?: Subject<void>;
  private requestRef$?: Observable<TableResponseGeneric<T> | null>;
  private lastSuccessfulQuery?: RemoteTableRequest;
  private readonly invalidRegexFilterCount$ = new BehaviorSubject(0);
  private readonly regexRejection = signal<{ request?: TableRequestData; columns: Set<string> } | undefined>(undefined);
  private _request$ = new BehaviorSubject<RemoteTableRequest | undefined>(undefined);
  private readonly remoteResponses$ = this._request$.pipe(
    tap((x) => {
      this.isSkipOngoingRequest = false;
      const rejection = untracked(this.regexRejection);
      if (rejection && rejection.request !== x?.request) {
        this.regexRejection.set(undefined);
      }
    }),
    filter((x) => !!x),
    tap((x) => {
      if (x.immediateHideProgress) {
        this.inProgressInternal$.next(false);
      }

      if (!x.hideProgress) {
        this.inProgressInternal$.next(true);
      }
    }),
    debounceTime(200),
    switchMap((x) => {
      if (!x.isForce && this.requestRef$) {
        // return the current request
        return this.requestRef$;
      }

      const isProgressTriggered = !x.hideProgress;

      this.terminateCurrentRequest();
      this.inProgressInternal$.next(isProgressTriggered);
      this.currentRequestTerminator$ = new Subject();
      this.requestRef$ = this.doRequest(x).pipe(
        finalize(() => {
          if (isProgressTriggered) {
            this.inProgressInternal$.next(false);
          }
          this.requestRef$ = undefined;
        }),
        takeUntil(this.currentRequestTerminator$),
        // 1. shareReplay is required, when the current requires is returning
        // without shareReplay the new api call will be initiated
        // 2. currentRequestTerminator$ is required to stop the current request explicitly
        // when the new one is created
        shareReplay(1),
      );

      return isProgressTriggered ? concat(of(undefined), this.requestRef$) : this.requestRef$;
    }),
  );
  private readonly _response$ = this.invalidRegexFilterCount$.pipe(
    map((count) => count > 0),
    distinctUntilChanged(),
    switchMap((invalid) => {
      if (!invalid) {
        return this.remoteResponses$;
      }
      this.terminateCurrentRequest();
      this.isSkipOngoingRequest = false;
      this.inProgressInternal$.next(false);
      return of(null);
    }),
    startWith(undefined),
    shareReplay(1),
    filter(() => !this.isSkipOngoingRequest),
    takeUntil(this._terminator$),
  );
  readonly data$: Observable<T[]> = this._response$.pipe(map((r) => r?.data || []));

  readonly totalFiltered$ = this._response$.pipe(map((r) => (r === undefined ? null : r?.recordsFiltered || 0)));
  readonly hasNext$ = this._response$.pipe(map((r) => r?.hasNext || false));
  readonly forceNavigateToFirstPage$ = this._response$.pipe(
    map((r) => {
      const recordsInPage = (r?.data || []).length;
      const recordsFiltered = r?.recordsFiltered || 0;
      return recordsFiltered > 0 && recordsInPage === 0;
    }),
    filter((forceNavigate) => forceNavigate === true),
  );

  private filters: Record<string, SearchValue> = {};

  constructor(
    readonly tableId: string,
    private _rest: TableApiWrapperService,
    private _requestColumnsMap: Record<string, string | string[]>,
    private _filters?: Record<string, string | string[] | SearchValue>,
    private _options?: {
      includeGlobalEntities?: boolean;
    },
  ) {
    if (_filters) {
      for (const key in _filters) {
        const filter = _filters[key];
        if (filter instanceof Array) {
          if (filter.length === 1) {
            this.filters[key] = filter[0];
          } else {
            this.filters[key] = { value: `(${filter.join('|')})`, regex: true };
          }
        } else {
          this.filters[key] = filter;
        }
      }
    }
  }

  connect(collectionViewer: CollectionViewer): Observable<T[]> {
    return this.data$;
  }

  disconnect(collectionViewer: CollectionViewer): void {
    if (!this.isSharable) {
      this.destroy();
    }
  }

  sharable(): this {
    this.isSharable = true;
    return this;
  }

  registerInvalidRegexFilter(): () => void {
    this.invalidRegexFilterCount$.next(this.invalidRegexFilterCount$.value + 1);
    return () => this.invalidRegexFilterCount$.next(this.invalidRegexFilterCount$.value - 1);
  }

  destroy(): void {
    this.invalidRegexFilterCount$.complete();
    this.lastSuccessfulQuery = undefined;
    this.regexRejection.set(undefined);
    this.inProgressInternal$.complete();
    this._request$.complete();
    this._terminator$.next();
    this._terminator$.complete();
    this.terminateCurrentRequest();
  }

  private terminateCurrentRequest(): void {
    this.currentRequestTerminator$?.next?.();
    this.currentRequestTerminator$?.complete?.();
    this.currentRequestTerminator$ = undefined;
    this.requestRef$ = undefined;
  }

  isRegexFilterRejected(column: string): boolean {
    return this.regexRejection()?.columns.has(column) ?? false;
  }

  private doRequest(query: RemoteTableRequest): Observable<TableResponseGeneric<T> | null> {
    const options = query.regexPatterns?.size
      ? { includeGlobalEntities: this._options?.includeGlobalEntities, handleRegexErrors: true }
      : this._options?.includeGlobalEntities;
    return this._rest.requestTable<T>(this.tableId, query.request!, options).pipe(
      tap(() => {
        this.lastSuccessfulQuery = query;
        this.regexRejection.set(undefined);
      }),
      catchError((error: unknown) => {
        if (query.request !== this._request$.value?.request) {
          return EMPTY;
        }
        if (!query.regexPatterns?.size || !(error instanceof TableRegexError)) {
          this.lastSuccessfulQuery = undefined;
          this.regexRejection.set(undefined);
          return of(null);
        }
        const previous =
          this.lastSuccessfulQuery?.filterContext === query.filterContext ? this.lastSuccessfulQuery : undefined;
        const patterns = [...query.regexPatterns];
        const changed = patterns.filter(([column, pattern]) => previous?.regexPatterns?.get(column) !== pattern);
        const columns = new Set((changed.length ? changed : patterns).map(([column]) => column));
        this.regexRejection.set({ request: query.request, columns });
        return of(null);
      }),
    );
  }

  private createInternalRequestObject({ params, filter, search }: TableFilterOptions = {}): TableRequestInternal {
    if (Object.keys(this.filters).length > 0) {
      search = { ...(search || {}), ...this.filters };
    }

    const tableRequest: TableRequestInternal = new TableRequestInternal({
      columns: Object.values(this._requestColumnsMap).reduce((res: string[], value: string | string[]) => {
        const items: string[] = value instanceof Array ? value : [value];
        return res.concat(items);
      }, []) as string[],
      searchBy: Object.entries(search ?? {}).map(([name, value]) => {
        const col = this._requestColumnsMap[name] ?? name;
        const column = col instanceof Array ? col[0] : col;
        return { column, value };
      }),
    });

    if (filter) {
      tableRequest.filter = filter;
    }

    if (params) {
      tableRequest.params = params;
    }

    return tableRequest;
  }

  getTableData(options?: TableGetDataOptions): void;
  getTableData(req: TableRequestInternal, isForce?: boolean): void;
  getTableData(reqOrOptions: TableRequestInternal | TableGetDataOptions | undefined, isForce?: boolean): void {
    if (reqOrOptions instanceof TableRequestInternal) {
      const req = convertTableRequest(reqOrOptions);
      this._request$.next({ request: req, isForce });
      return;
    }

    let {
      page,
      sort,
      search,
      params,
      filter,
      calculateCounts,
      isForce: isForceOptions,
      hideProgress,
      immediateHideProgress,
    } = (reqOrOptions || {}) as TableGetDataOptions;

    const tableRequest = this.createInternalRequestObject({ search, filter, params });

    if (page) {
      tableRequest.start = page.pageIndex * page.pageSize;
      tableRequest.length = page.pageSize;
    }

    const order = sort?.direction;
    if (order) {
      const col = this._requestColumnsMap[sort!.active];
      if (!col) {
        tableRequest.orderBy = undefined;
      } else if (col instanceof Array) {
        tableRequest.orderBy = col.map((column) => ({ column, order }));
      } else {
        tableRequest.orderBy = [{ column: col, order }];
      }
    }

    if (calculateCounts !== undefined) {
      tableRequest.calculateCounts = calculateCounts;
    }

    const request = convertTableRequest(tableRequest);
    const regexPatterns = new Map<string, string>();
    const otherFilters: Record<string, SearchValue> = {};
    for (const [column, condition] of Object.entries({ ...search, ...this.filters })) {
      if (condition instanceof TextFilterCondition) {
        if (condition.sourceObject.mode === 'regex' && !condition.isEmpty()) {
          regexPatterns.set(column, condition.sourceObject.value);
        }
      } else {
        otherFilters[column] = condition;
      }
    }
    this._request$.next({
      request,
      isForce: isForceOptions,
      hideProgress,
      immediateHideProgress,
      regexPatterns,
      filterContext: JSON.stringify([params, filter, otherFilters]),
    });
  }

  setColumnMap(key: string, value: string): void {
    this._requestColumnsMap[key] = value;
  }

  reload(reloadOptions?: StepDataSourceReloadOptions): void {
    let val = this._request$.value;
    if (!val?.request) {
      val = { request: convertTableRequest(this.createInternalRequestObject()) };
    }
    val.hideProgress = reloadOptions?.hideProgress;
    val.immediateHideProgress = reloadOptions?.immediateHideProgress;
    val.isForce = reloadOptions?.isForce;
    this._request$.next(val);
  }

  getFilterRequest(options?: TableFilterOptions): TableRequestData | undefined {
    if (!options?.search && !options?.filter && !options?.params) {
      return undefined;
    }
    return convertTableRequest(this.createInternalRequestObject(options));
  }

  exportAsCSV(fields: string[], params?: TableParameters): void {
    const request = new TableRequestInternal({
      ...(this._request$.value?.request || {}),
      params,
    });

    const tableRequest = convertTableRequest(request);
    delete tableRequest.skip;
    delete tableRequest.limit;

    this._rest.exportAsCSV(this.tableId, fields, tableRequest).subscribe();
  }

  getCurrentRequest(): TableRequestData | undefined {
    const request = this._request$?.value?.request;
    if (!request) {
      return undefined;
    }
    return {
      ...request,
      filters: request?.filters?.map?.((filter) => ({ ...filter })),
      sort: !!request.sort ? [...request.sort] : undefined,
      tableParameters: !!request.tableParameters ? { ...request.tableParameters } : undefined,
    };
  }

  skipOngoingRequest(): void {
    this.isSkipOngoingRequest = true;
  }
}
