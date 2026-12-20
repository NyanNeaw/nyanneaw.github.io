/* Deflection of the vertical over Thailand (GGMplus, 3' block means).
   Stars and gravity give ASTRONOMIC latitude and longitude: the direction of
   the plumb line. Maps use GEODETIC coordinates: the normal to the WGS84
   ellipsoid. geodetic = astronomic - deflection:
     lat_g = lat_a - xi,   lon_g = lon_a - eta / cos(lat). */
export function makeDov(meta, buf) {
  const a = new Int16Array(buf), n = meta.rows * meta.cols;
  const at = (k, i, j) => { const v = a[k * n + i * meta.cols + j]; return v === -32768 ? NaN : v / 10; };
  /* xi, eta in arcsec at (lat, lon) degrees, or null outside the grid or at sea */
  function lookup(lat, lon) {
    const y = (lat - meta.lat0_centre) / meta.step_deg, x = (lon - meta.lon0_centre) / meta.step_deg;
    if (y < -0.5 || x < -0.5 || y > meta.rows - 0.5 || x > meta.cols - 0.5) return null;
    const i = Math.max(0, Math.min(meta.rows - 2, Math.floor(y))), j = Math.max(0, Math.min(meta.cols - 2, Math.floor(x)));
    const fy = Math.max(0, Math.min(1, y - i)), fx = Math.max(0, Math.min(1, x - j));
    const out = [];
    for (const k of [0, 1]) {
      let num = 0, den = 0;
      for (const [di, dj, w] of [[0, 0, (1 - fy) * (1 - fx)], [0, 1, (1 - fy) * fx], [1, 0, fy * (1 - fx)], [1, 1, fy * fx]]) {
        const v = at(k, i + di, j + dj); if (!Number.isNaN(v)) { num += v * w; den += w; }
      }
      if (den < 0.25) return null;
      out.push(num / den);
    }
    return { xi: out[0], eta: out[1] };
  }
  /* astronomic (deg) -> geodetic (deg), with the correction used */
  function toGeodetic(lat, lon) {
    const d = lookup(lat, lon);
    if (!d) return { lat, lon, dov: null };
    return { lat: lat - d.xi / 3600, lon: lon - d.eta / 3600 / Math.cos(lat * Math.PI / 180), dov: d };
  }
  return { lookup, toGeodetic, meta };
}
