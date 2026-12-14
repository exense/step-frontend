import { Component, computed, inject, model, OnInit, signal, ViewEncapsulation } from '@angular/core';
import { AutomationPackage, AutomationPackageEntityTableRegistryService, StepCoreModule, Tab } from '@exense/step-core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AutomationPackageEntityKey } from '../../types/automation-package-entity-key.enum';
import { AutomationPackageEntityTableComponent } from '../automation-package-entity-table/automation-package-entity-table.component';
import { AutomationPackageEntitiesScopeService } from '../../injectables/automation-package-entities-scope.service';
import {
  AutomationPackageRelation,
  AutomationPackageRelationListComponent,
} from '../automation-package-relation-list/automation-package-relation-list.component';

/**
 * An automation package shown before the current one, to go back to it
 */
interface AutomationPackageVisit {
  readonly id: string;
  readonly name?: string;
  readonly tab?: string;
}

interface AutomationPackageEntitiesDialogData {
  readonly automationPackageId: string;
  readonly initialTab?: string;
}

const MAIN_TABS_ORDER = [
  AutomationPackageEntityKey.PLANS,
  AutomationPackageEntityKey.PARAMETERS,
  AutomationPackageEntityKey.KEYWORDS,
  AutomationPackageEntityKey.SCHEDULES,
];

@Component({
  selector: 'step-automation-package-entities-dialog',
  imports: [StepCoreModule, AutomationPackageEntityTableComponent, AutomationPackageRelationListComponent],
  templateUrl: './automation-package-entities-dialog.component.html',
  styleUrl: './automation-package-entities-dialog.component.scss',
  encapsulation: ViewEncapsulation.None,
  providers: [AutomationPackageEntitiesScopeService],
})
export class AutomationPackageEntitiesDialogComponent implements OnInit {
  private _entityTablesRegistry = inject(AutomationPackageEntityTableRegistryService);
  protected readonly _scope = inject(AutomationPackageEntitiesScopeService);

  private readonly entityTabs = this.createEntityTabs();

  protected readonly tabs = computed(() => {
    const automationPackage = this._scope.automationPackage();
    const tabs = [...this.entityTabs];
    if (automationPackage?.automationPackageDependencyIds?.length) {
      tabs.push({ id: AutomationPackageRelation.DEPENDENCIES, label: 'Dependencies' });
    }
    if (automationPackage?.dependencyInfo) {
      tabs.push({ id: AutomationPackageRelation.CONSUMERS, label: 'Used by' });
    }
    return tabs;
  });

  protected readonly title = computed(() => {
    const name = this._scope.automationPackage()?.attributes?.['name'];
    return name ? `Automation Package's entities: ${name}` : `Automation Package's entities`;
  });

  protected readonly selectedTab = model<string | undefined>(undefined);

  protected readonly previousPackages = signal<AutomationPackageVisit[]>([]);

  /**
   * The relation shown by the selected tab, undefined if it shows entities
   */
  protected readonly selectedRelation = computed(() => {
    const tab = this.selectedTab();
    return Object.values(AutomationPackageRelation).find((relation) => relation === tab);
  });

  private readonly _dialogData = inject<AutomationPackageEntitiesDialogData>(MAT_DIALOG_DATA);

  constructor() {
    this._scope.automationPackageId.set(this._dialogData.automationPackageId);
    // From an entity table: the dependency is shown on the same tab
    this._scope.openRequest$
      .pipe(takeUntilDestroyed())
      .subscribe((automationPackage) => this.openAutomationPackage(automationPackage, this.selectedTab()));
  }

  ngOnInit(): void {
    this.selectedTab.set(this._dialogData.initialTab ?? this.entityTabs[0]?.id);
  }

  /**
   * @param tab the tab to show, the first entity tab by default
   */
  protected openAutomationPackage(automationPackage: AutomationPackage, tab?: string): void {
    const currentId = this._scope.automationPackageId();
    if (currentId) {
      const name = this._scope.automationPackage()?.attributes?.['name'];
      this.previousPackages.update((visits) => [...visits, { id: currentId, name, tab: this.selectedTab() }]);
    }
    this.showAutomationPackage(automationPackage.id!, tab ?? this.entityTabs[0]?.id);
  }

  /**
   * Shows an automation package shown before, on the tab it was left on
   */
  protected goBackTo(index: number): void {
    const visit = this.previousPackages()[index];
    this.previousPackages.update((visits) => visits.slice(0, index));
    this.showAutomationPackage(visit.id, visit.tab);
  }

  private showAutomationPackage(automationPackageId: string, tab?: string): void {
    this._scope.showDependencies.set(false);
    this._scope.automationPackageId.set(automationPackageId);
    this.selectedTab.set(tab);
  }

  private createEntityTabs(): Tab<string>[] {
    const registeredEntitiesKeys = this._entityTablesRegistry.getItemInfos().map((item) => item.type);
    const predefinedTabs = MAIN_TABS_ORDER.filter((item) => registeredEntitiesKeys.includes(item)) as string[];
    const remain = registeredEntitiesKeys.filter((item) => !predefinedTabs.includes(item));
    const tabsOrder = [...predefinedTabs, ...remain];
    return tabsOrder.map((key) => {
      const info = this._entityTablesRegistry.getItemInfo(key);
      return {
        id: key,
        label: info?.label ?? key,
      } as Tab<string>;
    });
  }
}
