import { Directive } from '@angular/core';

/**
 * Marks a column placed by default at the right of the other columns, also after the columns of the screen
 * configuration, but before the action columns. Unlike an action column, its position and visibility are saved like
 * the ones of any other column.
 */
@Directive({
  selector: '[matColumnDef][stepTrailingCol]',
  standalone: false,
})
export class TrailingColDirective {}
