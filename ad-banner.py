# 3.12.2026, Itzik: the lead's WhatsApp alert showed the ad picture huge and blurry. He wants a small picture with the lead under it.
# WhatsApp always stretches a picture to the bubble width, so the picture is a short wide strip: the ad, sharp, at the right
# (Hebrew starts there), on a calm background. The lead's text goes under it as the caption. Usage: python3 ad-banner.py in.jpg out.jpg
import sys
from PIL import Image
src = Image.open(sys.argv[1]).convert('RGB')
W, H, M = 1000, 300, 18
c = Image.new('RGB', (W, H), (236, 229, 221))
h = H - 2 * M
w = round(src.width * h / src.height)
if w > W // 2: w = W // 2; h = round(src.height * w / src.width)
a = src.resize((w, h), Image.LANCZOS)
c.paste(a, (W - M - w, (H - h) // 2))
c.save(sys.argv[2], 'JPEG', quality=88)
