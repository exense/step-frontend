/* istanbul ignore file */
/* tslint:disable */
/* eslint-disable */
import { Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import type { AutomationPackageDescriptor } from '../models/AutomationPackageDescriptor';
import type { AutomationPackageUpdateResult } from '../../generated/models/AutomationPackageUpdateResult';
import type { RemoteDefaults } from '../models/RemoteDefaults';
import type { RemoteDeploymentRequest } from '../models/RemoteDeploymentRequest';
import type { RemoteExecution } from '../models/RemoteExecution';
import type { RemoteExecutionRequest } from '../models/RemoteExecutionRequest';

import { BaseHttpRequest } from '../../generated/core/BaseHttpRequest';

@Injectable({ providedIn: 'root' })
export class StudioService {
  constructor(public readonly httpRequest: BaseHttpRequest) {}

  /**
   * @returns any default response
   * @throws ApiError
   */
  public closeAp(): Observable<any> {
    return this.httpRequest.request({
      method: 'POST',
      url: '/local/studio/ap/close',
    });
  }

  /**
   * @param requestBody
   * @returns AutomationPackageUpdateResult default response
   * @throws ApiError
   */
  public deployRemote(requestBody?: RemoteDeploymentRequest): Observable<AutomationPackageUpdateResult> {
    return this.httpRequest.request({
      method: 'POST',
      url: '/local/studio/remote-deploy',
      body: requestBody,
      mediaType: 'application/json',
    });
  }

  /**
   * @param requestBody
   * @returns RemoteExecution default response
   * @throws ApiError
   */
  public executeRemote(requestBody?: RemoteExecutionRequest): Observable<Array<RemoteExecution>> {
    return this.httpRequest.request({
      method: 'POST',
      url: '/local/studio/remote-execute',
      body: requestBody,
      mediaType: 'application/json',
    });
  }

  /**
   * @returns AutomationPackageDescriptor default response
   * @throws ApiError
   */
  public getCurrentAp(): Observable<AutomationPackageDescriptor> {
    return this.httpRequest.request({
      method: 'GET',
      url: '/local/studio/ap/current',
    });
  }

  /**
   * @returns Array<AutomationPackageDescriptor> the automation packages opened recently, the last one first
   * @throws ApiError
   */
  public getRecentAps(): Observable<Array<AutomationPackageDescriptor>> {
    return this.httpRequest.request({
      method: 'GET',
      url: '/local/studio/ap/recent',
    });
  }

  /**
   * @returns RemoteDefaults default response
   * @throws ApiError
   */
  public getRemoteDefaults(): Observable<RemoteDefaults> {
    return this.httpRequest.request({
      method: 'GET',
      url: '/local/studio/remote-defaults',
    });
  }

  /**
   * @param existingEmptyDirectory
   * @param apName
   * @returns any default response
   * @throws ApiError
   */
  public initializeNewAp(existingEmptyDirectory?: string, apName?: string): Observable<any> {
    return this.httpRequest.request({
      method: 'POST',
      url: '/local/studio/ap/initialize-new',
      query: {
        existingEmptyDirectory: existingEmptyDirectory,
        apName: apName,
      },
    });
  }

  /**
   * @param directory
   * @param upgrade
   * @returns any default response
   * @throws ApiError
   */
  public useExistingAp(directory?: string, upgrade?: boolean): Observable<any> {
    return this.httpRequest.request({
      method: 'POST',
      url: '/local/studio/ap/use-existing',
      query: {
        directory: directory,
        upgrade: upgrade,
      },
    });
  }
}
