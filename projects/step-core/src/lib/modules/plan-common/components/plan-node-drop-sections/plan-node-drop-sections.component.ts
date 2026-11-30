import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  Renderer2,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { StepBasicsModule } from '../../../basics/step-basics.module';
import { PopoverMode } from '../../../basics/components/popover/popover.component';
import { DragDataService, DRAG_DROP_EXPORTS, DropInfo } from '../../../drag-drop';
import { StepIconsModule } from '../../../step-icons/step-icons.module';
import { TreeStateService } from '../../../tree';
import { AbstractArtefact } from '../../../../client/generated';
import { PlanDropHintComponent } from '../plan-drop-hint/plan-drop-hint.component';
import { ArtefactNodeSource } from '../../types/artefact-node-source.enum';
import { ArtefactTreeNode } from '../../types/artefact-tree-node';

@Component({
  selector: 'step-plan-node-drop-sections',
  imports: [DRAG_DROP_EXPORTS, StepBasicsModule, StepIconsModule, PlanDropHintComponent],
  templateUrl: './plan-node-drop-sections.component.html',
  styleUrl: './plan-node-drop-sections.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
})
export class PlanNodeDropSectionsComponent {
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly _renderer = inject(Renderer2);
  private readonly _destroyRef = inject(DestroyRef);
  private tree?: HTMLElement;
  private readonly _dragData = inject(DragDataService);
  private readonly _treeState = inject<TreeStateService<AbstractArtefact, ArtefactTreeNode>>(TreeStateService);
  private readonly dragData = toSignal(this._dragData.dragData$);

  readonly node = input.required<ArtefactTreeNode>();
  readonly dropNode = output<DropInfo>();

  protected readonly PopoverMode = PopoverMode;
  protected readonly sections = computed(() => {
    const node = this.node();
    const draggedElement = this.dragData();
    if (!draggedElement) {
      return [];
    }
    return (node.dropSections ?? []).map((section) => ({
      ...section,
      isThreadSection:
        section.nodeType === ArtefactNodeSource.BEFORE_THREAD || section.nodeType === ArtefactNodeSource.AFTER_THREAD,
      disabled: this._treeState.canDropTo?.({ draggedElement, droppedArea: section.id }) === false,
    }));
  });

  protected readonly canScrollLeft = signal(false);
  protected readonly canScrollRight = signal(false);

  constructor() {
    afterNextRender({
      read: () => {
        const host = this._host.nativeElement;
        const tree = host.closest<HTMLElement>('step-tree');
        if (!tree) {
          return;
        }
        this.tree = tree;
        const updateEdges = (): void => {
          this.canScrollLeft.set(tree.scrollLeft > 1);
          this.canScrollRight.set(this.remainingWidth(tree) > 1);
        };
        updateEdges();
        this._destroyRef.onDestroy(this._renderer.listen(tree, 'scroll', updateEdges));
        const resize = new ResizeObserver(updateEdges);
        resize.observe(tree);
        this._destroyRef.onDestroy(() => resize.disconnect());
      },
    });
  }

  protected scrollTree(edge: 'left' | 'right'): void {
    const tree = this.tree;
    if (!tree) {
      return;
    }
    const distance = edge === 'left' ? -tree.scrollLeft : Math.max(0, this.remainingWidth(tree));
    const page = tree.clientWidth * 0.75;
    tree.scrollBy({ left: Math.max(-page, Math.min(distance, page)), behavior: 'smooth' });
  }

  private remainingWidth(tree: HTMLElement): number {
    const host = this._host.nativeElement;
    return host.getBoundingClientRect().left + host.scrollWidth - tree.getBoundingClientRect().right;
  }
}
