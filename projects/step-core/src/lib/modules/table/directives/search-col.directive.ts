import { contentChild, Directive, effect, forwardRef, inject, input, untracked } from '@angular/core';
import { MatColumnDef } from '@angular/material/table';
import { SearchCellDefDirective } from './search-cell-def.directive';
import { SearchColBase } from './search-col-base';
import { SearchColumnAccessor } from '../shared/search-column-accessor';
import { TableRemoteDataSource } from '../shared/table-remote-data-source';
import { TablePartDatasourceDirective } from './table-part-datasource.directive';
import { TablePartSearchDirective } from './table-part-search.directive';

@Directive({
  selector: '[matColumnDef][stepSearchCol]',
  exportAs: 'SearchCol',
  providers: [
    {
      provide: SearchColumnAccessor,
      useExisting: forwardRef(() => SearchColDirective),
    },
  ],
  standalone: false,
})
export class SearchColDirective extends SearchColBase implements SearchColumnAccessor {
  private _matColumnDef = inject(MatColumnDef, { self: true });
  private readonly _tableDatasource = inject(TablePartDatasourceDirective, { optional: true });
  private readonly _tablePartSearch = inject(TablePartSearchDirective, { optional: true });
  private readonly searchCellDef = contentChild(SearchCellDefDirective);
  readonly searchCol = input<string>(undefined, { alias: 'stepSearchCol' });
  readonly isSearchDisabled = input<boolean>();

  get searchColumnName(): string {
    return untracked(this.searchCol) || this._matColumnDef.name;
  }

  get searchCell(): SearchCellDefDirective | undefined {
    return this.searchCellDef();
  }

  private readonly connectDefaultFilter = effect((onCleanup) => {
    const dataSource = this._tableDatasource?.dataSource();
    const searchDisabled = this.isSearchDisabled();
    const searchCell = this.searchCell;
    if (dataSource instanceof TableRemoteDataSource && !searchDisabled && !searchCell) {
      const disconnect = untracked(() => this._tablePartSearch?.connectColumnFilter(this.searchColumnName, 'text'));
      if (disconnect) {
        onCleanup(disconnect);
      }
    }
  });
}
