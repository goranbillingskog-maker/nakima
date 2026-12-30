#!/usr/bin/env python3
"""
Import structured clinic price lists (prices jsonb, price_source_url, price_verified_at)
into Supabase after running scripts/migrations/20261230_add_price_columns.sql.

Usage:
  python3 scripts/import_structured_prices.py [path/to/verified_prices.json]
"""
import concurrent.futures
import json
import os
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_JSON = "/Users/goranbillingskog/.gemini/antigravity/brain/df189772-c9f7-4bf5-a984-06cdc8347408/scratch/verified_prices_imported_20261230.json"

PRICE_SUFFIX_RE = re.compile(
    r"\s*[-–:|,]?\s*(?:från\s+)?(?:\d{3,4}|[1-3][\s\u00a0.]\d{3})\s*(?:kr\b|kronor\b|sek\b|:-|,–|,-).*$",
    re.IGNORECASE,
)
LEADING_JUNK_RE = re.compile(r"^[\s|•●\-–:,.*]+")
MULTI_SPACE_RE = re.compile(r"\s+")

PROSE_LABEL_RE = re.compile(
    r"^(?:ett\s+|en\s+|av\s+|boka\s+|hos\s+oss|vi\s+|du\s+|för\s+dig|pris\s+per\s+)|(?:kostar|betalar\s+du|gäller|ingår\s+i)$",
    re.IGNORECASE,
)

def clean_price_label(raw_label: str, is_region_tariff: bool, duration_min):
    s = (raw_label or "").strip()
    # Strip trailing price repetitions so the table doesn't show "Massage 60 min 900 kr | 900 kr"
    s = PRICE_SUFFIX_RE.sub("", s)
    s = LEADING_JUNK_RE.sub("", s)
    s = MULTI_SPACE_RE.sub(" ", s).strip(" |-–:,.")
    if not s or len(s) < 3 or re.fullmatch(r"[\d\s\-–:,./]+", s) or PROSE_LABEL_RE.search(s):
        if is_region_tariff:
            return "Patientavgift (regionavtal)"
        if duration_min:
            return f"Behandling ({duration_min} min)"
        return "Behandling"
    # Truncate overly long prose snippets cleanly
    if len(s) > 64:
        cut = s[:64].rsplit(" ", 1)[0].rstrip(",;:-–")
        s = cut if len(cut) >= 15 else s[:64]
    return s[0].upper() + s[1:] if s else s

def build_clean_items(record):
    raw_items = record.get("items") or []
    cleaned = []
    seen = set()
    for it in raw_items:
        p = it.get("price_sek")
        if not isinstance(p, int) or p < 150 or p > 2500:
            continue
        dur = it.get("duration_min")
        is_reg = bool(it.get("is_region_tariff"))
        label = clean_price_label(it.get("label", ""), is_reg, dur)
        key = (label.lower(), p, dur)
        if key in seen:
            continue
        seen.add(key)
        entry = {"label": label, "price_sek": p}
        if dur:
            entry["duration_min"] = dur
        if is_reg:
            entry["is_region_tariff"] = True
        cleaned.append(entry)
        if len(cleaned) >= 12:
            break
    # Ensure at least the primary price exists
    if not cleaned and record.get("price_first_visit_sek"):
        entry = {
            "label": "Patientavgift (regionavtal)" if record.get("has_regionavtal") else "Första besök / behandling",
            "price_sek": record["price_first_visit_sek"],
        }
        if record.get("has_regionavtal"):
            entry["is_region_tariff"] = True
        cleaned.append(entry)
    return cleaned

def load_env():
    env_vars = {}
    for env_file in [".env", ".env.local"]:
        if os.path.exists(env_file):
            with open(env_file, "r", encoding="utf-8") as f:
                for line in f:
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    k, v = line.split("=", 1)
                    env_vars[k.strip()] = v.strip().strip('"').strip("'")
    return env_vars

def main():
    json_path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_JSON
    if not os.path.exists(json_path):
        raise SystemExit(f"Input JSON not found: {json_path}")

    env_vars = load_env()
    supabase_url = env_vars.get("VITE_SUPABASE_URL") or env_vars.get("SUPABASE_URL")
    service_key = env_vars.get("SUPABASE_SERVICE_ROLE_KEY")
    if not supabase_url or not service_key:
        raise SystemExit("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env")

    ctx = ssl._create_unverified_context()

    # Check if migration has been applied
    check_url = f"{supabase_url}/rest/v1/clinics?select=slug,prices,price_source_url,price_verified_at&limit=1"
    req = urllib.request.Request(
        check_url,
        headers={"apikey": service_key, "Authorization": f"Bearer {service_key}"},
    )
    try:
        with urllib.request.urlopen(req, context=ctx, timeout=15) as resp:
            resp.read()
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        if e.code == 400 and "prices" in err_body:
            print("Migration not yet applied in Supabase!")
            print("Run scripts/migrations/20261230_add_price_columns.sql in Supabase SQL Editor first, then re-run this script.")
            sys.exit(2)
        raise

    with open(json_path, encoding="utf-8") as f:
        records = json.load(f)

    print(f"Importing structured prices for {len(records)} clinics...")

    def patch_one(r):
        slug = r["slug"]
        items = build_clean_items(r)
        payload = {
            "prices": items,
            "price_source_url": r.get("price_url"),
            "price_verified_at": "2026-12-30",
        }
        url = f"{supabase_url}/rest/v1/clinics?slug=eq.{urllib.parse.quote(slug, safe='')}"
        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            method="PATCH",
            headers={
                "apikey": service_key,
                "Authorization": f"Bearer {service_key}",
                "Content-Type": "application/json",
                "Prefer": "return=minimal",
            },
        )
        with urllib.request.urlopen(req, context=ctx, timeout=20) as resp:
            return resp.getcode(), len(items)

    ok = 0
    total_rows = 0
    errs = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=20) as pool:
        futs = {pool.submit(patch_one, r): r["slug"] for r in records}
        for fut in concurrent.futures.as_completed(futs):
            slug = futs[fut]
            try:
                code, n_items = fut.result()
                if 200 <= code < 300:
                    ok += 1
                    total_rows += n_items
                else:
                    errs.append((slug, code))
            except Exception as e:
                errs.append((slug, str(e)[:80]))

    print(f"Done! Updated {ok}/{len(records)} clinics with {total_rows} structured price items. Errors: {len(errs)}")
    if errs:
        print("Sample errors:", errs[:5])

if __name__ == "__main__":
    main()
