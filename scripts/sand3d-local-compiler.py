#!/usr/bin/env python3
"""
Sovereign Local Sand3D Toolchain (`sand3d-local-compiler.py`)
Runs inside the isolated git-ignored `custom-library/sand3d-vault/toolchain/.venv` (`Python 3.13 + bpy 5.2.5 + sand3d 1.7.0 + pyarrow`).

Subcommands:
1. `mirror-all <vault_root>` — Streams all 32 HuggingFace Parquet shards across the 6 official Sandflow datasets
   using Columnar HTTP 206 Range projection (skipping 100% of the ~2.55 GB `render` PNG thumbnail column),
   storing all 116,151 parametric Python `program` DNA sources into `dna-programs/<domain>.s3ddna` with O(1)
   byte-offset random access and writing the compact global catalog `dna-catalog.s3dcat`.
2. `daemon` — Persistent warm in-process `bpy 5.2.5 + sand3d 1.7.0` JSON-RPC compiler over stdin/stdout (with
   C-level stdout fd redirection so Blender's internal C logs never pollute JSON-RPC).
3. `smoke` — Quick verification of HTTP 206 Columnar Range + warm `bpy` Dual-LOD GLB compilation.
"""

from __future__ import annotations

import ast
from concurrent.futures import ThreadPoolExecutor, as_completed
import contextlib
import hashlib
import io
import json
import math
import os
import re
import struct
import sys
import tempfile
import time
import zlib
from typing import Any

import urllib3

DATASETS_ORDER = [
    "sand3d-articraft",
    "sand3d-simready",
    "sand3d-objaverse",
    "sand3d-nature",
    "sand3d-automate",
    "sand3d-cad",
]

DATASET_SHORT_TAG = {
    "sand3d-articraft": "art",
    "sand3d-simready": "sim",
    "sand3d-objaverse": "obj",
    "sand3d-nature": "nat",
    "sand3d-automate": "aut",
    "sand3d-cad": "cad",
}

VAULT_DOMAINS_ORDER = [
    "01-articulated",
    "02-furniture-interior",
    "03-appliances-electronics",
    "04-kitchen-everyday",
    "05-nature-trees-flora",
    "06-nature-rocks-water",
    "07-architecture-street",
    "08-vehicles-transport",
    "09-tools-laboratory",
    "10-music-art-relics",
    "11-characters-creatures",
    "12-cad-mechanical",
]

ALLOWED_IMPORT_ROOTS = frozenset({"sand3d", "math", "numpy", "random", "functools", "itertools"})
FORBIDDEN_AST_NAMES = frozenset(
    {
        "__import__",
        "eval",
        "exec",
        "compile",
        "open",
        "input",
        "breakpoint",
        "globals",
        "locals",
        "vars",
        "getattr",
        "setattr",
        "delattr",
        "__subclasses__",
        "__bases__",
        "__mro__",
        "__globals__",
        "__code__",
        "__builtins__",
    }
)


def fnv1a_hex8(text: str) -> str:
    """Bit-identical to TypeScript `fnv1aHex8` in `Sand3dPackTypes.ts` (UTF-16 code units)."""
    h = 0x811C9DC5
    utf16 = text.encode("utf-16-le")
    for i in range(0, len(utf16), 2):
        code_unit = utf16[i] | (utf16[i + 1] << 8)
        h ^= code_unit
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f"{h:08x}"


def sanitize_sand3d_asset_id(dataset: str, entry_id: str, title: str | None = None) -> str:
    """Bit-identical to TypeScript `sanitizeSand3dShardAssetId` in `Sand3dPackTypes.ts`."""
    ds_tag = DATASET_SHORT_TAG.get(dataset, "ext")
    hash8 = fnv1a_hex8(f"{dataset}:{entry_id}")
    raw = (title.strip() if title and title.strip() else entry_id).lower()
    raw = re.sub(r"^(articraft|simready|objaverse|nature|automate|zero-to-cad)[-_]+", "", raw, flags=re.I)
    raw = re.sub(r"^rec[-_]+", "", raw, flags=re.I)
    raw = re.sub(r"[^a-z0-9]+", "-", raw).strip("-")[:28].rstrip("-")
    return f"s3d-{ds_tag}-{raw or 'item'}-{hash8}"


def derive_readable_title(dataset: str, entry_id: str, entry: str | None, family: str | None, domain: str | None, subject: str | None) -> str:
    candidates = [
        subject,
        entry,
        f"{domain}_{entry_id[-4:]}" if (domain and not domain.isdigit()) else None,
        family if (family and not family.isdigit()) else None,
        re.sub(
            r"[_-][0-9a-f]{16,}.*$",
            "",
            re.sub(
                r"^rec[-_]+",
                "",
                re.sub(r"^(articraft|simready|objaverse|nature|automate|zero-to-cad)[-_]+", "", entry_id, flags=re.I),
                flags=re.I,
            ),
        ),
    ]
    for cand in candidates:
        clean = (cand or "").strip()
        if len(clean) >= 2 and not re.match(r"^[0-9a-f-]{20,}$", clean, flags=re.I):
            return clean.replace("_", " ").strip()
    short_ds = dataset.replace("sand3d-", "")
    return f"{short_ds} prop {entry_id[-6:]}"


def classify_vault_domain(dataset: str, title: str, family: str | None, subject: str | None, n_joints: int) -> str:
    ds = dataset.lower()
    hay = f"{title} {family or ''} {subject or ''}".lower()

    if ds in ("sand3d-cad", "sand3d-automate"):
        if n_joints > 0 and re.search(r"door|drawer|hinge|clamp|plier|scissor|valve", hay):
            return "01-articulated"
        return "12-cad-mechanical"

    if ds == "sand3d-nature":
        if re.search(
            r"\b(rock|stone|boulder|cliff|pebble|terrain|cave|mountain|log|stump|driftwood|shore|coast|water|pond|lake|coral|reef|sand|island)\b",
            hay,
        ):
            return "06-nature-rocks-water"
        return "05-nature-trees-flora"

    if n_joints > 0 or ds == "sand3d-articraft":
        return "01-articulated"

    if re.search(
        r"\b(tree|oak|pine|birch|willow|palm|bush|shrub|fern|moss|grass|flower|plant|leaf|vine|bamboo|mushroom|cactus|succulent|foliage)\b",
        hay,
    ):
        return "05-nature-trees-flora"
    if re.search(
        r"\b(rock|boulder|stone|cliff|pebble|crystal|coral|driftwood|stump|log|pond|waterfall|terrain)\b",
        hay,
    ):
        return "06-nature-rocks-water"
    if re.search(
        r"\b(car|sedan|truck|bus|van|suv|bicycle|bike|motorcycle|scooter|boat|ship|yacht|canoe|kayak|plane|aircraft|helicopter|drone|train|locomotive|tractor|wagon|rocket|submarine)\b",
        hay,
    ):
        return "08-vehicles-transport"
    if re.search(
        r"\b(dock|pier|bridge|house|building|cabin|tower|arch|gate|fence|wall|bench|streetlight|street_lamp|lantern|fountain|signpost|hydrant|mailbox|gazebo|pavilion|stairs|pillar)\b",
        hay,
    ):
        return "07-architecture-street"
    if re.search(
        r"\b(violin|guitar|piano|drum|trumpet|flute|cello|harp|sax|statue|sculpture|trophy|medal|crown|sword|shield|anchor|artifact|relic|globe|treasure|vase|urn|frame|painting)\b",
        hay,
    ):
        return "10-music-art-relics"
    if re.search(
        r"\b(robot|mech|android|animal|dog|cat|bird|fish|horse|bear|deer|frog|turtle|dragon|creature|monster|character|figurine|doll|skull|skeleton)\b",
        hay,
    ):
        return "11-characters-creatures"
    if re.search(
        r"\b(microscope|telescope|flask|beaker|test_tube|syringe|centrifuge|scale|compass|caliper|wrench|hammer|screwdriver|drill|saw|pliers|anvil|gear|turbine|valve|gauge|medical|lab)\b",
        hay,
    ):
        return "09-tools-laboratory"
    if re.search(
        r"\b(washer|washing_machine|dryer|fridge|refrigerator|oven|stove|microwave|toaster|blender|kettle|coffee|espresso|tv|television|monitor|laptop|computer|keyboard|phone|camera|speaker|radio|fan|heater|printer|lamp)\b",
        hay,
    ):
        return "03-appliances-electronics"
    if re.search(
        r"\b(chair|armchair|sofa|couch|stool|table|desk|workbench|bed|mattress|cabinet|wardrobe|bookshelf|shelf|drawer|dresser|nightstand|mirror|rug|carpet|curtain|cushion|pillow)\b",
        hay,
    ):
        return "02-furniture-interior"
    return "04-kitchen-everyday"


def classify_stage_role_bit(title: str, entry: str | None, program: str) -> int:
    """Returns `0` for standalone `prop`, `1` for full-ground `vignette` / terrain diorama."""
    head = f"{title} {entry or ''}".lower()
    if re.search(r"\b(vignette|diorama|landscape|meadow_scene|forest_floor|shoreline_scene|pond_scene)\b", head):
        return 1
    prog_head = program[:900]
    if "bounded_ground(" in prog_head or "continuous_moss_carpet(" in prog_head or "terrain_patch(" in prog_head:
        return 1
    return 0


def validate_sand3d_program_ast(program_src: str) -> None:
    """Rejects any Python AST node that imports non-math/sand3d modules or accesses dunder/IO builtins."""
    tree = ast.parse(program_src, mode="exec")
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root_mod = alias.name.split(".")[0]
                if root_mod not in ALLOWED_IMPORT_ROOTS:
                    raise ValueError(f"Disallowed import '{alias.name}' in Sand3D program AST.")
        elif isinstance(node, ast.ImportFrom):
            root_mod = (node.module or "").split(".")[0]
            if node.level != 0 or root_mod not in ALLOWED_IMPORT_ROOTS:
                raise ValueError(f"Disallowed from-import '{node.module}' in Sand3D program AST.")
        elif isinstance(node, ast.Name):
            if node.id in FORBIDDEN_AST_NAMES or node.id.startswith("__"):
                raise ValueError(f"Disallowed identifier '{node.id}' in Sand3D program AST.")
        elif isinstance(node, ast.Attribute):
            if node.attr in FORBIDDEN_AST_NAMES or node.attr.startswith("__"):
                raise ValueError(f"Disallowed attribute '{node.attr}' in Sand3D program AST.")


class CoalescedHttpRangeFile(io.RawIOBase):
    """Seekable read-only file over HTTP 206 Range backed by pre-fetched coalesced byte spans (`0` PNG bytes!)."""

    def __init__(self, pool: urllib3.PoolManager, url: str, file_size: int) -> None:
        super().__init__()
        self._pool = pool
        self._url = url
        self._size = file_size
        self._pos = 0
        self._spans: list[tuple[int, int, bytes]] = []
        self.downloaded_bytes = 0
        self.range_requests = 0

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        if whence == io.SEEK_SET:
            self._pos = offset
        elif whence == io.SEEK_CUR:
            self._pos += offset
        elif whence == io.SEEK_END:
            self._pos = self._size + offset
        self._pos = max(0, min(self._size, self._pos))
        return self._pos

    def tell(self) -> int:
        return self._pos

    def _fetch_range(self, start: int, end_inclusive: int) -> bytes:
        start = max(0, start)
        end_inclusive = min(self._size - 1, end_inclusive)
        if end_inclusive < start:
            return b""
        headers = {"Range": f"bytes={start}-{end_inclusive}"}
        last_err: Exception | None = None
        for attempt in range(6):
            try:
                resp = self._pool.request(
                    "GET",
                    self._url,
                    headers=headers,
                    redirect=True,
                    timeout=urllib3.Timeout(connect=15.0, read=60.0),
                )
                if resp.status in (200, 206):
                    data = resp.data
                    if resp.status == 200:
                        data = data[start : end_inclusive + 1]
                    self.downloaded_bytes += len(data)
                    self.range_requests += 1
                    return data
                if resp.status in (429, 500, 502, 503, 504):
                    time.sleep(1.4 * (attempt + 1))
                    continue
                raise RuntimeError(f"HTTP {resp.status} fetching range {start}-{end_inclusive} of {self._url}")
            except Exception as exc:
                last_err = exc
                time.sleep(1.2 * (attempt + 1))
        raise RuntimeError(f"Failed range {start}-{end_inclusive} of {self._url}: {last_err}")

    def prefetch_spans(self, raw_spans: list[tuple[int, int]], max_gap: int = 65536) -> None:
        if not raw_spans:
            return
        intervals = sorted((max(0, s), min(self._size, s + ln)) for s, ln in raw_spans if ln > 0)
        merged: list[list[int]] = []
        for s, e in intervals:
            if not merged or s - merged[-1][1] > max_gap:
                merged.append([s, e])
            else:
                merged[-1][1] = max(merged[-1][1], e)
        self._spans = []
        for s, e in merged:
            buf = self._fetch_range(s, e - 1)
            self._spans.append((s, s + len(buf), buf))

    def readinto(self, b: Any) -> int:
        mv = memoryview(b)
        want = len(mv)
        if want == 0 or self._pos >= self._size:
            return 0
        end_pos = min(self._size, self._pos + want)
        actual_len = end_pos - self._pos

        for s, e, buf in self._spans:
            if s <= self._pos and end_pos <= e:
                off = self._pos - s
                mv[:actual_len] = buf[off : off + actual_len]
                self._pos += actual_len
                return actual_len

        fetch_start = self._pos
        fetch_end = min(self._size, max(end_pos, self._pos + 65536))
        buf = self._fetch_range(fetch_start, fetch_end - 1)
        self._spans.append((fetch_start, fetch_start + len(buf), buf))
        take = min(actual_len, len(buf))
        mv[:take] = buf[:take]
        self._pos += take
        return take


WANTED_PARQUET_COLUMNS = [
    "id",
    "family",
    "domain",
    "subject",
    "prompt",
    "entry",
    "program",
    "program_sha256",
    "usda_path",
    "usda_bytes",
    "usda_sha256",
    "n_joints",
    "f_score",
    "triangles",
    "license",
    "source_license",
    "attribution",
]


def stream_parquet_without_render(
    pool: urllib3.PoolManager,
    dataset_short_id: str,
    parquet_url: str,
    parquet_size: int,
):
    import pyarrow.parquet as pq

    rf = CoalescedHttpRangeFile(pool, parquet_url, parquet_size)
    tail_start = max(0, parquet_size - 262144)
    rf.prefetch_spans([(0, 8), (tail_start, parquet_size - tail_start)], max_gap=0)

    pf = pq.ParquetFile(rf)
    schema_names = set(pf.schema_arrow.names)
    active_cols = [c for c in WANTED_PARQUET_COLUMNS if c in schema_names]

    meta = pf.metadata
    rows_out: list[dict[str, Any]] = []

    for rg_idx in range(meta.num_row_groups):
        rg = meta.row_group(rg_idx)
        spans: list[tuple[int, int]] = []
        for col_idx in range(rg.num_columns):
            col_meta = rg.column(col_idx)
            path_root = col_meta.path_in_schema.split(".")[0]
            if path_root in active_cols:
                dict_off = col_meta.dictionary_page_offset
                data_off = col_meta.data_page_offset
                start_off = min(x for x in (dict_off, data_off, col_meta.file_offset) if x is not None and x > 0)
                spans.append((max(0, start_off - 64), int(col_meta.total_compressed_size) + 256))
        rf.prefetch_spans(spans, max_gap=65536)
        table = pf.read_row_group(rg_idx, columns=active_cols)
        pydict = table.to_pydict()
        n_rows = table.num_rows
        for i in range(n_rows):
            row = {k: pydict[k][i] for k in active_cols}
            row["dataset"] = dataset_short_id
            rows_out.append(row)

    return rows_out, rf.downloaded_bytes, rf.range_requests


def run_mirror_all(vault_root: str) -> None:
    """
    Mirrors 100% of all 116,151 Sand3D assets across all 32 Parquet shards into:
      - `<vault_root>/dna-programs/<domain>.s3ddna` (O(1) random-access Zlib DNA blocks)
      - `<vault_root>/dna-catalog.s3dcat` (compact zlib-compressed tuple catalog for `<35ms` Node boot)
      - `<vault_root>/vault-manifest.json` (updated upstream commit SHAs + full mirror counts)
    """
    t0 = time.perf_counter()
    os.makedirs(vault_root, exist_ok=True)
    dna_dir = os.path.join(vault_root, "dna-programs")
    os.makedirs(dna_dir, exist_ok=True)

    pool = urllib3.PoolManager(maxsize=16)

    # 1. Discover upstream commit SHAs & Parquet shard URLs across all 6 Sandflow datasets
    upstream_meta: dict[str, dict[str, Any]] = {}
    shard_jobs: list[tuple[int, str, str, int, str]] = []
    job_seq = 0
    total_remote_parquet_bytes = 0

    for ds in DATASETS_ORDER:
        commit_sha = "unknown"
        last_mod = ""
        try:
            r_meta = pool.request("GET", f"https://huggingface.co/api/datasets/Sandflow/{ds}", timeout=15.0)
            if r_meta.status == 200:
                jm = json.loads(r_meta.data.decode("utf-8"))
                commit_sha = jm.get("sha") or "unknown"
                last_mod = jm.get("lastModified") or ""
        except Exception:
            pass

        r_pq = pool.request("GET", f"https://datasets-server.huggingface.co/parquet?dataset=Sandflow/{ds}", timeout=20.0)
        if r_pq.status != 200:
            raise RuntimeError(f"Failed listing Parquet shards for {ds}: HTTP {r_pq.status}")
        pq_files = json.loads(r_pq.data.decode("utf-8")).get("parquet_files") or []
        # Include all configs & splits (`default`, `parts`, `train`, `validation`), deduplicating strictly by full `url`
        seen_urls: set[str] = set()
        ds_shards = 0
        for pf_info in pq_files:
            url_str = str(pf_info.get("url") or "")
            if not url_str or url_str in seen_urls:
                continue
            seen_urls.add(url_str)
            cfg_tag = str(pf_info.get("config") or "default")
            split_tag = str(pf_info.get("split") or "train")
            fn = f"{cfg_tag}/{split_tag}/{pf_info.get('filename') or ds_shards}"
            sz = int(pf_info["size"])
            total_remote_parquet_bytes += sz
            shard_jobs.append((job_seq, ds, url_str, sz, fn))
            job_seq += 1
            ds_shards += 1

        upstream_meta[ds] = {
            "repoId": f"Sandflow/{ds}",
            "commitSha": commit_sha,
            "lastModified": last_mod,
            "parquetShards": ds_shards,
            "mirroredDnaFull": True,
        }

    print(
        f"[mirror-all] Discovered {len(shard_jobs)} Parquet shards across {len(DATASETS_ORDER)} datasets "
        f"(raw Parquet size = {total_remote_parquet_bytes / (1024 * 1024):.1f} MB; skipping 100% of `render` PNGs)...",
        flush=True,
    )

    # 2. Stream all 32 Parquet shards concurrently (6 workers)
    results_by_seq: dict[int, list[dict[str, Any]]] = {}
    total_downloaded_bytes = 0
    total_range_reqs = 0

    with ThreadPoolExecutor(max_workers=6) as ex:
        fut_map = {
            ex.submit(stream_parquet_without_render, pool, ds, url, sz): (seq, ds, fn, sz)
            for (seq, ds, url, sz, fn) in shard_jobs
        }
        done_cnt = 0
        for fut in as_completed(fut_map):
            seq, ds, fn, sz = fut_map[fut]
            rows, dl_b, n_req = fut.result()
            results_by_seq[seq] = rows
            total_downloaded_bytes += dl_b
            total_range_reqs += n_req
            done_cnt += 1
            pct_saved = 100.0 * (1.0 - (dl_b / max(1, sz)))
            print(
                f"  [{done_cnt:02d}/{len(shard_jobs)}] {ds} ({fn}): {len(rows)} rows · "
                f"downloaded {dl_b / 1024 / 1024:.2f} MB of {sz / 1024 / 1024:.1f} MB ({pct_saved:.1f}% PNG skipped)",
                flush=True,
            )

    # 3. Deduplicate & write O(1) random-access `dna-programs/<domain>.s3ddna` + compact `dna-catalog.s3dcat`
    dna_files: dict[str, io.BufferedWriter] = {}
    dna_tmp_paths: dict[str, str] = {}
    dna_offsets: dict[str, int] = {}

    for dom in VAULT_DOMAINS_ORDER:
        tmp_p = os.path.join(dna_dir, f"{dom}.s3ddna.tmp")
        fh = open(tmp_p, "wb")
        fh.write(b"S3DDNA01")
        dna_files[dom] = fh
        dna_tmp_paths[dom] = tmp_p
        dna_offsets[dom] = 8

    seen_origins: set[str] = set()
    seen_asset_ids: set[str] = set()
    # Tuple format in `dna-catalog.s3dcat`:
    # [0:assetId, 1:dsIdx, 2:entryId, 3:domIdx, 4:stageRoleBit, 5:nJoints, 6:fScore100, 7:usdaKB,
    #  8:dnaOffset, 9:dnaCompLen, 10:title, 11:tagsStr, 12:attribution]
    catalog_tuples: list[list[Any]] = []
    counts_by_ds = {ds: 0 for ds in DATASETS_ORDER}
    counts_by_dom = {dom: 0 for dom in VAULT_DOMAINS_ORDER}

    ds_to_idx = {ds: i for i, ds in enumerate(DATASETS_ORDER)}
    dom_to_idx = {dom: i for i, dom in enumerate(VAULT_DOMAINS_ORDER)}

    for seq in sorted(results_by_seq.keys()):
        for r in results_by_seq[seq]:
            ds = str(r["dataset"])
            entry_id = str(r.get("id") or "").strip()
            prog = str(r.get("program") or "")
            if not entry_id or not prog:
                continue
            origin_key = f"{ds}:{entry_id}"
            if origin_key in seen_origins:
                continue
            seen_origins.add(origin_key)

            entry_fn = r.get("entry")
            family = r.get("family")
            domain_col = r.get("domain")
            subject = r.get("subject")
            prompt_txt = r.get("prompt")
            n_joints = int(r.get("n_joints") or 0)
            f_score = float(r.get("f_score") or 0.95)
            usda_bytes = int(r.get("usda_bytes") or 0)
            prog_sha = str(r.get("program_sha256") or "")
            attrib = str(r.get("attribution") or "").strip()

            title = derive_readable_title(ds, entry_id, entry_fn, family, domain_col, subject)
            asset_id = sanitize_sand3d_asset_id(ds, entry_id, title)
            if asset_id in seen_asset_ids:
                asset_id = f"{asset_id}-{len(seen_asset_ids) % 997}"
            seen_asset_ids.add(asset_id)

            v_dom = classify_vault_domain(ds, title, family, subject, n_joints)
            role_bit = classify_stage_role_bit(title, entry_fn, prog)

            dna_blob = json.dumps(
                {"p": prog, "e": entry_fn or "", "s": prog_sha},
                separators=(",", ":"),
            ).encode("utf-8")
            comp_dna = zlib.compress(dna_blob, level=6)
            off = dna_offsets[v_dom]
            clen = len(comp_dna)
            dna_files[v_dom].write(comp_dna)
            dna_offsets[v_dom] = off + clen

            tag_tokens: list[str] = []
            for src_txt in (family, domain_col, subject, entry_fn, (prompt_txt or "")[:80]):
                if src_txt:
                    for tok in re.split(r"[^a-z0-9]+", str(src_txt).lower()):
                        if len(tok) >= 2 and not tok.isdigit() and tok not in tag_tokens:
                            tag_tokens.append(tok)
                            if len(tag_tokens) >= 8:
                                break
            tags_str = " ".join(tag_tokens[:8])

            catalog_tuples.append(
                [
                    asset_id,
                    ds_to_idx[ds],
                    entry_id,
                    dom_to_idx[v_dom],
                    role_bit,
                    n_joints,
                    int(round(f_score * 100)),
                    max(1, int(round(usda_bytes / 1024))),
                    off,
                    clen,
                    title[:72],
                    tags_str,
                    attrib[:80] if attrib else "",
                ]
            )
            counts_by_ds[ds] += 1
            counts_by_dom[v_dom] += 1

    total_dna_disk_bytes = 0
    for dom in VAULT_DOMAINS_ORDER:
        dna_files[dom].close()
        final_p = os.path.join(dna_dir, f"{dom}.s3ddna")
        os.replace(dna_tmp_paths[dom], final_p)
        total_dna_disk_bytes += os.path.getsize(final_p)
        # Clean legacy `.s3dsrc` partial files if present
        legacy_src = os.path.join(dna_dir, f"{dom}.s3dsrc")
        if os.path.exists(legacy_src):
            os.remove(legacy_src)

    cat_payload = {
        "schemaVersion": 1,
        "createdAtIso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "datasets": DATASETS_ORDER,
        "domains": VAULT_DOMAINS_ORDER,
        "totalAssets": len(catalog_tuples),
        "rows": catalog_tuples,
    }
    cat_raw = json.dumps(cat_payload, separators=(",", ":")).encode("utf-8")
    cat_comp = zlib.compress(cat_raw, level=6)
    cat_path = os.path.join(vault_root, "dna-catalog.s3dcat")
    cat_tmp = f"{cat_path}.tmp"
    with open(cat_tmp, "wb") as f:
        f.write(cat_comp)
    os.replace(cat_tmp, cat_path)

    # Update `vault-manifest.json` cleanly
    manifest_path = os.path.join(vault_root, "vault-manifest.json")
    manifest: dict[str, Any] = {}
    if os.path.exists(manifest_path):
        try:
            with open(manifest_path, "r", encoding="utf-8") as f:
                manifest = json.load(f)
        except Exception:
            manifest = {}

    manifest["schemaVersion"] = 2
    manifest["updatedAtIso"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    manifest["totalDnaAssets"] = len(catalog_tuples)
    manifest["dnaDiskBytes"] = total_dna_disk_bytes
    manifest["catalogDiskBytes"] = os.path.getsize(cat_path)
    manifest["countsByDataset"] = counts_by_ds
    manifest["countsByDomain"] = counts_by_dom
    prev_up = manifest.get("upstreamDatasets") or {}
    for ds, info in upstream_meta.items():
        prev_ds = prev_up.get(ds) or {}
        prev_up[ds] = {
            **prev_ds,
            **info,
            "totalRows": counts_by_ds[ds],
            "exhausted": True,
        }
    manifest["upstreamDatasets"] = prev_up

    man_tmp = f"{manifest_path}.tmp"
    with open(man_tmp, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
        f.write("\n")
    os.replace(man_tmp, manifest_path)

    dt = time.perf_counter() - t0
    print(
        f"\n[mirror-all] COMPLETE in {dt:.1f}s!\n"
        f"  - Sovereign Local DNA Assets : {len(catalog_tuples):,}\n"
        f"  - Network Downloaded         : {total_downloaded_bytes / 1024 / 1024:.2f} MB "
        f"(vs {total_remote_parquet_bytes / 1024 / 1024:.1f} MB raw Parquet · {total_range_reqs} Range calls · 0 PNG bytes!)\n"
        f"  - Local DNA Vault Size       : {total_dna_disk_bytes / 1024 / 1024:.2f} MB across 12 `.s3ddna` domain files\n"
        f"  - Global Catalog Size        : {os.path.getsize(cat_path) / 1024 / 1024:.2f} MB (`dna-catalog.s3dcat`)\n"
        f"  - Per-Domain Breakdown       : {json.dumps(counts_by_dom, indent=2)}",
        flush=True,
    )


def normalize_and_inspect_glb_bytes(glb_bytes: bytes) -> tuple[bytes, dict[str, Any]]:
    """
    Normalizes a `sand3d.export(..., ".glb")` binary in-place so:
    1. Root node shifts by `[-cx, -minY, -cz]` (centering footprint on `X=0, Z=0` and grounding flush on `Y=0`).
    2. Detects `frontYawOffsetDeg` (`0`, `90`, `-90`, `180`) from joint hinge locations & front-feature part names.
    3. Extracts exact `[width, height, depth]` dimensions, `triangleCount`, `joints`, and `parts`.
    """
    magic, version, _ = struct.unpack_from("<III", glb_bytes, 0)
    if magic != 0x46546C67 or version != 2:
        raise ValueError("Invalid GLB header from sand3d export.")

    json_len, json_type = struct.unpack_from("<II", glb_bytes, 12)
    if json_type != 0x4E4F534A:
        raise ValueError("Missing GLB JSON chunk.")
    json_obj = json.loads(glb_bytes[20 : 20 + json_len].decode("utf-8"))

    bin_header_off = 20 + json_len
    bin_chunk = b""
    if bin_header_off + 8 <= len(glb_bytes):
        bin_len, bin_type = struct.unpack_from("<II", glb_bytes, bin_header_off)
        if bin_type == 0x004E4942:
            bin_chunk = glb_bytes[bin_header_off + 8 : bin_header_off + 8 + bin_len]

    nodes = json_obj.get("nodes") or []
    meshes = json_obj.get("meshes") or []
    accessors = json_obj.get("accessors") or []
    buffer_views = json_obj.get("bufferViews") or []
    scenes = json_obj.get("scenes") or []
    scene_idx = json_obj.get("scene", 0)
    root_indices = (scenes[scene_idx].get("nodes") or []) if scene_idx < len(scenes) else []

    def mat_ident() -> list[float]:
        return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

    def mat_mul(a: list[float], b: list[float]) -> list[float]:
        out = [0.0] * 16
        for col in range(4):
            for row in range(4):
                out[col * 4 + row] = (
                    a[0 * 4 + row] * b[col * 4 + 0]
                    + a[1 * 4 + row] * b[col * 4 + 1]
                    + a[2 * 4 + row] * b[col * 4 + 2]
                    + a[3 * 4 + row] * b[col * 4 + 3]
                )
        return out

    def trs_to_mat(t: list[float], q: list[float], s: list[float]) -> list[float]:
        x, y, z, w = q
        x2, y2, z2 = x + x, y + y, z + z
        xx, xy, xz = x * x2, x * y2, x * z2
        yy, yz, zz = y * y2, y * z2, z * z2
        wx, wy, wz = w * x2, w * y2, w * z2
        sx, sy, sz = s
        return [
            (1 - (yy + zz)) * sx,
            (xy + wz) * sx,
            (xz - wy) * sx,
            0.0,
            (xy - wz) * sy,
            (1 - (xx + zz)) * sy,
            (yz + wx) * sy,
            0.0,
            (xz + wy) * sz,
            (yz - wx) * sz,
            (1 - (xx + yy)) * sz,
            0.0,
            t[0],
            t[1],
            t[2],
            1.0,
        ]

    def transform_pt(m: list[float], p: tuple[float, float, float]) -> tuple[float, float, float]:
        px, py, pz = p
        return (
            m[0] * px + m[4] * py + m[8] * pz + m[12],
            m[1] * px + m[5] * py + m[9] * pz + m[13],
            m[2] * px + m[6] * py + m[10] * pz + m[14],
        )

    def read_pos_extremes(acc_idx: int) -> list[tuple[float, float, float]]:
        acc = accessors[acc_idx]
        pts: list[tuple[float, float, float]] = []
        acc_min = acc.get("min")
        acc_max = acc.get("max")
        if isinstance(acc_min, list) and isinstance(acc_max, list) and len(acc_min) >= 3 and len(acc_max) >= 3:
            for xs in (float(acc_min[0]), float(acc_max[0])):
                for ys in (float(acc_min[1]), float(acc_max[1])):
                    for zs in (float(acc_min[2]), float(acc_max[2])):
                        pts.append((xs, ys, zs))
        bv_idx = acc.get("bufferView")
        if bv_idx is None:
            return pts
        bv = buffer_views[bv_idx]
        base = (bv.get("byteOffset") or 0) + (acc.get("byteOffset") or 0)
        stride = bv.get("byteStride") or 12
        cnt = acc.get("count") or 0
        step = max(1, cnt // 2048)
        for i in range(0, cnt, step):
            off = base + i * stride
            if off + 12 <= len(bin_chunk):
                pts.append(struct.unpack_from("<fff", bin_chunk, off))
        if cnt > 0:
            last_off = base + (cnt - 1) * stride
            if last_off + 12 <= len(bin_chunk):
                pts.append(struct.unpack_from("<fff", bin_chunk, last_off))
        return pts

    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    tri_count = 0
    joint_ids: list[str] = []
    part_ids: list[str] = []
    feature_vectors: list[tuple[float, float, float]] = []

    FRONT_PART_HINT_RX = (
        "door",
        "front",
        "fascia",
        "screen",
        "display",
        "dial",
        "knob",
        "button",
        "control",
        "panel",
        "drawer",
        "spout",
        "lens",
        "visor",
        "face",
        "keyboard",
        "handle",
        "gate",
        "lid",
    )

    def walk(n_idx: int, parent_m: list[float]) -> None:
        nonlocal min_x, min_y, min_z, max_x, max_y, max_z, tri_count
        node = nodes[n_idx]
        if "matrix" in node and len(node["matrix"]) == 16:
            local_m = [float(v) for v in node["matrix"]]
        else:
            t = [float(v) for v in node.get("translation", [0.0, 0.0, 0.0])]
            q = [float(v) for v in node.get("rotation", [0.0, 0.0, 0.0, 1.0])]
            s = [float(v) for v in node.get("scale", [1.0, 1.0, 1.0])]
            local_m = trs_to_mat(t, q, s)
        world_m = mat_mul(parent_m, local_m)

        name = str(node.get("name") or f"node_{n_idx}")
        extras = node.get("extras") if isinstance(node.get("extras"), dict) else {}
        j_raw = extras.get("s3d_joint")
        if isinstance(j_raw, dict):
            jid = str(j_raw.get("id") or j_raw.get("name") or name)
            if jid and jid not in joint_ids:
                joint_ids.append(jid)
            jx, _, jz = world_m[12], world_m[13], world_m[14]
            jlow = jid.lower()
            w = 3.0 if any(k in jlow for k in FRONT_PART_HINT_RX) else 1.0
            feature_vectors.append((jx, jz, w))

        m_idx = node.get("mesh")
        if isinstance(m_idx, int) and 0 <= m_idx < len(meshes):
            if name not in part_ids:
                part_ids.append(name)
            mesh = meshes[m_idx]
            node_min_x = node_min_z = float("inf")
            node_max_x = node_max_z = float("-inf")
            for prim in mesh.get("primitives") or []:
                attrs = prim.get("attributes") or {}
                pos_idx = attrs.get("POSITION")
                if isinstance(pos_idx, int):
                    for pt in read_pos_extremes(pos_idx):
                        wx, wy, wz = transform_pt(world_m, pt)
                        if wx < min_x:
                            min_x = wx
                        if wy < min_y:
                            min_y = wy
                        if wz < min_z:
                            min_z = wz
                        if wx > max_x:
                            max_x = wx
                        if wy > max_y:
                            max_y = wy
                        if wz > max_z:
                            max_z = wz
                        if wx < node_min_x:
                            node_min_x = wx
                        if wz < node_min_z:
                            node_min_z = wz
                        if wx > node_max_x:
                            node_max_x = wx
                        if wz > node_max_z:
                            node_max_z = wz
                idx_acc = prim.get("indices")
                if isinstance(idx_acc, int) and idx_acc < len(accessors):
                    tri_count += (accessors[idx_acc].get("count") or 0) // 3
                elif isinstance(pos_idx, int) and pos_idx < len(accessors):
                    tri_count += (accessors[pos_idx].get("count") or 0) // 3

            nlow = name.lower()
            if node_min_x < float("inf") and any(k in nlow for k in FRONT_PART_HINT_RX):
                w = 4.0 if ("door" in nlow or "front" in nlow or "fascia" in nlow or "screen" in nlow or "panel" in nlow) else 2.0
                feature_vectors.append(((node_min_x + node_max_x) * 0.5, (node_min_z + node_max_z) * 0.5, w))

        for c_idx in node.get("children") or []:
            walk(int(c_idx), world_m)

    ident = mat_ident()
    for r_idx in root_indices:
        walk(int(r_idx), ident)

    if not math.isfinite(min_x):
        min_x, max_x = -0.25, 0.25
        min_y, max_y = 0.0, 0.5
        min_z, max_z = -0.25, 0.25

    cx = (min_x + max_x) * 0.5
    cz = (min_z + max_z) * 0.5
    shift_x, shift_y, shift_z = -cx, -min_y, -cz

    if abs(shift_x) > 1e-4 or abs(shift_y) > 1e-4 or abs(shift_z) > 1e-4:
        for r_idx in root_indices:
            rnode = nodes[int(r_idx)]
            if "matrix" in rnode and len(rnode["matrix"]) == 16:
                m = list(rnode["matrix"])
                m[12] = float(m[12]) + shift_x
                m[13] = float(m[13]) + shift_y
                m[14] = float(m[14]) + shift_z
                rnode["matrix"] = m
            else:
                t = [float(v) for v in rnode.get("translation", [0.0, 0.0, 0.0])]
                rnode["translation"] = [t[0] + shift_x, t[1] + shift_y, t[2] + shift_z]

    fx_sum = 0.0
    fz_sum = 0.0
    w_sum = 0.0
    for vx, vz, w in feature_vectors:
        dx = vx - cx
        dz = vz - cz
        if abs(dx) > 0.015 or abs(dz) > 0.015:
            fx_sum += dx * w
            fz_sum += dz * w
            w_sum += w

    width_x = max(0.02, max_x - min_x)
    height_y = max(0.02, max_y - min_y)
    depth_z = max(0.02, max_z - min_z)

    front_yaw_offset_deg = 0
    if w_sum > 0 and (abs(fx_sum) > 0.02 or abs(fz_sum) > 0.02):
        if abs(fx_sum) >= abs(fz_sum) * 1.08:
            front_yaw_offset_deg = 90 if fx_sum > 0 else -90
        else:
            front_yaw_offset_deg = 0 if fz_sum >= 0 else 180
    elif len(joint_ids) > 0:
        front_yaw_offset_deg = 90

    new_json_bytes = json.dumps(json_obj, separators=(",", ":")).encode("utf-8")
    pad = (4 - (len(new_json_bytes) % 4)) % 4
    if pad:
        new_json_bytes += b" " * pad

    bin_pad = (4 - (len(bin_chunk) % 4)) % 4
    padded_bin = bin_chunk + (b"\x00" * bin_pad) if bin_chunk else b""

    out_total = 12 + 8 + len(new_json_bytes) + (8 + len(padded_bin) if padded_bin else 0)
    out_buf = bytearray(out_total)
    struct.pack_into("<III", out_buf, 0, 0x46546C67, 2, out_total)
    struct.pack_into("<II", out_buf, 12, len(new_json_bytes), 0x4E4F534A)
    out_buf[20 : 20 + len(new_json_bytes)] = new_json_bytes
    if padded_bin:
        off = 20 + len(new_json_bytes)
        struct.pack_into("<II", out_buf, off, len(padded_bin), 0x004E4942)
        out_buf[off + 8 : off + 8 + len(padded_bin)] = padded_bin

    info = {
        "dimensions": [round(width_x, 3), round(height_y, 3), round(depth_z, 3)],
        "triangleCount": int(tri_count),
        "joints": joint_ids[:24],
        "parts": part_ids[:32],
        "frontYawOffsetDeg": front_yaw_offset_deg,
    }
    return bytes(out_buf), info


@contextlib.contextmanager
def silence_c_stdout():
    """Redirects C-level file descriptor 1 (stdout) to os.devnull during Blender glTF ops so JSON-RPC stays pure."""
    sys.stdout.flush()
    saved_fd1 = os.dup(1)
    null_fd = os.open(os.devnull, os.O_WRONLY)
    try:
        os.dup2(null_fd, 1)
        yield
    finally:
        sys.stdout.flush()
        os.dup2(saved_fd1, 1)
        os.close(saved_fd1)
        os.close(null_fd)


def compile_program_in_warm_bpy(
    program_src: str,
    entry_name: str | None,
    expected_sha256: str | None = None,
    max_tris_lod0: int = 18000,
    max_tris_proxy: int = 1800,
) -> dict[str, Any]:
    import bpy
    import sand3d as s3d

    if expected_sha256:
        actual_sha = hashlib.sha256(program_src.encode("utf-8")).hexdigest()
        if actual_sha != expected_sha256:
            raise ValueError(f"Program SHA-256 mismatch: expected {expected_sha256}, got {actual_sha}")

    validate_sand3d_program_ast(program_src)

    with silence_c_stdout():
        import random
        random.seed(42)
        s3d.empty_scene()
        s3d._core.FACET_CONFIGURED = False
        # Default real-time smooth tessellation (18 segments/turn vs 64 Cycles offline) without locking `FACET_CONFIGURED`
        s3d._core.FACETS = 18
        s3d._core.FACET_SMOOTH = True

        ns: dict[str, Any] = {"__name__": "__sand3d_asset__"}
        compiled_code = compile(program_src, "<sand3d_program>", "exec")
        exec(compiled_code, ns, ns)

        root_obj = None
        if entry_name and entry_name in ns:
            target = ns[entry_name]
            root_obj = target() if callable(target) else target
        else:
            funcs = [
                v
                for k, v in ns.items()
                if callable(v)
                and getattr(v, "__module__", None) in (None, "__sand3d_asset__")
                and not k.startswith("_")
            ]
            if funcs:
                root_obj = funcs[0]()
            else:
                handles = [
                    v
                    for k, v in ns.items()
                    if not k.startswith("_") and (isinstance(v, s3d.Handle) or isinstance(v, bpy.types.Object))
                ]
                if handles:
                    root_obj = handles[-1]

        if root_obj is None:
            top_objs = [o for o in bpy.data.objects if o.parent is None]
            if len(top_objs) == 1:
                root_obj = top_objs[0]
            elif len(top_objs) > 1:
                root_obj = s3d.group("asset_root", *top_objs)
            else:
                raise RuntimeError("Sand3D program produced no 3D objects.")

        raw_root = root_obj.root if isinstance(root_obj, s3d.Handle) else root_obj
        s3d.materials.resolve()

        def count_and_decimate_meshes(target_total_tris: int) -> None:
            mesh_objs = [
                o
                for o in [raw_root, *raw_root.children_recursive]
                if isinstance(o, bpy.types.Object) and o.type == "MESH"
            ]
            if not mesh_objs:
                return
            totals: list[tuple[Any, int]] = []
            grand_tris = 0
            for ob in mesh_objs:
                me = ob.data
                me.calc_loop_triangles()
                nt = len(me.loop_triangles)
                totals.append((ob, nt))
                grand_tris += nt
            if grand_tris <= target_total_tris or grand_tris <= 0:
                return
            global_ratio = max(0.025, min(1.0, target_total_tris / float(grand_tris)))
            depsgraph = bpy.context.evaluated_depsgraph_get()
            for ob, nt in totals:
                if nt <= 180:
                    continue
                target_for_ob = max(96, int(nt * global_ratio))
                if target_for_ob >= nt * 0.92:
                    continue
                ratio = max(0.025, min(0.92, target_for_ob / float(nt)))
                mod = ob.modifiers.new(name="s3d_lod_decimate", type="DECIMATE")
                mod.decimate_type = "COLLAPSE"
                mod.ratio = ratio
                mod.use_collapse_triangulate = True
                depsgraph.update()
                eval_ob = ob.evaluated_get(depsgraph)
                new_me = bpy.data.meshes.new_from_object(eval_ob)
                old_me = ob.data
                ob.modifiers.remove(mod)
                ob.data = new_me
                if old_me.users == 0:
                    bpy.data.meshes.remove(old_me)

        with tempfile.TemporaryDirectory(prefix="s3d_bake_") as tmpdir:
            count_and_decimate_meshes(max_tris_lod0)
            lod0_path = os.path.join(tmpdir, "lod0.glb")
            s3d.export(root_obj, lod0_path, colors="vertex")
            with open(lod0_path, "rb") as f:
                raw_lod0 = f.read()
            lod0_bytes, meta = normalize_and_inspect_glb_bytes(raw_lod0)

            proxy_bytes: bytes | None = None
            proxy_tris = meta["triangleCount"]
            if meta["triangleCount"] > 1600:
                count_and_decimate_meshes(max_tris_proxy)
                proxy_path = os.path.join(tmpdir, "proxy.glb")
                s3d.export(root_obj, proxy_path, colors="vertex")
                with open(proxy_path, "rb") as f:
                    raw_proxy = f.read()
                proxy_bytes, proxy_meta = normalize_and_inspect_glb_bytes(raw_proxy)
                proxy_tris = proxy_meta["triangleCount"]

    return {
        "lod0Bytes": lod0_bytes,
        "proxyBytes": proxy_bytes,
        "meta": {
            **meta,
            "proxyTriangleCount": proxy_tris,
        },
    }


def run_daemon_loop() -> None:
    import base64

    rpc_fd = os.dup(1)
    rpc_out = os.fdopen(rpc_fd, "w", encoding="utf-8", buffering=1)
    null_fd = os.open(os.devnull, os.O_WRONLY)
    os.dup2(null_fd, 1)
    os.close(null_fd)

    import bpy
    import sand3d as s3d

    rpc_out.write(json.dumps({"ready": True, "bpy": bpy.app.version_string, "sand3d": s3d.__version__}) + "\n")
    rpc_out.flush()

    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        req = json.loads(line)
        cmd = req.get("cmd")
        if cmd == "quit":
            rpc_out.write(json.dumps({"ok": True, "bye": True}) + "\n")
            rpc_out.flush()
            break
        if cmd == "compile":
            t0 = time.perf_counter()
            try:
                res = compile_program_in_warm_bpy(
                    program_src=req["program"],
                    entry_name=req.get("entry"),
                    expected_sha256=req.get("programSha256"),
                    max_tris_lod0=int(req.get("maxTrisLod0", 18000)),
                    max_tris_proxy=int(req.get("maxTrisProxy", 1800)),
                )
                dt_ms = round((time.perf_counter() - t0) * 1000.0, 1)
                payload = {
                    "ok": True,
                    "id": req.get("id"),
                    "elapsedMs": dt_ms,
                    "meta": res["meta"],
                    "lod0B64": base64.b64encode(res["lod0Bytes"]).decode("ascii"),
                    "proxyB64": (
                        base64.b64encode(res["proxyBytes"]).decode("ascii")
                        if res["proxyBytes"] is not None
                        else None
                    ),
                }
                rpc_out.write(json.dumps(payload) + "\n")
                rpc_out.flush()
            except Exception as exc:
                rpc_out.write(json.dumps({"ok": False, "id": req.get("id"), "error": str(exc)}) + "\n")
                rpc_out.flush()


def run_smoke_test() -> None:
    pool = urllib3.PoolManager(maxsize=8)
    info_res = pool.request("GET", "https://datasets-server.huggingface.co/parquet?dataset=Sandflow/sand3d-automate")
    pq_list = json.loads(info_res.data.decode("utf-8"))["parquet_files"]
    first_pq = pq_list[0]
    t0 = time.perf_counter()
    rows, dl_bytes, n_reqs = stream_parquet_without_render(
        pool, "sand3d-automate", first_pq["url"], int(first_pq["size"])
    )
    dt = time.perf_counter() - t0
    print(
        f"PARQUET_RANGE_OK: rows={len(rows)} file_size={first_pq['size']/1024/1024:.2f}MB "
        f"downloaded={dl_bytes/1024/1024:.2f}MB ({100*dl_bytes/first_pq['size']:.1f}%) "
        f"range_reqs={n_reqs} time={dt:.2f}s"
    )
    sample = next(r for r in rows if r.get("program"))
    t1 = time.perf_counter()
    compiled = compile_program_in_warm_bpy(
        sample["program"], sample.get("entry"), sample.get("program_sha256")
    )
    dt_c = (time.perf_counter() - t1) * 1000.0
    print(
        f"WARM_BPY_COMPILE_OK: id={sample['id']} lod0={len(compiled['lod0Bytes'])}B "
        f"proxy={len(compiled['proxyBytes']) if compiled['proxyBytes'] else 0}B "
        f"meta={compiled['meta']} time={dt_c:.1f}ms"
    )


def run_delta_mirror(vault_root: str) -> None:
    """Appends any unmirrored Parquet shards/rows (e.g. new upstream rows or sub-configs) into `.s3ddna` & `dna-catalog.s3dcat`."""
    cat_path = os.path.join(vault_root, "dna-catalog.s3dcat")
    if not os.path.exists(cat_path):
        run_mirror_all(vault_root)
        return

    t0 = time.perf_counter()
    cat = json.loads(zlib.decompress(open(cat_path, "rb").read()).decode("utf-8"))
    seen_origins = {f"{cat['datasets'][r[1]]}:{r[2]}" for r in cat["rows"]}
    seen_ids = {r[0] for r in cat["rows"]}
    ds_to_idx = {d: i for i, d in enumerate(DATASETS_ORDER)}
    dom_to_idx = {d: i for i, d in enumerate(VAULT_DOMAINS_ORDER)}
    dna_dir = os.path.join(vault_root, "dna-programs")
    pool = urllib3.PoolManager(maxsize=8)

    man_p = os.path.join(vault_root, "vault-manifest.json")
    man = json.load(open(man_p, "r", encoding="utf-8")) if os.path.exists(man_p) else {}
    up_meta = man.get("upstreamDatasets") or {}
    counts_by_ds = man.get("countsByDataset") or {d: 0 for d in DATASETS_ORDER}

    added = 0
    dl_total = 0
    for ds in DATASETS_ORDER:
        r_meta = pool.request("GET", f"https://huggingface.co/api/datasets/Sandflow/{ds}", timeout=15.0)
        sha = json.loads(r_meta.data.decode("utf-8")).get("sha") if r_meta.status == 200 else None
        r_pq = pool.request("GET", f"https://datasets-server.huggingface.co/parquet?dataset=Sandflow/{ds}", timeout=20.0)
        pq_files = json.loads(r_pq.data.decode("utf-8")).get("parquet_files") or []
        seen_urls: set[str] = set()
        unique_pqs = []
        for p in pq_files:
            u = str(p.get("url") or "")
            if u and u not in seen_urls:
                seen_urls.add(u)
                unique_pqs.append(p)

        prev_info = up_meta.get(ds) or {}
        if (
            prev_info.get("commitSha") == sha
            and prev_info.get("parquetShards") == len(unique_pqs)
            and prev_info.get("mirroredDnaFull") is True
        ):
            continue

        for p in unique_pqs:
            # Skip large already-mirrored default shards when only a secondary config (e.g. `parts`) was unmirrored
            if (
                prev_info.get("commitSha") == sha
                and prev_info.get("mirroredDnaFull") is True
                and (p.get("config") or "default") == "default"
            ):
                continue
            rows, dl_b, _ = stream_parquet_without_render(pool, ds, str(p["url"]), int(p["size"]))
            dl_total += dl_b
            for r in rows:
                eid = str(r.get("id") or "").strip()
                prog = str(r.get("program") or "")
                if not eid or not prog:
                    continue
                okey = f"{ds}:{eid}"
                if okey in seen_origins:
                    continue
                seen_origins.add(okey)
                title = derive_readable_title(ds, eid, r.get("entry"), r.get("family"), r.get("domain"), r.get("subject"))
                aid = sanitize_sand3d_asset_id(ds, eid, title)
                if aid in seen_ids:
                    aid = f"{aid}-{len(seen_ids) % 997}"
                seen_ids.add(aid)
                nj = int(r.get("n_joints") or 0)
                v_dom = classify_vault_domain(ds, title, r.get("family"), r.get("subject"), nj)
                role_bit = classify_stage_role_bit(title, r.get("entry"), prog)
                os.makedirs(dna_dir, exist_ok=True)
                dna_p = os.path.join(dna_dir, f"{v_dom}.s3ddna")
                if not os.path.exists(dna_p) or os.path.getsize(dna_p) == 0:
                    with open(dna_p, "wb") as init_fh:
                        init_fh.write(b"S3DDNA01")
                off = os.path.getsize(dna_p)
                comp = zlib.compress(
                    json.dumps(
                        {"p": prog, "e": r.get("entry") or "", "s": str(r.get("program_sha256") or "")},
                        separators=(",", ":"),
                    ).encode("utf-8"),
                    level=6,
                )
                with open(dna_p, "ab") as fh:
                    fh.write(comp)
                raw_tags = f"{r.get('family') or ''} {r.get('domain') or ''} {r.get('subject') or ''}".lower()
                clean_tags = re.sub(r"[^a-z0-9\s_-]+", " ", raw_tags)
                clean_tags = " ".join(clean_tags.split())[:64]
                cat["rows"].append(
                    [
                        aid,
                        ds_to_idx[ds],
                        eid,
                        dom_to_idx[v_dom],
                        role_bit,
                        nj,
                        int(round(float(r.get("f_score") or 0.95) * 100)),
                        max(1, int(round(int(r.get("usda_bytes") or 0) / 1024))),
                        off,
                        len(comp),
                        title[:72],
                        clean_tags,
                        str(r.get("attribution") or "")[:80],
                    ]
                )
                counts_by_ds[ds] = counts_by_ds.get(ds, 0) + 1
                added += 1

        up_meta[ds] = {
            **prev_info,
            "repoId": f"Sandflow/{ds}",
            "commitSha": sha or prev_info.get("commitSha", "unknown"),
            "parquetShards": len(unique_pqs),
            "totalRows": counts_by_ds[ds],
            "mirroredDnaFull": True,
            "exhausted": True,
        }

    if added > 0:
        cat["totalAssets"] = len(cat["rows"])
        tmp_c = f"{cat_path}.tmp"
        with open(tmp_c, "wb") as f:
            f.write(zlib.compress(json.dumps(cat, separators=(",", ":")).encode("utf-8"), level=6))
        os.replace(tmp_c, cat_path)

    counts_dom = {d: 0 for d in VAULT_DOMAINS_ORDER}
    for r in cat["rows"]:
        counts_dom[VAULT_DOMAINS_ORDER[r[3]]] += 1

    man["updatedAtIso"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    man["totalDnaAssets"] = len(cat["rows"])
    man["dnaDiskBytes"] = sum(os.path.getsize(os.path.join(dna_dir, f"{d}.s3ddna")) for d in VAULT_DOMAINS_ORDER)
    man["catalogDiskBytes"] = os.path.getsize(cat_path)
    man["countsByDataset"] = counts_by_ds
    man["countsByDomain"] = counts_dom
    man["upstreamDatasets"] = up_meta
    tmp_m = f"{man_p}.tmp"
    with open(tmp_m, "w", encoding="utf-8") as f:
        json.dump(man, f, indent=2)
        f.write("\n")
    os.replace(tmp_m, man_p)

    print(
        f"[delta-mirror] DONE in {time.perf_counter() - t0:.1f}s — added {added:,} new assets "
        f"(downloaded {dl_total / 1024 / 1024:.2f} MB) · TOTAL LOCAL DNA VAULT: {len(cat['rows']):,} assets "
        f"({man['dnaDiskBytes'] / 1024 / 1024:.2f} MB DNA + {man['catalogDiskBytes'] / 1024 / 1024:.2f} MB catalog)!",
        flush=True,
    )


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "daemon"
    if mode == "smoke":
        run_smoke_test()
    elif mode == "mirror-all":
        target_vault = sys.argv[2] if len(sys.argv) > 2 else os.path.abspath("custom-library/sand3d-vault")
        run_mirror_all(target_vault)
    elif mode == "delta-mirror":
        target_vault = sys.argv[2] if len(sys.argv) > 2 else os.path.abspath("custom-library/sand3d-vault")
        run_delta_mirror(target_vault)
    elif mode == "daemon":
        run_daemon_loop()
    else:
        raise SystemExit(f"Unknown mode: {mode}")
