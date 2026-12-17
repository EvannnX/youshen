"""Give 赵世子's painted lips one clean, crisp edge in his chat model's texture.

lip_paint.py repainted the lips texel by texel inside Blender; what it left reads soft and broken
up close: the upper lip's edge is notched with skin and shed a few loose flecks, and a pale
fringe rings the lower lip. This works on the finished file (assets/deity-chat/zhao-shizi.glb),
in the texture itself, and needs no Blender:

  the lip paint is found by its redness, pieces broken off the upper lip are joined back, the notches are closed and
  the outline is smoothed into one curve, drawn with an edge about a texel and a half wide;
  the notches are filled with the lips' own reds from close by; the pale fringe outside goes
  back to the colour of the skin around it; the lips and their edge are sharpened a little. The red
  dot on the philtrum is left as it is.

It also writes the lips again at four times the texture's resolution (assets/deity-chat/
zhao-shizi-lips.webp), outline drawn at that size, which the page lays over the same patch of the
texture up close (src/chat/lip-decal.js): the face's patch of the atlas is too small for a crisp
edge at the near shot.

Run:  python3 blender/lip_crisp.py [in.glb] [out.glb] [--preview preview.png]
Rerun it after talking_head.py rebuilds the file.
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

SOURCE = 'assets/deity-chat/zhao-shizi.glb'
# The mouth on the face's island of the texture atlas (pixels of the 4096 texture), with margin.
REGION = (3430, 2560, 3630, 2780)
REDNESS = (0.27, 0.36)   # red minus green: skin sits below the first, lip paint above the second
LIP_AREA = 400           # the lips are the patches of red at least this large (texels)
BELONGS = 8              # a smaller patch this close to them is a broken-off piece of the upper lip;
                         # the philtrum dot lies further off and stays as painted
CLOSE_RADIUS = 6         # notches narrower than this many texels are closed
SMOOTH_SIGMA = 2.4       # the outline is smoothed over this many texels
EDGE = (0.38, 0.62)      # the smoothed outline is drawn across this band: about a texel and a half
FILL_SIGMA = 3.0         # notches take the lips' colour from this close by
FRINGE_REACH = 5         # texels outside the lips where a pale fringe can lie
FRINGE_BRIGHTER = 1.03   # brighter than the surrounding skin by this much is fringe
SKIN_SIGMA = 4.0
SHARPEN = (1.2, 0.7)     # within the lips and their edge, an unsharp mask: radius in texels, amount
WEBP_QUALITY = 92
DECAL_SCALE = 4          # the decal holds the region at this many times the texture's resolution
DECAL_EDGE = (0.46, 0.54)  # its outline is drawn across this band of the smoothed shape: a pixel or two
DECAL = 'assets/deity-chat/zhao-shizi-lips.webp'
TEXTURE_SIZE = 4096

GLB_MAGIC, JSON_CHUNK, BIN_CHUNK = 0x46546C67, 0x4E4F534A, 0x004E4942


def smoothstep(edge0, edge1, x):
    t = np.clip((x - edge0) / (edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def luminance(rgb):
    return rgb @ np.array([0.2126, 0.7152, 0.0722])


def disk(radius):
    y, x = np.ogrid[-radius:radius + 1, -radius:radius + 1]
    return x * x + y * y <= radius * radius


def weighted_blur(rgb, weight, sigma):
    """The colour of the weighted texels, spread to their neighbourhood."""
    w = ndimage.gaussian_filter(weight.astype(np.float64), sigma)
    out = np.stack([ndimage.gaussian_filter(rgb[..., c] * weight, sigma) for c in range(3)], axis=-1)
    return out / np.maximum(w, 1e-6)[..., None]


def lip_outline(rgb):
    """The lips as one smooth shape (0 to 1), and which texels were lip paint to begin with."""
    redness = rgb[..., 0] - rgb[..., 1]
    painted = smoothstep(*REDNESS, redness) > 0.5
    labels, count = ndimage.label(painted)
    areas = ndimage.sum(painted, labels, range(1, count + 1))
    lips = np.isin(labels, 1 + np.nonzero(areas >= LIP_AREA)[0])
    if not lips.any():
        raise SystemExit('no lip paint found in the region: has the texture layout changed?')
    reach = ndimage.binary_dilation(lips, structure=disk(BELONGS))
    pieces = np.unique(labels[reach & painted & ~lips])
    keep = lips | np.isin(labels, pieces[pieces > 0])
    closed = ndimage.binary_fill_holes(ndimage.binary_closing(keep, structure=disk(CLOSE_RADIUS)))
    soft = ndimage.gaussian_filter(closed.astype(np.float64), SMOOTH_SIGMA)
    return smoothstep(*EDGE, soft), soft, keep, painted


def crisp(rgb):
    """The region repainted: lips filled and edged, fringe returned to skin. Also returns the
    finer copy of the region for the decal (decal())."""
    shape, soft, lip, painted = lip_outline(rgb)
    # the outermost texel of the paint is a mix of lip and skin: take the lips' colour from inside it
    core = ndimage.binary_erosion(lip, structure=disk(1))
    lip_colour = np.where(core[..., None], rgb, weighted_blur(rgb, core, FILL_SIGMA))
    near = ndimage.binary_dilation(lip, structure=disk(FRINGE_REACH)) & ~lip
    skin = ~ndimage.binary_dilation(painted, structure=disk(2))
    skin_colour = weighted_blur(rgb, skin, SKIN_SIGMA)
    fringe = near & (luminance(rgb) > luminance(skin_colour) * FRINGE_BRIGHTER)
    # outside the new outline: the pale fringe, and any red left beyond the smoothed curve, are skin
    stray = near & (shape < 0.5) & (painted | lip)
    outside = np.where((fringe | stray)[..., None], skin_colour, rgb)
    touched = ndimage.binary_dilation(lip, structure=disk(FRINGE_REACH + 2))
    out = shape[..., None] * lip_colour + (1.0 - shape[..., None]) * outside
    out = sharpen(out, ndimage.binary_dilation(shape > 0.02, structure=disk(2)))
    region = np.where(touched[..., None], out, rgb)
    return region, decal(region, lip_colour, outside, soft, touched), int(fringe.sum())


def upscale(channel, order):
    return ndimage.zoom(channel, DECAL_SCALE, order=order, mode='nearest', grid_mode=True)


def decal(region, lip_colour, outside, soft, touched):
    """The region at DECAL_SCALE times the texture's resolution, the lips' outline drawn from the
    smoothed shape at that size: an edge a pixel or two wide instead of a stretched texel."""
    big = lambda rgb, order: np.stack([upscale(rgb[..., c], order) for c in range(3)], axis=-1)
    shape = smoothstep(*DECAL_EDGE, upscale(soft, 1))[..., None]
    drawn = shape * big(lip_colour, 1) + (1.0 - shape) * big(outside, 1)
    within = upscale(touched.astype(np.float64), 1)[..., None] > 0.5
    inner = shape[..., 0] > 0.97  # sharpen the brush grain inside, never across the outline
    return np.clip(np.where(within, sharpen(drawn, inner), big(region, 3)), 0.0, 1.0)


def sharpen(rgb, where):
    """An unsharp mask, only where given: the brush grain and the outline read clearer up close."""
    radius, amount = SHARPEN
    soft = np.stack([ndimage.gaussian_filter(rgb[..., c], radius) for c in range(3)], axis=-1)
    crisp = np.clip(rgb + amount * (rgb - soft), 0.0, 1.0)
    return np.where(where[..., None], crisp, rgb)


def read_glb(path):
    data = open(path, 'rb').read()
    magic, _, _ = struct.unpack_from('<III', data, 0)
    if magic != GLB_MAGIC:
        raise SystemExit(f'{path} is not a glb file')
    json_len, json_type = struct.unpack_from('<II', data, 12)
    gltf = json.loads(data[20:20 + json_len])
    bin_start = 20 + json_len
    bin_len, bin_type = struct.unpack_from('<II', data, bin_start)
    if json_type != JSON_CHUNK or bin_type != BIN_CHUNK:
        raise SystemExit(f'{path}: unexpected chunk layout')
    return gltf, data[bin_start + 8:bin_start + 8 + bin_len]


def write_glb(path, gltf, views):
    """Lay the buffer views out again in order, each on a four-byte boundary."""
    blob = bytearray()
    for view, payload in zip(gltf['bufferViews'], views):
        blob += b'\0' * (-len(blob) % 4)
        view['byteOffset'] = len(blob)
        view['byteLength'] = len(payload)
        blob += payload
    blob += b'\0' * (-len(blob) % 4)
    gltf['buffers'][0]['byteLength'] = len(blob)
    text = json.dumps(gltf, ensure_ascii=False, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    total = 12 + 8 + len(text) + 8 + len(blob)
    with open(path, 'wb') as out:
        out.write(struct.pack('<III', GLB_MAGIC, 2, total))
        out.write(struct.pack('<II', len(text), JSON_CHUNK) + text)
        out.write(struct.pack('<II', len(blob), BIN_CHUNK) + bytes(blob))


def main(argv):
    preview = argv[argv.index('--preview') + 1] if '--preview' in argv else None
    paths = [a for a in argv if not a.startswith('--') and a != preview]
    source = paths[0] if paths else SOURCE
    target = paths[1] if len(paths) > 1 else source
    gltf, binary = read_glb(source)
    views = [binary[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']] for v in gltf['bufferViews']]
    image_index = next(i for i, im in enumerate(gltf['images']) if 'basecolor' in im.get('name', ''))
    view = gltf['images'][image_index]['bufferView']
    texture = Image.open(io.BytesIO(views[view])).convert('RGB')
    pixels = np.asarray(texture, dtype=np.float64) / 255.0
    x0, y0, x1, y1 = REGION
    region, fine, fringe = crisp(pixels[y0:y1, x0:x1])
    pixels[y0:y1, x0:x1] = region
    Image.fromarray(np.clip(fine * 255.0 + 0.5, 0, 255).astype(np.uint8)).save(DECAL, 'WEBP', quality=WEBP_QUALITY, method=6)
    size = texture.width
    rect = [round(x0 / size, 6), round(y0 / size, 6), round((x1 - x0) / size, 6), round((y1 - y0) / size, 6)]
    print(f'{DECAL}: {fine.shape[1]}x{fine.shape[0]}, covering texture uv rect {rect}')
    result = Image.fromarray(np.clip(pixels * 255.0 + 0.5, 0, 255).astype(np.uint8))
    if preview:
        before = texture.crop(REGION).resize(((x1 - x0) * 3, (y1 - y0) * 3), Image.NEAREST)
        after = result.crop(REGION).resize(((x1 - x0) * 3, (y1 - y0) * 3), Image.NEAREST)
        sheet = Image.new('RGB', (before.width * 2, before.height))
        sheet.paste(before, (0, 0))
        sheet.paste(after, (before.width, 0))
        sheet.save(preview)
    encoded = io.BytesIO()
    result.save(encoded, 'WEBP', quality=WEBP_QUALITY, method=6)
    views[view] = encoded.getvalue()
    gltf['images'][image_index]['mimeType'] = 'image/webp'
    write_glb(target, gltf, views)
    print(f'{target}: lips redrawn, {fringe} fringe texels returned to skin')


if __name__ == '__main__':
    main(sys.argv[1:])
