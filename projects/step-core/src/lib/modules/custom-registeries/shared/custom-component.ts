import { InjectionToken, Signal } from '@angular/core';

export const IS_PRINTING = new InjectionToken<Signal<boolean>>('Printing the current view');

export interface CustomComponent {
  context?: any;
  contextChange?(previousContext?: any, currentContext?: any): void;
}
