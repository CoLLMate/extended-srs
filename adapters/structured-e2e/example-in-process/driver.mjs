// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { randomUUID } from 'node:crypto';

// A small in-process inventory. Each execution has its own namespace.
export function inventoryDriver() {
  const sessions = new Map();
  const respond = (value) => ({ channelVerified: 'in-process', value });
  return {
    targetId: 'stock',
    supportedChannels: ['in-process'],
    async setup(ctx) {
      sessions.set(ctx.namespace, new Map());
    },
    async teardown(ctx) {
      sessions.delete(ctx.namespace);
    },
    operations: {
      async 'inventory.clear'(ctx) {
        sessions.get(ctx.namespace).clear();
        return respond(null);
      },
      async 'inventory.create'(ctx, { count }) {
        const key = randomUUID();
        sessions.get(ctx.namespace).set(key, count);
        return respond({ key });
      },
      async 'inventory.reserve'(ctx, { sku, count }) {
        const stock = sessions.get(ctx.namespace);
        if (!stock.has(sku) || stock.get(sku) < count) {
          throw new Error('Insufficient stock');
        }
        stock.set(sku, stock.get(sku) - count);
        return respond({ reserved: count });
      },
    },
    observations: {
      'inventory.get': {
        selectors: ['sku'],
        async read(ctx, { sku }) {
          return respond({ count: sessions.get(ctx.namespace).get(sku) ?? 0 });
        },
      },
    },
  };
}
