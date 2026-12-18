import { Injectable } from '@angular/core';
import { Entity } from '../types/entity';
import { Resolver } from '../types/resolver';

@Injectable({
  providedIn: 'root',
})
export class EntityTypeResolver {
  resolvers: Resolver<Entity>[] = [];
  private fallbackResolvers: Resolver<Entity>[] = [];

  registerResolver(resolver: Resolver<Entity>): void {
    this.resolvers.push(resolver);
  }

  /**
   * Registers a resolver used only when no resolver registered with {@link registerResolver} matches. For example,
   * the project of an entity, shown by Step Enterprise, takes precedence over the type of the entity.
   */
  registerFallbackResolver(resolver: Resolver<Entity>): void {
    this.fallbackResolvers.push(resolver);
  }

  getTypeExtension(entity: Entity, type?: any): { icon?: string; tooltip?: string; tenant?: string } | undefined {
    for (const resolver of [...this.resolvers, ...this.fallbackResolvers]) {
      const entityScope = resolver(entity, type);
      if (entityScope) {
        return entityScope;
      }
    }
    return;
  }
}
