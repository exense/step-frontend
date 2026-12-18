/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
export const $LookupCallFunctionRequest = {
  properties: {
    callFunction: {
      type: 'CallFunction',
    },
    bindings: {
      type: 'dictionary',
      contains: {
        properties: {},
      },
    },
    automationPackageId: {
      type: 'string',
    },
  },
} as const;
