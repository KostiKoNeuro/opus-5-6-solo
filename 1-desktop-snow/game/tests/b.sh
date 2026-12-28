#!/bin/bash
# build wrapper for the test loop: readable compiler output from Git Bash
cd "$(dirname "$0")/.." && cmd //c ".\\build.cmd" 2>&1 | iconv -f cp866 -t utf-8 | grep -vE "^(main|desk|world|life|art|gfx)\.cpp|Создание кода|Создание библиотеки|^$"
