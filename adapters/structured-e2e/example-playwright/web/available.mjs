// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

export function available(item) {
  return item ? item.received - item.reserved : 0;
}
