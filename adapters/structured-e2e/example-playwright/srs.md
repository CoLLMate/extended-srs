<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 在庫管理の画面検証

<!--@srs
manifest:
  format: extended-srs/v1
  schema_version: 1.0.0
  project_name: 在庫管理の画面検証
  created: 1797292800
  updated: 1797292800
  files: [acceptance.md]
  verification_evidence_dir: .verification/evidence
@srs-->

<!--@srs: verification-policy
required_lanes:
  acceptance_criteria: [e2e]
targets:
  - id: stock-ui
    language: javascript
    e2e_channels: [ui]
e2e:
  suites:
    - id: reservations
      index: index.json
      operations: operations.json
      ref_prefix: AC-
@srs-->
