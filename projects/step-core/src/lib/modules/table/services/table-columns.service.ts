import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import {
  ColumnSettings,
  ScreenInput,
  ScreenInputColumnSettings,
  TableSettings,
  TableApiWrapperService,
} from '../../../client/step-client-module';
import { MatColumnDef } from '@angular/material/table';
import { TableColumnsConfig } from './table-columns-config.provider';
import { TableColumnsDefinitionService } from './table-columns-definition.service';
import { combineLatest, map, Observable, of, shareReplay, switchMap } from 'rxjs';
import { ColumnInfo } from '../types/column-info';
import { CustomCellApplySubPathPipe } from '../pipe/custom-cell-apply-sub-path.pipe';
import { Reloadable } from '../../basics/types/reloadable';
import { GlobalReloadService } from '../../basics/injectables/global-reload.service';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';

enum VisibilityState {
  HIDDEN,
  VISIBLE,
}

export enum PlacePosition {
  LEFT = 'left',
  RIGHT = 'right',
}

interface DefaultSettings {
  tableSettings: TableSettings;
  actionColumnsIds: string[];
  entityTableRemoteId?: string;
}

@Injectable()
export class TableColumnsService implements Reloadable, OnDestroy {
  private _tableApi = inject(TableApiWrapperService);
  private _columnsConfig = inject(TableColumnsConfig, { optional: true });
  private _columnsDefinition = inject(TableColumnsDefinitionService);
  private _globalReload = inject(GlobalReloadService);

  private defaultVisibleScreenColumns?: Set<string> = !!this._columnsConfig?.entityScreenDefaultVisibleFields
    ? new Set(this._columnsConfig?.entityScreenDefaultVisibleFields)
    : undefined;

  readonly hasConfig = !!this._columnsConfig;
  readonly remoteColumnsScreenId = this._columnsConfig?.entityScreenId;
  readonly entityScreenSubPath = this._columnsConfig?.entityScreenSubPath;
  readonly customColumnOptions = this._columnsConfig?.customColumnOptions;

  private readonly entityTableRemoteId = signal(
    !this._columnsConfig?.entityTableRemoteId ? undefined : new String(this._columnsConfig.entityTableRemoteId),
  );
  private readonly settingsReloadVersion = signal(0);

  private readonly defaultSettings = computed(() => {
    const entityTableRemoteId = this.entityTableRemoteId()?.toString?.();
    const contentColumns = this._columnsDefinition.contentColumns() ?? [];
    const remoteColumnsDefinitions = this._columnsDefinition.customRemoteColumns?.()?.displayColumns() ?? [];

    const infoDictionary = contentColumns
      .reduce((res, col) => [...res, ...col.columnInfos], [] as ColumnInfo[])
      .reduce(
        (res, item) => {
          res[item.columnId] = item;
          return res;
        },
        {} as Record<string, ColumnInfo>,
      );

    const mainColumnsDefinitions = contentColumns.filter((col) => !col.isActionColumn && !col.isTrailingColumn);

    const trailingColumnsDefinitions = contentColumns.filter((col) => !col.isActionColumn && col.isTrailingColumn);

    const actionColumnsDefinitions = contentColumns.filter((col) => col.isActionColumn);

    let columnSettingList = mainColumnsDefinitions
      .reduce((res, col) => [...res, ...col.columnDefinitions], [] as MatColumnDef[])
      .map((col, i) => this.createStandardColumnSettings(col, i, infoDictionary));

    const remoteColumns = remoteColumnsDefinitions.map((screenInput, i) =>
      this.createScreenInputColumnSettings(screenInput, columnSettingList.length + i),
    );

    columnSettingList = [...columnSettingList, ...remoteColumns];

    // By default only: the saved settings keep the position the user gives them
    const trailingColumns = trailingColumnsDefinitions
      .reduce((res, col) => [...res, ...col.columnDefinitions], [] as MatColumnDef[])
      .map((col, i) => this.createStandardColumnSettings(col, columnSettingList.length + i, infoDictionary));

    columnSettingList = [...columnSettingList, ...trailingColumns];

    const actionsColumns = actionColumnsDefinitions
      .reduce((res, col) => [...res, ...col.columnDefinitions], [] as MatColumnDef[])
      .map((col, i) => this.createStandardColumnSettings(col, columnSettingList.length + i, infoDictionary));

    columnSettingList = [...columnSettingList, ...actionsColumns];

    const tableSettings: TableSettings = { columnSettingList };
    const actionColumnsIds = actionsColumns.map((col) => col.columnId!);

    return { tableSettings, actionColumnsIds, entityTableRemoteId };
  });

  private readonly defaultSettings$ = toObservable(this.defaultSettings);

  private readonly remoteSettingsRequest$ = toObservable(
    computed(() => ({
      entityTableRemoteId: this.entityTableRemoteId()?.toString?.(),
      settingsReloadVersion: this.settingsReloadVersion(),
    })),
  );

  private readonly fetchedRemoteSettings$ = this.remoteSettingsRequest$.pipe(
    switchMap(({ entityTableRemoteId }) => {
      if (!entityTableRemoteId) {
        return of(undefined);
      }
      return this._tableApi.getTableSettings(entityTableRemoteId);
    }),
    shareReplay(1),
    takeUntilDestroyed(),
  );

  private readonly remoteSettings$ = combineLatest([this.defaultSettings$, this.fetchedRemoteSettings$]).pipe(
    map(([defaultSettings, remoteTableSettings]) => {
      if (!defaultSettings?.entityTableRemoteId) {
        return defaultSettings.tableSettings;
      }
      return this.mergeSettings(remoteTableSettings, defaultSettings.tableSettings, defaultSettings.actionColumnsIds);
    }),
    shareReplay(1),
    takeUntilDestroyed(),
  );

  private readonly hasChangesInternal = signal(false);
  readonly hasChanges = this.hasChangesInternal.asReadonly();

  private readonly isInitializedInternal = signal(false);
  readonly isInitialized = this.isInitializedInternal.asReadonly();

  private originalSettings?: TableSettings;
  private readonly settings = signal<TableSettings | undefined>(undefined);

  readonly hiddenColumns = computed(() =>
    this.prepareColumns(this.settings()?.columnSettingList, VisibilityState.HIDDEN),
  );
  readonly visibleColumns = computed(() =>
    this.prepareColumns(this.settings()?.columnSettingList, VisibilityState.VISIBLE),
  );

  constructor() {
    this._globalReload.register(this);
  }

  ngOnDestroy(): void {
    this._globalReload.unRegister(this);
  }

  initialize(): void {
    this.remoteSettings$.subscribe((settings) => {
      this.hasChangesInternal.set(false);
      this.isInitializedInternal.set(true);
      this.originalSettings = settings;
      this.settings.set(settings);
    });
  }

  reload(): void {
    this.settingsReloadVersion.update((value) => value + 1);
  }

  showColumn(columnId: string): void {
    if (this.visibleColumns().includes(columnId)) {
      return;
    }
    this.changeColumnVisibilityState(columnId, VisibilityState.VISIBLE);
  }

  hideColumn(columnId: string): void {
    if (this.hiddenColumns().includes(columnId)) {
      return;
    }
    this.changeColumnVisibilityState(columnId, VisibilityState.HIDDEN);
  }

  moveColumn(column: string, placeRelativeToColumn: string, placePosition: PlacePosition): void {
    if (!this._columnsConfig?.entityTableRemoteId) {
      return;
    }
    const settings = this.settings();
    let columns = [...(settings?.columnSettingList ?? [])];
    columns.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

    const columnToMove = columns.find((col) => col.columnId === column);
    if (!columnToMove) {
      return;
    }
    columns = columns.filter((col) => col !== columnToMove);
    let relativeIndex = columns.findIndex((col) => col.columnId === placeRelativeToColumn);
    if (relativeIndex < 0) {
      return;
    }
    if (placePosition === PlacePosition.RIGHT) {
      relativeIndex++;
    }
    if (relativeIndex >= columns.length) {
      columns.push(columnToMove);
    } else {
      columns.splice(relativeIndex, 0, columnToMove);
    }

    columns.forEach((col, i) => (col.position = i));
    this.settings.set({ ...settings });
    this.hasChangesInternal.set(true);
  }

  saveSettingsForScope(scope: string[] = []): void {
    if (!this.hasChangesInternal() || !this._columnsConfig?.entityTableRemoteId) {
      return;
    }
    const tableSettings = this.settings();
    this._tableApi
      .saveTableSettings(this._columnsConfig.entityTableRemoteId, { tableSettings, scope })
      .subscribe(() => {
        this.originalSettings = this.settings();
        this.hasChangesInternal.set(false);
      });
  }

  resetSettings(): void {
    if (!this.hasChanges()) {
      return;
    }
    this.settings.set(this.originalSettings);
    this.hasChangesInternal.set(false);
  }

  private createStandardColumnSettings(
    matColDef: MatColumnDef,
    position: number,
    infoDictionary?: Record<string, ColumnInfo>,
  ): ColumnSettings {
    const info = infoDictionary?.[matColDef.name];
    const columnId = info?.columnId ?? matColDef.name;
    const visible = info ? !info.isHiddenByDefault : true;

    return {
      columnId,
      position,
      visible,
      type: 'step.plugins.table.settings.ColumnSettings',
    };
  }

  private createScreenInputColumnSettings(screenInput: ScreenInput, position: number): ScreenInputColumnSettings {
    return {
      columnId: CustomCellApplySubPathPipe.transform(screenInput.input!.id!, this.entityScreenSubPath),
      position,
      visible: !!this.defaultVisibleScreenColumns?.has(screenInput.input!.id!),
      type: 'step.plugins.table.settings.ScreenInputColumnSettings',
      screenInput,
    };
  }

  private prepareColumns(columns: ColumnSettings[] = [], visibility: VisibilityState): string[] {
    const cols = columns.filter((col) => (visibility === VisibilityState.VISIBLE ? col.visible : !col.visible));
    cols.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    return cols.map((col) => col.columnId!);
  }

  private changeColumnVisibilityState(columnId: string, visibility: VisibilityState): void {
    if (!this._columnsConfig?.entityTableRemoteId) {
      return;
    }
    const tableSettings = this.settings();
    const columnSettingList = [...(tableSettings?.columnSettingList ?? [])];
    const columnIndex = columnSettingList.findIndex((col) => col.columnId === columnId);
    if (columnIndex < 0) {
      return;
    }

    columnSettingList[columnIndex] = {
      ...columnSettingList[columnIndex],
      visible: visibility === VisibilityState.VISIBLE,
    };
    this.settings.set({ ...tableSettings, columnSettingList });
    this.hasChangesInternal.set(true);
  }

  private mergeSettings(
    remoteTableSettings: TableSettings | undefined,
    defaultTableSettings: TableSettings,
    actionColumnIds: string[],
  ): TableSettings {
    if (!remoteTableSettings) {
      return defaultTableSettings;
    }

    const defaultColumnKeys = new Set((defaultTableSettings.columnSettingList ?? []).map((col) => col.columnId));
    const actionColumnKeys = new Set(actionColumnIds);

    /*
      Remove columns from settings, that was deleted
      Also remove action columns from remote settings, because remote settings position might be wrong
      in case if new custom columns have been added
     */
    const columnSettingList = (remoteTableSettings.columnSettingList ?? [])
      .filter((col) => defaultColumnKeys.has(col.columnId) && !actionColumnKeys.has(col.columnId!))
      .map((col) => ({ ...col }));

    /*
      Add new columns at their default positions and shift the saved positions accordingly.
      This keeps hardcoded columns from being pushed after columns persisted in the BE
    */
    const removeColumnsKey = new Set(columnSettingList.map((col) => col.columnId));
    const columnsToAdd = (defaultTableSettings.columnSettingList ?? []).filter(
      (col) => !removeColumnsKey.has(col.columnId),
    );

    columnSettingList.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    columnSettingList.forEach((col, i) => (col.position = i));
    columnsToAdd
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .forEach((colToAdd) => {
        const insertPosition = Math.min(colToAdd.position ?? columnSettingList.length, columnSettingList.length);
        columnSettingList.forEach((col) => {
          const position = col.position ?? 0;
          if (position >= insertPosition) {
            col.position = position + 1;
          }
        });
        columnSettingList.push({ ...colToAdd, position: insertPosition });
      });

    return {
      ...remoteTableSettings,
      columnSettingList,
    };
  }
}
