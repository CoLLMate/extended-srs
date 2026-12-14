// Copyright (c) 2026 CoLLMate, Inc.
// SPDX-License-Identifier: Apache-2.0

/**
 * statechart-qnt view for examples/order-saga (single-order model).
 * Maps Quint state variables to operator-readable Japanese labels.
 * Avoids full-width punctuation (e.g. （ ） ・) because statechart-qnt escapes them in Mermaid titles/labels.
 */

export const title = '注文サーガ 状態遷移図 - 単一注文モデル';

export const colors = {
  進行中: 'blue',
  結果不明: 'yellow',
  補償中: 'orange',
  確定: 'teal',
  終了: 'purple',
};

export const state = (v) => {
  const status = v.orderStatus;
  const authStep = v.authorizationStep;
  const resStep = v.reservationStep;
  const payStatus = v.payStatus;
  const invStatus = v.invStatus;
  const cancel = Boolean(v.cancelRequested);

  // Preserve distinct bug states: payment live/unknown while reservation is already released (SAF-003).
  const liveOrPending =
    payStatus === 'AuthPending' ||
    payStatus === 'AuthUnknown' ||
    payStatus === 'PayAuthorized' ||
    payStatus === 'PayCaptured';
  if (liveOrPending && invStatus !== 'Held' && payStatus !== 'NoPayment') {
    if (status === 'Cancelled' || status === 'Failed') {
      return '在庫戻し済み - 与信結果不明のまま終了';
    }
    return '在庫戻し済み - 与信結果不明のまま補償中';
  }

  if (status === 'Unplaced') {
    return '注文前';
  }
  if (status === 'Reserving') {
    return cancel ? '在庫引当中 / 取消受付済み' : '在庫引当中';
  }
  if (status === 'Authorizing') {
    if (authStep === 'AzUnknown' || payStatus === 'AuthUnknown') {
      return '与信結果不明 / 照会待ち';
    }
    return cancel ? '与信処理中 / 取消受付済み' : '与信処理中';
  }
  if (status === 'Authorized') {
    return '与信承認済み / 確定待ち';
  }
  if (status === 'Confirmed') {
    return authStep === 'AzCaptured' ? '注文確定 / 売上確定済み' : '注文確定 / 売上確定待ち';
  }
  if (status === 'Compensating') {
    if (authStep === 'AzVoidRequested') {
      return '補償中 / 与信取消待ち';
    }
    if (resStep === 'RsReleaseRequested') {
      return '補償中 / 在庫戻し待ち';
    }
    return '補償中';
  }
  if (status === 'Cancelled') {
    return 'キャンセル完了';
  }
  if (status === 'Failed') {
    return '注文失敗';
  }
  return String(status);
};

export const group = (v) => {
  const status = v.orderStatus;
  const authStep = v.authorizationStep;
  const payStatus = v.payStatus;

  if (status === 'Unplaced' || status === 'Cancelled' || status === 'Failed') {
    return '終了';
  }
  if (status === 'Confirmed') {
    return '確定';
  }
  if (status === 'Compensating') {
    return '補償中';
  }
  if (status === 'Authorizing' && (authStep === 'AzUnknown' || payStatus === 'AuthUnknown')) {
    return '結果不明';
  }
  return '進行中';
};

export const step = (action) => {
  switch (action) {
    case 'PlaceOrder':
      return '注文を送信';
    case 'CancelOrder':
      return 'キャンセルを要求';
    case 'ReserveStock':
      return '在庫を引当';
    case 'RecordReservationHeld':
      return '在庫確保を記録';
    case 'RecordReservationRejected':
      return '在庫不足を記録';
    case 'StartAuthorization':
      return '与信を開始';
    case 'GatewayApprove':
      return '決済基盤が承認';
    case 'GatewayDecline':
      return '決済基盤が拒否';
    case 'PaymentRespond':
      return '決済結果を応答';
    case 'PaymentTimeout':
      return '与信がタイムアウト';
    case 'PaymentQuery':
      return '決済基盤へ照会';
    case 'RecordAuthAuthorized':
      return '与信承認を記録';
    case 'RecordAuthDeclined':
      return '与信拒否を記録';
    case 'RecordAuthUnknown':
      return '結果不明を記録';
    case 'ConfirmOrder':
      return '注文を確定';
    case 'CapturePayment':
      return '売上を確定';
    case 'RecordCaptured':
      return '売上確定を記録';
    case 'VoidAuthorization':
      return '与信を取消';
    case 'RecordVoided':
      return '与信取消を記録';
    case 'ReleaseStock':
      return '在庫を戻す';
    case 'RecordReleased':
      return '在庫戻しを記録';
    case 'BugTimeoutAsDecline':
      return '結果不明を拒否と誤判定 B1';
    case 'Done':
      return '静止';
    default:
      return action;
  }
};
