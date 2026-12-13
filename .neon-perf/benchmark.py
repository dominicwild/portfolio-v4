#!/usr/bin/env python3
"""
Alternating benchmark harness for portfolio-v4.

Measures cold loads of `/` on production `next start` servers for base (master)
and candidate branches in alternating pairs across:
  1. Phone (390x844 @ 2x DPR) with 4G network throttling (10 Mbps down / 1.5 Mbps up / 40 ms RTT)
     and 4x CPU throttling.
  2. Desktop (1440x900 @ 1x DPR).

jsDelivr asset URLs (`https://cdn.jsdelivr.net/gh/dominicwild/portfolio-v4@master/resources/*`)
are redirected to a local HTTPS server backed by each checkout's `resources/` directory
(with HTTP Range / 206 Partial Content support) so Chromium's real network stack and CDP
bandwidth throttling apply faithfully without contacting any external host.
"""

import argparse
import http.server
import json
import mimetypes
import os
import re
import socketserver
import ssl
import statistics
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

CDN_PREFIX = "https://cdn.jsdelivr.net/gh/dominicwild/portfolio-v4@master/resources/"

# Register MIME types that Python's mimetypes might miss on minimal Linux systems
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("video/mp4", ".mp4")
mimetypes.add_type("video/webm", ".webm")
mimetypes.add_type("image/avif", ".avif")


def ensure_self_signed_cert(cert_dir: Path) -> tuple[Path, Path]:
    cert = cert_dir / "local-cdn-cert.pem"
    key = cert_dir / "local-cdn-key.pem"
    if not cert.exists() or not key.exists():
        subprocess.run(
            [
                "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                "-keyout", str(key), "-out", str(cert), "-days", "1",
                "-subj", "/CN=127.0.0.1",
            ],
            check=True,
            capture_output=True,
        )
    return cert, key


class RangeRequestHandler(http.server.BaseHTTPRequestHandler):
    resources_dir: Path = Path(".")

    def do_GET(self):
        rel = self.path.split("?", 1)[0].lstrip("/")
        target = (self.resources_dir / rel).resolve()
        try:
            target.relative_to(self.resources_dir.resolve())
        except ValueError:
            self.send_error(403)
            return

        if not target.is_file():
            self.send_error(404)
            return

        size = target.stat().st_size
        ctype, _ = mimetypes.guess_type(str(target))
        ctype = ctype or "application/octet-stream"

        range_hdr = self.headers.get("Range")
        if range_hdr:
            m = re.match(r"bytes=(\d*)-(\d*)", range_hdr)
            if m:
                start = int(m.group(1)) if m.group(1) else 0
                end = int(m.group(2)) if m.group(2) else size - 1
                end = min(end, size - 1)
                if start > end or start >= size:
                    self.send_error(416)
                    return
                length = end - start + 1
                self.send_response(206)
                self.send_header("Content-Type", ctype)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.send_header("Content-Length", str(length))
                self.send_header("Access-Control-Allow-Origin", "*")
                self.send_header("Cache-Control", "public, max-age=31536000")
                self.end_headers()
                with target.open("rb") as f:
                    f.seek(start)
                    remaining = length
                    while remaining > 0:
                        chunk = f.read(min(65536, remaining))
                        if not chunk:
                            break
                        try:
                            self.wfile.write(chunk)
                        except (BrokenPipeError, ConnectionResetError, ssl.SSLError):
                            return
                        remaining -= len(chunk)
                return

        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(size))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "public, max-age=31536000")
        self.end_headers()
        with target.open("rb") as f:
            while True:
                chunk = f.read(65536)
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (BrokenPipeError, ConnectionResetError, ssl.SSLError):
                    return

    def log_message(self, format, *args):
        pass


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def start_local_cdn(resources_dir: Path, cert: Path, key: Path) -> tuple[ThreadedHTTPServer, int]:
    class BoundHandler(RangeRequestHandler):
        pass

    BoundHandler.resources_dir = resources_dir.resolve()
    httpd = ThreadedHTTPServer(("127.0.0.1", 0), BoundHandler)
    sslctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    sslctx.load_cert_chain(certfile=str(cert), keyfile=str(key))
    httpd.socket = sslctx.wrap_socket(httpd.socket, server_side=True)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port


def fetch_favicon_size(base_url: str) -> int:
    try:
        with urllib.request.urlopen(f"{base_url}/favicon.ico", timeout=10) as resp:
            return len(resp.read())
    except Exception:
        return -1


def measure_one(
    playwright,
    base_url: str,
    cdn_port: int,
    profile: str,
) -> dict:
    is_phone = profile == "phone"
    viewport = {"width": 390, "height": 844} if is_phone else {"width": 1440, "height": 900}
    dpr = 2 if is_phone else 1

    browser = playwright.chromium.launch(headless=True)
    context = browser.new_context(
        viewport=viewport,
        device_scale_factor=dpr,
        is_mobile=is_phone,
        has_touch=is_phone,
        ignore_https_errors=True,
    )
    page = context.new_page()
    cdp = context.new_cdp_session(page)
    cdp.send("Network.enable")
    cdp.send("Network.setCacheDisabled", {"cacheDisabled": True})

    if is_phone:
        # 4G throttling (10 Mbps down, 1.5 Mbps up, 40 ms RTT) + 4x CPU throttling
        cdp.send("Network.emulateNetworkConditions", {
            "offline": False,
            "latency": 40,
            "downloadThroughput": 1_250_000,
            "uploadThroughput": 187_500,
        })
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})

    # Track CDP network requests with exact encodedDataLength (wire bytes)
    req_meta: dict[str, dict] = {}
    req_bytes: dict[str, int] = {}
    req_decoded: dict[str, int] = {}
    in_flight: set[str] = set()

    def on_request(ev):
        rid = ev["requestId"]
        in_flight.add(rid)
        req_meta[rid] = {
            "url": ev["request"]["url"],
            "type": ev.get("type", "Other"),
        }

    def on_response_cdp(ev):
        rid = ev["requestId"]
        if rid in req_meta:
            req_meta[rid]["status"] = ev["response"]["status"]
            req_meta[rid]["mimeType"] = ev["response"].get("mimeType", "")
            req_meta[rid]["type"] = ev.get("type", req_meta[rid]["type"])

    def on_finished(ev):
        rid = ev["requestId"]
        in_flight.discard(rid)
        req_bytes[rid] = req_bytes.get(rid, 0) + int(ev.get("encodedDataLength", 0))

    def on_failed(ev):
        rid = ev["requestId"]
        in_flight.discard(rid)

    cdp.on("Network.requestWillBeSent", on_request)
    cdp.on("Network.responseReceived", on_response_cdp)
    cdp.on("Network.loadingFinished", on_finished)
    cdp.on("Network.loadingFailed", on_failed)

    def on_pw_response(resp):
        # Capture decoded size for JS files accurately
        if resp.request.resource_type == "script":
            try:
                body = resp.body()
                req_decoded[resp.url] = len(body)
            except Exception:
                pass

    page.on("response", on_pw_response)

    def handle_route(route):
        url = route.request.url
        if url.startswith(CDN_PREFIX):
            rel = url[len(CDN_PREFIX):]
            route.continue_(url=f"https://127.0.0.1:{cdn_port}/{rel}")
            return
        if url.startswith(base_url):
            route.continue_()
            return
        route.abort()

    page.route("**/*", handle_route)

    page.add_init_script("""
        window.__perf = {
            cls: 0,
            lcp: null,
            fcp: null,
            longTasks: [],
        };
        new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
                if (!entry.hadRecentInput) {
                    window.__perf.cls += entry.value;
                }
            }
        }).observe({ type: 'layout-shift', buffered: true });

        new PerformanceObserver((list) => {
            const entries = list.getEntries();
            const last = entries[entries.length - 1];
            if (last) {
                window.__perf.lcp = {
                    startTime: last.startTime,
                    element: last.element ? last.element.tagName : null,
                };
            }
        }).observe({ type: 'largest-contentful-paint', buffered: true });

        new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
                window.__perf.longTasks.push(entry.duration);
            }
        }).observe({ type: 'longtask', buffered: true });

        new PerformanceObserver((list) => {
            for (const entry of list.getEntries()) {
                if (entry.name === 'first-contentful-paint') {
                    window.__perf.fcp = entry.startTime;
                }
            }
        }).observe({ type: 'paint', buffered: true });
    """)

    page.goto(base_url, wait_until="load", timeout=180000)
    # Settle briefly after load for hydration, LCP finalization, and any post-load shifts
    page.wait_for_timeout(1500)

    def snapshot_bytes():
        total = 0
        js_wire = 0
        media_wire = 0
        by_type: dict[str, int] = {}
        for rid, b in req_bytes.items():
            meta = req_meta.get(rid, {})
            if meta.get("status", 0) == 0:
                continue
            total += b
            rtype = meta.get("type", "Other")
            by_type[rtype] = by_type.get(rtype, 0) + b
            if rtype == "Script":
                js_wire += b
            elif rtype in ("Image", "Media"):
                media_wire += b
        return total, js_wire, media_wire, by_type

    bytes_before, js_wire, media_before, types_before = snapshot_bytes()
    js_decoded = sum(req_decoded.values())

    perf_before = page.evaluate("() => window.__perf")
    nav = page.evaluate("""() => {
        const n = performance.getEntriesByType('navigation')[0];
        return {
            domContentLoaded: n.domContentLoadedEventEnd,
            loadEventEnd: n.loadEventEnd,
        };
    }""")

    # Now scroll smoothly step-by-step all the way to the bottom so every lazy image/video loads
    scroll_height = page.evaluate("() => document.documentElement.scrollHeight")
    step = int(viewport["height"] * 0.75)
    y = 0
    while y < scroll_height:
        y = min(y + step, scroll_height)
        page.evaluate(f"window.scrollTo(0, {y})")
        page.wait_for_timeout(350)
        scroll_height = page.evaluate("() => document.documentElement.scrollHeight")

    # Wait for all lazy images and triggered videos to finish downloading (up to 45s)
    deadline = time.monotonic() + 45.0
    while time.monotonic() < deadline:
        pending_media = page.evaluate("""() => {
            const imgs = [...document.querySelectorAll('img')];
            const incompleteImgs = imgs.filter(i => !i.complete).length;
            const vids = [...document.querySelectorAll('video')];
            const loadingVids = vids.filter(v => v.readyState < 3 && !v.error).length;
            return { incompleteImgs, loadingVids };
        }""")
        if pending_media["incompleteImgs"] == 0 and pending_media["loadingVids"] == 0 and len(in_flight) == 0:
            break
        page.wait_for_timeout(250)

    # Extra brief pause to capture trailing CDP loadingFinished events
    page.wait_for_timeout(500)
    bytes_after, _, media_after, types_after = snapshot_bytes()

    tbt_ms = sum(max(0.0, d - 50.0) for d in perf_before["longTasks"])
    lcp_ms = perf_before["lcp"]["startTime"] if perf_before["lcp"] else None

    browser.close()

    return {
        "profile": profile,
        "bytes_before_scroll": bytes_before,
        "bytes_after_scroll": bytes_after,
        "media_bytes_before_scroll": media_before,
        "media_bytes_after_scroll": media_after,
        "js_wire_bytes": js_wire,
        "js_decoded_bytes": js_decoded,
        "lcp_ms": round(lcp_ms, 1) if lcp_ms is not None else None,
        "fcp_ms": round(perf_before["fcp"], 1) if perf_before["fcp"] is not None else None,
        "cls": round(perf_before["cls"], 4),
        "load_event_ms": round(nav["loadEventEnd"], 1),
        "dcl_ms": round(nav["domContentLoaded"], 1),
        "tbt_ms": round(tbt_ms, 1),
        "types_before": types_before,
        "types_after": types_after,
    }


def summarize_runs(runs: list[dict]) -> dict:
    keys = [
        "bytes_before_scroll",
        "bytes_after_scroll",
        "media_bytes_before_scroll",
        "media_bytes_after_scroll",
        "js_wire_bytes",
        "js_decoded_bytes",
        "lcp_ms",
        "fcp_ms",
        "cls",
        "load_event_ms",
        "dcl_ms",
        "tbt_ms",
    ]
    med = {}
    for k in keys:
        vals = [r[k] for r in runs if r[k] is not None]
        med[k] = round(statistics.median(vals), 4) if vals else None
    return med


def fmt_bytes(b: float | None) -> str:
    if b is None:
        return "n/a"
    if b >= 1024 * 1024:
        return f"{b / (1024 * 1024):.2f} MiB ({int(b):,} B)"
    if b >= 1024:
        return f"{b / 1024:.1f} KiB ({int(b):,} B)"
    return f"{int(b)} B"


def print_comparison(profile: str, base_med: dict, cand_med: dict):
    print(f"\n==================== {profile.upper()} (MEDIANS) ====================")
    rows = [
        ("Bytes before scroll", "bytes_before_scroll", "bytes"),
        ("Bytes after scroll", "bytes_after_scroll", "bytes"),
        ("Media before scroll", "media_bytes_before_scroll", "bytes"),
        ("Media after scroll", "media_bytes_after_scroll", "bytes"),
        ("JS bytes (wire/gz)", "js_wire_bytes", "bytes"),
        ("JS bytes (decoded)", "js_decoded_bytes", "bytes"),
        ("LCP (ms)", "lcp_ms", "ms"),
        ("FCP (ms)", "fcp_ms", "ms"),
        ("CLS", "cls", "num"),
        ("Load event (ms)", "load_event_ms", "ms"),
        ("DOMContentLoaded (ms)", "dcl_ms", "ms"),
        ("TBT (ms)", "tbt_ms", "ms"),
    ]
    for label, key, kind in rows:
        b = base_med[key]
        c = cand_med[key]
        if kind == "bytes":
            bs, cs = fmt_bytes(b), fmt_bytes(c)
        elif kind == "ms":
            bs = f"{b:.1f} ms" if b is not None else "n/a"
            cs = f"{c:.1f} ms" if c is not None else "n/a"
        else:
            bs = f"{b:.4f}" if b is not None else "n/a"
            cs = f"{c:.4f}" if c is not None else "n/a"

        ratio = ""
        if b is not None and c is not None and b > 0:
            pct = (1.0 - c / b) * 100.0
            factor = (b / c) if c > 0 else float("inf")
            if factor >= 2.0 and factor != float("inf"):
                ratio = f"{pct:+.1f}% ({factor:.1f}x)"
            else:
                ratio = f"{pct:+.1f}%"
        print(f"  {label:24s} | base: {bs:24s} | cand: {cs:24s} | {ratio}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", required=True)
    ap.add_argument("--base-resources", required=True)
    ap.add_argument("--cand-url", required=True)
    ap.add_argument("--cand-resources", required=True)
    ap.add_argument("--pairs", type=int, default=5)
    ap.add_argument("--profiles", nargs="+", default=["phone", "desktop"], choices=["phone", "desktop"])
    ap.add_argument("--out", default="")
    args = ap.parse_args()

    cert_dir = Path(tempfile.gettempdir()) / "neon-perf-cert"
    cert_dir.mkdir(parents=True, exist_ok=True)
    cert, key = ensure_self_signed_cert(cert_dir)

    base_cdn, base_cdn_port = start_local_cdn(Path(args.base_resources), cert, key)
    cand_cdn, cand_cdn_port = start_local_cdn(Path(args.cand_resources), cert, key)

    results: dict = {
        "pairs": args.pairs,
        "favicon_bytes": {
            "base": fetch_favicon_size(args.base_url),
            "cand": fetch_favicon_size(args.cand_url),
        },
        "profiles": {},
    }

    try:
        with sync_playwright() as p:
            for profile in args.profiles:
                base_runs = []
                cand_runs = []
                for i in range(args.pairs):
                    # Alternate order slightly or strictly base->cand each pair
                    print(f"[{profile}] Pair {i+1}/{args.pairs}: running base...", flush=True)
                    b_res = measure_one(p, args.base_url, base_cdn_port, profile)
                    base_runs.append(b_res)
                    print(
                        f"  base: before={fmt_bytes(b_res['bytes_before_scroll'])} "
                        f"after={fmt_bytes(b_res['bytes_after_scroll'])} "
                        f"js={fmt_bytes(b_res['js_wire_bytes'])} "
                        f"lcp={b_res['lcp_ms']}ms cls={b_res['cls']} load={b_res['load_event_ms']}ms",
                        flush=True,
                    )

                    print(f"[{profile}] Pair {i+1}/{args.pairs}: running candidate...", flush=True)
                    c_res = measure_one(p, args.cand_url, cand_cdn_port, profile)
                    cand_runs.append(c_res)
                    print(
                        f"  cand: before={fmt_bytes(c_res['bytes_before_scroll'])} "
                        f"after={fmt_bytes(c_res['bytes_after_scroll'])} "
                        f"js={fmt_bytes(c_res['js_wire_bytes'])} "
                        f"lcp={c_res['lcp_ms']}ms cls={c_res['cls']} load={c_res['load_event_ms']}ms",
                        flush=True,
                    )

                base_med = summarize_runs(base_runs)
                cand_med = summarize_runs(cand_runs)
                results["profiles"][profile] = {
                    "base_runs": base_runs,
                    "cand_runs": cand_runs,
                    "base_median": base_med,
                    "cand_median": cand_med,
                }
                print_comparison(profile, base_med, cand_med)

        print(f"\nFavicon /favicon.ico: base={fmt_bytes(results['favicon_bytes']['base'])} | cand={fmt_bytes(results['favicon_bytes']['cand'])}")

        if args.out:
            Path(args.out).write_text(json.dumps(results, indent=2))
            print(f"Wrote detailed JSON to {args.out}")
    finally:
        base_cdn.shutdown()
        cand_cdn.shutdown()


if __name__ == "__main__":
    main()
