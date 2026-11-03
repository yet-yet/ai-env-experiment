import sys
from PIL import Image, ImageChops

def check(path, margin=2):
    im = Image.open(path).convert("RGB")
    w, h = im.size
    bg = Image.new("RGB", im.size, (255, 255, 255))
    diff = ImageChops.difference(im, bg)
    bbox = diff.getbbox()
    if bbox is None:
        return f"{path.split('/')[-1]:42s} BLANK"
    left, top, right, bottom = bbox
    flags = []
    if left <= margin: flags.append("left")
    if top <= margin: flags.append("top")
    if right >= w - margin: flags.append("right")
    if bottom >= h - margin: flags.append("bottom")
    status = ("TOUCH:" + ",".join(flags)) if flags else "ok"
    return f"{path.split('/')[-1]:42s} {w}x{h} bbox=({left},{top},{right},{bottom}) {status}"

for p in sys.argv[1:]:
    print(check(p))