#!/usr/bin/env bash
# READ-ONLY Supabase repo audit. Run from the repository root.
set -u
EXCL='--exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.next --exclude-dir=dist --exclude-dir=build'
TS='--include=*.ts --include=*.tsx --include=*.js --include=*.jsx --include=*.mjs'
section() { printf '\n==================== %s ====================\n' "$1"; }

section "1. PROJECT STRUCTURE & SUPABASE CONFIG"
ls -la | head -50
echo "--- supabase/ directory ---"
[ -d supabase ] && find supabase -maxdepth 2 -not -path '*/.temp/*' | sort || echo "NO supabase/ directory"
[ -f supabase/config.toml ] && echo "config.toml: yes" || echo "config.toml: no"
echo "--- package.json supabase deps/scripts ---"
[ -f package.json ] && grep -nE '"(@supabase/[^"]+|supabase)"|"(db|migrate|supabase)[^"]*"\s*:' package.json || echo "no package.json"
echo "--- client usage (files only) ---"
grep -rlE "createClient|createBrowserClient|createServerClient|@supabase/(supabase-js|ssr)" $EXCL . 2>/dev/null | head -40
echo "--- service_role usage (files only) ---"
grep -rliE "service_role|SUPABASE_SERVICE_ROLE" $EXCL $TS . 2>/dev/null
echo "--- direct Postgres usage (files only) ---"
grep -rlE "DATABASE_URL|POSTGRES_URL|from ['\"]pg['\"]|prisma|drizzle" $EXCL . 2>/dev/null | head -20

section "2. MIGRATION WORKFLOW"
find . -type d \( -name migrations -o -name drizzle -o -name prisma \) -not -path './node_modules/*' -not -path './.git/*' 2>/dev/null
ls supabase/migrations 2>/dev/null | head -100
echo "count: $(ls supabase/migrations 2>/dev/null | wc -l)"
echo "--- loose .sql files outside migrations ---"
find . -name '*.sql' -not -path './node_modules/*' -not -path './.git/*' -not -path './supabase/migrations/*' 2>/dev/null
echo "--- CI workflows touching supabase ---"
grep -rlE "supabase" .github/workflows 2>/dev/null

section "3. TABLES CREATED (file:line)"
grep -rniE "create[[:space:]]+table" --include='*.sql' $EXCL . 2>/dev/null

section "4. GRANT / REVOKE / DEFAULT PRIVILEGES"
grep -rniE "^\s*(grant|revoke)\b|alter[[:space:]]+default[[:space:]]+privileges" --include='*.sql' $EXCL . 2>/dev/null || echo "NONE FOUND"

section "5. RLS"
echo "--- ENABLE RLS ---"
grep -rniE "enable[[:space:]]+row[[:space:]]+level[[:space:]]+security" --include='*.sql' $EXCL . 2>/dev/null || echo "NONE FOUND"
echo "--- CREATE POLICY ---"
grep -rniE "create[[:space:]]+policy" --include='*.sql' $EXCL . 2>/dev/null || echo "NONE FOUND"
echo "--- RISKY: using (true) / with check (true) ---"
grep -rniE "(using|with[[:space:]]+check)[[:space:]]*\([[:space:]]*true[[:space:]]*\)" --include='*.sql' $EXCL . 2>/dev/null || echo "none"
echo "--- policies for anon/public ---"
grep -rniE "to[[:space:]]+(anon|public)\b" --include='*.sql' $EXCL . 2>/dev/null || echo "none"
echo "--- SECURITY DEFINER ---"
grep -rniE "security[[:space:]]+definer" --include='*.sql' $EXCL . 2>/dev/null || echo "none"
echo "--- views ---"
grep -rniE "create([[:space:]]+or[[:space:]]+replace)?[[:space:]]+view" --include='*.sql' $EXCL . 2>/dev/null || echo "none"
echo "--- user_metadata in SQL ---"
grep -rniE "user_metadata" --include='*.sql' $EXCL . 2>/dev/null || echo "none"

section "6. PRIVATE DATA INDICATORS"
grep -rniE "prayer|journal|note|study|profile|bookmark|favorite|saved|highlight|devotion|diary|message|email|phone" --include='*.sql' $EXCL . 2>/dev/null | grep -iE "create[[:space:]]+table|user_id|uuid" | head -60
grep -rniE "user_id|owner_id|created_by|auth\.users" --include='*.sql' $EXCL . 2>/dev/null | head -60

section "7. SECRETS SCAN (locations only, values never printed)"
echo "--- env files tracked by git ---"
git ls-files 2>/dev/null | grep -E '(^|/)\.env($|\.)' | grep -vE '\.example$|\.sample$|\.template$' || echo "none tracked"
grep -nE '^\.env' .gitignore 2>/dev/null || echo "WARNING: .env not in .gitignore"
echo "--- JWT-like strings (file:line only) ---"
git grep -nIE 'eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.' -- . ':!package-lock.json' ':!pnpm-lock.yaml' ':!yarn.lock' 2>/dev/null | cut -d: -f1,2 | sed 's/$/  [value hidden]/'
echo "--- secret-like patterns (file:line only) ---"
git grep -nIE 'sb_secret_[A-Za-z0-9_-]{10,}|postgres(ql)?://[^:]+:[^@[:space:]]+@' -- . 2>/dev/null | cut -d: -f1,2 | sed 's/$/  [value hidden]/'
echo "--- public-prefixed vars that look like secrets (names only) ---"
grep -rnoE "(NEXT_PUBLIC|VITE|PUBLIC|EXPO_PUBLIC)_[A-Z_]*(SERVICE|SECRET)[A-Z_]*" $EXCL . 2>/dev/null || echo "none"
echo "--- env files ever committed (commit id + path) ---"
git log --all --name-only --pretty=format:'%h' -- '.env' '.env.*' 2>/dev/null | head -20

section "8. TABLES THE APP CALLS"
grep -rnoE "\.from\(['\"][a-zA-Z0-9_]+['\"]\)" $EXCL $TS . 2>/dev/null | sed -E 's/.*\.from\(.([a-zA-Z0-9_]+).\)/\1/' | sort | uniq -c | sort -rn
echo "--- rpc calls ---"
grep -rnoE "\.rpc\(['\"][a-zA-Z0-9_]+['\"]" $EXCL $TS . 2>/dev/null | sed -E 's/.*rpc\(.([a-zA-Z0-9_]+).*/\1/' | sort | uniq -c

section "DONE (read-only)"
