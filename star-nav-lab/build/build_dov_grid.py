"""Deflection-of-the-vertical grid for Thailand, from GGMplus.

GGMplus (Hirt et al. 2013, GRL 40:4279, doi:10.1002/grl.50838) gives the
north-south (xi) and east-west (eta) deflection at the Earth's surface every
7.2". The app needs only a small grid: 3' block means over 5-21 N,
97-106 E (320 x 180 cells, int16 in 0.1", 230 kB). This script builds it,
then measures what it leaves behind against every 7.2" land point.

    python3 build_dov_grid.py TILE_DIR
      -> public/star-nav/data/dov_th.bin, dov_th.json
      -> star-nav-lab/results/dov_thai_grid.json
"""
import json, os, sys
import numpy as np

TE, BLK = 2500, 25                       # 7.2" cells per tile, cells per 3' block
LAT0, LAT1, LON0, LON1 = 5, 21, 97, 106
STEP = BLK * 0.002                       # 0.05 deg
HERE = os.path.dirname(os.path.abspath(__file__))
OUT_APP = os.path.join(HERE, '..', '..', 'public', 'star-nav', 'data')
OUT_RES = os.path.join(HERE, '..', 'results')


def tile(dirn, name, f):
    p = os.path.join(dirn, f'{name}.{f}')
    a = np.fromfile(p, dtype='>i2').astype(np.float64).reshape(TE, TE)   # [lon_idx, lat_idx]
    a[a == -32768] = np.nan
    return (a / 10.0).T                                                  # [lat, lon], arcsec


def main(dirn):
    nlat, nlon = round((LAT1 - LAT0) / STEP), round((LON1 - LON0) / STEP)
    grid = {f: np.full((nlat, nlon), np.nan) for f in ('xi', 'eta')}
    full = {}
    for la in range(5, 25, 5):
        for lo in range(95, 110, 5):
            name = f'N{la:02d}E{lo:03d}'
            for f in ('xi', 'eta'):
                a = tile(dirn, name, f)
                full[(name, f)] = a
                b = a.reshape(TE // BLK, BLK, TE // BLK, BLK)
                cnt = np.sum(~np.isnan(b), axis=(1, 3))
                with np.errstate(invalid='ignore'):
                    m = np.nansum(b, axis=(1, 3)) / cnt
                m[cnt < BLK * BLK * 0.2] = np.nan          # mostly sea: leave empty
                for i in range(TE // BLK):
                    gi = round((la + i * STEP - LAT0) / STEP)
                    if not 0 <= gi < nlat: continue
                    for j in range(TE // BLK):
                        gj = round((lo + j * STEP - LON0) / STEP)
                        if 0 <= gj < nlon: grid[f][gi, gj] = m[i, j]
    # app files
    os.makedirs(OUT_APP, exist_ok=True)
    pack = np.stack([np.where(np.isnan(grid[f]), -32768, np.round(grid[f] * 10)).astype('<i2') for f in ('xi', 'eta')])
    pack.tofile(os.path.join(OUT_APP, 'dov_th.bin'))
    meta = {'what': 'deflection of the vertical (Helmert, at the surface), 3 arcmin block means',
            'source': 'GGMplus, Hirt C., Claessens S.J., Fecher T., Kuhn M., Pail R., Rexer M. (2013) GRL 40:4279, doi:10.1002/grl.50838, freely available at ddfe.curtin.edu.au/gravitymodels/GGMplus',
            'lat0_centre': LAT0 + STEP / 2, 'lon0_centre': LON0 + STEP / 2, 'step_deg': STEP, 'rows': nlat, 'cols': nlon,
            'layout': 'little-endian int16, [xi rows x cols][eta rows x cols], row = latitude from south, 0.1 arcsec, -32768 = no data',
            'sign': 'xi = astronomic lat - geodetic lat; eta = (astronomic lon - geodetic lon) cos(lat)'}
    json.dump(meta, open(os.path.join(OUT_APP, 'dov_th.json'), 'w'), indent=1)

    # residual of bilinear interpolation against every 7.2" point (land) in the box
    def interp(f, lat, lon):
        y = (lat - (LAT0 + STEP / 2)) / STEP; x = (lon - (LON0 + STEP / 2)) / STEP
        i = np.clip(np.floor(y).astype(int), 0, nlat - 2); j = np.clip(np.floor(x).astype(int), 0, nlon - 2)
        fy = np.clip(y - i, 0, 1); fx = np.clip(x - j, 0, 1)
        g = grid[f]
        q = [g[i, j], g[i, j + 1], g[i + 1, j], g[i + 1, j + 1]]
        w = [(1 - fy) * (1 - fx), (1 - fy) * fx, fy * (1 - fx), fy * fx]
        num = sum(np.where(np.isnan(qq), 0, qq) * ww for qq, ww in zip(q, w))
        den = sum(np.where(np.isnan(qq), 0, ww) for qq, ww in zip(q, w))
        with np.errstate(invalid='ignore', divide='ignore'):
            return num / den
    raw, res, samples = [], [], []
    rng = np.random.default_rng(1)
    for la in range(5, 25, 5):
        for lo in range(95, 110, 5):
            name = f'N{la:02d}E{lo:03d}'
            lat = la + 0.001 + 0.002 * np.arange(TE); lon = lo + 0.001 + 0.002 * np.arange(TE)
            LA, LO = np.meshgrid(lat, lon, indexing='ij')
            box = (LA >= LAT0 + 0.5) & (LA <= LAT1 - 0.5) & (LO >= LON0 + 0.3) & (LO <= LON1 - 0.3)
            xi, eta = full[(name, 'xi')], full[(name, 'eta')]
            ok = box & ~np.isnan(xi) & ~np.isnan(eta)
            if not ok.any(): continue
            rx = xi[ok] - interp('xi', LA[ok], LO[ok]); re = eta[ok] - interp('eta', LA[ok], LO[ok])
            good = ~np.isnan(rx) & ~np.isnan(re)
            raw.append(np.hypot(xi[ok], eta[ok])); res.append(np.hypot(rx[good], re[good]))
            k = rng.choice(good.sum(), size=min(4000, good.sum()), replace=False)
            samples += [[round(float(a), 2), round(float(b), 2)] for a, b in zip(rx[good][k], re[good][k])]
    raw, res = np.concatenate(raw), np.concatenate(res)
    q = lambda a, p: float(np.percentile(a, p))
    # Loei
    lt, ln = 17.49, 101.72
    a = full[('N15E100', 'xi')]; b = full[('N15E100', 'eta')]
    ii, jj = round((lt - 15.001) / 0.002), round((ln - 100.001) / 0.002)
    loei = {'xi': float(a[ii, jj]), 'eta': float(b[ii, jj]), 'grid_xi': float(interp('xi', np.array([lt]), np.array([ln]))[0]), 'grid_eta': float(interp('eta', np.array([lt]), np.array([ln]))[0])}
    loei['residual_arcsec'] = float(np.hypot(loei['xi'] - loei['grid_xi'], loei['eta'] - loei['grid_eta']))
    out = {'note': 'Thailand box 5.5-20.5 N, 97.3-105.7 E, every GGMplus 7.2" land point; residual = GGMplus minus the app grid (bilinear)',
           'points': int(raw.size), 'file_bytes': int(pack.nbytes),
           'without_grid_arcsec': {'median': q(raw, 50), 'p90': q(raw, 90), 'p99': q(raw, 99), 'max': float(raw.max())},
           'with_grid_arcsec': {'median': q(res, 50), 'p90': q(res, 90), 'p99': q(res, 99), 'max': float(res.max())},
           'with_grid_m_median': q(res, 50) * 30.87, 'share_under_100m_without': float((raw < 3.24).mean()), 'share_under_100m_with': float((res < 3.24).mean()),
           'loei': loei, 'residualSamples': samples}
    json.dump(out, open(os.path.join(OUT_RES, 'dov_thai_grid.json'), 'w'))
    print(json.dumps({k: v for k, v in out.items() if k != 'residualSamples'}, indent=1))


if __name__ == '__main__':
    main(sys.argv[1])
