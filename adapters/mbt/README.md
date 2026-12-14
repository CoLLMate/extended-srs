# Extended SRS MBT Adapter

External Model-Based Testing (MBT) adapter for Extended SRS. Install this adapter to generate Quint traces and replay them against your implementation.

## Capabilities

- **Trace config derivation (`deriveTraceConfig`)**: reads `srs.md` (`formal_models[]`, `verification-policy`, `manifest.verification_evidence_dir`) via `extended-srs-core` and derives `samples`, `maxSteps`, `seed`, `main`, `init`, `step`, `targetIds`, and `refs`.
- **ITF trace generation (`generateItfTraces`)**: invokes Quint (`quint run --n-traces ... --out-itf ...`) to produce deterministic ITF trace sets with SHA-256 digests.
- **Multi-language driver scaffolding (`generateDriverSkeleton`)**: generates trace replay driver skeletons for `typescript`, `go`, and `rust` conforming to the shared `MbtDriver` contract (`init`, `step`, `projectState`).
- **Trace replay & negative controls (`replayItfTrace`, `replayTraceFiles`, `runMbtAdapter`)**: replays ITF traces against an executable TypeScript driver and deliberately broken negative control drivers (`control: true`), reporting step-level state mismatches.
- **Evidence output (`buildMbtVerificationOutcome`, `writeMbtVerificationOutcome`)**: emits schema-validated `VerificationOutcome` JSON (`lane: "mbt"`) with real SHA-256 `artifact_hashes` to `manifest.verification_evidence_dir`.

## Generate traces and a driver

Complete the [shared setup](../README.md) using Node.js 24. Run these commands from the repository root. The adapter lockfile includes Quint 0.35.0.

```sh
npm --prefix adapters/mbt ci --omit=dev
project="$PWD/examples/order-saga"
out_dir="$(mktemp -d)"
npm --prefix adapters/mbt run cli -- derive-config "$project"
npm --prefix adapters/mbt run cli -- generate-traces "$project" "$out_dir/traces"
npm --prefix adapters/mbt run cli -- scaffold-driver "$project/quint/order_saga.qnt" typescript "$out_dir/driver"
```

Inspect the derived `main`, `init`, `step` and bounds before generating traces for your own model. Use `go` or `rust` as the second `scaffold-driver` argument for those driver skeletons.

## Replay against your implementation

Implement `init`, `step` and `projectState` so the driver calls your system and reads back its state. The CLI generates the traces and skeleton. For replay and evidence, call `runMbtAdapter(project, { driver, negativeControls, extraArtifactPaths })` from [the TypeScript API](src/index.ts). Pass a deliberately broken driver as `{ name, ref, driver }` in `negativeControls` and include the implementation and driver sources in `extraArtifactPaths`.

The normal replay should match each projected state. The broken driver should produce a mismatch and a `control: true` entry with `result: "failed"`. The API returns `evidencePath` for the generated `mbt-trace-replay.json`. The order-saga example includes working TypeScript, Go and Rust drivers and their state comparisons. [Order-saga MBT](../../examples/order-saga/mbt/README.md)
