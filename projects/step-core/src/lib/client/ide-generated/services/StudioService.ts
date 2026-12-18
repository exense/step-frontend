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
import type { StudioDependency } from '../models/StudioDependency';
import type { StudioDependencyRequest } from '../models/StudioDependencyRequest';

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
   * @returns Array<StudioDependency> the dependencies declared by the open package, with the result of their deployment
   * @throws ApiError
   */
  public getDependencies(): Observable<Array<StudioDependency>> {
    return this.httpRequest.request({
      method: 'GET',
      url: '/local/studio/ap/dependencies',
    });
  }

  /**
   * Adds a dependency to the open package, and deploys the dependencies again
   * @returns Array<StudioDependency> the dependencies of the open package
   * @throws ApiError
   */
  public addDependency(requestBody?: StudioDependencyRequest): Observable<Array<StudioDependency>> {
    return this.httpRequest.request({
      method: 'POST',
      url: '/local/studio/ap/dependencies',
      body: requestBody,
      mediaType: 'application/json',
    });
  }

  /**
   * Replaces a dependency of the open package, and deploys the dependencies again
   * @returns Array<StudioDependency> the dependencies of the open package
   * @throws ApiError
   */
  public replaceDependency(index: number, requestBody?: StudioDependencyRequest): Observable<Array<StudioDependency>> {
    return this.httpRequest.request({
      method: 'PUT',
      url: '/local/studio/ap/dependencies/{index}',
      path: {
        index: index,
      },
      body: requestBody,
      mediaType: 'application/json',
    });
  }

  /**
   * Removes a dependency from the open package, and deploys the dependencies again
   * @returns Array<StudioDependency> the dependencies of the open package
   * @throws ApiError
   */
  public removeDependency(index: number): Observable<Array<StudioDependency>> {
    return this.httpRequest.request({
      method: 'DELETE',
      url: '/local/studio/ap/dependencies/{index}',
      path: {
        index: index,
      },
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
