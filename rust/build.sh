#!/bin/sh
set -eu
cd "$(dirname "$0")"
rustc --edition=2021 --target wasm32-unknown-unknown --crate-type cdylib \
    -C opt-level=s -C panic=abort -C strip=symbols importacoes.rs -o ../importacoes.wasm
cargo build --locked --release --target wasm32-unknown-unknown
cp target/wasm32-unknown-unknown/release/a2m_excel.wasm ../excel.wasm
