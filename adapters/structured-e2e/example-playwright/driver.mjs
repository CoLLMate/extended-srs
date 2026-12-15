// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { join } from 'node:path';

function numberFrom(text) {
  if (!/^\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
    throw new Error('Not a stock count');
  }
  return Number(text);
}

async function click(page, name) {
  await page.getByRole('button', { name, exact: true }).click();
  if (await page.locator('#notice.error').isVisible()) {
    throw new Error('The stock operation was refused');
  }
}

async function setSku(page, sku) {
  await page.getByRole('textbox', { name: '商品コード' }).fill(sku);
}

async function transact(page, sku, count, name) {
  const rows = page.locator('tbody').getByRole('row');
  const before = await rows.count();
  await setSku(page, sku);
  await page.getByRole('spinbutton', { name: '数量' }).fill(String(count));
  await click(page, name);
  if ((await rows.count()) !== before + 1) {
    throw new Error('Missing transaction receipt');
  }
  const row = rows.first();
  await row.waitFor({ state: 'visible' });
  return row.getByRole('cell');
}

async function readStock(page, sku) {
  await setSku(page, sku);
  await click(page, '照会');
  const code = page.getByLabel('表示中の商品コード');
  if ((await code.innerText()) !== sku) {
    throw new Error('The displayed product is not the requested one');
  }
  const stock = page.getByLabel('引当可能数');
  await stock.waitFor({ state: 'visible' });
  return numberFrom(await stock.innerText());
}

// Each AC gets a new browser context. Only visible UI results cross this boundary.
export function browserDriver(browser, url, screenshots) {
  const sessions = new Map();
  const ui = (value) => ({ value, channelVerified: 'ui' });

  return {
    targetId: 'stock-ui',
    supportedChannels: ['ui'],
    async setup(ctx) {
      const context = await browser.newContext({
        locale: 'ja-JP',
        viewport: { width: 1250, height: 860 },
      });
      const state = { context, reads: 0 };
      sessions.set(ctx.namespace, state);
      const page = await context.newPage();
      state.page = page;
      page.on('pageerror', (error) => {
        state.error = error;
      });
      const response = await page.goto(url);
      if (!response?.ok()) {
        throw new Error('Unable to load the inventory app');
      }
      await page.getByRole('heading', { name: '在庫管理' }).waitFor();
    },
    async teardown(ctx) {
      const state = sessions.get(ctx.namespace);
      sessions.delete(ctx.namespace);
      await state?.context.close();
      if (state?.error) {
        throw state.error;
      }
    },
    operations: {
      async 'inventory.clear'(ctx) {
        const { page } = sessions.get(ctx.namespace);
        await click(page, 'リセット');
        await page.locator('#empty').waitFor({ state: 'visible' });
        return ui(null);
      },
      async 'inventory.create'(ctx, { count }) {
        const { page } = sessions.get(ctx.namespace);
        const cells = await transact(page, 'LMP-001', count, '入庫する');
        return ui({ key: await cells.nth(1).innerText() });
      },
      async 'inventory.reserve'(ctx, { sku, count }) {
        const { page } = sessions.get(ctx.namespace);
        const cells = await transact(page, sku, count, '引き当てる');
        return ui({ reserved: numberFrom(await cells.last().innerText()) });
      },
    },
    observations: {
      'inventory.get': {
        selectors: ['sku'],
        async read(ctx, { sku }) {
          const state = sessions.get(ctx.namespace);
          const { page } = state;
          const count = await readStock(page, sku);
          state.reads++;
          await page.screenshot({
            path: join(screenshots, ctx.ref + '-' + state.reads + '.png'),
            fullPage: true,
          });
          return ui({ count });
        },
      },
    },
  };
}
