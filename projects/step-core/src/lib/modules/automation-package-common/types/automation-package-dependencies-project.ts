import { FormControl } from '@angular/forms';

/**
 * The key of the dashlet choosing the project to deploy the dependencies of an automation package in. It is shown in
 * the advanced settings of the upload dialog of automation packages. Step Enterprise registers it: Step has no
 * projects otherwise.
 */
export const AUTOMATION_PACKAGE_DEPENDENCIES_PROJECT_DASHLET = 'automationPackageDependenciesProject';

/**
 * The context of the dashlet {@link AUTOMATION_PACKAGE_DEPENDENCIES_PROJECT_DASHLET}
 */
export interface AutomationPackageDependenciesProjectContext {
  /**
   * The name of the project, empty for the project of the automation package
   */
  readonly control: FormControl<string | null | undefined>;
}
