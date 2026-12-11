import { Component, computed, inject, model, OnInit, ViewEncapsulation } from '@angular/core';
import { AutomationPackage, AutomationPackageEntityTableRegistryService, StepCoreModule, Tab } from '@exense/step-core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { AutomationPackageEntityKey } from '../../types/automation-package-entity-key.enum';
import { AutomationPackageEntityTableComponent } from '../automation-package-entity-table/automation-package-entity-table.component';
import { AutomationPackageEntitiesScopeService } from '../../injectables/automation-package-entities-scope.service';
import {
  AutomationPackageRelation,
  AutomationPackageRelationListComponent,
} from '../automation-package-relation-list/automation-package-relation-list.component';

interface AutomationPackageEntitiesDialogData {
  readonly automationPackageId: string;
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

  /**
   * The relation shown by the selected tab, undefined if it shows entities
   */
  protected readonly selectedRelation = computed(() => {
    const tab = this.selectedTab();
    return Object.values(AutomationPackageRelation).find((relation) => relation === tab);
  });

  constructor() {
    this._scope.automationPackageId.set(inject<AutomationPackageEntitiesDialogData>(MAT_DIALOG_DATA).automationPackageId);
  }

  ngOnInit(): void {
    this.selectedTab.set(this.entityTabs[0]?.id);
  }

  protected openAutomationPackage(automationPackage: AutomationPackage): void {
    this._scope.showDependencies.set(false);
    this._scope.automationPackageId.set(automationPackage.id);
    this.selectedTab.set(this.entityTabs[0]?.id);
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
