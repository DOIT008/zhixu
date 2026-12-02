"""把用户提供的白底 JPG logo 转为透明背景方形图标，并生成 Tauri/前端所需全部尺寸。

用法：python tools/make-logo.py <source.jpg>
"""
import os
import sys
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = sys.argv[1] if len(sys.argv) > 1 else None
if not SRC or not os.path.exists(SRC):
    raise SystemExit('usage: python tools/make-logo.py <source.jpg>')

WHITE_MIN = 245          # 三通道均 >=245 视为白底
EDGE_SOFT = 250          # 抗锯齿边缘纳入前景的阈值
img = Image.open(SRC).convert('RGB')
w, h = img.size
px = img.load()

# 1) 动态检测图标主体边界（排除白底）
xs, ys = [], []
for y in range(h):
    row = y * w
    for x in range(w):
        r, g, b = px[x, y]
        if min(r, g, b) < WHITE_MIN:
            xs.append(x)
            ys.append(y)
if not xs:
    raise SystemExit('source image has no non-white content')
minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
side = int(max(maxx - minx + 1, maxy - miny + 1) * 1.06)
left, top = int(cx - side / 2), int(cy - side / 2)
left = max(0, left)
top = max(0, top)
side = min(side, w - left, h - top)
print(f'source {w}x{h}, subject bbox {(minx, miny, maxx, maxy)}, crop {(left, top, side)}')

# 2) 逐行扫描白底并生成透明背景（圆角四角自然透明）
out = Image.new('RGBA', (side, side), (0, 0, 0, 0))
op = out.load()
for y in range(side):
    sy = top + y
    lx = None
    rx = None
    for x in range(side):
        r, g, b = px[left + x, sy]
        if min(r, g, b) < EDGE_SOFT:
            lx = x
            break
    if lx is None:
        continue
    for x in range(side - 1, lx - 1, -1):
        r, g, b = px[left + x, sy]
        if min(r, g, b) < EDGE_SOFT:
            rx = x
            break
    for x in range(lx, rx + 1):
        r, g, b = px[left + x, sy]
        m = min(r, g, b)
        edge_dist = min(x - lx, rx - x)
        # 只有外轮廓附近的白底抗锯齿像素做半透明；内部的白色 M 必须保持不透明
        if m < 245 or edge_dist >= 3:
            a = 255
        else:
            a = max(0, int((255 - m) * 255 / 10 * (edge_dist + 1) / 3))
        op[x, y] = (r, g, b, a)

# 3) 向内收 2px 切掉 JPG 白底抗锯齿残留，再轻微羽化
alpha = out.getchannel('A')
alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MinFilter(3))
alpha = alpha.filter(ImageFilter.GaussianBlur(0.5))
out.putalpha(alpha)

# 4) 统一主图为 512，再派生各尺寸
master = out.resize((512, 512), Image.LANCZOS)
master.save(os.path.join(ROOT, 'src/renderer/icon.png'))
master.save(os.path.join(ROOT, 'src-tauri/icons/icon.png'))
master.save(os.path.join(ROOT, 'build/icon.png'))

png_sizes = {
    '32x32.png': 32,
    '64x64.png': 64,
    '128x128.png': 128,
    '128x128@2x.png': 256,
    'Square30x30Logo.png': 30,
    'Square44x44Logo.png': 44,
    'Square71x71Logo.png': 71,
    'Square89x89Logo.png': 89,
    'Square107x107Logo.png': 107,
    'Square142x142Logo.png': 142,
    'Square150x150Logo.png': 150,
    'Square284x284Logo.png': 284,
    'Square310x310Logo.png': 310,
    'StoreLogo.png': 50,
}
for name, size in png_sizes.items():
    master.resize((size, size), Image.LANCZOS).save(os.path.join(ROOT, 'src-tauri/icons', name))

# ICO 多尺寸（Windows 任务栏 / 安装包）
ico_sizes = [(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
ico = master.resize((256, 256), Image.LANCZOS)
ico.save(os.path.join(ROOT, 'src-tauri/icons/icon.ico'), sizes=ico_sizes)
ico.save(os.path.join(ROOT, 'build/icon.ico'), sizes=ico_sizes)

print('generated:', len(png_sizes) + 4, 'files')
