"""Check the app's star positions, sidereal time, planets and the
zenith -> latitude/longitude step against Astropy.

    node dump_engine.mjs > ../results/engine_cases.json
    python3 astropy_check.py            # writes ../results/astropy_check.json

Astropy uses the same IERS file (finals2000A.all) the app bundles, so
UT1-UTC and polar motion agree; differences are the app's model.
"""
import json, os, subprocess, sys, warnings
import numpy as np
import astropy, erfa
from astropy import units as u
from astropy.time import Time
from astropy.coordinates import (SkyCoord, TETE, AltAz, EarthLocation, Distance,
                                 get_body, solar_system_ephemeris)
from astropy.utils import iers
iers.conf.auto_download = False
warnings.simplefilter('ignore')

HERE = os.path.dirname(os.path.abspath(__file__))
RES = os.path.join(HERE, '..', 'results')
cases = json.load(open(os.path.join(RES, 'engine_cases.json')))

from datetime import datetime, timezone


def T(ms):
    # A phone clock reads UTC as a calendar date and time (JavaScript has no
    # 23:59:60), so build Astropy times from that calendar reading. Astropy's
    # 'unix' format stretches the leap-second days and would disagree by up
    # to 1 s on those days only.
    iso = [datetime.fromtimestamp(m / 1000.0, tz=timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%f') for m in ms]
    return Time(iso, format='isot', scale='utc')


def sep_arcsec(ra1, dec1, ra2, dec2):
    a = SkyCoord(ra1 * u.deg, dec1 * u.deg); b = SkyCoord(ra2 * u.deg, dec2 * u.deg)
    return a.separation(b).arcsec


def star_coords(c, obstime):
    plx = np.array([x['plx'] for x in c])
    dist = np.where(plx > 0, 1000.0 / np.where(plx > 0, plx, 1), 1e9)
    sc = SkyCoord(ra=[x['ra0'] for x in c] * u.deg, dec=[x['dec0'] for x in c] * u.deg,
                  pm_ra_cosdec=[x['pmra'] for x in c] * u.mas / u.yr, pm_dec=[x['pmdec'] for x in c] * u.mas / u.yr,
                  distance=dist * u.pc, radial_velocity=0 * u.km / u.s,
                  obstime=Time('J2000.0', scale='tdb'), frame='icrs')
    return sc.apply_space_motion(new_obstime=obstime)


def stats(x):
    x = np.abs(np.asarray(x))
    return {'n': int(x.size), 'median': float(np.median(x)), 'p99': float(np.percentile(x, 99)), 'max': float(x.max())}


out = {'astropy': astropy.__version__, 'pyerfa': erfa.__version__, 'units': 'arcsec unless named'}

# 1. apparent place (true equator and equinox of date), 2000-2050
c = cases['tete']
t = T([x['ms'] for x in c])
ap = star_coords(c, t).transform_to(TETE(obstime=t))
d = sep_arcsec(ap.ra.deg, ap.dec.deg, np.array([x['ra'] for x in c]), np.array([x['dec'] for x in c]))
out['apparent_place_2000_2050'] = stats(d)

# 2. alt/az, airless and with refraction, inside the measured IERS range
c = cases['altaz']
t = T([x['ms'] for x in c])
loc = EarthLocation.from_geodetic(lon=[x['lon'] for x in c] * u.deg, lat=[x['lat'] for x in c] * u.deg, height=0 * u.m)
sc = star_coords(c, t)
aa = sc.transform_to(AltAz(obstime=t, location=loc, pressure=0 * u.hPa))
alt = np.array([x['alt'] for x in c]); az = np.array([x['az'] for x in c])
dalt = (aa.alt.deg - alt) * 3600
daz = ((aa.az.deg - az + 180) % 360 - 180) * 3600 * np.cos(np.radians(alt))
out['altaz_airless'] = {'alt': stats(dalt), 'az_times_cos_alt': stats(daz), 'total': stats(np.hypot(dalt, daz))}
aar = sc.transform_to(AltAz(obstime=t, location=loc, pressure=1010 * u.hPa, temperature=15 * u.deg_C,
                             relative_humidity=0.5, obswl=0.55 * u.micron))
dr = (aar.alt.deg - np.array([x['altRefr'] for x in c])) * 3600
for lo, hi in [(5, 10), (10, 15), (15, 30), (30, 90)]:
    m = (alt >= lo) & (alt < hi)
    out[f'altaz_refracted_alt_{lo}_{hi}'] = stats(dr[m])
out['dut1_app_vs_astropy_s'] = stats(np.array([x['dut1'] for x in c]) - t.delta_ut1_utc)

# 3. sidereal time
c = cases['gast']
t = T([x['ms'] for x in c])
gast = t.sidereal_time('apparent', 'greenwich', model='IAU2006A').deg
dg = ((np.array([x['gast'] for x in c]) - gast + 180) % 360 - 180) * 3600
gm = t.sidereal_time('mean', 'greenwich', model='IAU2006').deg
ds = ((np.array([x['gmstSimple'] for x in c]) - gm + 180) % 360 - 180) * 3600
out['gast'] = stats(dg)
out['gmst_calculator_formula_vs_iau2006'] = stats(ds)

# 4. planets (builtin ephemeris), geocentric apparent
c = cases['planets']
t = T([x['ms'] for x in c])
names = np.array([x['name'] for x in c])
res = {}
with solar_system_ephemeris.set('builtin'):
    for n in sorted(set(names)):
        m = names == n
        b = get_body(n, t[m]).transform_to(TETE(obstime=t[m]))
        dd = sep_arcsec(b.ra.deg, b.dec.deg, np.array([x['ra'] for x in c])[m], np.array([x['dec'] for x in c])[m])
        res[n] = stats(dd / 60.0)
out['planets_arcmin'] = res

# 5. the zenith -> latitude/longitude step
c = cases['zenith']
t = T([x['ms'] for x in c])
loc = EarthLocation.from_geodetic(lon=[x['lon'] for x in c] * u.deg, lat=[x['lat'] for x in c] * u.deg, height=0 * u.m)
z = SkyCoord(alt=np.full(len(c), 90.0) * u.deg, az=np.zeros(len(c)) * u.deg,
             frame=AltAz(obstime=t, location=loc, pressure=0 * u.hPa)).transform_to(TETE(obstime=t))
inp = json.dumps([{'ms': x['ms'], 'ra': float(r), 'dec': float(dd)} for x, r, dd in zip(c, z.ra.deg, z.dec.deg)])
got = json.loads(subprocess.run(['node', os.path.join(HERE, 'invert_zenith.mjs')], input=inp, capture_output=True, text=True, check=True).stdout)
la = np.array([g['lat'] for g in got]); lo = np.array([g['lon'] for g in got])
lat0 = np.array([x['lat'] for x in c]); lon0 = np.array([x['lon'] for x in c])
dn = (la - lat0) * 3600 * 30.87  # metres per arcsec of latitude
de = ((lo - lon0 + 180) % 360 - 180) * 3600 * 30.87 * np.cos(np.radians(lat0))
out['zenith_to_position_m'] = {'north': stats(dn), 'east': stats(de), 'total': stats(np.hypot(dn, de))}

json.dump(out, open(os.path.join(RES, 'astropy_check.json'), 'w'), indent=1)
print(json.dumps(out, indent=1))
