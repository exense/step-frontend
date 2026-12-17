import { TokenWrapperOwner } from '../../generated';

export type AugmentedTokenWrapperOwner = TokenWrapperOwner & {
  executionDescription: string;
  executionId: string;
  ipAddress: string;
  username: string;
};
