// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

// Display all received stock even when a reservation has been made.
export function available(item) {
  return item?.received ?? 0;
}
