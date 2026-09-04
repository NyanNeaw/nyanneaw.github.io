/* ---------------------------------------------------------------------
   Configuration. One constant, deliberately.
   --------------------------------------------------------------------- */

/**
 * Where the Projects link points.
 *
 * The gallery now ships inside this project as a second Vite entry, so this
 * is a path rather than an origin — one build, one domain, no cross-origin
 * anything. Kept as a constant because it is still the one link out of the
 * portfolio and it should be changeable in one place.
 */
export const CERTIFICATE_SITE_URL = '/projects/';
