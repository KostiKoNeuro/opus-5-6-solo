"""Packs art, scenes, player, pictures and sound into one self-contained index.html."""
import base64, json, pathlib
S = pathlib.Path(__file__).parent; A = S / "assets"
def uri(p, m): return f"data:{m};base64," + base64.b64encode(p.read_bytes()).decode()
data = {n: uri(A / f"{n}.webp", "image/webp") for n in ("night", "spring", "beach")}
snd = A / "soundtrack.mp3"
data["audio"] = uri(snd, "audio/mpeg") if snd.exists() else ""
plot = (S.parent / "PLOT.md").read_text("utf-8").strip()
h = (S / "template.html").read_text("utf-8")
for tag, val in (("/*__ART__*/", (S / "art.js").read_text("utf-8")), ("/*__SCENES__*/", (S / "scenes.js").read_text("utf-8")),
                 ("/*__PLAYER__*/", (S / "player.js").read_text("utf-8")), ("/*__DATA__*/{}", json.dumps(data)), ("__PLOT__", plot)):
    assert tag in h, tag
    h = h.replace(tag, val)
(S.parent / "index.html").write_text(h, "utf-8")
print("index.html", round(len(h) / 1e6, 2), "MB")
