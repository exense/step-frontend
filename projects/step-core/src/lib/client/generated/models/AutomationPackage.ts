/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */

import type { AutomationPackageDependencyInfo } from './AutomationPackageDependencyInfo';
import type { Expression } from './Expression';

export type AutomationPackage = {
  customFields?: Record<string, any>;
  metadata?: Record<string, any>;
  attributes?: Record<string, string>;
  creationDate?: string;
  creationUser?: string;
  lastModificationDate?: string;
  lastModificationUser?: string;
  status?: 'DELAYED_UPDATE' | 'SCHEDULED_RELOAD' | 'RELOAD_FAILED' | 'EDITING';
  versionName?: string;
  activationExpression?: Expression;
  automationPackageResource?: string;
  automationPackageLibraryResource?: string;
  automationPackageResourceRevision?: string;
  automationPackageLibraryResourceRevision?: string;
  functionsAttributes?: Record<string, string>;
  plansAttributes?: Record<string, string>;
  tokenSelectionCriteria?: Record<string, string>;
  executeFunctionsLocally?: boolean;
  automationPackageDependencyIds?: Array<string>;
  dependenciesProjectName?: string;
  dependencyInfo?: AutomationPackageDependencyInfo;
  id?: string;
};
