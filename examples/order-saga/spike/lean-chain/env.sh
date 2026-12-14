# Source this file to get the tool versions the spike was run with.
# SPIKE_TOOLS points at a directory outside the repository that holds quint 0.35.0
# (npm), QUINT_HOME and the leanfran builds (leanfran-rust adds cargo-leanfran, Charon and Aeneas);
# see NOTES.md for how it was filled.
: "${SPIKE_TOOLS:?set SPIKE_TOOLS to the directory with the spike tools}"
export PATH="$HOME/.elan/toolchains/leanprover--lean4---v4.35.0/bin:$SPIKE_TOOLS/quint/node_modules/.bin:$SPIKE_TOOLS/leanfran-result/bin:$SPIKE_TOOLS/leanfran-rust/bin:$PATH"
export QUINT_BIN="$SPIKE_TOOLS/quint/node_modules/.bin/quint"
export QUINT_HOME="$SPIKE_TOOLS/quint-home"
