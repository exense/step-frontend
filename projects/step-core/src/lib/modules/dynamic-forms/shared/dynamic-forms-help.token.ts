import { InjectionToken } from '@angular/core';
import { HelpMessage } from '../../basics/step-basics.module';
import { DYNAMIC_VALUES_HELP_URL } from './constants';

// The html is trusted application markup rendered with a sanitizer bypass. It must never contain user data.
export const DYNAMIC_EXPRESSION_HELP = new InjectionToken<Required<HelpMessage>>('Dynamic expression help', {
  providedIn: 'root',
  factory: () => ({
    html: '<p>Enter a Groovy expression, e.g. <code>customerName</code> or <code>count + 1</code>.</p>',
    learnMoreUrl: DYNAMIC_VALUES_HELP_URL,
  }),
});

export const PLAIN_VALUE_HELP = new InjectionToken<Required<HelpMessage>>('Plain value help', {
  providedIn: 'root',
  factory: () => ({
    html: '<p>Use <code>${variable}</code> to insert a variable value.</p>',
    learnMoreUrl: DYNAMIC_VALUES_HELP_URL,
  }),
});
