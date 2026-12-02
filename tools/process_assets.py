"""VARCO 원본 PNG(마젠타 배경) → 게임용 투명 PNG 변환 (순수 파이썬, 외부 라이브러리 없음)

사용법: python tools/process_assets.py assets_raw assets
 - assets_raw/<key>.png 를 읽어 assets/<key>.png 로 저장
 - bg* 로 시작하는 파일은 배경 타일: 배경 제거 없이 512px 로 축소
 - 그 외: 마젠타 배경 제거 → 여백 잘라내기 → 최대 256px 로 축소
"""
import os
import struct
import sys
import zlib


def read_png(path):
    with open(path, 'rb') as f:
        data = f.read()
    assert data[:8] == b'\x89PNG\r\n\x1a\n', 'not png'
    pos, idat, w = 8, [], None
    while pos < len(data):
        ln, typ = struct.unpack('>I4s', data[pos:pos + 8])
        body = data[pos + 8:pos + 8 + ln]
        pos += 12 + ln
        if typ == b'IHDR':
            w, h, bd, ct, _, _, il = struct.unpack('>IIBBBBB', body)
            assert bd == 8 and ct in (2, 6) and il == 0, (bd, ct, il)
        elif typ == b'IDAT':
            idat.append(body)
        elif typ == b'IEND':
            break
    raw = zlib.decompress(b''.join(idat))
    bpp = 3 if ct == 2 else 4
    stride = w * bpp
    out = bytearray(h * w * 4)
    prev = bytearray(stride)
    i = 0
    for y in range(h):
        ft = raw[i]; i += 1
        line = bytearray(raw[i:i + stride]); i += stride
        if ft == 1:
            for x in range(bpp, stride):
                line[x] = (line[x] + line[x - bpp]) & 255
        elif ft == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif ft == 3:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif ft == 4:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                b = prev[x]
                c = prev[x - bpp] if x >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        prev = line
        o = y * w * 4
        if bpp == 4:
            out[o:o + w * 4] = line
        else:
            out[o + 0:o + w * 4:4] = line[0::3]
            out[o + 1:o + w * 4:4] = line[1::3]
            out[o + 2:o + w * 4:4] = line[2::3]
            out[o + 3:o + w * 4:4] = b'\xff' * w
    return w, h, out


def write_png(path, w, h, px):
    raw = bytearray()
    for y in range(h):
        raw.append(0)
        raw += px[y * w * 4:(y + 1) * w * 4]

    def chunk(t, b):
        return struct.pack('>I', len(b)) + t + b + struct.pack('>I', zlib.crc32(t + b) & 0xffffffff)
    with open(path, 'wb') as f:
        f.write(b'\x89PNG\r\n\x1a\n')
        f.write(chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)))
        f.write(chunk(b'IDAT', zlib.compress(bytes(raw), 9)))
        f.write(chunk(b'IEND', b''))


def magentaness(r, g, b):
    return min(r, b) - g


def remove_magenta(w, h, px):
    n = w * h
    # 1) 배경 후보: 마젠타에 가까운 픽셀
    cand = bytearray(n)
    for i in range(n):
        r, g, b = px[i * 4], px[i * 4 + 1], px[i * 4 + 2]
        if r > 140 and b > 140 and g < 120 and abs(r - b) < 100 and magentaness(r, g, b) > 60:
            cand[i] = 1
    # 2) 가장자리에서 flood fill + 매우 강한 마젠타는 내부도 제거
    bg = bytearray(n)
    stack = [i for i in range(w)] + [(h - 1) * w + i for i in range(w)] + \
        [y * w for y in range(h)] + [y * w + w - 1 for y in range(h)]
    while stack:
        i = stack.pop()
        if bg[i] or not cand[i]:
            continue
        bg[i] = 1
        x, y = i % w, i // w
        if x > 0: stack.append(i - 1)
        if x < w - 1: stack.append(i + 1)
        if y > 0: stack.append(i - w)
        if y < h - 1: stack.append(i + w)
    for i in range(n):
        if cand[i] and not bg[i]:
            r, g, b = px[i * 4], px[i * 4 + 1], px[i * 4 + 2]
            if r > 210 and b > 210 and g < 70:
                bg[i] = 1
    # 3) 적용 + 경계 디스필
    for i in range(n):
        if bg[i]:
            px[i * 4:i * 4 + 4] = b'\x00\x00\x00\x00'
    for i in range(n):
        if bg[i]:
            continue
        x, y = i % w, i // w
        edge = (x > 0 and bg[i - 1]) or (x < w - 1 and bg[i + 1]) or (y > 0 and bg[i - w]) or (y < h - 1 and bg[i + w])
        if not edge:
            continue
        r, g, b = px[i * 4], px[i * 4 + 1], px[i * 4 + 2]
        k = magentaness(r, g, b)
        if k > 25:
            px[i * 4 + 3] = max(0, min(255, int(255 - (k - 25) * 1.6)))
            px[i * 4] = min(r, g + 30)
            px[i * 4 + 2] = min(b, g + 30)
    return px


def crop(w, h, px, pad=4):
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(h):
        row = px[y * w * 4 + 3:(y + 1) * w * 4:4]
        if any(a > 20 for a in row):
            xs = [x for x, a in enumerate(row) if a > 20]
            minx, maxx = min(minx, xs[0]), max(maxx, xs[-1])
            miny, maxy = min(miny, y), max(maxy, y)
    if maxx < 0:
        return w, h, px
    minx, miny = max(0, minx - pad), max(0, miny - pad)
    maxx, maxy = min(w - 1, maxx + pad), min(h - 1, maxy + pad)
    nw, nh = maxx - minx + 1, maxy - miny + 1
    out = bytearray(nw * nh * 4)
    for y in range(nh):
        s = ((miny + y) * w + minx) * 4
        out[y * nw * 4:(y + 1) * nw * 4] = px[s:s + nw * 4]
    return nw, nh, out


def downscale(w, h, px, maxdim):
    f = max(1, -(-max(w, h) // maxdim))  # 정수 박스 필터 배율
    if f == 1:
        return w, h, px
    nw, nh = w // f, h // f
    out = bytearray(nw * nh * 4)
    ff = f * f
    for y in range(nh):
        for x in range(nw):
            sr = sg = sb = sa = 0
            for yy in range(y * f, y * f + f):
                base = (yy * w + x * f) * 4
                for xx in range(f):
                    j = base + xx * 4
                    a = px[j + 3]
                    sr += px[j] * a; sg += px[j + 1] * a; sb += px[j + 2] * a; sa += a
            o = (y * nw + x) * 4
            if sa:
                out[o] = sr // sa; out[o + 1] = sg // sa; out[o + 2] = sb // sa
            out[o + 3] = sa // ff
    return nw, nh, out


def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    for fn in sorted(os.listdir(src)):
        if not fn.endswith('.png') or fn.startswith('test'):
            continue
        key = fn[:-4]
        w, h, px = read_png(os.path.join(src, fn))
        if key.startswith('bg'):
            w, h, px = downscale(w, h, px, 512)
        else:
            px = remove_magenta(w, h, px)
            w, h, px = crop(w, h, px)
            w, h, px = downscale(w, h, px, 256)
        write_png(os.path.join(dst, fn), w, h, px)
        print(f'{key}: {w}x{h}')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
