"""解析 PE 资源段，导出 exe 内嵌的 RT_ICON 图标，用于确认构建是否真的换了图标。"""
import struct
import sys
from PIL import Image

exe = sys.argv[1] if len(sys.argv) > 1 else 'src-tauri/target/release/zhixu.exe'
data = open(exe, 'rb').read()
e_lfanew = struct.unpack_from('<I', data, 0x3c)[0]
assert data[e_lfanew:e_lfanew + 4] == b'PE\0\0', 'not a PE file'
coff = e_lfanew + 4
num_sections = struct.unpack_from('<H', data, coff + 2)[0]
opt_size = struct.unpack_from('<H', data, coff + 16)[0]
opt = coff + 20
magic = struct.unpack_from('<H', data, opt)[0]
dd = opt + (112 if magic == 0x20b else 96)
res_rva, res_size = struct.unpack_from('<II', data, dd + 2 * 8)
sections = []
sec_off = opt + opt_size
for i in range(num_sections):
    s = sec_off + i * 40
    vsize, vaddr, rawsize, rawptr = struct.unpack_from('<IIII', data, s + 8)
    sections.append((vaddr, vsize, rawptr, rawsize))

def rva2off(rva):
    for vaddr, vsize, rawptr, rawsize in sections:
        if vaddr <= rva < vaddr + max(vsize, rawsize):
            return rawptr + (rva - vaddr)
    return None

def entries(off):
    named, ids = struct.unpack_from('<HH', data, off + 12)
    out = []
    for i in range(named + ids):
        e = off + 16 + i * 8
        name = struct.unpack_from('<I', data, e)[0]
        target = struct.unpack_from('<I', data, e + 4)[0]
        out.append((name, target))
    return out

base = rva2off(res_rva)
icons = []
for type_id, type_dir in entries(base):
    if type_id != 3:  # RT_ICON
        continue
    for name_id, name_dir in entries(base + (type_dir & 0x7fffffff)):
        for lang_id, lang_entry in entries(base + (name_dir & 0x7fffffff)):
            e = base + (lang_entry & 0x7fffffff)
            icon_rva, icon_size = struct.unpack_from('<II', data, e)
            off = rva2off(icon_rva)
            icons.append(data[off:off + icon_size])

print('embedded RT_ICON count:', len(icons))
for i, blob in enumerate(icons):
    if blob[:8] == b'\x89PNG\r\n\x1a\n':
        print(i, 'PNG', len(blob))
        open(f'tools/exe-icon-{i}.png', 'wb').write(blob)
    else:
        w, h, bpp = struct.unpack_from('<iiH', blob, 4)
        print(i, 'BMP', w, h // 2, 'bpp', bpp, len(blob))
