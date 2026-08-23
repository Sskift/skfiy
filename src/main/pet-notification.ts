import {
  createPetAttentionNotice,
  readPetAttentionRequest,
  type PetAttentionNotice
} from "../shared/pet-attention.js";

export interface PetNotificationContext {
  windowFocused: boolean;
}

export interface PetNotificationCoordinator {
  take: (value: unknown, context: PetNotificationContext) => PetAttentionNotice | null;
}

export function createPetNotificationCoordinator({
  maxRemembered = 256
}: {
  maxRemembered?: number;
} = {}): PetNotificationCoordinator {
  const rememberedKeys = new Set<string>();
  const insertionOrder: string[] = [];
  const boundedMaximum = Math.max(1, Math.floor(maxRemembered));

  return {
    take(value, context) {
      const request = readPetAttentionRequest(value);
      if (!request || context.windowFocused) {
        return null;
      }

      const key = `${request.executionId}:${request.kind}`;
      if (rememberedKeys.has(key)) {
        return null;
      }

      rememberedKeys.add(key);
      insertionOrder.push(key);
      while (insertionOrder.length > boundedMaximum) {
        const oldestKey = insertionOrder.shift();
        if (oldestKey) rememberedKeys.delete(oldestKey);
      }

      return createPetAttentionNotice(request);
    }
  };
}
