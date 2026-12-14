# order_saga_b1_statechart

TLC reached 104 states and 175 steps. The chart draws 15 states and 31 arrows.
The chart does not draw 82 steps that stay in one chart state.

## SAF_003 breaks
The shortest path has 7 steps:
0. 注文前
1. 注文を送信: 在庫引当中
2. 在庫を引当: 在庫引当中
3. 在庫確保を記録: 与信処理中
4. 与信を開始: 与信処理中
5. 与信がタイムアウト: 与信結果不明 / 照会待ち
6. 結果不明を拒否と誤判定 B1: 補償中 / 在庫戻し待ち
7. 在庫を戻す: 在庫戻し済み - 与信結果不明のまま補償中

## SAF_004 breaks
The shortest path has 8 steps:
0. 注文前
1. 注文を送信: 在庫引当中
2. 在庫を引当: 在庫引当中
3. 在庫確保を記録: 与信処理中
4. 与信を開始: 与信処理中
5. 与信がタイムアウト: 与信結果不明 / 照会待ち
6. 結果不明を拒否と誤判定 B1: 補償中 / 在庫戻し待ち
7. 在庫を戻す: 在庫戻し済み - 与信結果不明のまま補償中
8. 在庫戻しを記録: 在庫戻し済み - 与信結果不明のまま終了

## EVC_002_quiescent breaks
The shortest path has 11 steps:
0. 注文前
1. 注文を送信: 在庫引当中
2. 在庫を引当: 在庫引当中
3. 在庫確保を記録: 与信処理中
4. キャンセルを要求: 与信処理中 / 取消受付済み
5. 与信を開始: 与信処理中 / 取消受付済み
6. 決済基盤が承認: 与信処理中 / 取消受付済み
7. 与信がタイムアウト: 与信結果不明 / 照会待ち
8. 結果不明を拒否と誤判定 B1: 補償中 / 在庫戻し待ち
9. 決済基盤へ照会: 補償中 / 在庫戻し待ち
10. 在庫を戻す: 在庫戻し済み - 与信結果不明のまま補償中
11. 在庫戻しを記録: 在庫戻し済み - 与信結果不明のまま終了

## Rules that hold
SAF_001, SAF_002, EVC_001_quiescent, EVC_003_quiescent, EVC_004_quiescent, INV_ORD_001, INV_ORD_002, INV_ORD_003, INV_ORD_004, INV_ORD_005, INV_ORD_006, INV_ORD_007, INV_ORD_008, INV_ORD_009, INV_INV_001, INV_INV_003, INV_PAY_002, INV_PAY_003, NoDeadlock
