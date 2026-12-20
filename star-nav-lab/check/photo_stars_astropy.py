"""The stars Star Nav named in the two attached photos, checked one by one
against Astropy: airless altitude and azimuth from Loei (17.49 N, 101.72 E)
at 21:21 and 21:28 UTC+7 on 16 Sep 2025.

    node photo_stars_dump.mjs > /tmp/ps.json && python3 photo_stars_astropy.py /tmp/ps.json
      -> ../results/photo_stars_astropy.json
"""
import json, os, sys, warnings
import numpy as np
from astropy import units as u
from astropy.time import Time
from astropy.coordinates import SkyCoord, AltAz, EarthLocation, Distance
from astropy.utils import iers
iers.conf.auto_download = False
warnings.simplefilter('ignore')
HERE = os.path.dirname(os.path.abspath(__file__))
rows = json.load(open(sys.argv[1]))
loc = EarthLocation.from_geodetic(101.72 * u.deg, 17.49 * u.deg, 0 * u.m)
out = []
for r in rows:
    t = Time(r['utcMs'] / 1000, format='unix', scale='utc')
    plx = max(r['plx'], 1e-3)
    c = SkyCoord(ra=r['ra'] * u.deg, dec=r['dec'] * u.deg, pm_ra_cosdec=r['pmra'] * u.mas / u.yr, pm_dec=r['pmdec'] * u.mas / u.yr,
                 distance=Distance(parallax=plx * u.mas), obstime=Time('J2000'), frame='icrs')
    aa = c.apply_space_motion(new_obstime=t).transform_to(AltAz(obstime=t, location=loc, pressure=0 * u.hPa))
    dalt = (r['altDeg'] - aa.alt.deg) * 3600
    daz = ((r['azDeg'] - aa.az.deg + 180) % 360 - 180) * 3600 * np.cos(np.radians(aa.alt.deg))
    out.append({'photo': r['photo'], 'hip': r['hip'], 'name': r['name'], 'app_alt': round(r['altDeg'], 5), 'astropy_alt': round(aa.alt.deg, 5),
                'app_az': round(r['azDeg'], 5), 'astropy_az': round(aa.az.deg, 5), 'dAlt_arcsec': round(dalt, 3), 'dAz_cosAlt_arcsec': round(daz, 3)})
da = np.array([o['dAlt_arcsec'] for o in out]); dz = np.array([o['dAz_cosAlt_arcsec'] for o in out])
tot = np.hypot(da, dz)
summ = {'stars': len(out), 'median_total_arcsec': float(np.median(tot)), 'max_total_arcsec': float(tot.max()),
        'max_abs_dAlt_arcsec': float(np.abs(da).max()), 'note': 'airless alt/az; Astropy with the same IERS data; the J2000 epoch catalogue is propagated by Astropy apply_space_motion'}
json.dump({'summary': summ, 'stars': out}, open(os.path.join(HERE, '..', 'results', 'photo_stars_astropy.json'), 'w'), indent=1)
print(json.dumps(summ, indent=1))
