#!/usr/bin/env bash
set -euo pipefail

# High-confidence secret patterns only. Development placeholders are not
# secrets; this check is a fast pre-merge guard, not a full secret scanner.
patterns=(
  '-----BEGIN ([A-Z ]+ )?PRIVATE KEY-----'
  'gh[pousr]_[A-Za-z0-9]{36,}'
  'github_pat_[A-Za-z0-9_]{20,}'
  'AKIA[0-9A-Z]{16}'
  'xox[baprs]-[A-Za-z0-9-]{10,}'
  'sk-[A-Za-z0-9]{20,}'
)

found=0

while IFS= read -r file; do
  case "$file" in
    scripts/check-secrets.sh|.env.example|pnpm-lock.yaml) continue ;;
  esac

  for pattern in "${patterns[@]}"; do
    if matches=$(grep -nEI "$pattern" "$file" 2>/dev/null); then
      echo "::error file=$file::Possible secret matching /$pattern/"
      echo "$matches"
      found=1
    fi
  done
done < <(git ls-files)

if [[ "$found" -ne 0 ]]; then
  echo "Secret scan failed. Remove the matched value or add a reviewed allowlist entry."
  exit 1
fi

echo "Secret scan passed."
