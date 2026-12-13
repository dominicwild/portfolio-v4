#!/usr/bin/env python3
"""
Generate optimised media assets alongside originals in `resources/optimized/`
and rebuild `app/favicon.ico` as a compact multi-size (16/32/48) ICO from the
original master favicon.

All ffmpeg calls are capped at 4 threads.
"""

import struct
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RESOURCES = ROOT / "resources"
OPT_DIR = RESOURCES / "optimized"

STATICS = [
    "friend-cards-coop.png",
    "friend-cards-quiz.png",
    "sky-site.png",
    "blog.png",
    "portfolio-v4.png",
    "portfolio-site.png",
    "dht.png",
    "nlp.png",
    "microbit.jpg",
]

VIDEO_GIFS = [
    "heart.gif",
    "krooza-small.gif",
    "social2.gif",
    "snooker3.gif",
]

LOSSLESS_ANIM_WEBP_GIFS = [
    "auction_system.gif",
]


def run(cmd: list[str]) -> None:
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Command failed: {' '.join(cmd)}\n{res.stderr}")


def build_statics() -> None:
    print("=== Building static WebP variants (1x h<=400, 2x h<=720) ===", flush=True)
    for name in STATICS:
        src = RESOURCES / name
        stem = src.stem
        out_1x = OPT_DIR / f"{stem}-1x.webp"
        out_2x = OPT_DIR / f"{stem}-2x.webp"

        run([
            "ffmpeg", "-y", "-v", "error", "-threads", "4",
            "-i", str(src),
            "-vf", "scale=-2:'min(400,ih)':flags=lanczos",
            "-c:v", "libwebp", "-quality", "85", "-compression_level", "6",
            str(out_1x),
        ])
        run([
            "ffmpeg", "-y", "-v", "error", "-threads", "4",
            "-i", str(src),
            "-vf", "scale=-2:'min(720,ih)':flags=lanczos",
            "-c:v", "libwebp", "-quality", "85", "-compression_level", "6",
            str(out_2x),
        ])
        print(
            f"  {name:24s} orig={src.stat().st_size:10,d} B -> "
            f"1x={out_1x.stat().st_size:7,d} B | 2x={out_2x.stat().st_size:7,d} B",
            flush=True,
        )


def build_videos() -> None:
    print("\n=== Building H.264 MP4 + WebP posters for animated GIFs ===", flush=True)
    for name in VIDEO_GIFS:
        src = RESOURCES / name
        stem = src.stem
        out_mp4 = OPT_DIR / f"{stem}.mp4"
        out_poster = OPT_DIR / f"{stem}-poster.webp"

        run([
            "ffmpeg", "-y", "-v", "error", "-threads", "4",
            "-i", str(src),
            "-fps_mode", "vfr",
            "-movflags", "+faststart",
            "-pix_fmt", "yuv420p",
            "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-c:v", "libx264", "-crf", "26", "-preset", "veryslow", "-an",
            str(out_mp4),
        ])
        run([
            "ffmpeg", "-y", "-v", "error", "-threads", "4",
            "-i", str(src),
            "-frames:v", "1",
            "-vf", "scale=-2:'min(576,ih)':flags=lanczos",
            "-c:v", "libwebp", "-quality", "82", "-compression_level", "6",
            str(out_poster),
        ])
        print(
            f"  {name:24s} orig={src.stat().st_size:10,d} B -> "
            f"mp4={out_mp4.stat().st_size:9,d} B | poster={out_poster.stat().st_size:6,d} B",
            flush=True,
        )


def build_lossless_anim_webp() -> None:
    print("\n=== Building lossless animated WebP ===", flush=True)
    for name in LOSSLESS_ANIM_WEBP_GIFS:
        src = RESOURCES / name
        stem = src.stem
        out_webp = OPT_DIR / f"{stem}.webp"
        run([
            "ffmpeg", "-y", "-v", "error", "-threads", "4",
            "-i", str(src),
            "-c:v", "libwebp_anim", "-lossless", "1", "-compression_level", "4", "-loop", "0",
            str(out_webp),
        ])
        print(
            f"  {name:24s} orig={src.stat().st_size:10,d} B -> "
            f"webp={out_webp.stat().st_size:9,d} B",
            flush=True,
        )


def build_favicon() -> None:
    print("\n=== Rebuilding app/favicon.ico (multi-size 16/32/48 ICO) ===", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        # Always read the original 1024x1024 PNG from git master so re-runs stay idempotent
        orig_bytes = subprocess.check_output(["git", "show", "master:app/favicon.ico"], cwd=ROOT)
        src_png = tmp_path / "orig.png"
        src_png.write_bytes(orig_bytes)

        sizes = [16, 32, 48]
        png_blobs: list[tuple[int, bytes]] = []
        for s in sizes:
            out_png = tmp_path / f"icon-{s}.png"
            run([
                "ffmpeg", "-y", "-v", "error", "-threads", "4",
                "-i", str(src_png),
                "-vf", f"scale={s}:{s}:flags=lanczos",
                str(out_png),
            ])
            png_blobs.append((s, out_png.read_bytes()))

        # Pack standard ICO header + PNG directory entries
        count = len(png_blobs)
        header = struct.pack("<HHH", 0, 1, count)
        entries = bytearray()
        data = bytearray()
        offset = 6 + 16 * count
        for s, blob in png_blobs:
            dim = 0 if s >= 256 else s
            entries += struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(blob), offset)
            data += blob
            offset += len(blob)

        favicon_path = ROOT / "app/favicon.ico"
        favicon_path.write_bytes(header + entries + data)
        print(
            f"  app/favicon.ico          orig={len(orig_bytes):10,d} B -> "
            f"ico={favicon_path.stat().st_size:7,d} B (16/32/48px)",
            flush=True,
        )


def main() -> None:
    OPT_DIR.mkdir(parents=True, exist_ok=True)
    build_statics()
    build_videos()
    build_lossless_anim_webp()
    build_favicon()


if __name__ == "__main__":
    main()
