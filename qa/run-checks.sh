#!/bin/sh
set -eu
npm run lint
npm run typecheck
npm run check:invariants
