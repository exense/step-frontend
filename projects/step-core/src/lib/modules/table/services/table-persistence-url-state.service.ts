import { TablePersistenceStateService } from './table-persistence-state.service';
import { DestroyRef, ErrorHandler, inject, Injectable } from '@angular/core';
import { SearchValue } from '../shared/search-value';
import {
  ActivatedRoute,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Params,
  Router,
} from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TABLE_PERSISTENCE_URL_PARAMS_SERIALIZERS } from './table-persistence-url-params-serializer.token';
import { ArrayFilterCondition } from '../shared/array-filter-condition';
import { FilterCondition } from '../shared/filter-condition';
import { FilterConditionType } from '../shared/filter-condition-type.enum';
import { TextFilterCondition, TextFilterConditionSource } from '../shared/text-filter-condition';
import { QUERY_PARAMS_CLEANUP_NAVIGATION } from '../../routing/injectables/navigator-query-params-cleanup.service';

export const TABLE_QUERY_PREFIX = 'tq_';

export type ColumnFilterKind = 'text' | 'local-text' | 'array';

@Injectable()
export class TablePersistenceUrlStateService extends TablePersistenceStateService {
  private _activatedRoute = inject(ActivatedRoute);
  private _router = inject(Router);
  private _destroyRef = inject(DestroyRef);
  private _errorHandler = inject(ErrorHandler);
  private _urlParamsSerializers = inject(TABLE_PERSISTENCE_URL_PARAMS_SERIALIZERS);

  private isSearchRestoreRequired = false;
  private readonly storagePath = this.currentRouterUrlPath;
  private previousQueryParams = this._activatedRoute.snapshot.queryParams;
  private pendingTableQueryParams?: Params;
  private isUrlUpdateScheduled = false;
  private readonly columnFilters = new Map<string, { kind: ColumnFilterKind; connections: number }>();
  private readonly unconnectedUrlFilters = new Map<string, { value?: SearchValue; raw: string }>();

  private get currentRouterUrlPath(): string {
    const url = this._router.parseUrl(this._router.url);
    url.queryParams = {};
    url.fragment = null;
    return this._router.serializeUrl(url);
  }

  override initialize(): void {
    super.initialize();

    this._router.events.pipe(takeUntilDestroyed(this._destroyRef)).subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.handleNavigationEnd();
      }
      if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationError ||
        event instanceof NavigationSkipped
      ) {
        this.scheduleUrlUpdate();
      }
    });
  }

  private handleNavigationEnd(): void {
    if (!this.canStoreSearch) {
      return;
    }
    if (this.storagePath !== this.currentRouterUrlPath) {
      this.isSearchRestoreRequired = true;
      return;
    }

    const queryParams = this._activatedRoute.snapshot.queryParams;
    const previousQueryParams = this.previousQueryParams;
    this.previousQueryParams = queryParams;
    const navigationInfo = this._router.lastSuccessfulNavigation?.extras.info;
    const isSearchRestoreRequired = this.isSearchRestoreRequired;
    this.isSearchRestoreRequired = false;

    if (navigationInfo === this) {
      return;
    }
    if (
      navigationInfo === QUERY_PARAMS_CLEANUP_NAVIGATION ||
      (isSearchRestoreRequired && !this.hasUrlSearch(queryParams))
    ) {
      this.setUrlSearch(super.getSearch());
    } else if (isSearchRestoreRequired || this.hasUrlSearchChanged(previousQueryParams, queryParams)) {
      this.triggerExternalSearchChange(this.getUrlSearch(queryParams));
    }
  }

  override getSearch(): Record<string, SearchValue> {
    if (!this.canStoreSearch) {
      return {};
    }
    if (this.hasUrlSearch(this._activatedRoute.snapshot.queryParams)) {
      const urlSearch = this.getUrlSearch(this._activatedRoute.snapshot.queryParams);
      super.saveSearch(urlSearch);
      return urlSearch;
    }

    const storedSearch = super.getSearch();
    this.setUrlSearch(storedSearch);
    return storedSearch;
  }

  override saveSearch(search: Record<string, SearchValue>): void {
    if (!this.canStoreSearch) {
      return;
    }
    this.setUrlSearch(search);
    super.saveSearch(search);
  }

  connectColumnFilter(
    column: string,
    kind: ColumnFilterKind,
    search: Record<string, SearchValue>,
  ): { search: Record<string, SearchValue>; disconnect: () => void } {
    let connection = this.columnFilters.get(column);
    if (connection?.kind === kind) {
      connection.connections++;
    } else {
      connection = { kind, connections: 1 };
      this.columnFilters.set(column, connection);
      search = this.restoreColumnFilter(column, kind, search);
    }
    const disconnect = (): void => {
      if (--connection.connections === 0 && this.columnFilters.get(column) === connection) {
        this.columnFilters.delete(column);
      }
    };
    return { search, disconnect };
  }

  private restoreColumnFilter(
    column: string,
    kind: ColumnFilterKind,
    search: Record<string, SearchValue>,
  ): Record<string, SearchValue> {
    const urlFilter = this.unconnectedUrlFilters.get(column);
    this.unconnectedUrlFilters.delete(column);
    const currentValue = search[column];
    const urlSource =
      urlFilter && urlFilter.value === currentValue ? this.getCompactTextFilterSource(urlFilter.raw, kind) : undefined;
    if (kind === 'array' && urlSource && !(currentValue instanceof ArrayFilterCondition)) {
      const restoredSearch = { ...search };
      delete restoredSearch[column];
      return restoredSearch;
    }
    if (kind === 'text' || kind === 'local-text') {
      if (urlSource) {
        const restoredSearch = { ...search };
        if (urlSource.value) {
          restoredSearch[column] = this._filterConditionFactory.textFilterCondition(urlSource);
        } else {
          delete restoredSearch[column];
        }
        return restoredSearch;
      }
      if (this.isLegacyRegex(currentValue)) {
        return {
          ...search,
          [column]: this._filterConditionFactory.textFilterCondition({
            value: currentValue.value,
            mode: kind === 'local-text' ? 'text' : 'regex',
          }),
        };
      }
    }
    return search;
  }

  private getUrlSearch(queryParams: Params): Record<string, SearchValue> {
    this.unconnectedUrlFilters.clear();
    const result = Object.entries(queryParams).reduce(
      (res, [key, value]) => {
        const tableKey = this.getTableKey(key);
        if (!tableKey) {
          return res;
        }
        const tableValue = this.parseUrlValue(tableKey, value);
        if (!tableValue) {
          return res;
        }
        res[tableKey] = tableValue;
        return res;
      },
      {} as Record<string, SearchValue>,
    );
    return result;
  }

  private setUrlSearch(search: Record<string, SearchValue>): void {
    const tableQueryParams = Object.entries(search).reduce((res, [key, searchValue]) => {
      const urlKey = this.getUrlKey(key);
      const urlValue = this.convertToUrlValue(searchValue);
      if (urlValue) {
        res[urlKey] = urlValue;
      }
      return res;
    }, {} as Params);

    this.pendingTableQueryParams = tableQueryParams;
    this.scheduleUrlUpdate();
  }

  private convertToUrlValue(searchValue: SearchValue): string {
    // Compound filters keep their type in the URL so their query can be restored even when the column is hidden.
    if (
      searchValue instanceof TextFilterCondition &&
      searchValue.filterConditionType === FilterConditionType.TEXT &&
      !searchValue.isEmpty()
    ) {
      const { value, mode } = searchValue.sourceObject;
      return mode === 'regex' ? `rx[${value}]` : `txt[${value}]`;
    }
    const serializer = this._urlParamsSerializers.find((item) => item.isValueMatchForSerialize(searchValue))!;

    return serializer.serialize(searchValue);
  }

  private parseUrlValue(column: string, value: unknown): SearchValue | undefined {
    if (typeof value !== 'string') {
      return undefined;
    }
    const decoded = this.deserializeUrlParam(value);
    const kind = this.columnFilters.get(column)?.kind;
    const source = this.getCompactTextFilterSource(value, kind);
    if (kind === 'array' && (source || decoded instanceof TextFilterCondition)) {
      return decoded instanceof ArrayFilterCondition ? decoded : undefined;
    }
    if (!source) {
      return decoded;
    }
    if (kind === 'text' || kind === 'local-text') {
      return source.value ? this._filterConditionFactory.textFilterCondition(source) : undefined;
    }
    this.unconnectedUrlFilters.set(column, { value: decoded, raw: value });
    return decoded;
  }

  private deserializeUrlParam(value: string): SearchValue | undefined {
    const serializer = this._urlParamsSerializers.find((item) => item.isValueMatchForDeserialize(value))!;
    const deserialized = serializer.deserialize(value);
    return deserialized instanceof FilterCondition ? this._filterConditionFactory.create(deserialized) : deserialized;
  }

  private getCompactTextFilterSource(value: string, kind?: ColumnFilterKind): TextFilterConditionSource | undefined {
    if (!value.endsWith(']')) {
      return undefined;
    }
    if (value.startsWith('rx[')) {
      return { value: value.slice(3, -1), mode: 'regex' };
    }
    if (value.startsWith('txt[')) {
      return { value: value.slice(4, -1), mode: 'text' };
    }
    if (value.startsWith('r[')) {
      return { value: value.slice(2, -1), mode: kind === 'local-text' ? 'text' : 'regex' };
    }
    return undefined;
  }

  private isLegacyRegex(searchValue?: SearchValue): searchValue is { regex: true; value: string } {
    return (
      !!searchValue &&
      typeof searchValue !== 'string' &&
      !(searchValue instanceof FilterCondition) &&
      searchValue.regex === true &&
      !!searchValue.value
    );
  }

  private hasUrlSearch(queryParams: Params): boolean {
    const keys = Object.keys(queryParams);
    return keys.some((key) => this.isTableKey(key));
  }

  private hasUrlSearchChanged(previous: Params, current: Params): boolean {
    const keys = new Set([...Object.keys(previous), ...Object.keys(current)].filter((key) => this.isTableKey(key)));
    return [...keys].some((key) => previous[key] !== current[key]);
  }

  private getUrlKey(key: string): string {
    return `${TABLE_QUERY_PREFIX}${key}`;
  }

  private isTableKey(key: string): boolean {
    return key.startsWith(TABLE_QUERY_PREFIX);
  }

  private getTableKey(key: string): string | undefined {
    if (!this.isTableKey(key)) {
      return undefined;
    }
    return key.replace(TABLE_QUERY_PREFIX, '');
  }

  private scheduleUrlUpdate(): void {
    if (!this.pendingTableQueryParams || this.isUrlUpdateScheduled || this._destroyRef.destroyed) {
      return;
    }
    this.isUrlUpdateScheduled = true;
    void Promise.resolve().then(() => {
      this.isUrlUpdateScheduled = false;
      this.updateUrl();
    });
  }

  private updateUrl(): void {
    if (this._destroyRef.destroyed || !this.pendingTableQueryParams || this._router.getCurrentNavigation()) {
      return;
    }
    if (this.storagePath !== this.currentRouterUrlPath) {
      this.pendingTableQueryParams = undefined;
      return;
    }

    const queryParams = { ...this._activatedRoute.snapshot.queryParams };
    Object.keys(queryParams)
      .filter((key) => this.isTableKey(key))
      .forEach((key) => delete queryParams[key]);
    Object.assign(queryParams, this.pendingTableQueryParams);
    this.pendingTableQueryParams = undefined;
    const url = this._router.createUrlTree([], {
      relativeTo: this._activatedRoute,
      queryParams,
      preserveFragment: true,
    });
    if (this._router.serializeUrl(url) === this._router.url) {
      return;
    }
    void this._router
      .navigateByUrl(url, { replaceUrl: true, info: this })
      .catch((error: unknown) => this._errorHandler.handleError(error));
  }
}
