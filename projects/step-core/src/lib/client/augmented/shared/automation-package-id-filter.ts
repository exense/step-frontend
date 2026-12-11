/**
 * The table filter selecting the entities of one or several automation packages
 */
export const automationPackageIdFilter = (automationPackageIds: string | string[]): { value: string; regex: boolean } => {
  const ids = Array.isArray(automationPackageIds) ? automationPackageIds : [automationPackageIds];
  return { value: `^(${ids.join('|')})$`, regex: true };
};
