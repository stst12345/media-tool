#!/usr/bin/env python3
"""og:image (1200×630) 생성 — 파일다이어트.

실행: python3 tools/make_og.py
"""
import pathlib

from PIL import Image, ImageDraw, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
W, H = 1200, 630
BG = (10, 47, 42)
BG2 = (18, 85, 77)
INK = (255, 255, 255)
MUTED = (176, 205, 198)
AMBER = (244, 207, 138)
MINT = (143, 224, 184)


def font(size):
    return ImageFont.truetype(FONT, size)


def grad():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        c = tuple(int(BG[i] + (BG2[i] - BG[i]) * (1 - t)) for i in range(3))
        d.line([(0, y), (W, y)], fill=c)
    return img


def main():
    img = grad()
    d = ImageDraw.Draw(img, "RGBA")
    # 배경 장식
    d.ellipse([860, -180, 1400, 380], fill=(244, 207, 138, 26))
    d.ellipse([-160, 420, 360, 900], fill=(143, 224, 184, 18))

    # 브랜드
    d.rounded_rectangle([72, 60, 128, 116], radius=14, fill=(18, 85, 77))
    d.line([(92, 76), (100, 100), (108, 76)], fill=AMBER, width=5, joint="curve")
    d.line([(88, 104), (112, 104)], fill=AMBER, width=5)
    d.text((142, 74), "파일다이어트", font=font(30), fill=INK)

    # 배지
    d.rounded_rectangle([72, 150, 392, 198], radius=24, fill=(192, 128, 31, 40))
    d.text((94, 160), "서버 전송 0 B · 회원가입 없음", font=font(21), fill=AMBER)

    # 제목
    t = font(58)
    d.text((72, 214), "사진·PDF 용량,", font=t, fill=INK, stroke_width=1, stroke_fill=INK)
    d.text((72, 288), "서버로 안 보내고", font=t, fill=INK, stroke_width=1, stroke_fill=INK)
    d.text((72, 362), "줄입니다", font=t, fill=INK, stroke_width=1, stroke_fill=INK)
    d.rounded_rectangle([76, 440, 258, 451], radius=6, fill=AMBER)

    d.text((72, 484), "사진 용량 줄이기 · 포맷 변환 · PDF 합치기", font=font(25), fill=MUTED)
    d.text((72, 524), "브라우저 안에서 1초, 업로드도 저장도 없습니다", font=font(25), fill=MUTED)

    # 파일 카드
    cx, cy = 772, 168
    d.rounded_rectangle([cx, cy, cx + 372, cy + 342], radius=24, fill=(255, 255, 255, 16),
                        outline=(255, 255, 255, 40), width=2)
    d.text((cx + 28, cy + 24), "전송 모니터", font=font(18), fill=MUTED)
    d.ellipse([cx + 300, cy + 30, cx + 310, cy + 40], fill=MINT)
    d.text((cx + 26, cy + 56), "0", font=font(84), fill=INK)
    d.text((cx + 84, cy + 108), "개", font=font(24), fill=MUTED)
    d.text((cx + 28, cy + 150), "서버로 올라간 파일", font=font(20), fill=MUTED)
    rows = [("JPG", "4.8MB", "182KB"), ("PNG", "2.1MB", "96KB")]
    y = cy + 190
    for fmt, before, after in rows:
        d.rounded_rectangle([cx + 28, y, cx + 88, y + 34], radius=8, fill=(255, 255, 255, 26))
        d.text((cx + 40, y + 7), fmt, font=font(17), fill=INK)
        d.text((cx + 104, y + 6), before, font=font(19), fill=MUTED)
        d.text((cx + 210, y + 6), "→", font=font(19), fill=(143, 180, 172))
        d.text((cx + 262, y + 6), after, font=font(19), fill=MINT)
        y += 50
    d.rounded_rectangle([cx + 28, y + 4, cx + 344, y + 14], radius=5, fill=(255, 255, 255, 30))
    d.rounded_rectangle([cx + 28, y + 4, cx + 262, y + 14], radius=5, fill=MINT)

    out = ROOT / "og-image.png"
    img.save(out, "PNG", optimize=True)
    print("saved", out, out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
