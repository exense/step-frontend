import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { fakeAsync, flushMicrotasks, TestBed, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, throwError } from 'rxjs';
import {
  provideTestStepApi,
  TableApiWrapperService,
  TableRequestData,
  TableResponseGeneric,
} from '../../client/step-client-module';
import { StepBasicsModule } from '../basics/step-basics.module';
import { MemoryStorage } from '../basics/types/memory-storage';
import { LOCAL_STORAGE, MEMORY_STORAGE, SESSION_STORAGE } from '../basics/types/storage.token';
import { REPOSITORY_PARAMETERS } from '../repository-parameters';
import { StepMaterialModule } from '../step-material/step-material.module';
import { ItemsPerPageService } from './services/items-per-page.service';
import { STORE_ALL, tablePersistenceConfigProvider } from './services/table-persistence-config.provider';
import { TableStorageService } from './services/table-storage.service';
import { TableLocalDataSource } from './shared/table-local-data-source';
import { TableRemoteDataSource } from './shared/table-remote-data-source';
import { TableModule } from './table.module';

interface ExecutionRow {
  id: string;
  description: string;
  user: string;
}

type Column = 'Description' | 'User' | 'ID';
type Mode = 'Text' | 'Regex';

const rows: ExecutionRow[] = [
  { id: 'run', description: 'TestCase (Day 2)', user: 'a.b' },
  { id: 'run-copy', description: 'TestCase (Day 2) retry', user: 'A-B' },
  { id: 'another-day', description: 'TestCase (Day 2) separate', user: 'charlie' },
  { id: 'run-other', description: 'TestCase Day 2', user: 'other' },
  { id: 'path', description: 'Suite 2\\3 report', user: 'other' },
  { id: 'no-path', description: 'Suite 23 report', user: 'other' },
  { id: 'stable', description: 'Stable', user: 'other' },
  { id: 'draft', description: 'Build [draft', user: 'other' },
];

@Component({
  selector: 'step-execution-filter-acceptance-table',
  imports: [TableModule, StepMaterialModule, StepBasicsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [tablePersistenceConfigProvider('textFilterAcceptance', STORE_ALL)],
  template: `
    <step-table [dataSource]="dataSource">
      <ng-container matColumnDef="description" stepSearchCol>
        <th mat-header-cell *matHeaderCellDef>Description</th>
        <td mat-cell *matCellDef="let row">{{ row.description }}</td>
      </ng-container>
      <ng-container matColumnDef="user" stepSearchCol>
        <th mat-header-cell *matHeaderCellDef>User</th>
        <td mat-cell *matCellDef="let row">{{ row.user }}</td>
      </ng-container>
      <ng-container matColumnDef="id" stepSearchCol>
        <step-input-filter *stepSearchCellDef stepFilterConnect [useRegex]="false" />
        <th mat-header-cell *matHeaderCellDef>ID</th>
        <td mat-cell *matCellDef="let row">{{ row.id }}</td>
      </ng-container>
    </step-table>
  `,
})
class ExecutionFilterAcceptanceTable {
  private readonly _route = inject(ActivatedRoute);
  private readonly _tableApi = inject(TableApiWrapperService);

  protected readonly dataSource = this.createDataSource();

  private createDataSource(): TableLocalDataSource<ExecutionRow> | TableRemoteDataSource<ExecutionRow> {
    if (this._route.snapshot.data['source'] === 'custom') {
      return new TableLocalDataSource(rows, {
        searchPredicates: { description: (row, value) => row.description.split(' ').length === Number(value) },
      });
    }
    return new TableRemoteDataSource<ExecutionRow>('executions', this._tableApi, {
      description: 'description',
      user: 'user',
      id: 'id',
    });
  }
}

@Component({
  selector: 'step-execution-filter-acceptance-other-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: 'Execution details',
})
class ExecutionDetailsPage {}

function respondToTableRequest(
  _tableId: string,
  request: TableRequestData,
): Observable<TableResponseGeneric<ExecutionRow>> {
  try {
    const predicates = (request.filters ?? []).flatMap((filter) => {
      if (!('field' in filter) || !('value' in filter) || !filter.field || typeof filter.value !== 'string') {
        return [];
      }
      const field = filter.field as keyof ExecutionRow;
      const value = filter.value;
      if ('regex' in filter && filter.regex) {
        const pattern = new RegExp(value, 'i');
        return [(row: ExecutionRow) => pattern.test(row[field])];
      }
      return [(row: ExecutionRow) => row[field] === value];
    });
    const data = rows.filter((row) => predicates.every((matches) => matches(row)));
    return of({ data, recordsFiltered: data.length, recordsTotal: rows.length });
  } catch (error) {
    return throwError(() => error);
  }
}

describe('SED-3233 remote table text filter acceptance', () => {
  const requestTable = jest.fn(respondToTableRequest);
  let harness: RouterTestingHarness;
  let router: Router;

  function settle(): void {
    harness.detectChanges();
    tick(500);
    harness.detectChanges();
    tick(500);
    harness.detectChanges();
  }

  function navigate(url: string): void {
    void router.navigateByUrl(url);
    flushMicrotasks();
    settle();
  }

  function table(): HTMLTableElement {
    return harness.routeNativeElement!.querySelector('table')!;
  }

  function columnIndex(column: Column): number {
    return Array.from(table().rows[0].cells).findIndex((header) => header.textContent!.trim() === column);
  }

  function filterCell(column: Column): HTMLTableCellElement {
    return table().rows[1].cells[columnIndex(column)];
  }

  function textbox(column: Column): HTMLInputElement {
    return filterCell(column).querySelector<HTMLInputElement>('input[type="text"], [role="textbox"]')!;
  }

  function visible(column: Column): string[] {
    const index = columnIndex(column);
    const tableRows = table().rows;
    return Array.from(tableRows)
      .filter((row) => row.cells[index]?.tagName === 'TD' && row.cells.length === tableRows[0].cells.length)
      .map((row) => row.cells[index].textContent!.trim());
  }

  function search(column: Column, value: string): void {
    const field = textbox(column);
    field.focus();
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    settle();
  }

  function modeTrigger(column: Column): HTMLElement | undefined {
    textbox(column).focus();
    settle();
    const buttons = 'button, [role="button"]';
    return [
      ...Array.from(filterCell(column).querySelectorAll<HTMLElement>(buttons)),
      ...Array.from(document.body.querySelectorAll<HTMLElement>(buttons)),
    ].find((button) => {
      const label = button.textContent?.trim() ?? '';
      return /^(?:Text|Regex)\b/i.test(label) && button.getAttribute('role') !== 'switch';
    });
  }

  function expectMode(column: Column, mode: Mode): void {
    const trigger = modeTrigger(column);
    expect(trigger).toBeDefined();
    expect(trigger!.textContent).toMatch(new RegExp(`\\b${mode}\\b`));
  }

  function selectMode(column: Column, mode: Mode): void {
    const trigger = modeTrigger(column);
    expect(trigger).toBeDefined();
    trigger!.click();
    settle();
    const choice = Array.from(
      document.body.querySelectorAll<HTMLElement>('button, [role="menuitem"], [role="menuitemradio"], [role="option"]'),
    ).find((element) => {
      const label = element.getAttribute('aria-label') ?? element.textContent!;
      const description = mode === 'Text' ? 'Find these characters anywhere.' : 'Match a regular expression.';
      return label.trim() === mode || element.textContent!.includes(description);
    });
    expect(choice).toBeDefined();
    choice!.click();
    settle();
  }

  function fieldFeedback(column: Column): string {
    const cell = filterCell(column);
    const descriptions = Array.from(cell.querySelectorAll('[aria-describedby], [aria-errormessage]')).flatMap(
      (element) => {
        const ids = `${element.getAttribute('aria-describedby') ?? ''} ${element.getAttribute('aria-errormessage') ?? ''}`;
        return ids
          .trim()
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '');
      },
    );
    return [cell.textContent ?? '', ...descriptions].join(' ').replace(/\s+/g, ' ').trim();
  }

  beforeEach(fakeAsync(() => {
    requestTable.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'remote', component: ExecutionFilterAcceptanceTable },
          { path: 'custom', component: ExecutionFilterAcceptanceTable, data: { source: 'custom' } },
          { path: 'details', component: ExecutionDetailsPage },
        ]),
        provideTestStepApi(),
        provideHttpClientTesting(),
        provideLocationMocks(),
        provideNoopAnimations(),
        { provide: SESSION_STORAGE, useFactory: () => new MemoryStorage() },
        { provide: LOCAL_STORAGE, useFactory: () => new MemoryStorage() },
        { provide: MEMORY_STORAGE, useFactory: () => new MemoryStorage() },
        { provide: REPOSITORY_PARAMETERS, useValue: [] },
        {
          provide: TableApiWrapperService,
          useValue: { requestTable, getTableSettings: () => of({ columnSettingList: [] }) },
        },
        {
          provide: ItemsPerPageService,
          useValue: { getItemsPerPage: () => of([20]), getDefaultPageSizeItem: () => of(20) },
        },
      ],
    });
    router = TestBed.inject(Router);
    RouterTestingHarness.create().then((created) => (harness = created));
    flushMicrotasks();
  }));

  afterEach(() => harness.fixture.destroy());

  it('AC-1 escapes literal input once in remote regex queries', fakeAsync(() => {
    navigate('/remote');
    search('Description', '(day 2');
    expect(requestTable.mock.lastCall?.[1].filters).toEqual([{ field: 'description', value: '\\(day 2', regex: true }]);
    expect(visible('Description')).toEqual(['TestCase (Day 2)', 'TestCase (Day 2) retry', 'TestCase (Day 2) separate']);
    search('Description', '2\\3');
    expect(requestTable.mock.lastCall?.[1].filters).toEqual([{ field: 'description', value: '2\\\\3', regex: true }]);
    expect(visible('Description')).toEqual(['Suite 2\\3 report']);
  }));

  it('AC-3 reapplies the same input in Text and Regex on /remote', fakeAsync(() => {
    navigate('/remote');
    search('User', 'a.b');
    expect(visible('User')).toEqual(['a.b']);
    selectMode('User', 'Regex');
    expect(textbox('User').value).toBe('a.b');
    expect(visible('User')).toEqual(['a.b', 'A-B']);
    selectMode('User', 'Text');
    expect(textbox('User').value).toBe('a.b');
    expect(visible('User')).toEqual(['a.b']);
  }));

  it('AC-4 shows no rows or error message for an invalid regex and recovers in Text mode', fakeAsync(() => {
    navigate(`/remote?tq_description=${encodeURIComponent('rx[Stable]')}`);
    expect(visible('Description')).toEqual(['Stable']);
    const requestsBeforeInvalid = requestTable.mock.calls.length;
    search('Description', '[');
    expect(textbox('Description').value).toBe('[');
    expect(requestTable.mock.calls.length).toBe(requestsBeforeInvalid);
    expect(visible('Description')).toEqual([]);
    expect(textbox('Description').getAttribute('aria-invalid')).toBe('true');
    expect(fieldFeedback('Description')).not.toMatch(/invalid|rejected|error|last valid/i);
    selectMode('User', 'Regex');
    search('User', '(');
    selectMode('Description', 'Text');
    expect(visible('Description')).toEqual([]);
    search('User', '');
    expect(textbox('Description').value).toBe('[');
    expect(fieldFeedback('Description')).not.toMatch(/invalid|rejected|error|last valid/i);
    expect(visible('Description')).toEqual(['Build [draft']);

    search('Description', 'Stable');
    selectMode('Description', 'Regex');
    selectMode('User', 'Regex');
    search('User', 'other');
    expect(visible('Description')).toEqual(['Stable']);
    const tableApi = TestBed.runInInjectionContext(() => new TableApiWrapperService());
    requestTable.mockImplementationOnce((...args: Parameters<TableApiWrapperService['requestTable']>) =>
      tableApi.requestTable<ExecutionRow>(...args),
    );
    search('Description', 'Suite');
    const http = TestBed.inject(HttpTestingController);
    http
      .expectOne('rest/table/executions?includeGlobalEntities=true')
      .flush('ERROR: invalid regular expression', { status: 500, statusText: 'Internal Server Error' });
    settle();
    http.verify();
    expect(visible('Description')).toEqual([]);
    expect(textbox('Description').getAttribute('aria-invalid')).toBe('true');
    expect(fieldFeedback('Description')).not.toMatch(/invalid|rejected|error|last valid/i);
    expect(textbox('User').getAttribute('aria-invalid')).toBeNull();
    selectMode('Description', 'Text');
    expect(visible('Description')).toEqual(['Suite 2\\3 report', 'Suite 23 report']);
    expect(fieldFeedback('Description')).not.toMatch(/invalid|rejected|error/i);

    selectMode('Description', 'Regex');
    search('Description', 'no such execution');
    expect(visible('Description')).toEqual([]);
    expect(textbox('Description').getAttribute('aria-invalid')).toBeNull();
    search('Description', 'Stable');
    expect(visible('Description')).toEqual(['Stable']);
  }));

  it('AC-5 restores both raw inputs, modes and rows after navigation and from a shared link alone', fakeAsync(() => {
    const userPattern = '^(a.b|other)$';
    navigate('/remote');
    selectMode('User', 'Regex');
    search('User', userPattern);
    search('Description', '(day 2');

    const expectRestoredFilters = (): void => {
      expect(textbox('Description').value).toBe('(day 2');
      expect(textbox('User').value).toBe(userPattern);
      expect(visible('Description')).toEqual(['TestCase (Day 2)', 'TestCase (Day 2) retry']);
      expectMode('Description', 'Text');
      expectMode('User', 'Regex');
    };
    const sharedLink = router.url;
    expect(router.parseUrl(sharedLink).queryParams).toMatchObject({
      tq_description: 'txt[(day 2]',
      tq_user: 'rx[^(a.b|other)$]',
    });
    expectRestoredFilters();

    navigate('/details');
    navigate('/remote');
    expectRestoredFilters();

    navigate('/details');
    TestBed.inject(SESSION_STORAGE).clear();
    TestBed.inject(LOCAL_STORAGE).clear();
    TestBed.inject(MEMORY_STORAGE).clear();
    navigate(sharedLink);
    expectRestoredFilters();
  }));

  it('AC-5 restores saved regex objects and distinguishes Text and Regex links', fakeAsync(() => {
    const pattern = 'a.b';
    const storage = TestBed.inject(TableStorageService);
    storage.setItem('textFilterAcceptance_SEARCH', JSON.stringify({ user: { value: pattern, regex: true } }));
    navigate('/remote');
    expect(textbox('User').value).toBe(pattern);
    expect(visible('User')).toEqual(['a.b', 'A-B']);
    expectMode('User', 'Regex');

    navigate('/details');
    storage.clear();
    navigate(`/remote?tq_user=${encodeURIComponent('r[a.b]')}`);
    expect(textbox('User').value).toBe(pattern);
    expect(visible('User')).toEqual(['a.b', 'A-B']);
    expectMode('User', 'Regex');

    navigate(`/remote?tq_user=${encodeURIComponent('r[(a.b)]')}`);
    expect(textbox('User').value).toBe('(a.b)');
    expect(visible('User')).toEqual(['a.b', 'A-B']);
    expectMode('User', 'Regex');

    navigate(`/remote?tq_user=${encodeURIComponent('txt[a.b]')}`);
    expect(visible('User')).toEqual(['a.b']);
    expectMode('User', 'Text');

    navigate('/details');
    storage.clear();
    navigate(`/remote?tq_user=${encodeURIComponent('rx[a.b]')}`);
    expect(textbox('User').value).toBe(pattern);
    expect(visible('User')).toEqual(['a.b', 'A-B']);
    expectMode('User', 'Regex');
  }));

  it('AC-5 keeps the mode on clear until the table is reopened and drops the cleared filter from saved state and URL', fakeAsync(() => {
    navigate('/remote?tq_user=rx%5Ba.b%5D');
    expect(visible('User')).toEqual(['a.b', 'A-B']);
    search('User', '');
    expect(visible('User')).toEqual(rows.map((row) => row.user));
    expect(router.parseUrl(router.url).queryParams['tq_user']).toBeUndefined();
    expectMode('User', 'Regex');
    navigate('/details');
    navigate('/remote');
    expect(textbox('User').value).toBe('');
    expectMode('User', 'Text');
  }));

  it('AC-1 scope preserves explicitly exact remote IDs and custom local matching', fakeAsync(() => {
    navigate('/remote');
    search('ID', 'run');
    expect(requestTable.mock.lastCall?.[1].filters).toEqual([{ field: 'id', value: 'run', regex: false }]);
    expect(visible('ID')).toEqual(['run']);
    search('ID', 'ru');
    expect(visible('ID')).toEqual([]);

    navigate('/details');
    TestBed.inject(TableStorageService).clear();
    navigate('/custom');
    search('Description', '1');
    expect(visible('Description')).toEqual(['Stable']);
  }));
});
