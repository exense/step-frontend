import { signal } from '@angular/core';
import { ComponentFixture, fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { OverlayContainer } from '@angular/cdk/overlay';
import { provideRouter } from '@angular/router';
import {
  AugmentedScreenService,
  AuthService,
  PrivateApplicationService,
  ScreenInput,
  StepCoreModule,
} from '@exense/step-core';
import { BehaviorSubject, map, of } from 'rxjs';
import { InteractiveSessionService } from '../../injectables/interactive-session.service';
import { PlanEditorActionsComponent } from './plan-editor-actions.component';

describe('Plan editor actions', () => {
  let fixture: ComponentFixture<PlanEditorActionsComponent>;
  const rights = new BehaviorSubject(new Set<string>());

  const hasExecutionParameters = signal(false);
  const screenInputs: ScreenInput[] = [
    { id: 'env-field', input: { id: 'env', label: 'Environment', type: 'DROPDOWN', options: [{ value: 'PROD' }] } },
    {
      id: 'region-field',
      input: { id: 'region', label: 'Region', type: 'TEXT', activationExpression: { script: 'true' } },
    },
  ];
  const activateInputs = jest.fn(() => of(screenInputs));

  beforeEach(() => {
    activateInputs.mockClear();
    hasExecutionParameters.set(false);
    rights.next(new Set(['plan-write']));
    TestBed.configureTestingModule({
      imports: [StepCoreModule],
      declarations: [PlanEditorActionsComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: AugmentedScreenService,
          useValue: {
            getScreenInputsByScreenIdWithCache: () => of(screenInputs),
            getActivatedScreenInputs: activateInputs,
          },
        },
        { provide: PrivateApplicationService, useValue: { getAllRepositoriesCanonicalParameters: () => of([]) } },
        {
          provide: AuthService,
          useValue: { hasRight$: (right: string) => rights.pipe(map((current) => current.has(right))) },
        },
        { provide: InteractiveSessionService, useValue: { hasExecutionParameters, executionParameters: signal({}) } },
      ],
    });
    fixture = TestBed.createComponent(PlanEditorActionsComponent);
  });

  afterEach(() => fixture.destroy());

  it('applies the selected target before the next plan editor action', fakeAsync(() => {
    hasExecutionParameters.set(true);
    const changed = jest.fn();
    fixture.componentInstance.targetExecutionParametersChange.subscribe(changed);
    fixture.detectChanges();
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    fixture.nativeElement.querySelector('button[matTooltip="Set target execution parameters"]').click();
    fixture.detectChanges();
    tick();
    overlay.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
    fixture.detectChanges();
    tick();
    const option = Array.from(overlay.querySelectorAll<HTMLElement>('mat-option')).find(
      (element) => element.textContent?.trim() === 'PROD',
    );
    option!.click();
    fixture.detectChanges();
    tick();
    expect(changed).toHaveBeenLastCalledWith({ env: 'PROD' });
    fixture.destroy();
    tick(500);
  }));

  it('refreshes typed target parameters after a pause or immediately when the target menu closes', fakeAsync(() => {
    hasExecutionParameters.set(true);
    const changed = jest.fn();
    fixture.componentInstance.targetExecutionParametersChange.subscribe(changed);
    fixture.detectChanges();
    const overlay = TestBed.inject(OverlayContainer).getContainerElement();
    fixture.nativeElement.querySelector('button[matTooltip="Set target execution parameters"]').click();
    fixture.detectChanges();
    tick(500);
    fixture.detectChanges();
    activateInputs.mockClear();
    changed.mockClear();

    const input = overlay.querySelector<HTMLInputElement>('input[type=text]')!;
    const typeRegion = (value: string): void => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    typeRegion('E');
    tick(100);
    typeRegion('EU');
    tick(499);
    expect(activateInputs).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    tick(1);
    expect(activateInputs).toHaveBeenLastCalledWith('executionParameters', { region: 'EU' });
    expect(changed).toHaveBeenLastCalledWith({ region: 'EU' });

    typeRegion('EU1');
    overlay.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
    expect(changed).toHaveBeenLastCalledWith({ region: 'EU1' });
    expect(activateInputs).toHaveBeenLastCalledWith('executionParameters', { region: 'EU1' });
    tick(500);
    expect(changed).toHaveBeenCalledTimes(2);
    expect(activateInputs).toHaveBeenCalledTimes(2);
  }));

  it('starts, stops and resets interactive sessions with interactive permission rather than plan-write', () => {
    fixture.detectChanges();
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector(
      'button[matTooltipPosition="below"]:has(step-icon[name="bug-01"])',
    );
    expect(toggle.disabled).toBe(true);
    rights.next(new Set(['interactive']));
    fixture.detectChanges();
    const start = jest.fn();
    const stop = jest.fn();
    fixture.componentInstance.startInteractive.subscribe(start);
    fixture.componentInstance.stop.subscribe(stop);
    expect(toggle.disabled).toBe(false);
    toggle.click();
    expect(start).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('isInteractiveSessionActive', true);
    fixture.detectChanges();
    toggle.click();
    expect(stop).toHaveBeenCalledTimes(1);
    rights.next(new Set(['plan-write']));
    fixture.detectChanges();
    expect(toggle.disabled).toBe(true);
    const reset: HTMLButtonElement = fixture.nativeElement.querySelector('button:has(step-icon[name="refresh-cw"])');
    expect(reset.disabled).toBe(true);
  });
});
