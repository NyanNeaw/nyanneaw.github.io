"""How far does "down" (gravity) differ from the ellipsoid normal on land?

The app measures ASTRONOMICAL latitude and longitude: the direction of
gravity. Maps and GPS use GEODETIC coordinates: the normal to the WGS84
ellipsoid. The angle between the two is the deflection of the vertical (DOV).
No star method that takes "up" from gravity can see it, so it is an error
floor for every such method unless a gravity model is applied.

This script samples the GGMplus model (Hirt et al. 2013, GRL 40, 4279,
doi:10.1002/grl.50838; 7.2" grid, all land within +-60 deg) straight from
its public binary tiles with HTTP range requests: 6 random meridians per
5x5 deg tile, both components, weighted by cos(latitude) so every square
kilometre counts the same. It also reads the value at Loei.

    python3 dov_sample.py   ->  ../results/dov_stats.json
"""
import json, os, random, struct, math, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np

BASE = 'https://ddfe.curtin.edu.au/gravitymodels/GGMplus/data'
HERE = os.path.dirname(os.path.abspath(__file__))
TE = 2500
random.seed(20250916)


def fetch(func, tile, lon_idx):
    url = f'{BASE}/{func}/{tile}.{func}'
    start = lon_idx * TE * 2
    req = urllib.request.Request(url, headers={'Range': f'bytes={start}-{start + TE * 2 - 1}', 'User-Agent': 'star-nav-lab'})
    for attempt in range(4):
        try:
            data = urllib.request.urlopen(req, timeout=60).read()
            if len(data) == TE * 2:
                return np.frombuffer(data, dtype='>i2').astype(np.float64)
        except Exception:
            pass
    return None


def tiles():
    out = []
    for line in open(os.path.join(HERE, 'GGMplus_tilelist_public.dat')):
        p = line.split()
        if len(p) >= 8 and p[0].isdigit():
            out.append((p[1], float(p[2]), float(p[4]), int(p[6])))
    return out


def sample_tile(t):
    name, minlat, minlon, ndata = t
    if ndata == 0:
        return []
    res = []
    for lon_idx in random.Random(name).sample(range(TE), 6):
        xi = fetch('xi', name, lon_idx); eta = fetch('eta', name, lon_idx)
        if xi is None or eta is None:
            continue
        lat = minlat + 0.002 * np.arange(TE) + 0.000  # minlat already = x.001
        ok = (xi > -32768) & (eta > -32768)
        for a, b, la in zip(xi[ok] / 10, eta[ok] / 10, lat[ok]):
            res.append((a, b, la))
    return res


def main():
    ts = tiles()
    with ThreadPoolExecutor(24) as ex:
        parts = list(ex.map(sample_tile, ts))
    pts = np.array([p for part in parts for p in part])
    xi, eta, lat = pts[:, 0], pts[:, 1], pts[:, 2]
    mag = np.hypot(xi, eta)
    w = np.cos(np.radians(lat)); w /= w.sum()
    order = np.argsort(mag); cw = np.cumsum(w[order])
    q = lambda f: float(mag[order][np.searchsorted(cw, f)])
    m_per_as = 30.87
    # Loei: tile N15E100, lat 17.49, lon 101.72 (bilinear in the 7.2" grid)
    li = (101.72 - 100.001) / 0.002; ai = (17.49 - 15.001) / 0.002
    l0, a0 = int(li), int(ai); fl, fa = li - l0, ai - a0
    vals = {}
    for func in ('xi', 'eta'):
        c0 = fetch(func, 'N15E100', l0) / 10; c1 = fetch(func, 'N15E100', l0 + 1) / 10
        v0 = c0[a0] * (1 - fa) + c0[a0 + 1] * fa; v1 = c1[a0] * (1 - fa) + c1[a0 + 1] * fa
        vals[func] = float(v0 * (1 - fl) + v1 * fl)
    out = {
        'source': 'GGMplus (Hirt et al. 2013), sampled from the public tiles',
        'points': int(len(mag)), 'tiles_sampled': int(sum(1 for p in parts if p)),
        'weighted_by': 'cos(latitude)',
        'dov_magnitude_arcsec': {'median': q(0.5), 'p25': q(0.25), 'p75': q(0.75), 'p90': q(0.9), 'p99': q(0.99),
                                 'rms': float(np.sqrt(np.sum(w * mag ** 2)))},
        'component_rms_arcsec': {'xi': float(np.sqrt(np.sum(w * xi ** 2))), 'eta': float(np.sqrt(np.sum(w * eta ** 2)))},
        'fraction_of_land_under_3.24_arcsec_(100_m)': float(np.sum(w[mag < 3.24])),
        'median_position_offset_m': q(0.5) * m_per_as,
        'loei_17.49N_101.72E': {'xi_arcsec': vals['xi'], 'eta_arcsec': vals['eta'],
                                'north_offset_m': vals['xi'] * m_per_as, 'east_offset_m': vals['eta'] * m_per_as,
                                'total_m': math.hypot(vals['xi'], vals['eta']) * m_per_as},
    }
    json.dump(out, open(os.path.join(HERE, '..', 'results', 'dov_stats.json'), 'w'), indent=1)
    print(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
