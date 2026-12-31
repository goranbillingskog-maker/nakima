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
DURATION_IN_LABEL_RE = re.compile(
    r"\b(15|20|25|30|40|45|50|60|75|80|90|105|120)\s*(?:min|minuter)\b",
    re.IGNORECASE,
)
TRAILING_BARE_MIN_RE = re.compile(r"\b(30|45|60|75|90|120)$")
PROSE_LABEL_RE = re.compile(
    r"^(?:ett\s+|en\s+|av\s+|boka\s+|hos\s+oss|vi\s+|du\s+|för\s+dig|pris\s+per\s+)|(?:kostar|betalar\s+du|gäller|ingår\s+i)$",
    re.IGNORECASE,
)
SKIP_ITEM_RE = re.compile(
    r"(?:epassi|friskvårdsportal|rabattkort|klippkort|presentkort|3-kort|5-kort|10-kort)",
    re.IGNORECASE,
)

def normalize_caps(s: str) -> str:
    letters = [c for c in s if c.isalpha()]
    if len(letters) >= 5 and sum(1 for c in letters if c.isupper()) / len(letters) > 0.75:
        return s[0].upper() + s[1:].lower()
    return s[0].upper() + s[1:] if s else s

def clean_price_item(raw_label: str, fallback_dur, is_region_tariff: bool, is_massage_only: bool):
    s = (raw_label or "").strip()
    if SKIP_ITEM_RE.search(s):
        return None, None

    # Always prefer duration explicitly written inside this item's own label
    own_dur_m = DURATION_IN_LABEL_RE.search(s)
    if own_dur_m:
        dur = int(own_dur_m.group(1))
    else:
        # Check for labels like "MASSAGE 30"
        s_no_price = PRICE_SUFFIX_RE.sub("", s).strip()
        bare_m = TRAILING_BARE_MIN_RE.search(s_no_price)
        if bare_m and re.search(r"massage|behandling", s_no_price, re.I):
            dur = int(bare_m.group(1))
        else:
            # Only keep fallback_dur if label doesn't mention a conflicting number or isn't a bare duration
            dur = fallback_dur

    s = PRICE_SUFFIX_RE.sub("", s)
    s = LEADING_JUNK_RE.sub("", s)
    s = MULTI_SPACE_RE.sub(" ", s).strip(" |-–:,.")

    # Remove redundant duration from label when we already have dur in the Tid column
    if dur:
        stripped_dur = re.sub(
            rf"(?:^|\s*[-–:,|]\s*|\s+){dur}\s*(?:min|minuter)?(?:\s*[-–:,|]\s*|\s+|$)",
            " ",
            s,
            flags=re.IGNORECASE,
        )
        stripped_dur = MULTI_SPACE_RE.sub(" ", stripped_dur).strip(" |-–:,.")
        if stripped_dur and len(stripped_dur) >= 3:
            s = stripped_dur
        else:
            # Label was ONLY "60 min" or "30min"
            s = "Massage" if is_massage_only else "Behandling"

    if not s or len(s) < 3 or re.fullmatch(r"[\d\s\-–:,./]+", s) or PROSE_LABEL_RE.search(s):
        if is_region_tariff:
            s = "Patientavgift (regionavtal)"
        elif is_massage_only:
            s = "Massage"
        else:
            s = "Behandling"

    if len(s) > 64:
        cut = s[:64].rsplit(" ", 1)[0].rstrip(",;:-–")
        s = cut if len(cut) >= 15 else s[:64]

    return normalize_caps(s), dur

def build_clean_items(record):
    raw_items = record.get("items") or []
    services = record.get("services") or []
    is_massage_only = services == ["massage"]
    primary_price = record.get("price_first_visit_sek")

    cleaned = []
    seen_exact = set()
    by_label_dur = {}

    for it in raw_items:
        p = it.get("price_sek")
        if not isinstance(p, int) or p < 150 or p > 2500:
            continue
        is_reg = bool(it.get("is_region_tariff"))
        label, dur = clean_price_item(it.get("label", ""), it.get("duration_min"), is_reg, is_massage_only)
        if label is None:
            continue

        # Deduplicate exact (label, price, dur)
        exact_key = (label.lower(), p, dur)
        if exact_key in seen_exact:
            continue
        seen_exact.add(exact_key)

        # Deduplicate ambiguous identical (label, dur) with different prices (e.g. city switchers or Epassi)
        ld_key = (label.lower(), dur)
        if ld_key in by_label_dur:
            # Keep the one matching primary_price if applicable; otherwise keep the first
            prev_idx = by_label_dur[ld_key]
            if primary_price and p == primary_price and cleaned[prev_idx]["price_sek"] != primary_price:
                cleaned[prev_idx]["price_sek"] = p
            continue

        entry = {"label": label, "price_sek": p}
        if dur:
            entry["duration_min"] = dur
        if is_reg:
            entry["is_region_tariff"] = True

        by_label_dur[ld_key] = len(cleaned)
        cleaned.append(entry)
        if len(cleaned) >= 10:
            break

    # Ensure at least the primary price exists
    if not cleaned and primary_price:
        entry = {
            "label": "Patientavgift (regionavtal)" if record.get("has_regionavtal") else ("Massage" if is_massage_only else "Första besök / behandling"),
            "price_sek": primary_price,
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

    print(f"Importing cleaned structured prices for {len(records)} clinics...")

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

    print(f"Done! Updated {ok}/{len(records)} clinics with {total_rows} cleaned structured price items. Errors: {len(errs)}")
    if errs:
        print("Sample errors:", errs[:5])

if __name__ == "__main__":
    main()
