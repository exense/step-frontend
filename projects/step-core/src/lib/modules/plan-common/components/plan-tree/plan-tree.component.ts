import {
  AfterViewInit,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  forwardRef,
  inject,
  input,
  output,
  Signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import { filter, map, Observable, of, switchMap } from 'rxjs';
import { AbstractArtefact } from '../../../../client/generated';
import { TreeAction, TreeActionsService, TreeComponent, TreeNode, TreeStateService, TREE_EXPORTS } from '../../../tree';
import { ArtefactChildContainerSettingsComponent } from '../artefact-child-container-settings/artefact-child-container-settings.component';
import { ArtefactDetailsComponent } from '../artefact-details/artefact-details.component';
import { ArtefactNodeSource } from '../../types/artefact-node-source.enum';
import { ArtefactTreeNode } from '../../types/artefact-tree-node';
import { PlanArtefactResolverService } from '../../injectables/plan-artefact-resolver.service';
import { PlanEditorPersistenceStateService } from '../../injectables/plan-editor-persistence-state.service';
import { PlanEditorService } from '../../injectables/plan-editor.service';
import { PlanReferencePolicyService } from '../../injectables/plan-reference-policy.service';
import { PlanInteractiveSessionService } from '../../injectables/plan-interactive-session.service';
import { PlanTreeAction } from '../../types/plan-tree-action.enum';
import { DragDataService, DropInfo, DragEndType, DRAG_DROP_EXPORTS } from '../../../drag-drop';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { SPLIT_EXPORTS } from '../../../split';
import { StepIconsModule } from '../../../step-icons/step-icons.module';
import { AsyncPipe } from '@angular/common';
import { PlanDropHintComponent } from '../plan-drop-hint/plan-drop-hint.component';
import { PlanNodeDropSectionsComponent } from '../plan-node-drop-sections/plan-node-drop-sections.component';
import { StepMaterialModule } from '../../../step-material/step-material.module';
import {
  INTERPOLATION_SUGGESTION_CONTEXT,
  InterpolationSuggestionContext,
  InterpolationSuggestionLookup,
} from '../../../dynamic-forms/shared/interpolation-suggestions';
import {
  getInterpolationPlanId,
  MockInterpolationSuggestionLookupService,
} from '../../injectables/mock-interpolation-suggestion-lookup.service';

const TREE_SIZE = 'TREE_SIZE';
const ARTEFACT_DETAILS_SIZE = 'ARTEFACT_DETAILS_SIZE';

@Component({
  selector: 'step-plan-tree',
  templateUrl: './plan-tree.component.html',
  styleUrl: './plan-tree.component.scss',
  encapsulation: ViewEncapsulation.None,
  imports: [
    SPLIT_EXPORTS,
    DRAG_DROP_EXPORTS,
    StepMaterialModule,
    TREE_EXPORTS,
    StepIconsModule,
    ArtefactDetailsComponent,
    ArtefactChildContainerSettingsComponent,
    AsyncPipe,
    PlanNodeDropSectionsComponent,
    PlanDropHintComponent,
  ],
  providers: [
    {
      provide: TreeActionsService,
      useExisting: forwardRef(() => PlanTreeComponent),
    },
    MockInterpolationSuggestionLookupService,
    {
      provide: InterpolationSuggestionLookup,
      useFactory: (): InterpolationSuggestionLookup =>
        inject(InterpolationSuggestionLookup, { skipSelf: true, optional: true }) ??
        inject(MockInterpolationSuggestionLookupService),
    },
    {
      provide: INTERPOLATION_SUGGESTION_CONTEXT,
      useFactory: (): Signal<InterpolationSuggestionContext | undefined> =>
        inject(PlanTreeComponent).interpolationSuggestionContext,
    },
  ],
})
export class PlanTreeComponent implements AfterViewInit, TreeActionsService {
  private _destroyRef = inject(DestroyRef);

  private _treeState = inject<TreeStateService<AbstractArtefact, ArtefactTreeNode>>(TreeStateService);
  private _planArtefactResolver? = inject(PlanArtefactResolverService, { optional: true });
  private _planPersistenceState = inject(PlanEditorPersistenceStateService);
  protected readonly _planEditorService = inject(PlanEditorService);
  private _planReferencePolicy = inject(PlanReferencePolicyService);
  protected readonly _planInteractiveSession? = inject(PlanInteractiveSessionService, { optional: true });

  protected readonly activeNode: Signal<ArtefactTreeNode | undefined> = this._treeState.selectedNode;

  /** @Output() **/
  readonly externalObjectDrop = output<DropInfo>();

  readonly isReadonly = input(false);

  private readonly interpolationSuggestionContext = computed(() => {
    const activeNode = this.activeNode();
    const isReadonly = this.isReadonly();
    const planContext = this._planEditorService.planContext();

    const nodeId = activeNode?.originalArtefact?.id;
    const planId = getInterpolationPlanId(planContext);
    if (isReadonly || activeNode?.nodeType !== undefined || !nodeId || !planId) {
      return undefined;
    }
    return { planId, nodeId };
  });

  protected readonly splitAreaElementRef = viewChild<ElementRef<HTMLElement>>('area');

  protected readonly tree = viewChild<TreeComponent<ArtefactTreeNode>>(TreeComponent);

  /** @ViewChild **/
  private readonly dragData = viewChild(DragDataService);

  private readonly draggedElement = toSignal(
    toObservable(this.dragData).pipe(switchMap((service) => service?.dragData$ ?? of(undefined))),
  );

  protected readonly rootAppendTarget = computed(() => {
    const draggedElement = this.draggedElement();
    const root = this._treeState.findNodeById(this._treeState.rootNodeId());
    const visible = this._treeState.flatTree();
    const readonly = this.isReadonly();
    if (!draggedElement || readonly || !root || root.isDropDisabled) {
      return undefined;
    }

    const siblingId = root.originalArtefact?.children?.at(-1)?.id;
    const drop = { draggedElement, droppedArea: root.id, additionalInfo: siblingId };
    if (
      this._treeState.canDropTo?.(drop) === false ||
      (this._treeState.resolveDrop?.(drop) ?? drop).droppedArea !== root.id
    ) {
      return undefined;
    }

    const firstCleanup = root.dropSections?.find(
      (section) =>
        !!section.children?.length &&
        (section.nodeType === ArtefactNodeSource.AFTER_THREAD || section.nodeType === ArtefactNodeSource.AFTER),
    );
    const cleanupIndex = firstCleanup ? this._treeState.indexOf(firstCleanup.id) : -1;
    const anchor = cleanupIndex > 0 ? visible[cleanupIndex - 1] : visible.at(-1);
    return { parentId: root.id, siblingId, anchorId: anchor?.id };
  });

  protected readonly treeSize = this._planPersistenceState.getPanelSize(TREE_SIZE);
  protected readonly artefactDetailsSize = this._planPersistenceState.getPanelSize(ARTEFACT_DETAILS_SIZE);

  private actions: TreeAction[] = [
    { id: PlanTreeAction.OPEN, label: 'Open (Ctrl + O)' },
    { id: PlanTreeAction.RENAME, label: 'Rename (F2)' },
    { id: PlanTreeAction.ENABLE, label: 'Enable (Ctrl + E)', hasSeparator: true },
    { id: PlanTreeAction.DISABLE, label: 'Disable (Ctrl + E)', hasSeparator: true },
    { id: PlanTreeAction.COPY, label: 'Copy (Ctrl + C)' },
    { id: PlanTreeAction.PASTE, label: 'Paste (Ctrl + V)' },
    { id: PlanTreeAction.DUPLICATE, label: 'Duplicate (Ctrl + D)' },
    { id: PlanTreeAction.DELETE, label: 'Delete (Del)', hasSeparator: true },
    { id: PlanTreeAction.MOVE_UP, label: 'Move Up (Ctrl + ⬆️)' },
    { id: PlanTreeAction.MOVE_DOWN, label: 'Move Down (Ctrl + ⬇️)' },
    { id: PlanTreeAction.MOVE_LEFT, label: 'Move Left (Ctrl + ⬅️)' },
    { id: PlanTreeAction.MOVE_RIGHT, label: 'Move Right (Ctrl + ➡️)' },
  ];

  private actionsMultiple: TreeAction[] = [
    { id: PlanTreeAction.OPEN, label: 'Open (Ctrl + O)', disabled: true },
    { id: PlanTreeAction.RENAME, label: 'Rename (F2)', disabled: true },
    { id: PlanTreeAction.ENABLE, label: 'Enable All Selected (Ctrl + E)', hasSeparator: true },
    { id: PlanTreeAction.DISABLE, label: 'Disable All Selected (Ctrl + E)', hasSeparator: true },
    { id: PlanTreeAction.COPY, label: 'Copy All Selected (Ctrl + C)' },
    { id: PlanTreeAction.PASTE, label: 'Paste (Ctrl + V)' },
    { id: PlanTreeAction.DUPLICATE, label: 'Duplicate All Selected (Ctrl + D)' },
    { id: PlanTreeAction.DELETE, label: 'Delete All Selected (Del)', hasSeparator: true },
    { id: PlanTreeAction.MOVE_UP, label: 'Move Up All Selected (Ctrl + ⬆️)' },
    { id: PlanTreeAction.MOVE_DOWN, label: 'Move Down All Selected (Ctrl + ⬇️)' },
    { id: PlanTreeAction.MOVE_LEFT, label: 'Move Left All Selected (Ctrl + ⬅️)' },
    { id: PlanTreeAction.MOVE_RIGHT, label: 'Move Right All Selected (Ctrl + ➡️)' },
  ];

  private candidatesForDropInsert: string[] = [];

  ngAfterViewInit(): void {
    this.setupDragStart();
    this.setupDragEnd();
  }

  getActionsForNode(node: ArtefactTreeNode, multipleNodes?: boolean): Observable<TreeAction[]> {
    const isSkipped = node.isSkipped;
    const actions = multipleNodes ? this.actionsMultiple : this.actions;

    return of(actions).pipe(
      map((actions) =>
        actions
          .map((action) => {
            let disabled = false;
            if (this.isReadonly() || action.disabled) {
              disabled = true;
            } else if (action.id === PlanTreeAction.OPEN) {
              disabled = !this.canOpenArtefact(node.originalArtefact);
            }

            return { ...action, disabled };
          })
          .filter((action) => {
            if (action.id === PlanTreeAction.DISABLE && isSkipped && !multipleNodes) {
              return false;
            }

            if (action.id === PlanTreeAction.ENABLE && !isSkipped && !multipleNodes) {
              return false;
            }

            if (multipleNodes && action.id === PlanTreeAction.ENABLE) {
              action.hasSeparator = false;
            }

            return true;
          }),
      ),
    );
  }

  protected openTreeMenu(event: MouseEvent, nodeId: string): void {
    const tree = this.tree();
    if (!tree) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    tree.openContextMenu({
      event,
      nodeId,
    });
  }

  hasActionsForNode(treeNode: TreeNode): boolean {
    const node = this._treeState.findNodeById(treeNode?.id);
    return node?.nodeType === undefined;
  }

  protected handleDoubleClick(node: ArtefactTreeNode, event: MouseEvent): void {
    if (!this.canOpenArtefact(node.originalArtefact) || !this._planArtefactResolver) {
      return;
    }
    event.preventDefault();
    this._planArtefactResolver.openArtefact(node.originalArtefact);
  }

  protected handleDropNode(event: DropInfo): void {
    if (!this._treeState.rootNodeId()) {
      this._treeState.notifyInsertionComplete?.();
      return;
    }
    const proposedDrop = { ...event, droppedArea: event.droppedArea ?? this._treeState.rootNodeId() };
    if (this._treeState.canDropTo?.(proposedDrop) === false) {
      this._treeState.notifyInsertionComplete?.();
      return;
    }

    const resolvedDrop = this._treeState.resolveDrop?.(proposedDrop) ?? proposedDrop;
    const newParentId = resolvedDrop.droppedArea as string;
    const dropAdditionalInfo = resolvedDrop.additionalInfo as string | undefined;
    const isTreeNode = typeof resolvedDrop.draggedElement === 'string';
    if (!isTreeNode) {
      this.externalObjectDrop.emit(resolvedDrop);
      return;
    }

    if (!this._treeState.canInsertTo(this.candidatesForDropInsert, newParentId)) {
      this._treeState.notifyInsertionComplete?.();
      return;
    }

    if (!dropAdditionalInfo) {
      this._treeState.insertNodesTo(this.candidatesForDropInsert, newParentId);
    } else if (dropAdditionalInfo === 'first') {
      this._treeState.insertNodesTo(this.candidatesForDropInsert, newParentId, { insertAtFirstPosition: true });
    } else {
      const insertAfterSiblingId = dropAdditionalInfo as string;
      this._treeState.insertNodesTo(this.candidatesForDropInsert, newParentId, { insertAfterSiblingId });
    }
    this._treeState.notifyInsertionComplete?.();
  }

  protected proceedAction(actionId: string, node?: ArtefactTreeNode, multipleNodes?: boolean): void {
    const artefact = multipleNodes ? undefined : node?.originalArtefact;
    const forceSkip = actionId === PlanTreeAction.DISABLE;
    switch (actionId) {
      case PlanTreeAction.RENAME:
        this._planEditorService.rename(artefact);
        break;
      case PlanTreeAction.MOVE_UP:
        this._planEditorService.moveUp(artefact);
        break;
      case PlanTreeAction.MOVE_DOWN:
        this._planEditorService.moveDown(artefact);
        break;
      case PlanTreeAction.MOVE_LEFT:
        this._planEditorService.moveOut(artefact);
        break;
      case PlanTreeAction.MOVE_RIGHT:
        this._planEditorService.moveInPrevSibling(artefact);
        break;
      case PlanTreeAction.COPY:
        this._planEditorService.copy(artefact);
        break;
      case PlanTreeAction.PASTE:
        this._planEditorService.paste(artefact);
        break;
      case PlanTreeAction.DUPLICATE:
        this._planEditorService.duplicate(artefact);
        break;
      case PlanTreeAction.DELETE:
        this._planEditorService.delete(artefact);
        break;
      case PlanTreeAction.OPEN:
        this._planArtefactResolver?.openArtefact(artefact);
        break;
      case PlanTreeAction.DISABLE:
      case PlanTreeAction.ENABLE:
        this._planEditorService?.toggleSkip(artefact, forceSkip);
        break;
      default:
        break;
    }
  }

  protected handlePlanChange(): void {
    // Timeout is needed to prevent update issue when clicking into the tree and leaving a property field that triggers
    // a plan change
    setTimeout(() => {
      const ctx = this._planEditorService.planContext();
      this._planEditorService.handlePlanContextChange(!ctx ? undefined : { ...ctx });
    }, 200);
  }

  protected handleTreeSizeChange(size: number): void {
    this._planPersistenceState.setPanelSize(TREE_SIZE, size);
  }

  protected handleArtefactDetailsSizeChange(size: number): void {
    this._planPersistenceState.setPanelSize(ARTEFACT_DETAILS_SIZE, size);
  }

  private canOpenArtefact(artefact?: AbstractArtefact): boolean {
    if (!artefact) {
      return false;
    }
    if (artefact._class === 'CallKeyword') {
      return true;
    }
    return artefact._class === 'CallPlan' && this._planReferencePolicy.canNavigateToReferencedPlan(artefact);
  }

  private setupDragStart(): void {
    const dragData = this.dragData()!;
    dragData.dragData$
      .pipe(
        filter((dragItemId): dragItemId is string => typeof dragItemId === 'string'),
        takeUntilDestroyed(this._destroyRef),
      )
      .subscribe((dragItemId) => {
        const draggingIds = [...this._treeState.selectedNodeIds(), dragItemId];
        this.candidatesForDropInsert = this._treeState.findSubtreeRootsAmongIds(draggingIds);
      });
  }

  private setupDragEnd(): void {
    const dragData = this.dragData()!;
    dragData.dragEnd$
      .pipe(
        filter((dragEndType) => dragEndType === DragEndType.STOP),
        takeUntilDestroyed(this._destroyRef),
      )
      .subscribe(() => {
        this.candidatesForDropInsert = [];
        this._treeState.notifyInsertionComplete?.();
      });
  }
}
