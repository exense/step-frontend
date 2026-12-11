import { AUTOMATION_PACKAGE_SCOPED_TABLE_PARAMS_TYPE, TableParameters } from '@exense/step-core';

export type ActivatableEntitiesTableParameters = TableParameters & {
  evaluateActivation: boolean;
  bindings?: Record<string, string>;
  automationPackageId?: string;
};

const BASE_ACTIVABLE_ENTITIES_TABLE_PARAMS: ActivatableEntitiesTableParameters = Object.freeze({
  type: 'step.core.table.ActivableEntitiesTableParameters',
  evaluateActivation: true,
});

const normalizeBindings = (bindings?: Record<string, any>): Record<string, string> | undefined => {
  if (!bindings) {
    return undefined;
  }

  const entries = Object.entries(bindings)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key, String(value)] as [string, string]);

  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
};

export interface ActivatableEntitiesTableParamsOptions {
  bindings?: Record<string, any>;
  automationPackageId?: string;
}

export const createActivatableEntitiesTableParams = (
  options: ActivatableEntitiesTableParamsOptions = {},
): ActivatableEntitiesTableParameters => {
  const normalizedBindings = normalizeBindings(options.bindings);
  const params: ActivatableEntitiesTableParameters = { ...BASE_ACTIVABLE_ENTITIES_TABLE_PARAMS };
  if (normalizedBindings) {
    params.bindings = normalizedBindings;
  }
  if (options.automationPackageId) {
    // The table then also returns the entities of the dependencies of this automation package
    params.type = AUTOMATION_PACKAGE_SCOPED_TABLE_PARAMS_TYPE;
    params.automationPackageId = options.automationPackageId;
  }
  return params;
};
