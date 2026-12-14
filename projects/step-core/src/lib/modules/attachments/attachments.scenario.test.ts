/** @jest-environment-options {"settings":{"disableIframePageLoading":true}} */
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { DebugElement, getDebugNode, NO_ERRORS_SCHEMA } from '@angular/core';
import { HttpContext } from '@angular/common/http';
import { MatTooltip } from '@angular/material/tooltip';
import { By } from '@angular/platform-browser';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { EMPTY, of, Subject } from 'rxjs';
import { MarkdownComponent } from 'ngx-markdown';
import * as ace from 'ace-builds';
import {
  AttachmentMeta,
  HttpRequestContextHolderService,
  provideTestStepApi,
  SKIP_CONNECTION_RETRY,
  StreamingAttachmentMeta,
  UserService,
  WsFactoryService,
} from '../../client/step-client-module';
import { AuthService } from '../auth';
import { AttachmentPreviewListComponent } from './components/attachment-preview-list/attachment-preview-list.component';
import { AttachmentDialogComponent } from './components/attachment-dialog/attachment-dialog.component';
import { AttachmentUtilsService } from './injectables/attachment-utils.service';
import { AttachmentType } from './types/attachment-type.enum';
import { FILE_TYPES } from '../basics/types/file-types';

const MARKER = 'STEP-ATTACHMENT-VIEWER-SAMPLE';
const STREAM_TYPE = 'step.attachments.StreamingAttachmentMeta';

function completed(name: string, mimeType?: string): StreamingAttachmentMeta {
  return {
    id: name,
    name,
    mimeType,
    type: STREAM_TYPE,
    status: 'COMPLETED',
    currentNumberOfLines: mimeType?.startsWith('text/') || mimeType === 'application/xml' ? 3 : undefined,
  };
}

describe('Keyword attachment previews and dialogs', () => {
  let fixture: ComponentFixture<AttachmentPreviewListComponent>;
  let http: HttpTestingController;
  let dialogs: MatDialog;
  let writeText: jest.Mock;
  let connect: jest.Mock;
  let channels: Map<string, Subject<unknown>>;
  let consoleError: jest.SpyInstance;

  beforeEach(async () => {
    const reportError = console.error;
    consoleError = jest.spyOn(console, 'error').mockImplementation((error: unknown, ...args: unknown[]) => {
      // Iframe navigation is disabled above; its sandbox and URL are asserted without network access.
      if (error instanceof DOMException && error.message.endsWith('Iframe page loading is disabled.')) {
        return;
      }
      reportError(error, ...args);
    });
    channels = new Map();
    connect = jest.fn((url: string) => {
      const data$ = new Subject<unknown>();
      channels.set(url, data$);
      return { data$, error$: EMPTY, send: jest.fn(), disconnect: jest.fn() };
    });
    writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    await TestBed.configureTestingModule({
      imports: [AttachmentPreviewListComponent],
      providers: [
        provideTestStepApi(),
        provideHttpClientTesting(),
        provideNoopAnimations(),
        { provide: AuthService, useValue: { hasRight: () => true, hasRight$: () => of(true) } },
        { provide: UserService, useValue: { getPreferences: () => of({ preferences: {} }) } },
        { provide: WsFactoryService, useValue: { connect } },
      ],
    })
      // The repository replaces the third-party Markdown renderer with an empty component in Jest.
      .overrideComponent(MarkdownComponent, { set: { inputs: ['data'] } })
      // The unrelated legacy tooltip host binding is not a DOM property in the JIT test environment.
      .overrideComponent(AttachmentPreviewListComponent, { add: { schemas: [NO_ERRORS_SCHEMA] } })
      .compileComponents();
    fixture = TestBed.createComponent(AttachmentPreviewListComponent);
    http = TestBed.inject(HttpTestingController);
    dialogs = TestBed.inject(MatDialog);
  });

  afterEach(fakeAsync(() => {
    dialogs.closeAll();
    tick();
    fixture.destroy();
    http.verify();
    consoleError.mockRestore();
  }));

  function showTiles(attachments: (AttachmentMeta | StreamingAttachmentMeta)[]): void {
    fixture.componentRef.setInput('attachments', attachments);
    fixture.detectChanges();
  }

  function openTile(index = 0): MatDialogRef<AttachmentDialogComponent> {
    const tile = fixture.nativeElement.querySelectorAll('step-attachment-preview')[index] as HTMLElement;
    tile.click();
    fixture.detectChanges();
    tick();
    const dialog = dialogs.openDialogs[0] as MatDialogRef<AttachmentDialogComponent>;
    dialog.componentRef!.changeDetectorRef.detectChanges();
    return dialog;
  }

  function action(dialog: MatDialogRef<AttachmentDialogComponent>, tooltip: string): HTMLButtonElement | undefined {
    const root = getDebugNode(dialog.componentRef!.location.nativeElement) as DebugElement;
    return root
      .queryAll(By.directive(MatTooltip))
      .find((element) => element.injector.get(MatTooltip).message === tooltip)?.nativeElement;
  }

  function sourceToggle(dialog: MatDialogRef<AttachmentDialogComponent>): HTMLButtonElement {
    return (action(dialog, 'View source') ??
      action(dialog, 'View rendered content') ??
      action(dialog, 'View rendered markdown'))!;
  }

  function editor(dialog: MatDialogRef<AttachmentDialogComponent>): ace.Ace.Editor {
    const element = dialog.componentRef!.location.nativeElement.querySelector('.text-attachment-container .ace_editor');
    expect(element).not.toBeNull();
    return ace.edit(element);
  }

  function loadText(id: string, content: string): void {
    const request = http.expectOne(`rest/streaming-resources/${id}/download?inline=true`);
    expect(request.request.responseType).toBe('text');
    request.flush(content);
    fixture.detectChanges();
    dialogs.openDialogs[0].componentRef!.changeDetectorRef.detectChanges();
  }

  it('keeps bounded streaming previews in keyword tiles and opens completed text in the read-only editor with Copy all', fakeAsync(() => {
    showTiles([completed('sample.txt', 'text/plain')]);
    channels.get('/streaming/download/sample.txt')!.next({
      '@': 'Status',
      resourceStatus: { transferStatus: 'COMPLETED', numberOfLines: 3 },
    });
    channels.get('/streaming/download/sample.txt')!.next({ '@': 'Lines', lines: [`${MARKER} txt\n`, 'second line\n'] });
    fixture.detectChanges();
    tick();
    expect(ace.edit(fixture.nativeElement.querySelector('.ace_editor')).getValue()).toContain(`${MARKER} txt`);

    const dialog = openTile();
    expect(dialog.componentRef!.location.nativeElement.querySelector('.text-attachment-container')).not.toBeNull();
    const content = `${MARKER} txt\nsecond line\nthird line\n`;
    loadText('sample.txt', content);
    expect(editor(dialog).getValue()).toBe(content);
    expect(editor(dialog).getReadOnly()).toBe(true);
    expect(sourceToggle(dialog)).toBeUndefined();
    action(dialog, 'Copy all')!.click();
    tick();
    expect(writeText).toHaveBeenCalledWith(content);
    expect(connect).toHaveBeenCalledTimes(1);
  }));

  it.each(['legacy', 'completed streaming'] as const)(
    'preserves one-shot request context when opening a %s text attachment',
    (kind) => {
      fakeAsync(() => {
        const attachment: AttachmentMeta =
          kind === 'legacy'
            ? {
                id: 'context.txt',
                name: 'context.txt',
                mimeType: 'text/plain',
                type: 'step.attachments.AttachmentMeta',
              }
            : completed('context.txt', 'text/plain');
        const url =
          kind === 'legacy'
            ? 'rest/resources/context.txt/content?inline=true'
            : 'rest/streaming-resources/context.txt/download?inline=true';
        fixture.componentRef.setInput('allowedTextPreviewAmount', 0);
        showTiles([attachment]);
        TestBed.inject(HttpRequestContextHolderService).addContextToUpcomingRequest(
          new HttpContext().set(SKIP_CONNECTION_RETRY, true),
        );

        for (const expectedContext of [true, false]) {
          const dialog = openTile();
          const request = http.expectOne(url);
          expect(request.request.context.get(SKIP_CONNECTION_RETRY)).toBe(expectedContext);
          expect(request.request.responseType).toBe('text');
          request.flush(MARKER);
          dialog.componentRef!.changeDetectorRef.detectChanges();
          expect(editor(dialog).getValue()).toBe(MARKER);
          dialog.close();
          tick();
        }
      })();
    },
  );

  it('renders completed HTML in the sandbox and toggles to its full source and back', fakeAsync(() => {
    showTiles([completed('sample.html', 'text/html')]);
    const dialog = openTile();
    const root: HTMLElement = dialog.componentRef!.location.nativeElement;
    const frame = root.querySelector('iframe');
    expect(frame).not.toBeNull();
    expect(frame!.getAttribute('sandbox')).toBe('');
    expect(frame!.getAttribute('src')).toBe('rest/streaming-resources/sample.html/download?inline=true');
    sourceToggle(dialog).click();
    dialog.componentRef!.changeDetectorRef.detectChanges();
    const content = `<h1>${MARKER} html</h1>`;
    loadText('sample.html', content);
    expect(editor(dialog).getValue()).toBe(content);
    expect(root.querySelector('iframe')).toBeNull();
    sourceToggle(dialog).click();
    dialog.componentRef!.changeDetectorRef.detectChanges();
    expect(root.querySelector('iframe')!.hasAttribute('sandbox')).toBe(true);
    expect(root.querySelector('step-rich-editor')).toBeNull();
  }));

  it('opens completed Markdown with generic MIME by extension and switches between renderer and source', fakeAsync(() => {
    showTiles([completed('octet.MD', 'application/octet-stream')]);
    const dialog = openTile();
    expect(dialog.componentInstance).toBeInstanceOf(AttachmentDialogComponent);
    const content = `# ${MARKER} octet\n- first\n- second\n`;
    loadText('octet.MD', content);
    const root: HTMLElement = dialog.componentRef!.location.nativeElement;
    expect(root.querySelector('markdown')).not.toBeNull();
    expect(root.querySelector('step-rich-editor')).toBeNull();
    sourceToggle(dialog).click();
    dialog.componentRef!.changeDetectorRef.detectChanges();
    expect(editor(dialog).getValue()).toBe(content);
    expect(root.querySelector('markdown')).toBeNull();
    sourceToggle(dialog).click();
    dialog.componentRef!.changeDetectorRef.detectChanges();
    expect(root.querySelector('markdown')).not.toBeNull();
  }));

  it('opens completed XML in the read-only XML editor without a render toggle', fakeAsync(() => {
    showTiles([completed('sample.xml', 'application/xml')]);
    const dialog = openTile();
    expect(dialog.componentRef!.location.nativeElement.querySelector('.text-attachment-container')).not.toBeNull();
    const content = `<sample>${MARKER} xml</sample>`;
    loadText('sample.xml', content);
    expect(editor(dialog).getValue()).toBe(content);
    expect(editor(dialog).session.getMode()).toMatchObject({ $id: 'ace/mode/xml' });
    expect(editor(dialog).getReadOnly()).toBe(true);
    expect(sourceToggle(dialog)).toBeUndefined();
    expect(action(dialog, 'Copy all')).toBeDefined();
  }));

  it('keeps live and failed text in the streaming viewer and prevents opening unfinished binary streams', fakeAsync(() => {
    for (const status of ['INITIATED', 'IN_PROGRESS', 'FAILED'] as const) {
      showTiles([{ ...completed('live.txt', 'text/plain'), status }]);
      const dialog = openTile();
      const root: HTMLElement = dialog.componentRef!.location.nativeElement;
      expect(root.querySelector('step-streaming-text')).not.toBeNull();
      expect(root.querySelector('.text-attachment-container')).toBeNull();
      expect(action(dialog, 'Copy all')).toBeUndefined();
      dialog.close();
      tick();
    }
    showTiles([{ ...completed('live.bin', 'application/octet-stream'), status: 'IN_PROGRESS' }]);
    (fixture.nativeElement.querySelector('step-attachment-preview') as HTMLElement).click();
    expect(dialogs.openDialogs).toHaveLength(0);
    http.expectNone((request) => request.url.includes('streaming-resources'));
  }));

  it('preserves media, trace, unknown-binary and legacy attachment routing while resolving completed generic types', () => {
    const utils = TestBed.inject(AttachmentUtilsService);
    const expectedTypes: [StreamingAttachmentMeta, AttachmentType][] = [
      [completed('sample.png', 'image/png'), AttachmentType.IMG],
      [completed('sample.mp4', 'video/mp4'), AttachmentType.VIDEO],
      [completed('sample.pdf', 'application/pdf'), AttachmentType.DEFAULT],
      [completed('trace.zip', FILE_TYPES.PLAYWRIGHT_TRACE.mimeType), AttachmentType.TRACE],
      [completed('sample.bin', 'application/octet-stream'), AttachmentType.DEFAULT],
      [completed('fallback.png', 'application/octet-stream'), AttachmentType.IMG],
      [completed('fallback.md'), AttachmentType.TEXT],
      [completed('sample.json', 'application/json'), AttachmentType.TEXT],
      [completed('sample.csv', 'text/csv'), AttachmentType.TEXT],
      [{ ...completed('empty.txt', 'text/plain'), currentNumberOfLines: 0 }, AttachmentType.TEXT],
    ];
    for (const [attachment, type] of expectedTypes) {
      expect(utils.determineAttachmentType(attachment, { forDialog: true })).toBe(type);
      expect(utils.getDownloadAttachmentUrl(attachment, true)).toBe(
        `rest/streaming-resources/${attachment.id}/download?inline=true`,
      );
    }
    const legacy = {
      id: 'legacy',
      name: 'legacy.txt',
      mimeType: 'text/plain',
      type: 'step.attachments.AttachmentMeta',
    };
    expect(utils.determineAttachmentType(legacy, { forDialog: true })).toBe(AttachmentType.TEXT);
    expect(utils.getDownloadAttachmentUrl(legacy, true)).toBe('rest/resources/legacy/content?inline=true');
    expect(
      utils.determineAttachmentType({ ...legacy, type: 'step.attachments.SkippedAttachmentMeta' }, { forDialog: true }),
    ).toBe(AttachmentType.SKIPPED);
  });
});
