# Writes the install QR code (version 3, level Q: a quarter may be hidden, so the Skilido mark can sit in the middle).
#   python3 hosting/qr.py          web/public/install-qr.svg and data/install-qr.png
import struct, zlib, pathlib
URL = b"https://hq.skilido.com/install"; N = 29
def mul(a, b):
    r = 0
    while b:
        if b & 1: r ^= a
        a = (a << 1) ^ (0x11D if a & 0x80 else 0); b >>= 1
    return r
def ecc(data, n):
    gen, root = [1], 1
    for _ in range(n):
        gen = [a ^ mul(b, root) for a, b in zip(gen + [0], [0] + gen)]; root = mul(root, 2)
    rem = [0] * n
    for d in data:
        f = d ^ rem[0]; rem = [r ^ mul(g, f) for r, g in zip(rem[1:] + [0], gen[1:])]
    return rem
bits = "0100" + f"{len(URL):08b}" + "".join(f"{c:08b}" for c in URL) + "0000"
data = [int(bits[i:i + 8], 2) for i in range(0, len(bits), 8)]
data += [236 if i % 2 == 0 else 17 for i in range(34 - len(data))]; assert len(data) == 34
blocks = [data[:17], data[17:]]; checks = [ecc(b, 18) for b in blocks]
words = [b[i] for i in range(17) for b in blocks] + [c[i] for i in range(18) for c in checks]
stream = "".join(f"{w:08b}" for w in words) + "0" * 7
grid = [[0] * N for _ in range(N)]; fixed = [[False] * N for _ in range(N)]
def put(x, y, v): grid[y][x] = int(v); fixed[y][x] = True
for i in range(N): put(6, i, i % 2 == 0); put(i, 6, i % 2 == 0)
for cx, cy in ((3, 3), (N - 4, 3), (3, N - 4)):
    for dy in range(-4, 5):
        for dx in range(-4, 5):
            if 0 <= cx + dx < N and 0 <= cy + dy < N: put(cx + dx, cy + dy, max(abs(dx), abs(dy)) not in (2, 4))
for dy in range(-2, 3):
    for dx in range(-2, 3): put(22 + dx, 22 + dy, max(abs(dx), abs(dy)) != 1)
MASK = 0; v = (0b11 << 3) | MASK; rem = v
for _ in range(10): rem = (rem << 1) ^ ((rem >> 9) * 0x537)
fmt = ((v << 10) | rem) ^ 0x5412; bit = lambda i: (fmt >> i) & 1
for i in range(6): put(8, i, bit(i))
put(8, 7, bit(6)); put(8, 8, bit(7)); put(7, 8, bit(8))
for i in range(9, 15): put(14 - i, 8, bit(i))
for i in range(8): put(N - 1 - i, 8, bit(i))
for i in range(8, 15): put(8, N - 15 + i, bit(i))
put(8, N - 8, 1)
k, right = 0, N - 1
while right >= 1:
    if right == 6: right = 5
    for vert in range(N):
        for j in range(2):
            x = right - j; y = N - 1 - vert if ((right + 1) & 2) == 0 else vert
            if not fixed[y][x]:
                grid[y][x] = (int(stream[k]) if k < len(stream) else 0) ^ int((x + y) % 2 == 0); k += 1
    right -= 2
root = pathlib.Path(__file__).resolve().parent.parent
cells = "".join(f"M{x + 4} {y + 4}h1v1h-1z" for y in range(N) for x in range(N) if grid[y][x])
(root / "web/public/install-qr.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {N + 8} {N + 8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#14215c" d="{cells}"/></svg>\n')
S = 32; W = (N + 8) * S
def px(x, y):
    mx, my = x // S - 4, y // S - 4
    return (20, 33, 92) if 0 <= mx < N and 0 <= my < N and grid[my][mx] else (255, 255, 255)
raw = b"".join(b"\0" + bytes(c for x in range(W) for c in px(x, y)) for y in range(W))
chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
(root / "data/install-qr.png").write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", W, W, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
