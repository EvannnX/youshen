"""Draw a labelled grid over a survey render (run by chat_figure.py with the system Python, which has Pillow).

  python3 -I blender/survey_grid.py <raw.png> <out.png> <json spec>
spec: {"lines": n, "h": [values left to right], "y": [values top to bottom], "hname": "z"}
"""
import json
import sys

from PIL import Image, ImageDraw, ImageFont

FONT = '/System/Library/Fonts/Helvetica.ttc'


def main():
    raw, out, spec = sys.argv[1], sys.argv[2], json.loads(sys.argv[3])
    image = Image.open(raw).convert('RGB')
    draw = ImageDraw.Draw(image, 'RGBA')
    font = ImageFont.truetype(FONT, 15)
    width, height = image.size
    n = spec['lines']
    for i in range(n + 1):
        centre = i == n // 2
        colour = (255, 230, 0, 200) if centre else (0, 220, 255, 120)
        x = min(round(i * width / n), width - 1)
        y = min(round(i * height / n), height - 1)
        draw.line([(x, 0), (x, height)], fill=colour, width=1)
        draw.line([(0, y), (width, y)], fill=colour, width=1)
        label_h = f"{spec['hname']} {spec['h'][i]:.4f}"
        label_y = f"y {spec['y'][i]:.4f}"
        lx = min(x + 3, width - 95)
        ly = min(y + 3, height - 20)
        draw.rectangle([lx - 2, height - 22, lx + 88, height - 3], fill=(0, 0, 0, 160))
        draw.text((lx, height - 21), label_h, font=font, fill=(255, 255, 255))
        draw.rectangle([2, ly - 1, 84, ly + 17], fill=(0, 0, 0, 160))
        draw.text((4, ly), label_y, font=font, fill=(255, 255, 255))
    image.save(out)


main()
