import { inject, Injectable, signal } from '@angular/core';
import { AutomationPackageDescriptor, IDE_MODE, StudioService } from '@exense/step-core';
import { catchError, of } from 'rxjs';

/**
 * The automation packages opened recently. The Studio backend keeps them in a file, as the storage of the browser
 * depends on the port of the Studio.
 */
@Injectable({
  providedIn: 'root',
})
export class ApAccessHistoryService {
  private _studioApi = inject(StudioService);

  private readonly historyInternal = signal<AutomationPackageDescriptor[]>([]);
  readonly history = this.historyInternal.asReadonly();

  constructor() {
    // The service is created on a controller too, which has no Studio services
    if (inject(IDE_MODE)) {
      this.refresh();
    }
  }

  /**
   * Reloads the history, e.g. after an automation package has been opened: the backend records it
   */
  refresh(): void {
    this._studioApi
      .getRecentAps()
      .pipe(catchError(() => of([] as AutomationPackageDescriptor[])))
      .subscribe((history) => this.historyInternal.set(history ?? []));
  }
}
