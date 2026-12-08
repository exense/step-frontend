import { Signal } from '@angular/core';

export abstract class FilterRegexSwitcherService {
  abstract readonly isRegex: Signal<boolean>;
  readonly canSwitch?: Signal<boolean>;
  readonly serverError?: Signal<string | undefined>;
  abstract switchToText(): void;
  abstract switchToRegex(): void;
}
