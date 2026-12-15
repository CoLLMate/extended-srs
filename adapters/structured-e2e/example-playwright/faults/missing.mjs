// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Display one unit for an unknown SKU.
export function available(item) {
  return item ? item.received - item.reserved : 1;
}
