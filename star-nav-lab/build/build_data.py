"""Build the two data files the app ships with.

    python3 star-nav-lab/build/build_data.py HYG_CSV

stars.json  Hipparcos stars to V 6.0 from the HYG database v4.1
            (David Nash, astronexus, CC BY-SA 4.0). ICRS, epoch J2000.0.
eop.json    UT1-UTC and polar motion every 5 days from 2000-01-01 to the end
            of the IERS Bulletin A predictions bundled with astropy-iers-data
            (finals2000A.all). Values after the last measured day are IERS
            predictions and are flagged as such.

Both files are plain JSON so a student can open them and read a number.
"""
import csv, json, sys, os
from datetime import date

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
OUT = os.path.join(ROOT, 'public', 'star-nav', 'data')
MAG_LIMIT = 6.0


def build_stars(path):
    rows = []
    for r in csv.DictReader(open(path, encoding='utf-8')):
        if not r['hip'] or not r['mag']:
            continue
        m = float(r['mag'])
        if m > MAG_LIMIT:
            continue
        import math
        ra = math.degrees(float(r['rarad']))
        dec = math.degrees(float(r['decrad']))
        dist = float(r['dist'] or 0)
        plx = round(1000.0 / dist, 2) if 0 < dist < 100000 else 0
        name = r['proper'] or ''
        bayer = (r['bayer'] + ' ' + r['con']).strip() if r['bayer'] else ''
        flam = (r['flam'] + ' ' + r['con']).strip() if r['flam'] else ''
        ci = r['ci']
        rows.append([
            int(r['hip']), round(ra, 7), round(dec, 7),
            round(float(r['pmra'] or 0), 2), round(float(r['pmdec'] or 0), 2),
            plx, round(m, 2), round(float(ci), 2) if ci else None,
            name, bayer or flam, r['con'],
        ])
    rows.sort(key=lambda x: x[6])
    meta = {
        'source': 'HYG Database v4.1 (Hipparcos subset), David Nash / astronexus, CC BY-SA 4.0',
        'frame': 'ICRS, epoch J2000.0',
        'fields': ['hip', 'ra_deg', 'dec_deg', 'pmra_cosdec_mas_yr', 'pmdec_mas_yr',
                   'parallax_mas', 'vmag', 'b_v', 'name', 'bayer', 'con'],
        'mag_limit': MAG_LIMIT,
        'count': len(rows),
    }
    with open(os.path.join(OUT, 'stars.json'), 'w', encoding='utf-8') as f:
        json.dump({'meta': meta, 'stars': rows}, f, separators=(',', ':'), ensure_ascii=False)
    print('stars', len(rows))


def mjd_of(y, m, d):
    return (date(y, m, d) - date(1858, 11, 17)).days


def build_eop():
    import astropy_iers_data
    p = os.path.join(os.path.dirname(astropy_iers_data.__file__), 'data', 'finals2000A.all')
    pts = {}
    last_measured = None
    for line in open(p):
        if len(line) < 79 or not line[58:68].strip():
            continue
        mjd = float(line[7:15])
        flag = line[57]          # I = IERS final/rapid, P = prediction
        xp = float(line[18:27]); yp = float(line[37:46]); dut = float(line[58:68])
        pts[int(mjd)] = (dut, xp, yp, flag)
        if flag == 'I':
            last_measured = int(mjd)
    start = mjd_of(2000, 1, 1)
    end = max(pts)
    mjds = list(range(start, end + 1, 5))
    data = {
        'source': 'IERS finals2000A.all via astropy-iers-data ' + astropy_iers_data.__version__,
        'mjd0': start, 'step_days': 5,
        'last_measured_mjd': last_measured,
        'dut1': [round(pts[m][0], 4) for m in mjds],
        'xp': [round(pts[m][1], 4) for m in mjds],
        'yp': [round(pts[m][2], 4) for m in mjds],
        # TAI-UTC steps after 2000: [mjd, seconds]
        'leap': [[51179, 32], [53736, 33], [54832, 34], [56109, 35], [57204, 36], [57754, 37]],
    }
    with open(os.path.join(OUT, 'eop.json'), 'w') as f:
        json.dump(data, f, separators=(',', ':'))
    print('eop', len(mjds), 'points, measured to MJD', last_measured, 'predicted to', end)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    build_stars(sys.argv[1])
    build_eop()
