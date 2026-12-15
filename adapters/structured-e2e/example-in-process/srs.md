<!-- Copyright (c) 2026 CoLLMate, Inc. -->
<!-- SPDX-License-Identifier: Apache-2.0 -->

# 在庫の引き当て

<!--@srs
manifest:
  format: extended-srs/v1
  schema_version: 1.0.0
  project_name: 在庫管理
  created: 1796601600
  updated: 1796601600
  files: [acceptance.md]
  verification_evidence_dir: .verification/evidence
@srs-->

<!--@srs: verification-policy
required_lanes:
  acceptance_criteria: [e2e]
targets:
  - id: stock
    language: javascript
    e2e_channels: [in-process]
e2e:
  suites:
    - id: reservations
      index: index.json
      operations: operations.json
      ref_prefix: AC-
@srs-->
