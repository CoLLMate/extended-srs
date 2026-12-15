<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 在庫の受入条件

<!--@srs: use-cases: list[0]
uc_id: UC-001
name: 在庫を引き当てる
priority: must
description: 申込数を在庫数から引き、残数を表示する。
actors: [担当者]
acceptance_criteria:
  - id: AC-UC001-01
    scenario: 追加した商品の在庫を引き当てる
    given: [空の在庫に商品を3個追加する]
    when: [2個を引き当てる]
    then: [引当の前は3個、後は1個になる]
  - id: AC-UC001-02
    scenario: 未登録の商品を照会する
    given: [在庫は空である]
    when: [未登録の商品の残数を照会する]
    then: [残数は0個と表示する]
@srs-->
