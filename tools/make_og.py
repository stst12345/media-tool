#!/usr/bin/env python3
"""og:image (1200×630) 생성 — 파일다이어트 6종.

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

TOOLS = [
    ("사진 압축", "100KB · 200KB"),
    ("WebP 변환", "PNG ↔ JPG"),
    ("PDF 합치기", "병합 · 쪽 나누기"),
    ("글자수 세기", "NEIS · EUC-KR"),
    ("맞춤법 점검", "200가지 규칙"),
    ("QR 생성", "URL · Wi-Fi"),
]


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
    d.ellipse([820, -200, 1420, 400], fill=(244, 207, 138, 24))
    d.ellipse([-180, 400, 380, 940], fill=(143, 224, 184, 16))

    # 브랜드
    d.rounded_rectangle([72, 58, 126, 112], radius=14, fill=(18, 85, 77))
    d.line([(90, 74), (99, 98), (108, 74)], fill=AMBER, width=5, joint="curve")
    d.line([(86, 102), (112, 102)], fill=AMBER, width=5)
    d.text((140, 72), "파일다이어트", font=font(30), fill=INK)

    d.rounded_rectangle([72, 144, 470, 192], radius=24, fill=(192, 128, 31, 40))
    d.text((94, 154), "무료 6종 · 서버 전송 0 B · 회원가입 없음", font=font(20), fill=AMBER)

    t = font(62)
    d.text((72, 212), "사진·PDF·글자·QR,", font=t, fill=INK, stroke_width=1, stroke_fill=INK)
    d.text((72, 292), "서버로 안 보내고", font=t, fill=INK, stroke_width=1, stroke_fill=INK)
    d.text((72, 372), "한곳에서", font=t, fill=INK, stroke_width=1, stroke_fill=INK)
    d.rounded_rectangle([78, 452, 250, 463], radius=6, fill=AMBER)

    d.text((72, 494), "사진 압축 · WebP 변환 · PDF 합치기", font=font(24), fill=MUTED)
    d.text((72, 532), "글자수 세기 · 맞춤법 점검 · QR 생성", font=font(24), fill=MUTED)

    # 오른쪽: 6종 카드
    cx, cy, cw = 764, 118, 372
    ch = 62
    d.rounded_rectangle([cx, cy, cx + cw, cy + 3 * 76 + 18], radius=26, fill=(255, 255, 255, 14),
                        outline=(255, 255, 255, 38), width=2)
    for i, (name, sub) in enumerate(TOOLS):
        col = i % 2
        row = i // 2
        bx = cx + 18 + col * 178
        by = cy + 18 + row * 76
        d.rounded_rectangle([bx, by, bx + 168, by + 62], radius=14, fill=(255, 255, 255, 20))
        d.text((bx + 14, by + 10), name, font=font(21), fill=INK)
        d.text((bx + 14, by + 36), sub, font=font(15), fill=MINT)

    out = ROOT / "og-image.png"
    img.save(out, "PNG", optimize=True)
    print("saved", out, out.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
