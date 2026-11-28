import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { CommonModule } from '@angular/common';
import { HTTP_INTERCEPTORS } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { EMPTY, of } from 'rxjs';
import {
  AbstractArtefact,
  ArtefactService,
  ArtefactTreeNode,
  AuthService,
  AugmentedInteractivePlanExecutionService,
  AugmentedPlansService,
  AugmentedScreenService,
  CommonEntitiesUrlsService,
  CallPlan,
  DialogsService,
  ErrorMessageHandlerService,
  ENTITY_ACCESS_DENIED_CODE,
  provideTestStepApi,
  FunctionActionsService,
  KeywordsService,
  IDE_MODE,
  LOCAL_STORAGE,
  PlanContext,
  PlanContextApiService,
  PlanEditorService,
  PlanOpenService,
  PlansService,
  SCREEN_WIDTH,
  TreeStateService,
  PlanReferencePolicyService,
  PlanTreeComponent,
  DRAG_DROP_EXPORTS,
  TableModule,
  StepMaterialModule,
  StepIconsModule,
  HasRightPipe,
  TableApiWrapperService,
  ItemsPerPageService,
  REPOSITORY_PARAMETERS,
} from '@exense/step-core';
import { MatDialog } from '@angular/material/dialog';
import { PlanEditorBaseComponent } from './components/plan-editor-base/plan-editor-base.component';
import { PlanCommonTreeEditorFormComponent } from './components/plan-common-tree-editor-form/plan-common-tree-editor-form.component';
import { PlanArtefactListComponent } from './components/plan-artefact-list/plan-artefact-list.component';
import { PlanNodesDragPreviewComponent } from './components/plan-nodes-drag-preview/plan-nodes-drag-preview.component';
import { ArtefactDropInfoPipe } from './pipes/artefact-drop-info.pipe';
import { PlanAlertsComponent } from './components/plan-alerts/plan-alerts.component';
import { StepBasicsModule, ViewRegistryService } from '@exense/step-core';
import { HttpErrorInterceptor } from '../_common/interceptors/http-error.interceptor';
import { HttpErrorLoggerService } from '../_common/injectables/http-error-logger.service';

function context(id: string): PlanContext {
  return {
    id,
    entityType: 'plans',
    entity: { id, attributes: { name: id } },
    plan: {
      id,
      _class: 'Plan',
      root: {
        id: `${id}-root`,
        _class: 'Sequence',
        attributes: { name: id },
        children: [{ id: `${id}-child`, _class: 'Sequence', attributes: { name: 'Child' }, children: [] }],
      },
    },
  };
}

function settle(fixture: ComponentFixture<PlanEditorBaseComponent>): void {
  fixture.detectChanges();
  tick();
  fixture.detectChanges();
  tick();
  fixture.detectChanges();
}

describe('Plan editor context lifecycle', () => {
  const api = {
    createContextDuplicate: (value: PlanContext): PlanContext => JSON.parse(JSON.stringify(value)),
    createRepositoryObjectReference: jest.fn((id?: string) => ({
      repositoryID: 'local',
      repositoryParameters: { id },
    })),
    savePlan: jest.fn((value: PlanContext) => of(value)),
  };

  beforeEach(() => {
    api.createRepositoryObjectReference.mockClear();
    api.savePlan.mockClear();
    TestBed.configureTestingModule({
      declarations: [
        PlanEditorBaseComponent,
        PlanCommonTreeEditorFormComponent,
        PlanArtefactListComponent,
        PlanNodesDragPreviewComponent,
        ArtefactDropInfoPipe,
        PlanAlertsComponent,
      ],
      imports: [
        CommonModule,
        PlanTreeComponent,
        DRAG_DROP_EXPORTS,
        TableModule,
        StepMaterialModule,
        StepIconsModule,
        HasRightPipe,
        StepBasicsModule,
      ],
      providers: [
        provideNoopAnimations(),
        { provide: REPOSITORY_PARAMETERS, useValue: [] },
        { provide: ViewRegistryService, useValue: { getDashlets: () => [] } },
        provideRouter([{ path: 'plans/editor/:id', component: PlanEditorBaseComponent }]),
        { provide: PlanContextApiService, useValue: api },
        {
          provide: ArtefactService,
          useValue: {
            getArtefactType: () => ({ icon: 'list' }),
            defaultIcon: 'list',
            availableArtefacts$: of([{ type: 'Echo', label: 'Echo', icon: 'list' }]),
          },
        },
        { provide: AuthService, useValue: { hasRight: () => true, hasRight$: () => of(true) } },
        { provide: TableApiWrapperService, useValue: { getTableSettings: () => of({ columnSettingList: [] }) } },
        {
          provide: ItemsPerPageService,
          useValue: { getItemsPerPage: () => of([10]), getDefaultPageSizeItem: () => of(10) },
        },
        {
          provide: AugmentedPlansService,
          useValue: {
            getArtefactTemplates: () => of(['Sequence']),
            lookupCallPlanWithBindings: jest.fn(() => EMPTY),
            getPlanById: () => of({ id: 'referenced', attributes: { name: 'Referenced plan' } }),
            getArtefactType: (type: string) =>
              of({
                id: type === 'CallPlan' ? 'call-plan' : 'dropped',
                _class: type,
                attributes: {},
                dynamicName: { dynamic: false },
              }),
          },
        },
        {
          provide: AugmentedScreenService,
          useValue: {
            getDefaultParametersByScreenId: () => of({}),
            getInputsForScreenPost: () => of([{ id: 'attributes.name' }]),
            getScreenInputsByScreenIdWithCache: () => of([]),
          },
        },
        { provide: LOCAL_STORAGE, useValue: localStorage },
        { provide: SCREEN_WIDTH, useValue: of(1280) },
        ...[
          AugmentedInteractivePlanExecutionService,
          KeywordsService,
          PlansService,
          DialogsService,
          FunctionActionsService,
          CommonEntitiesUrlsService,
          MatDialog,
        ].map((provide) => ({ provide, useValue: {} })),
      ],
    });
    TestBed.overrideComponent(PlanEditorBaseComponent, {
      set: {
        template: `
          <step-plan-alerts [planContext]="_planEditorService.planContext()" />
          <section stepDragDropGroupContainer stepDropAreaId="planTree">
            <step-plan-common-tree-editor-form />
            <step-plan-artefact-list />
          </section>
        `,
        styles: [],
        styleUrls: [],
      },
    });
    TestBed.overrideComponent(PlanTreeComponent, {
      set: {
        template: `
          <step-drag-drop-container stepDropAreaId="planTree">
            <step-tree #tree (nodeDblClick)="handleDoubleClick($event.node, $event.event)">
              <ng-container *stepTreeNodeTemplate="let node">
                <step-tree-node-draggable
                  [node]="node"
                  [dragDisabled]="isReadonly()"
                  [dropDisabled]="isReadonly()"
                  (dragOver)="handleDragOver($event)"
                  (dropNode)="handleDropNode($event)"
                />
              </ng-container>
            </step-tree>
          </step-drag-drop-container>
        `,
      },
    });
  });

  it.each([
    { type: 'CallPlan', reference: 'plan', url: '/plans/lookup-with-bindings', key: 'callPlan' },
    { type: 'CallKeyword', reference: 'keyword', url: '/functions/lookup-with-bindings', key: 'callFunction' },
  ])('opens $type for the selected target and reports each failure once', ({ type, reference, url, key }) => {
    fakeAsync(() => {
      const messages: string[] = [];
      const openFunctionEditor = jest.fn(() => of(true));
      TestBed.configureTestingModule({
        providers: [
          provideTestStepApi(),
          provideHttpClientTesting(),
          AugmentedPlansService,
          KeywordsService,
          CommonEntitiesUrlsService,
          { provide: FunctionActionsService, useValue: { openFunctionEditor } },
          { provide: HTTP_INTERCEPTORS, useClass: HttpErrorInterceptor, multi: true },
          { provide: ErrorMessageHandlerService, useValue: { showError: (message: string) => messages.push(message) } },
          {
            provide: DialogsService,
            useValue: {
              showErrorMsg: (message: string) => {
                messages.push(message);
                return of(true);
              },
            },
          },
        ],
      });
      TestBed.inject(HttpErrorLoggerService).disable();
      jest.spyOn(TestBed.inject(AugmentedPlansService), 'getArtefactTemplates').mockReturnValue(of(['Sequence']));
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      const http = TestBed.inject(HttpTestingController);
      const fixture = TestBed.createComponent(PlanEditorBaseComponent);
      const source = context('source');
      const selector = { value: JSON.stringify({ name: { value: 'checkout', dynamic: false } }) };
      const call = {
        id: 'call',
        _class: type,
        ...(type === 'CallPlan' ? { selectionAttributes: selector } : { function: selector }),
      };
      source.plan.root!.after = { steps: [call] };
      fixture.componentRef.setInput('initialPlanContext', source);
      settle(fixture);
      fixture.debugElement.injector.get(TreeStateService).expandAll();
      settle(fixture);

      const lookup = (bindings: Record<string, string>): TestRequest => {
        fixture.componentInstance.setTargetExecutionParameters(bindings);
        const element: HTMLElement = fixture.nativeElement;
        element
          .querySelector<HTMLElement>('[data-tree-node-id="call"]')!
          .dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        tick();
        const request = http.expectOne((req) => req.url.endsWith(url), url);
        expect(request.request.method).toBe('POST');
        expect(JSON.parse(request.request.body)).toEqual({ [key]: call, bindings });
        return request;
      };

      const target = { id: 'checkout-test', attributes: { name: 'Checkout on TEST' } };
      lookup({ env: 'TEST' }).flush(target);
      tick();
      if (type === 'CallPlan') {
        expect(navigate).toHaveBeenCalledWith('/plans/editor/checkout-test');
      } else {
        expect(openFunctionEditor).toHaveBeenCalledWith(target);
      }
      expect(messages).toEqual([]);

      const headers = { 'Content-Type': 'application/json' };
      lookup({ env: 'STAGING' }).flush(
        { errorMessage: 'Lookup failed' },
        { status: 500, statusText: 'Server Error', headers },
      );
      expect(messages.splice(0)).toEqual(['Error: Lookup failed']);

      lookup({}).flush(null, { status: 204, statusText: 'No Content' });
      expect(messages.splice(0)).toEqual([`The related ${reference} was not found`]);

      lookup({}).flush(
        { errorName: ENTITY_ACCESS_DENIED_CODE, errorMessage: 'Access denied' },
        { status: 403, statusText: 'Forbidden', headers },
      );
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatch(/access|permission/i);
      http.verify();
      fixture.destroy();
      tick(1000);
    })();
  });

  it('skips a plan lookup when the call ID or editor context is missing', fakeAsync(() => {
    const lookupPlan = TestBed.inject(AugmentedPlansService).lookupCallPlanWithBindings;
    const fixture = TestBed.createComponent(PlanEditorBaseComponent);
    const source = context('source');
    const call = { _class: 'CallPlan', id: 'call' };
    const callWithoutId = { _class: 'CallPlan' };
    source.plan.root!.children = [call, callWithoutId];
    fixture.componentRef.setInput('initialPlanContext', source);
    settle(fixture);

    fixture.componentInstance.openArtefact(callWithoutId);
    expect(lookupPlan).not.toHaveBeenCalled();

    TestBed.inject(PlanEditorService).removeStrategy();
    fixture.componentInstance.openArtefact(call);
    expect(lookupPlan).not.toHaveBeenCalled();

    fixture.destroy();
    tick(1000);
  }));

  it('displays a plain-text plan and its reason without allowing edits, then opens an editable plan', fakeAsync(() => {
    TestBed.overrideProvider(IDE_MODE, { useValue: true });
    const fixture = TestBed.createComponent(PlanEditorBaseComponent);
    const readOnlyContext = context('plainTestPlanNoRoot');
    const reason = 'Plain text plans cannot be edited in the Studio. Edit the plain text file of the plan instead.';
    readOnlyContext.plan.customFields = { readOnly: true, readOnlyReason: reason };
    readOnlyContext.entity = readOnlyContext.plan;
    fixture.componentRef.setInput('initialPlanContext', readOnlyContext);
    settle(fixture);

    const tree =
      fixture.debugElement.injector.get<TreeStateService<AbstractArtefact, ArtefactTreeNode>>(TreeStateService);
    const editor = TestBed.inject(PlanEditorService);
    const element: HTMLElement = fixture.nativeElement;
    expect(tree.findNodeById('plainTestPlanNoRoot-child')).toBeDefined();

    tree.selectNode('plainTestPlanNoRoot-child');
    editor.addControl('Echo');
    editor.addPlans(['referenced']);
    editor.delete();
    editor.toggleSkip();
    editor.moveUp();
    editor.handlePlanContextChange({
      ...readOnlyContext,
      plan: { ...readOnlyContext.plan, attributes: { name: 'Changed' } },
    });
    settle(fixture);
    expect(api.savePlan).not.toHaveBeenCalled();
    expect(editor.hasUndo()).toBe(false);
    expect(tree.findNodeById('plainTestPlanNoRoot-child')).toBeDefined();
    expect(tree.findNodeById('dropped')).toBeUndefined();
    expect(editor.plan().attributes?.['name']).not.toBe('Changed');
    expect(element.textContent).toContain(reason);
    const node = element.querySelector<HTMLElement>('[data-tree-node-id="plainTestPlanNoRoot-child"] .node-content')!;
    expect(node.getAttribute('draggable')).not.toBe('true');

    const source = element.querySelector<HTMLElement>('step-plan-artefact-list tr.content-row')!;
    const dragEvent = (type: string): Event => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { setDragImage: jest.fn() } });
      return event;
    };
    source.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    source.dispatchEvent(dragEvent('dragstart'));
    node.dispatchEvent(dragEvent('dragover'));
    node.dispatchEvent(dragEvent('drop'));
    source.dispatchEvent(dragEvent('dragend'));
    settle(fixture);
    expect(api.savePlan).not.toHaveBeenCalled();
    expect(tree.findNodeById('dropped')).toBeUndefined();

    fixture.componentRef.setInput('initialPlanContext', context('editable'));
    settle(fixture);
    expect(element.textContent).not.toContain(reason);
    editor.addControl('Echo');
    settle(fixture);
    expect(tree.findNodeById('dropped')).toBeDefined();
    expect(api.savePlan).toHaveBeenCalledTimes(1);
    fixture.destroy();
    tick(1000);
  }));

  it.each([false, true])('preserves drag state, plan references and input changes with IDE mode %s', (ideMode) => {
    TestBed.overrideProvider(IDE_MODE, { useValue: ideMode });
    fakeAsync(() => {
      const fixture = TestBed.createComponent(PlanEditorBaseComponent);
      settle(fixture);
      const initialContext = context('first');
      fixture.componentRef.setInput('initialPlanContext', initialContext);
      settle(fixture);
      const tree =
        fixture.debugElement.injector.get<TreeStateService<AbstractArtefact, ArtefactTreeNode>>(TreeStateService);
      const editor = TestBed.inject(PlanEditorService);
      expect(editor.planContext()?.id).toBe('first');
      expect(tree.selectedNodeIds()).toEqual(['first-root']);
      api.createRepositoryObjectReference.mockClear();

      tree.notifyPotentialInsert!('first-root');
      settle(fixture);
      expect(api.createRepositoryObjectReference).not.toHaveBeenCalled();
      expect(api.savePlan).not.toHaveBeenCalled();
      expect(editor.hasUndo()).toBe(false);
      tree.notifyInsertionComplete!();
      tree.selectNode('first-child');
      settle(fixture);
      expect(tree.selectedNodeIds()).toEqual(['first-child']);
      tree.notifyPotentialInsert!('first-child');
      settle(fixture);
      expect(tree.selectedNodeIds()).toEqual(['first-child']);
      expect(api.createRepositoryObjectReference).not.toHaveBeenCalled();

      const element: HTMLElement = fixture.nativeElement;
      const source = element.querySelector<HTMLElement>('step-plan-artefact-list tr.content-row')!;
      const mutations: MutationRecord[] = [];
      const observer = new MutationObserver((records) => mutations.push(...records));
      observer.observe(source, { attributes: true, attributeFilter: ['draggable'] });
      const dragEvent = (type: string): Event => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'dataTransfer', { value: { setDragImage: jest.fn() } });
        return event;
      };
      source.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      source.dispatchEvent(dragEvent('dragstart'));
      settle(fixture);
      expect([...mutations, ...observer.takeRecords()]).toEqual([]);
      observer.disconnect();
      expect(tree.selectedNodeIds()).toEqual(['first-child']);
      const target = element.querySelector<HTMLElement>('[data-tree-node-id="first-child"] .node-content')!;
      target.dispatchEvent(dragEvent('dragover'));
      target.dispatchEvent(dragEvent('drop'));
      source.dispatchEvent(dragEvent('dragend'));
      settle(fixture);
      expect(tree.findNodeById('dropped')?.originalArtefact?._class).toBe('Echo');
      expect(api.savePlan).toHaveBeenCalled();
      expect(api.createRepositoryObjectReference).not.toHaveBeenCalled();

      tree.selectNode('first-child');
      editor.addPlans(['referenced']);
      settle(fixture);
      const callPlan = tree.findNodeById('call-plan')?.originalArtefact as AbstractArtefact & CallPlan;
      expect(callPlan.attributes?.['name']).toBe('Referenced plan');
      if (ideMode) {
        expect(callPlan.planId).toBeUndefined();
        expect(JSON.parse(callPlan.selectionAttributes!.value!)).toEqual({
          name: { value: 'Referenced plan', dynamic: false },
        });
        expect(
          TestBed.inject(PlanReferencePolicyService).canNavigateToReferencedPlan({
            _class: 'CallPlan',
            planId: 'referenced',
          } as AbstractArtefact & CallPlan),
        ).toBe(false);
      } else {
        expect(callPlan.planId).toBe('referenced');
        expect(callPlan.selectionAttributes).toBeUndefined();
      }
      expect(tree.findNodeById('first-child')?.children?.map((child) => child.id)).toEqual(['dropped', 'call-plan']);
      expect(api.createRepositoryObjectReference).not.toHaveBeenCalled();

      const nextContext = context('second');
      TestBed.inject(PlanOpenService).open('second', { artefactId: 'second-child' });
      fixture.componentRef.setInput('initialPlanContext', nextContext);
      settle(fixture);
      expect(editor.planContext()?.id).toBe('second');
      expect(tree.selectedNodeIds()).toEqual(['second-child']);
      expect(tree.findNodeById('dropped')).toBeUndefined();
      expect(api.createRepositoryObjectReference).toHaveBeenCalledTimes(1);
      expect(api.createRepositoryObjectReference).toHaveBeenCalledWith('second');
      fixture.destroy();
      tick(1000);
    })();
  });
});
