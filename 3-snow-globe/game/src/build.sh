#!/bin/sh
# usage: npm i three@0.188 esbuild@0.28 && sh src/build.sh
cd "$(dirname "$0")/.."
NM="${NODE_PATH:-./node_modules}"
NODE_PATH="$NM" node "$NM/esbuild/bin/esbuild" src/main.js --bundle --format=iife --target=es2022 --loader:.jpg=dataurl --outfile=assets/app.js --charset=utf8 ${MIN:---minify} --log-level=warning
ls -la assets/app.js | awk '{print $5}'
