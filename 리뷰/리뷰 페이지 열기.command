#!/bin/bash
# 두 번 클릭하면 리뷰 페이지가 열린다.
cd "$(dirname "$0")" || exit 1
if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))' 2>/dev/null; then
  echo "파이썬이 필요해요. 설치 창이 뜨면 '설치'를 누르고, 끝난 뒤 이 파일을 다시 열어 주세요."
  xcode-select --install 2>/dev/null
  read -r -p "Enter를 누르면 닫혀요."
  exit 1
fi
exec python3 review.py
