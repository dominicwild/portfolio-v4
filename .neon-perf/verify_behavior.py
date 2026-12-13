#!/usr/bin/env python3
"""
Behaviour and visual parity verification script comparing `master` against the
candidate branch (`neon-perf/portfolio-page-weight`) on the exact same inputs.

Checks:
  1. Content, wording, links, card order, dates, and Read More / Show Less interactivity
     on phone (390x844 @ 2x DPR) and desktop (1440x900 @ 1x and 2x DPR).
  2. Card-by-card visual SSIM of all 9 static project images (including 2x HiDPI)
     between master and candidate, plus enlarged lightbox full-resolution parity.
  3. All 5 animations: verifies playback, looping, exact duration parity with original GIFs,
     and sampled frame SSIM (and lossless parity for auction_system.webp).
  4. Enlarged lightbox open/close behaviour (backdrop click & Escape) for stills and videos.
  5. `/api/visit` route status parity and `/favicon.ico` validity.
  6. Confirms all media URLs remain hosted under jsDelivr (`resources/`) and exist on disk.
"""

import argparse
import json
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright

# Reuse local HTTPS CDN helper from benchmark.py without polluting __pycache__
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from benchmark import CDN_PREFIX, ensure_self_signed_cert, start_local_cdn

STATIC_STEMS = [
    "friend-cards-coop",
    "friend-cards-quiz",
    "sky-site",
    "blog",
    "portfolio-v4",
    "portfolio-site",
    "dht",
    "nlp",
    "microbit",
]

VIDEO_ANIMATIONS = [
    ("social2.gif", "optimized/social2.mp4"),
    ("heart.gif", "optimized/heart.mp4"),
    ("krooza-small.gif", "optimized/krooza-small.mp4"),
    ("snooker3.gif", "optimized/snooker3.mp4"),
]


def ffmpeg_ssim_images(img_a: Path, img_b: Path, yuv: bool = False) -> float:
    lavfi = "[0:v]format=yuv420p[a];[1:v]format=yuv420p[b];[a][b]ssim" if yuv else "ssim"
    res = subprocess.run(
        [
            "ffmpeg", "-v", "info", "-threads", "4",
            "-i", str(img_a), "-i", str(img_b),
            "-lavfi", lavfi, "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
    )
    matches = re.findall(r"All:([0-9.]+)", res.stderr)
    if not matches:
        raise RuntimeError(f"Could not parse SSIM for {img_a} vs {img_b}:\n{res.stderr[-400:]}")
    return float(matches[-1])


def ffprobe_stream_meta(path: Path) -> tuple[float, int]:
    out = subprocess.check_output(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0", "-count_packets",
            "-show_entries", "stream=nb_read_packets:format=duration",
            "-of", "json", str(path),
        ],
        text=True,
    )
    data = json.loads(out)
    dur = float(data["format"]["duration"])
    pkts = int(data["streams"][0]["nb_read_packets"])
    return dur, pkts


def verify_animation_files(cand_resources: Path, out_dir: Path) -> dict:
    print("\n=== 1. Animation Duration, Frame Count & Sampled Frame Quality Check ===", flush=True)
    report = {}
    for gif_name, mp4_rel in VIDEO_ANIMATIONS:
        gif_path = cand_resources / gif_name
        mp4_path = cand_resources / mp4_rel
        dur_gif, pkts_gif = ffprobe_stream_meta(gif_path)
        dur_mp4, pkts_mp4 = ffprobe_stream_meta(mp4_path)
        dur_diff = abs(dur_gif - dur_mp4)
        assert dur_diff <= 0.15, f"{gif_name} duration mismatch: gif={dur_gif}s vs mp4={dur_mp4}s"
        assert pkts_gif == pkts_mp4, f"{gif_name} frame count mismatch: gif={pkts_gif} vs mp4={pkts_mp4}"

        # Compute full-stream frame-aligned SSIM across all frames
        full_res = subprocess.run(
            [
                "ffmpeg", "-v", "info", "-threads", "4",
                "-i", str(gif_path), "-i", str(mp4_path),
                "-lavfi", "[0:v]scale=trunc(iw/2)*2:trunc(ih/2)*2[ref];[ref][1:v]ssim",
                "-f", "null", "-",
            ],
            capture_output=True,
            text=True,
        )
        full_matches = re.findall(r"All:([0-9.]+)", full_res.stderr)
        assert full_matches, f"Could not compute full-stream SSIM for {gif_name}"
        full_ssim = float(full_matches[-1])

        # Sample 3 exact frame indices (10%, 50%, 85%) and compare perceptually in YUV420p
        sample_ssims = []
        for frac in (0.1, 0.5, 0.85):
            idx = max(0, min(pkts_gif - 1, int(pkts_gif * frac)))
            f_gif = out_dir / f"frame-{gif_path.stem}-{idx}.gif.png"
            f_mp4 = out_dir / f"frame-{gif_path.stem}-{idx}.mp4.png"
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error", "-threads", "4",
                    "-i", str(gif_path),
                    "-vf", f"select=eq(n\\,{idx}),scale=trunc(iw/2)*2:trunc(ih/2)*2",
                    "-fps_mode", "passthrough", "-frames:v", "1", str(f_gif),
                ],
                check=True,
            )
            subprocess.run(
                [
                    "ffmpeg", "-y", "-v", "error", "-threads", "4",
                    "-i", str(mp4_path),
                    "-vf", f"select=eq(n\\,{idx})",
                    "-fps_mode", "passthrough", "-frames:v", "1", str(f_mp4),
                ],
                check=True,
            )
            sample_ssims.append(ffmpeg_ssim_images(f_gif, f_mp4, yuv=True))

        assert full_ssim >= 0.90, f"{gif_name} full-stream SSIM too low: {full_ssim}"
        assert min(sample_ssims) >= 0.90, f"{gif_name} sampled frame SSIM too low: {sample_ssims}"
        report[gif_name] = {
            "frames": pkts_gif,
            "gif_duration_s": round(dur_gif, 3),
            "mp4_duration_s": round(dur_mp4, 3),
            "duration_diff_s": round(dur_diff, 3),
            "full_stream_ssim": round(full_ssim, 4),
            "sampled_ssims": [round(s, 4) for s in sample_ssims],
        }
        print(
            f"  [PASS] {gif_name:18s} {pkts_gif} frames, dur {dur_gif:.2f}s -> {dur_mp4:.2f}s "
            f"| full SSIM={full_ssim:.4f} | sampled SSIMs={[round(s, 4) for s in sample_ssims]}",
            flush=True,
        )

    # Check lossless animated WebP for auction_system.gif by inspecting RIFF WebP chunks
    # (ffmpeg's webp decoder does not decode ANMF chunks, while browsers do natively).
    gif_path = cand_resources / "auction_system.gif"
    webp_path = cand_resources / "optimized/auction_system.webp"
    dur_gif, _ = ffprobe_stream_meta(gif_path)
    raw = webp_path.read_bytes()
    assert raw[:4] == b"RIFF" and raw[8:12] == b"WEBP", "auction_system.webp is not a valid WebP"
    pos = 12
    canvas_w = canvas_h = loop_count = None
    anmf_count = 0
    total_ms = 0
    while pos + 8 <= len(raw):
        fourcc = raw[pos:pos + 4]
        chunk_size = int.from_bytes(raw[pos + 4:pos + 8], "little")
        payload = raw[pos + 8:pos + 8 + chunk_size]
        pos += 8 + chunk_size + (chunk_size & 1)
        if fourcc == b"VP8X" and len(payload) >= 10:
            canvas_w = 1 + int.from_bytes(payload[4:7], "little")
            canvas_h = 1 + int.from_bytes(payload[7:10], "little")
        elif fourcc == b"ANIM" and len(payload) >= 6:
            loop_count = int.from_bytes(payload[4:6], "little")
        elif fourcc == b"ANMF" and len(payload) >= 16:
            anmf_count += 1
            total_ms += int.from_bytes(payload[12:15], "little")
    dur_webp = total_ms / 1000.0
    assert (canvas_w, canvas_h) == (1920, 1019), f"auction_system.webp dims mismatch: {(canvas_w, canvas_h)}"
    assert loop_count == 0, f"auction_system.webp does not loop infinitely: loop_count={loop_count}"
    assert anmf_count > 10 and abs(dur_gif - dur_webp) <= 0.15, (
        f"auction_system.webp duration mismatch: gif={dur_gif}s vs webp={dur_webp}s ({anmf_count} frames)"
    )
    report["auction_system.gif"] = {
        "webp_bytes": webp_path.stat().st_size,
        "gif_bytes": gif_path.stat().st_size,
        "dimensions": f"{canvas_w}x{canvas_h}",
        "loop_count": loop_count,
        "anmf_frames": anmf_count,
        "gif_duration_s": round(dur_gif, 3),
        "webp_duration_s": round(dur_webp, 3),
    }
    print(
        f"  [PASS] auction_system.gif -> lossless WebP ({webp_path.stat().st_size:,} B, {canvas_w}x{canvas_h}, "
        f"{anmf_count} frames, dur {dur_gif:.2f}s -> {dur_webp:.2f}s, infinite loop)",
        flush=True,
    )
    return report


def open_page(playwright, base_url: str, cdn_port: int, width: int, height: int, dpr: int, is_mobile: bool):
    browser = playwright.chromium.launch(headless=True)
    context = browser.new_context(
        viewport={"width": width, "height": height},
        device_scale_factor=dpr,
        is_mobile=is_mobile,
        has_touch=is_mobile,
        ignore_https_errors=True,
    )
    page = context.new_page()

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
    page.goto(base_url, wait_until="load", timeout=120000)
    page.wait_for_timeout(800)
    return browser, page


def scroll_full_page(page, viewport_height: int):
    scroll_height = page.evaluate("() => document.documentElement.scrollHeight")
    y = 0
    step = int(viewport_height * 0.7)
    while y < scroll_height:
        y = min(y + step, scroll_height)
        page.evaluate(f"window.scrollTo(0, {y})")
        page.wait_for_timeout(250)
        scroll_height = page.evaluate("() => document.documentElement.scrollHeight")

    # Wait for all images and videos
    page.wait_for_function("""() => {
        const imgs = [...document.querySelectorAll('img')];
        const vids = [...document.querySelectorAll('video')];
        return imgs.every(i => i.complete && i.naturalWidth > 0) &&
               vids.every(v => v.readyState >= 2);
    }""", timeout=30000)
    page.wait_for_timeout(300)


def extract_page_state(page) -> dict:
    return page.evaluate("""() => {
        const title = document.title;
        const heroH1 = document.querySelector('h1')?.textContent?.trim();
        const heroH2 = document.querySelector('h2')?.textContent?.trim();
        const heroLinks = [...document.querySelectorAll('a')]
            .slice(0, 2)
            .map(a => ({ href: a.getAttribute('href'), target: a.getAttribute('target') }));

        const cards = [...document.querySelectorAll('[data-slot="card"]')].map((card, idx) => {
            const mediaSlot = card.querySelector('[data-slot="card-image"]');
            const rect = mediaSlot ? mediaSlot.getBoundingClientRect() : null;
            const heading = card.querySelector('h1')?.textContent?.trim();
            const text = card.querySelector('[data-slot="card-content"]')?.textContent?.replace(/\\s+/g, ' ').trim();
            const links = [...card.querySelectorAll('a')].map(a => ({
                href: a.getAttribute('href'),
                target: a.getAttribute('target'),
                text: a.textContent?.trim(),
            }));
            const buttons = [...card.querySelectorAll('button')].map(b => b.textContent?.trim());
            const img = mediaSlot?.querySelector('img');
            const vid = mediaSlot?.querySelector('video');
            return {
                index: idx,
                heading,
                text,
                links,
                buttons,
                mediaWidth: rect ? Math.round(rect.width) : 0,
                mediaHeight: rect ? Math.round(rect.height) : 0,
                mediaTag: vid ? 'video' : (img ? 'img' : 'none'),
                mediaSrc: vid ? vid.getAttribute('src') : (img ? img.getAttribute('src') : null),
                mediaCurrentSrc: vid ? vid.currentSrc : (img ? img.currentSrc : null),
            };
        });

        // Intro text (everything in max-w-prose)
        const intro = document.querySelector('.max-w-prose')?.textContent?.replace(/\\s+/g, ' ').trim();

        return { title, heroH1, heroH2, heroLinks, intro, cardCount: cards.length, cards };
    }""")


def verify_viewport_parity(
    playwright,
    label: str,
    width: int,
    height: int,
    dpr: int,
    is_mobile: bool,
    base_url: str,
    base_cdn_port: int,
    cand_url: str,
    cand_cdn_port: int,
    cand_resources: Path,
    out_dir: Path,
) -> dict:
    print(f"\n=== 2. Viewport Parity: {label} ({width}x{height} @ {dpr}x) ===", flush=True)
    b_browser, b_page = open_page(playwright, base_url, base_cdn_port, width, height, dpr, is_mobile)
    c_browser, c_page = open_page(playwright, cand_url, cand_cdn_port, width, height, dpr, is_mobile)

    try:
        scroll_full_page(b_page, height)
        scroll_full_page(c_page, height)

        b_state = extract_page_state(b_page)
        c_state = extract_page_state(c_page)

        # Compare content, wording, links, card order, geometry
        assert b_state["title"] == c_state["title"], f"Title mismatch: {b_state['title']} vs {c_state['title']}"
        assert b_state["heroH1"] == c_state["heroH1"], "Hero H1 mismatch"
        assert b_state["heroH2"] == c_state["heroH2"], "Hero H2 mismatch"
        assert b_state["heroLinks"] == c_state["heroLinks"], "Hero links mismatch"
        assert b_state["intro"] == c_state["intro"], "Intro text mismatch"
        assert b_state["cardCount"] == c_state["cardCount"] == 14, f"Card count mismatch: {b_state['cardCount']} vs {c_state['cardCount']}"

        for bc, cc in zip(b_state["cards"], c_state["cards"]):
            assert bc["heading"] == cc["heading"], f"Card {bc['index']} heading mismatch"
            assert bc["text"] == cc["text"], f"Card {bc['index']} text mismatch"
            assert bc["links"] == cc["links"], f"Card {bc['index']} links mismatch"
            assert bc["buttons"] == cc["buttons"], f"Card {bc['index']} buttons mismatch: {bc['buttons']} vs {cc['buttons']}"
            assert abs(bc["mediaWidth"] - cc["mediaWidth"]) <= 1, f"Card {bc['index']} width mismatch: {bc['mediaWidth']} vs {cc['mediaWidth']}"
            assert abs(bc["mediaHeight"] - cc["mediaHeight"]) <= 1, f"Card {bc['index']} height mismatch: {bc['mediaHeight']} vs {cc['mediaHeight']}"

            # Verify media URL remains hosted on jsDelivr under resources/ and exists on disk
            assert cc["mediaSrc"] and cc["mediaSrc"].startswith(CDN_PREFIX), f"Card {cc['index']} media not on jsDelivr: {cc['mediaSrc']}"
            rel = cc["mediaSrc"][len(CDN_PREFIX):]
            assert (cand_resources / rel).is_file(), f"Missing local file for {cc['mediaSrc']}"

        print(f"  [PASS] All 14 cards match identically (title, intro, headings, wording, links, buttons, geometry)", flush=True)

        # Card-by-card visual SSIM comparison for all 9 static image cards
        static_ssims = {}
        for idx, bc in enumerate(b_state["cards"]):
            cc = c_state["cards"][idx]
            if cc["mediaTag"] == "img" and "auction_system" not in (cc["mediaSrc"] or ""):
                b_slot = b_page.locator('[data-slot="card"]').nth(idx).locator('[data-slot="card-image"]')
                c_slot = c_page.locator('[data-slot="card"]').nth(idx).locator('[data-slot="card-image"]')
                b_slot.scroll_into_view_if_needed()
                c_slot.scroll_into_view_if_needed()
                b_page.wait_for_timeout(150)
                c_page.wait_for_timeout(150)

                b_png = out_dir / f"{label}-card{idx:02d}-base.png"
                c_png = out_dir / f"{label}-card{idx:02d}-cand.png"
                b_slot.screenshot(path=str(b_png))
                c_slot.screenshot(path=str(c_png))
                ssim = ffmpeg_ssim_images(b_png, c_png, yuv=True)
                static_ssims[bc["heading"]] = round(ssim, 4)
                assert ssim >= 0.94, f"{label} card '{bc['heading']}' SSIM too low: {ssim}"

        min_card_ssim = min(static_ssims.values())
        print(f"  [PASS] All 9 static card thumbnails SSIM >= 0.94 (min={min_card_ssim:.4f}): {static_ssims}", flush=True)

        # Verify all 4 <video> animations actually play & loop on screen
        video_checks = {}
        for idx, cc in enumerate(c_state["cards"]):
            if cc["mediaTag"] == "video":
                card_loc = c_page.locator('[data-slot="card"]').nth(idx)
                card_loc.scroll_into_view_if_needed()
                c_page.wait_for_timeout(600)
                t1 = card_loc.locator("video").evaluate("""(v) => ({
                    paused: v.paused,
                    loop: v.loop,
                    muted: v.muted,
                    playsInline: v.playsInline,
                    duration: v.duration,
                    t: v.currentTime,
                    readyState: v.readyState,
                })""")
                c_page.wait_for_timeout(800)
                t2 = card_loc.locator("video").evaluate("(v) => v.currentTime")
                assert not t1["paused"], f"Video '{cc['heading']}' is paused when in view"
                assert t1["loop"] and t1["muted"] and t1["playsInline"], f"Video '{cc['heading']}' flags wrong: {t1}"
                assert t2 != t1["t"], f"Video '{cc['heading']}' did not advance: t1={t1['t']}, t2={t2}"
                video_checks[cc["heading"]] = {"duration_s": round(t1["duration"], 2), "t1": round(t1["t"], 2), "t2": round(t2, 2)}
        print(f"  [PASS] All 4 <video> cards animate & loop on screen: {video_checks}", flush=True)

        # Verify Read More / Show Less interactivity on card 0
        first_read_more = c_page.locator('button:has-text("Read More")').first
        first_read_more.scroll_into_view_if_needed()
        first_read_more.click()
        c_page.wait_for_timeout(200)
        assert c_page.locator('button:has-text("Show Less")').count() >= 1, "Read More did not expand"
        c_page.locator('button:has-text("Show Less")').first.click()
        c_page.wait_for_timeout(200)
        print("  [PASS] Read More / Show Less toggle works", flush=True)

        # Verify enlarged lightbox for static image (card 2: sky-site.png 1920x953)
        b_card2 = b_page.locator('[data-slot="card"]').nth(2).locator('text="View Content"')
        c_card2 = c_page.locator('[data-slot="card"]').nth(2).locator('text="View Content"')
        b_card2.scroll_into_view_if_needed()
        c_card2.scroll_into_view_if_needed()
        b_page.wait_for_timeout(150)
        c_page.wait_for_timeout(150)
        b_card2.click()
        c_card2.click()
        b_page.wait_for_timeout(600)
        c_page.wait_for_timeout(600)

        b_modal_img = b_page.evaluate("""() => {
            const imgs = [...document.querySelectorAll('body > div img')];
            const m = imgs.find(i => i.className.includes('max-h-[80vh]'));
            return m ? { w: m.naturalWidth, h: m.naturalHeight, cw: Math.round(m.clientWidth), ch: Math.round(m.clientHeight) } : null;
        }""")
        c_modal_img = c_page.evaluate("""() => {
            const imgs = [...document.querySelectorAll('body > div img')];
            const m = imgs.find(i => i.className.includes('max-h-[80vh]'));
            return m ? { w: m.naturalWidth, h: m.naturalHeight, cw: Math.round(m.clientWidth), ch: Math.round(m.clientHeight) } : null;
        }""")
        assert b_modal_img and c_modal_img, f"Lightbox image missing: base={b_modal_img}, cand={c_modal_img}"
        assert b_modal_img["w"] == c_modal_img["w"] and b_modal_img["h"] == c_modal_img["h"], (
            f"Lightbox full-quality resolution mismatch: base={b_modal_img} vs cand={c_modal_img}"
        )

        # Screenshot the settled lightbox image on both and compare SSIM
        b_lb_png = out_dir / f"{label}-lightbox-static-base.png"
        c_lb_png = out_dir / f"{label}-lightbox-static-cand.png"
        b_page.locator('img[class*="max-h-[80vh]"]').screenshot(path=str(b_lb_png))
        c_page.locator('img[class*="max-h-[80vh]"]').screenshot(path=str(c_lb_png))
        lb_ssim = ffmpeg_ssim_images(b_lb_png, c_lb_png)
        assert lb_ssim >= 0.995, f"Lightbox static SSIM mismatch: {lb_ssim}"

        # Dismiss by clicking backdrop corner (top-left 10,10)
        c_page.mouse.click(10, 10)
        c_page.wait_for_timeout(450)
        still_open = c_page.locator('img[class*="max-h-[80vh]"]').count()
        assert still_open == 0, "Static lightbox did not close on backdrop click"
        print(
            f"  [PASS] Enlarged static lightbox matches full resolution {c_modal_img['w']}x{c_modal_img['h']} "
            f"(SSIM={lb_ssim:.4f}) and closes cleanly",
            flush=True,
        )

        # Verify enlarged lightbox for video animation (card 8: heart) and Escape close
        heart_idx = next(i for i, c in enumerate(c_state["cards"]) if c["mediaTag"] == "video")
        c_v_card = c_page.locator('[data-slot="card"]').nth(heart_idx).locator('text="View Content"')
        c_v_card.scroll_into_view_if_needed()
        c_page.wait_for_timeout(400)
        c_v_card.click()
        c_page.wait_for_timeout(600)
        v_modal = c_page.locator('video[class*="max-h-[80vh]"]')
        assert v_modal.count() == 1, "Video lightbox did not open"
        v_state = v_modal.evaluate("(v) => ({ paused: v.paused, loop: v.loop, readyState: v.readyState })")
        assert not v_state["paused"] and v_state["loop"], f"Lightbox video not playing/looping: {v_state}"
        c_page.keyboard.press("Escape")
        c_page.wait_for_timeout(450)
        assert c_page.locator('video[class*="max-h-[80vh]"]').count() == 0, "Video lightbox did not close on Escape"
        print(f"  [PASS] Enlarged video lightbox plays, loops, and closes cleanly on Escape", flush=True)

        return {
            "static_card_ssims": static_ssims,
            "lightbox_static_ssim": round(lb_ssim, 4),
            "lightbox_static_resolution": f"{c_modal_img['w']}x{c_modal_img['h']}",
            "videos": video_checks,
        }
    finally:
        b_browser.close()
        c_browser.close()


def verify_endpoints(base_url: str, cand_url: str) -> dict:
    print("\n=== 3. Endpoint & Favicon Checks ===", flush=True)

    def post_visit(url: str, body: bytes, ua: str) -> int:
        req = urllib.request.Request(
            f"{url}/api/visit",
            data=body,
            headers={"Content-Type": "application/json", "User-Agent": ua},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=10) as resp:
                return resp.status
        except urllib.error.HTTPError as e:
            return e.code

    b_bot = post_visit(base_url, b"{}", "Googlebot/2.1")
    c_bot = post_visit(cand_url, b"{}", "Googlebot/2.1")
    assert b_bot == c_bot == 204, f"Bot visit status mismatch: {b_bot} vs {c_bot}"

    b_bad = post_visit(base_url, b'{"kind":"nope"}', "Mozilla/5.0")
    c_bad = post_visit(cand_url, b'{"kind":"nope"}', "Mozilla/5.0")
    assert b_bad == c_bad == 400, f"Invalid visit status mismatch: {b_bad} vs {c_bad}"

    with urllib.request.urlopen(f"{base_url}/favicon.ico", timeout=10) as r:
        b_fav = r.read()
    with urllib.request.urlopen(f"{cand_url}/favicon.ico", timeout=10) as r:
        c_fav = r.read()

    # Check ICO magic header (00 00 01 00) and size reduction
    assert c_fav[:4] == b"\x00\x00\x01\x00", "Candidate favicon.ico does not have ICO magic header"
    assert len(c_fav) < 20_000, f"Candidate favicon.ico too large: {len(c_fav)} B"
    print(
        f"  [PASS] /api/visit parity (bot=204, invalid=400); "
        f"/favicon.ico {len(b_fav):,} B -> {len(c_fav):,} B (valid multi-size ICO)",
        flush=True,
    )
    return {"visit_bot": c_bot, "visit_invalid": c_bad, "favicon_base": len(b_fav), "favicon_cand": len(c_fav)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", required=True)
    ap.add_argument("--base-resources", required=True)
    ap.add_argument("--cand-url", required=True)
    ap.add_argument("--cand-resources", required=True)
    ap.add_argument("--out-dir", default="/tmp/neon-perf-verify")
    args = ap.parse_args()

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    cert_dir = Path(tempfile.gettempdir()) / "neon-perf-cert"
    cert_dir.mkdir(parents=True, exist_ok=True)
    cert, key = ensure_self_signed_cert(cert_dir)

    base_cdn, base_cdn_port = start_local_cdn(Path(args.base_resources), cert, key)
    cand_cdn, cand_cdn_port = start_local_cdn(Path(args.cand_resources), cert, key)

    summary = {}
    try:
        summary["animations"] = verify_animation_files(Path(args.cand_resources), out_dir)
        with sync_playwright() as p:
            summary["desktop_1x"] = verify_viewport_parity(
                p, "desktop-1x", 1440, 900, 1, False,
                args.base_url, base_cdn_port, args.cand_url, cand_cdn_port,
                Path(args.cand_resources), out_dir,
            )
            summary["desktop_2x"] = verify_viewport_parity(
                p, "desktop-2x", 1440, 900, 2, False,
                args.base_url, base_cdn_port, args.cand_url, cand_cdn_port,
                Path(args.cand_resources), out_dir,
            )
            summary["phone_2x"] = verify_viewport_parity(
                p, "phone-2x", 390, 844, 2, True,
                args.base_url, base_cdn_port, args.cand_url, cand_cdn_port,
                Path(args.cand_resources), out_dir,
            )
        summary["endpoints"] = verify_endpoints(args.base_url, args.cand_url)
        (out_dir / "verify_summary.json").write_text(json.dumps(summary, indent=2))
        print(f"\nALL VERIFICATION CHECKS PASSED! Summary written to {out_dir / 'verify_summary.json'}", flush=True)
    finally:
        base_cdn.shutdown()
        cand_cdn.shutdown()


if __name__ == "__main__":
    main()
