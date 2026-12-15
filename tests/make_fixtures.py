#!/usr/bin/env python3
"""테스트용 원본 파일 생성 (사진 3종 + PDF 2종).

실행: python3 tests/make_fixtures.py
"""
import os
import pathlib
import random

from PIL import Image, ImageDraw
from reportlab.pdfgen import canvas as pdfcanvas

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE / "fixtures"


def photo_jpg():
    """휴대폰 사진 느낌의 큰 JPG (노이즈가 많아 압축이 잘 안 되는 파일)."""
    w, h = 3000, 2000
    random.seed(20261215)
    raw = bytes(random.getrandbits(8) for _ in range(w * h * 3 // 8)) * 8
    img = Image.frombytes("RGB", (w, h), raw[: w * h * 3].ljust(w * h * 3, b"\x00"))
    d = ImageDraw.Draw(img)
    d.rectangle([120, 120, 1100, 700], fill=(240, 214, 170))
    d.ellipse([1600, 800, 2600, 1700], fill=(40, 90, 120))
    for i in range(0, h, 40):
        d.line([(0, i), (w, i)], fill=(i % 255, 120, 200 - i % 200))
    p = OUT / "photo_big.jpg"
    img.save(p, "JPEG", quality=95)
    return p


def shot_png():
    """화면 캡처 느낌의 PNG (투명 배경 + 사진 영역 노이즈)."""
    w, h = 1600, 1200
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, w, 90], fill=(14, 74, 67, 255))
    d.rectangle([60, 140, w - 60, h - 60], fill=(255, 255, 255, 235))
    for i in range(14):
        y = 200 + i * 60
        d.rectangle([100, y, 100 + (i * 97) % 900, y + 22], fill=(120, 130, 140, 255))
    # 사진이 붙어 있는 영역: 압축이 어려운 노이즈 (PNG 용량을 실제처럼 키운다)
    random.seed(7)
    pw, ph = 560, 380
    noise = bytes(random.getrandbits(8) for _ in range(pw * ph * 3))
    patch = Image.frombytes("RGB", (pw, ph), noise).convert("RGBA")
    img.paste(patch, (w - pw - 130, h - ph - 130))
    d.ellipse([w - 240, h - 240, w - 140, h - 140], fill=(192, 128, 31, 220))
    p = OUT / "shot.png"
    img.save(p, "PNG")
    return p


def small_png():
    w, h = 400, 300
    img = Image.new("RGB", (w, h), (245, 247, 244))
    d = ImageDraw.Draw(img)
    d.ellipse([40, 40, 360, 260], fill=(14, 74, 67))
    p = OUT / "small.png"
    img.save(p, "PNG")
    return p


def make_pdf(name, pages, prefix):
    p = OUT / name
    c = pdfcanvas.Canvas(str(p), pagesize=(595, 842))
    for i in range(1, pages + 1):
        c.setFont("Helvetica-Bold", 36)
        c.drawString(80, 720, f"{prefix}-{i}")
        c.setFont("Helvetica", 14)
        c.drawString(80, 660, f"test page {i} of {pages}")
        c.rect(80, 80, 435, 500, stroke=1, fill=0)
        c.showPage()
    c.save()
    return p


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    made = [photo_jpg(), shot_png(), small_png(),
            make_pdf("scan_a.pdf", 2, "A"), make_pdf("scan_b.pdf", 3, "B")]
    for p in made:
        print(f"{p.name:14s} {p.stat().st_size / 1048576:6.2f} MB  ({p.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
