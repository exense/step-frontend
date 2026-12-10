import { Injectable, OnDestroy } from '@angular/core';
import { BehaviorSubject, distinctUntilChanged, map, Observable } from 'rxjs';
import {
  ALL_ALT_EXECUTION_REFRESH_ACTIVITY,
  AltExecutionRefreshActivity,
} from '../shared/alt-execution-refresh-activity.enum';

@Injectable()
export class AltExecutionRefreshActivityService implements OnDestroy {
  private readonly refreshActivityState$ = new BehaviorSubject<Set<AltExecutionRefreshActivity>>(new Set());

  ngOnDestroy(): void {
    this.refreshActivityState$.complete();
  }

  setupRefreshActivity(...activities: AltExecutionRefreshActivity[]): void {
    this.refreshActivityState$.next(new Set(activities));
  }

  setupReportRefreshActivity(needsTree = false): void {
    this.setupRefreshActivity(
      ...ALL_ALT_EXECUTION_REFRESH_ACTIVITY.filter(
        (activity) => needsTree || activity !== AltExecutionRefreshActivity.TREE,
      ),
    );
  }

  isActive$(activity: AltExecutionRefreshActivity): Observable<boolean> {
    return this.refreshActivityState$.pipe(
      map((activityState) => activityState.has(activity)),
      distinctUntilChanged(),
    );
  }
}
