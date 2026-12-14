# Extended SRS PBT / Mutation Adapter

External PBT (`fast-check`) and mutation testing adapter for Extended SRS.

- Runs property-based tests with `fast-check` per SRS property (`ref`) and emits `VerificationOutcome` JSON (`lane: "pbt"`, `strength: "sampling"`, `scope` with `numRuns`, `seed`, `counterexample`, and `artifact_hashes` with SHA-256 digests).
- Evaluates mutation test reports (both Stryker JSON report format and lightweight generic mutation summary format) against policy thresholds and emits `VerificationOutcome` JSON (`lane: "mutation"`, `strength: "check"`, `scope` with `mutationScore`, `totalMutants`, `killed`, `survived`, `timeout`, `noCoverage`, `threshold`, and `artifact_hashes` with SHA-256 digests).
- Supports negative controls (`control: true`) for both PBT (broken implementation must produce a counterexample and fail) and mutation testing (below-threshold or surviving mutants must fail).

## Setup

Complete the [shared setup](../README.md) with Node.js 24. Install the adapter from the Extended SRS root.

```sh
npm --prefix adapters/pbt-mutation ci --omit=dev
```

## Run properties with the TypeScript API

Define a `fast-check` property against your implementation for each SRS `ref`. Pass `specs: [{ ref, property }]` and `artifactHashes` for the SRS, property and implementation to `runPbtSuite`. Its return value contains `summaries` with the seed and any counterexample, and an `outcome` that can be passed to MCP's `record_verification`. Run the property against a deliberately broken implementation with `control: true` and check for `result: "failed"` on that ref. [PBT API](src/pbtRunner.ts) · [Order-saga properties](../../examples/order-saga/pbt/README.md)

## Evaluate a mutation report with the CLI

Run the mutation tool against your project first. The CLI reads its report and evaluates the score against the SRS policy or an explicit `--threshold`. This example reads an existing `reports/mutation.json`.

```sh
project=/absolute/path/to/project
node adapters/pbt-mutation/src/cli.ts mutation --srs "$project/srs.md" --report "$project/reports/mutation.json" --refs SAF-001 --out "$project/verification-run/mutation.json"
```

Replace `SAF-001` with the requirement exercised by the suite. Use `--hash` for additional implementation or test files under the SRS root. For a negative control, evaluate a report from a run with weakened tests using `--control --fail-on-survived` and a separate `--out` file. Inspect `outcomes[].result` in each output. Import the results with `record_verification` using paths relative to the SRS root. See the [order saga mutation suite](../../examples/order-saga/mutation/README.md) for a report-producing setup.
