"""If the app carried a deflection-of-the-vertical grid, how much would be left?

Smooth each sampled GGMplus meridian with a running mean of the grid's
width (along the meridian only, so this slightly understates a 2-D
smoothing residual) and measure what is left. Also reports the size such a
grid would have for Thailand and for all land.

    python3 dov_residual.py  ->  ../results/dov_residual.json
"""
import json, os, random
import numpy as np
from concurrent.futures import ThreadPoolExecutor
from dov_sample import fetch, tiles, TE

HERE = os.path.dirname(os.path.abspath(__file__))
WINDOWS = {'30 arcsec': 4, '1 arcmin': 8, '2.5 arcmin': 21, '5 arcmin': 42}


def tile_resid(t):
    name, minlat, minlon, ndata = t
    if ndata < 1000000:
        return None
    out = {k: [] for k in WINDOWS}; raw = []; lats = []
    for lon_idx in random.Random(name + 'r').sample(range(TE), 2):
        xi = fetch('xi', name, lon_idx); eta = fetch('eta', name, lon_idx)
        if xi is None or eta is None:
            continue
        ok = (xi > -32768) & (eta > -32768)
        if ok.mean() < 0.99:
            continue
        xi, eta = xi / 10, eta / 10
        raw.append(np.hypot(xi, eta)); lats.append(np.full(TE, minlat))
        for k, wdt in WINDOWS.items():
            ker = np.ones(wdt) / wdt
            # block means (what a grid of that spacing would store), then the residual
            n = TE // wdt * wdt
            bx = xi[:n].reshape(-1, wdt).mean(1).repeat(wdt); be = eta[:n].reshape(-1, wdt).mean(1).repeat(wdt)
            out[k].append(np.hypot(xi[:n] - bx, eta[:n] - be))
    if not raw:
        return None
    return {k: np.concatenate(v) for k, v in out.items()}, np.concatenate(raw), np.concatenate(lats)


def main():
    ts = [t for t in tiles() if t[3] > 1000000]
    with ThreadPoolExecutor(24) as ex:
        res = [r for r in ex.map(tile_resid, ts) if r]
    raw = np.concatenate([r[1] for r in res]); lat = np.concatenate([r[2] for r in res])
    w = np.cos(np.radians(lat))
    def wq(a, wt, f):
        o = np.argsort(a); c = np.cumsum(wt[o]) / wt.sum(); return float(a[o][np.searchsorted(c, f)])
    out = {'note': 'block-mean residual along meridians; fully-land tiles only', 'tiles': len(res),
           'no_model': {'median_arcsec': wq(raw, w, .5), 'p90_arcsec': wq(raw, w, .9)}}
    for k in WINDOWS:
        a = np.concatenate([r[0][k] for r in res]); ww = np.concatenate([np.full(len(r[0][k]), np.cos(np.radians(r[2][0]))) for r in res])
        out['grid_' + k] = {'median_arcsec': wq(a, ww, .5), 'p90_arcsec': wq(a, ww, .9), 'median_m': wq(a, ww, .5) * 30.87,
                            'share_under_100m': float(ww[a < 3.24].sum() / ww.sum())}
    # sizes: two int16 components
    for k, wdt in WINDOWS.items():
        step = wdt * 7.2 / 3600
        out['grid_' + k]['MB_thailand_5.5-20.5N_97-106E'] = round(2 * 2 * (15 / step) * (9 / step) / 1e6, 1)
        out['grid_' + k]['MB_all_land_60S-60N_(30% land)'] = round(2 * 2 * (120 / step) * (360 / step) * 0.3 / 1e6, 1)
    json.dump(out, open(os.path.join(HERE, '..', 'results', 'dov_residual.json'), 'w'), indent=1)
    print(json.dumps(out, indent=1))


if __name__ == '__main__':
    main()
