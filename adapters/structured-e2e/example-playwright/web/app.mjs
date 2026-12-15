// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

import { available } from './available.mjs';

const element = (id) => globalThis.document.getElementById(id);
const products = new Map();
const sku = element('sku');
const quantity = element('quantity');
const time = new Intl.DateTimeFormat('ja-JP', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function render() {
  const key = sku.value.trim();
  const item = products.get(key);
  const label = item ? '登録商品' : '未登録の商品';
  element('product').textContent = key === 'LMP-001' ? 'アトリエ デスクライト' : label;
  element('code').textContent = key;
  element('availability').textContent = String(available(item));
  element('received').textContent = item?.received ?? 0;
  element('reserved').textContent = item?.reserved ?? 0;
  element('badge').textContent = item ? '登録済み' : '未登録';
  element('badge').classList.toggle('active', !!item);
}

function notify(message, error = false) {
  element('notice').textContent = message;
  element('notice').classList.toggle('error', error);
}

function record(action, count) {
  element('empty').hidden = true;
  const table = element('log');
  const row = table.insertRow(0);
  for (const value of [time.format(new Date()), sku.value.trim(), action, count]) {
    row.insertCell().textContent = value;
  }
}

function transact(reserve) {
  if (!sku.reportValidity() || !sku.value.trim() || !quantity.reportValidity()) {
    return;
  }
  const key = sku.value.trim();
  const item = products.get(key) ?? { received: 0, reserved: 0 };
  const count = quantity.valueAsNumber;
  if (reserve && count > item.received - item.reserved) {
    notify('引当可能数を超えています。', true);
    return;
  }
  if (reserve) {
    item.reserved += count;
  } else {
    item.received += count;
  }
  products.set(key, item);
  render();
  record(reserve ? '引当' : '入庫', count);
  notify(reserve ? '引き当てました' : '入庫しました');
}

element('lookup').addEventListener('click', () => {
  if (sku.reportValidity()) {
    render();
    notify('照会しました');
  }
});
element('receive').addEventListener('click', () => transact(false));
element('allocate').addEventListener('click', () => transact(true));
element('reset').addEventListener('click', () => {
  products.clear();
  sku.value = sku.defaultValue;
  quantity.value = quantity.defaultValue;
  element('log').replaceChildren();
  element('empty').hidden = false;
  render();
  notify('リセットしました');
});
render();
