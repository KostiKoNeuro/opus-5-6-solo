"""Draws res/snow.ico: a little window with a drift on its top edge and a flake inside."""
import math, sys
from PIL import Image, ImageDraw, ImageFilter

def flake(d, cx, cy, r, w, col):
    for k in range(6):
        a = math.radians(60 * k + 30)
        ux, uy = math.cos(a), math.sin(a)
        d.line([(cx, cy), (cx + ux * r, cy + uy * r)], fill=col, width=round(w))
        d.ellipse([cx + ux * r - w / 2, cy + uy * r - w / 2, cx + ux * r + w / 2, cy + uy * r + w / 2], fill=col)
        for s in (-1, 1):
            b = a + s * math.radians(55)
            px, py = cx + ux * r * .52, cy + uy * r * .52
            qx, qy = px + math.cos(b) * r * .40, py + math.sin(b) * r * .40
            d.line([(px, py), (qx, qy)], fill=col, width=round(w * .85))
            d.ellipse([qx - w * .42, qy - w * .42, qx + w * .42, qy + w * .42], fill=col)

def icon(n):
    S = 8 if n < 64 else 4
    N = n * S
    im = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    grad = Image.new('RGBA', (N, N))
    gd = ImageDraw.Draw(grad)
    for y in range(N):
        t = y / N
        gd.line([(0, y), (N, y)], fill=(round(44 - 22 * t), round(120 - 62 * t), round(214 - 84 * t), 255))
    m = Image.new('L', (N, N), 0)
    top = .20
    ImageDraw.Draw(m).rounded_rectangle([N * .055, N * top, N * .945, N * .955], radius=N * .17, fill=255)
    im.paste(grad, (0, 0), m)
    d = ImageDraw.Draw(im)
    flake(d, N * .5, N * .635, N * .235, max(N * .052, S * 1.25), (255, 255, 255, 255))
    # the drift
    pts_top, pts_bot = [], []
    for i in range(N + 1):
        x = i / N
        if x < .03 or x > .97: continue
        e = min(x - .03, .97 - x)
        end = math.sqrt(max(0, 1 - (1 - min(1, e / .15)) ** 2))
        h = (.115 + .055 * math.sin(x * 6.2 + .5) + .02 * math.sin(x * 15)) * end
        lip = (.045 + .03 * math.sin(x * 13 + 1.2)) * end
        pts_top.append((i, N * (top + .015 - h)))
        pts_bot.append((i, N * (top + .035 + lip)))
    sh = Image.new('RGBA', (N, N), (0, 0, 0, 0))
    ImageDraw.Draw(sh).polygon([(x, y + N * .022) for x, y in pts_top + pts_bot[::-1]], fill=(8, 28, 70, 120))
    sh = sh.filter(ImageFilter.GaussianBlur(N * .012))
    im = Image.alpha_composite(im, Image.composite(sh, Image.new('RGBA', (N, N), (0, 0, 0, 0)), m))
    d = ImageDraw.Draw(im)
    d.polygon(pts_top + pts_bot[::-1], fill=(205, 222, 246, 255))
    d.polygon(pts_top + [(x, y - N * .038) for x, y in pts_bot[::-1]], fill=(255, 255, 255, 255))
    return im.resize((n, n), Image.LANCZOS)

sizes = [256, 128, 64, 48, 40, 32, 24, 20, 16]
ims = [icon(s) for s in sizes]
ims[0].save(sys.argv[1], format='ICO', sizes=[(s, s) for s in sizes], append_images=ims[1:])
if len(sys.argv) > 2:
    W = sum(sizes) + 10 * len(sizes)
    sheet = Image.new('RGB', (W, 270), (40, 40, 46)); x = 5
    for i in ims: sheet.paste(i, (x, 5), i); x += i.width + 10
    sheet.save(sys.argv[2])
