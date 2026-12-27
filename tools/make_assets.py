"""CrazyGames 제출용 표지 이미지·미리보기 영상 생성.

python3 tools/make_assets.py   →  crazygames-assets/
필요: Pillow, ffmpeg
"""
import json
import math
import shutil
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "crazygames-assets"
LEVELS = {l["id"]: l for l in json.loads((ROOT / "crazygames" / "levels.json").read_text())["levels"]}

PALETTE = ['#e4572e', '#2a9d8f', '#e9b44c', '#3d5a98', '#9c6ade', '#6a994e',
           '#f28aa8', '#8c5a3c', '#48b5d9', '#c03a7a', '#3b3b3b', '#a3c14a', '#ff9f1c', '#7d8597']
PAPER, CARD, INK, MUTED, LINE = "#f4eee3", "#fffaf0", "#2f2a24", "#8a7f70", "#e2d8c6"


def rgb(h, a=None):
    h = h.lstrip("#")
    c = tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
    return c + (a,) if a is not None else c


def font(size, bold=True):
    for p in ["/System/Library/Fonts/SFNSRounded.ttf", "/System/Library/Fonts/HelveticaNeue.ttc"]:
        try:
            f = ImageFont.truetype(p, size)
            if bold and p.endswith("SFNSRounded.ttf"):
                try:
                    f.set_variation_by_name("Bold")
                except Exception:
                    pass
            return f
        except OSError:
            continue
    return ImageFont.load_default()


def draw_board(img, x0, y0, size, level, progress=None, finger=None):
    """progress: 색별로 그려진 칸 수 (None이면 전부)."""
    n = level["n"]
    s = size / n
    d = ImageDraw.Draw(img, "RGBA")
    # 그림자 + 판
    d.rounded_rectangle([x0, y0 + size * 0.012, x0 + size, y0 + size * 1.012], radius=size * 0.04, fill=rgb(LINE))
    d.rounded_rectangle([x0, y0, x0 + size, y0 + size], radius=size * 0.04, fill=rgb(CARD))
    sol = level["s"]
    shown = [len(p) if progress is None else min(len(p), progress[c]) for c, p in enumerate(sol)]
    # 칸 색칠
    for c, p in enumerate(sol):
        done = shown[c] == len(p)
        for i in p[:shown[c]]:
            r, cc = divmod(i, n)
            d.rectangle([x0 + cc * s, y0 + r * s, x0 + (cc + 1) * s, y0 + (r + 1) * s], fill=rgb(PALETTE[c], 52 if done else 28))
    # 점선 격자
    for k in range(1, n):
        for t in range(0, int(size), 9):
            d.line([x0 + k * s, y0 + t, x0 + k * s, y0 + min(size, t + 4)], fill=rgb("#5a4628", 34), width=2)
            d.line([x0 + t, y0 + k * s, x0 + min(size, t + 4), y0 + k * s], fill=rgb("#5a4628", 34), width=2)
    ctr = lambda i: (x0 + (i % n) * s + s / 2, y0 + (i // n) * s + s / 2)
    w = max(3, int(s * 0.3))
    for c, p in enumerate(sol):
        pts = [ctr(i) for i in p[:shown[c]]]
        if len(pts) >= 2:
            d.line(pts, fill=rgb(PALETTE[c]), width=w, joint="curve")
            for x, y in pts:
                d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=rgb(PALETTE[c]))
    for c, p in enumerate(sol):
        done = shown[c] == len(p)
        for i in (p[0], p[-1]):
            x, y = ctr(i)
            R = s * 0.33
            d.ellipse([x - R, y - R, x + R, y + R], fill=rgb(PALETTE[c]))
            r2 = s * (0.11 if done else 0.13)
            d.ellipse([x - r2, y - r2, x + r2, y + r2], fill=rgb(CARD, 255 if done else 115))
    if finger:
        c, i = finger
        x, y = ctr(i)
        R = s * 0.7
        d.ellipse([x - R, y - R, x + R, y + R], fill=rgb(PALETTE[c], 46))


def title(img, cx, y, size, sub=True):
    d = ImageDraw.Draw(img)
    f = font(size)
    text = "Itda"
    colors = ["#e4572e", "#e9b44c", "#2a9d8f", "#3d5a98"]
    widths = [d.textlength(ch, font=f) for ch in text]
    gap = size * 0.08
    total = sum(widths) + gap * (len(text) - 1)
    x = cx - total / 2
    for ch, wch, col in zip(text, widths, colors):
        d.text((x, y), ch, font=f, fill=rgb(col))
        x += wch + gap
    if sub:
        fs = font(int(size * 0.3))
        t = "LINK PUZZLE"
        tw = d.textlength(t, font=fs)
        d.text((cx - tw / 2, y + size * 1.12), t, font=fs, fill=rgb(MUTED))


def partial(level, frac):
    """frac(0~1)만큼 정답을 그린 진행 상태."""
    sol = level["s"]
    total = sum(len(p) for p in sol)
    left = int(total * frac)
    prog = []
    for p in sol:
        take = min(len(p), left)
        prog.append(take)
        left -= take
    return prog


def covers():
    OUT.mkdir(exist_ok=True)
    lv = LEVELS["8-14"]
    # 16:9
    img = Image.new("RGB", (1920, 1080), rgb(PAPER))
    draw_board(img, 1000, 140, 800, lv, partial(lv, 0.78))
    title(img, 520, 330, 230)
    d = ImageDraw.Draw(img)
    f = font(46, bold=False)
    for k, line in enumerate(["Connect the dots.", "Fill every cell."]):
        tw = d.textlength(line, font=f)
        d.text((520 - tw / 2, 700 + k * 64), line, font=f, fill=rgb(INK))
    img.save(OUT / "cover-landscape-1920x1080.png")
    # 2:3
    img = Image.new("RGB", (800, 1200), rgb(PAPER))
    title(img, 400, 90, 170)
    draw_board(img, 70, 470, 660, lv, partial(lv, 0.78))
    img.save(OUT / "cover-portrait-800x1200.png")
    # 1:1
    img = Image.new("RGB", (800, 800), rgb(PAPER))
    title(img, 400, 50, 120, sub=False)
    draw_board(img, 130, 230, 540, lv, partial(lv, 0.78))
    img.save(OUT / "cover-square-800x800.png")


def video(name, W, H, layout, seconds=18, fps=30):
    frames = OUT / f"_frames_{name}"
    if frames.exists():
        shutil.rmtree(frames)
    frames.mkdir(parents=True)
    seq = ["6-5", "8-14", "10-6"]  # 쉬운 것 → 어려운 것
    per = seconds / len(seq)
    total = seconds * fps
    for f in range(total):
        t = f / fps
        k = min(len(seq) - 1, int(t // per))
        lv = LEVELS[seq[k]]
        local = (t - k * per) / per            # 0~1
        frac = min(1.0, max(0.0, (local - 0.06) / 0.78))
        prog = partial(lv, frac)
        finger = None
        if 0 < frac < 1:
            for c, p in enumerate(lv["s"]):
                if prog[c] < len(p):
                    finger = (c, p[max(0, prog[c] - 1)])
                    break
        img = Image.new("RGB", (W, H), rgb(PAPER))
        if layout == "landscape":
            size = int(H * 0.82)
            draw_board(img, int(W * 0.52), (H - size) // 2, size, lv, prog, finger)
            title(img, int(W * 0.26), int(H * 0.3), int(H * 0.2))
            d = ImageDraw.Draw(img)
            fl = font(int(H * 0.04), bold=False)
            line = f"{lv['n']}×{lv['n']}   " + "★" * (k + 3)
            tw = d.textlength(line, font=fl)
            d.text((int(W * 0.26) - tw / 2, int(H * 0.66)), line, font=fl, fill=rgb(MUTED))
        else:
            size = int(W * 0.86)
            title(img, W // 2, int(H * 0.06), int(W * 0.17))
            draw_board(img, (W - size) // 2, int(H * 0.33), size, lv, prog, finger)
        if frac >= 1 and local > 0.88:  # 완성 순간 살짝 반짝
            ov = Image.new("RGBA", (W, H), (255, 250, 240, int(70 * math.sin((local - 0.88) / 0.12 * math.pi))))
            img = Image.alpha_composite(img.convert("RGBA"), ov).convert("RGB")
        img.save(frames / f"{f:05d}.png")
    out = OUT / f"preview-{name}.mp4"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", str(frames / "%05d.png"),
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", "-crf", "20", str(out)], check=True)
    shutil.rmtree(frames)
    return out


if __name__ == "__main__":
    covers()
    print(video("landscape-1920x1080", 1920, 1080, "landscape"))
    print(video("portrait-1080x1620", 1080, 1620, "portrait"))
