import sys, numpy as np
np.seterr(all="ignore")
from PIL import Image
src, out, hue = sys.argv[1], sys.argv[2], float(sys.argv[3])
nolift = '--nolift' in sys.argv  # pictures and icons: change the hue only
im = Image.open(src).convert('RGBA'); a = np.asarray(im).astype(np.float32) / 255
rgb, al = a[..., :3], a[..., 3:]
mx, mn = rgb.max(-1), rgb.min(-1); l = (mx + mn) / 2; d = mx - mn
s = np.where(d == 0, 0, d / np.where(l > .5, 2 - mx - mn, mx + mn + 1e-9))
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
h = np.where(mx == r, ((g - b) / (d + 1e-9)) % 6, np.where(mx == g, (b - r) / (d + 1e-9) + 2, (r - g) / (d + 1e-9) + 4)) * 60
fam = (s >= .05) & (((h >= 85) & (h <= 192)) | ((h > 192) & (h <= 226) & (l <= .26)))
nh = np.where(fam, hue + np.clip(h - 150, -60, 60) * .3, h) % 360 / 360
lift = fam & (l < .5) & (not nolift)
s = np.where(lift, np.maximum(s, .62), s)
l = np.where(lift, .36 + (l / .5) * .19, l)
q = np.where(l < .5, l * (1 + s), l + s - l * s); p = 2 * l - q
def t(x):
    x = x % 1
    return np.where(x < 1/6, p + (q - p) * 6 * x, np.where(x < .5, q, np.where(x < 2/3, p + (q - p) * (2/3 - x) * 6, p)))
new = np.stack([t(nh + 1/3), t(nh), t(nh - 1/3)], -1)
new = np.where(s[..., None] == 0, l[..., None], new)
res = np.concatenate([np.where(fam[..., None], new, rgb), al], -1)
Image.fromarray((res * 255 + .5).clip(0, 255).astype(np.uint8)).save(out, quality=82)
