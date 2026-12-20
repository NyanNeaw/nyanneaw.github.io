"""Allan deviation of the iPhone accelerometer, for test T2 (TESTS.md).

Input: the CSV that Star Nav's sensor log saves (gear -> sensor log), columns
t_ms,gx,gy,gz,... where g is accelerationIncludingGravity in m/s^2.
Output: overlapping Allan deviation of x, y, z in micro-g at tau = 1, 10, 60,
300, 1000 s, and the verdict for goal 1 on a stand (REPORT.md, goal 1).

    python3 allan.py starnav-sensor-123.csv
    python3 allan.py --selftest      # checks the code on made-up noise
"""
import sys
import numpy as np

G = 9.80665
TAUS = [1, 10, 60, 300, 1000]


def load(path):
    a = np.genfromtxt(path, delimiter=',', skip_header=1, usecols=(0, 1, 2, 3))
    a = a[np.all(np.isfinite(a), axis=1)]
    return a[:, 0] / 1000.0, a[:, 1:4] / G * 1e6       # s, micro-g


def resample(t, x, dt=0.1):
    """iOS delivers motion events unevenly; put them on an even grid by
    averaging each dt bin (an average, not interpolation, keeps white noise
    honest)."""
    k = np.floor((t - t[0]) / dt).astype(int)
    n = k.max() + 1
    out = np.full((n, x.shape[1]), np.nan)
    cnt = np.bincount(k, minlength=n)
    for c in range(x.shape[1]):
        out[:, c] = np.bincount(k, weights=x[:, c], minlength=n) / np.maximum(cnt, 1)
    good = cnt > 0
    # fill the rare empty bin with its neighbour so cumulative sums stay valid
    idx = np.where(good, np.arange(n), 0)
    np.maximum.accumulate(idx, out=idx)
    return out[idx], dt


def adev(y, dt, tau):
    """Overlapping Allan deviation of a rate series y sampled every dt."""
    m = int(round(tau / dt))
    if m < 1 or 2 * m >= len(y):
        return float('nan')
    c = np.concatenate([[0.0], np.cumsum(y)])
    avg = (c[m:] - c[:-m]) / m                     # all overlapping means
    d = avg[m:] - avg[:-m]
    return float(np.sqrt(0.5 * np.mean(d * d)))


def report(t, x):
    y, dt = resample(t, x)
    hours = (t[-1] - t[0]) / 3600
    print(f'{len(t)} samples, {hours:.2f} h, mean rate {len(t) / (t[-1] - t[0]):.1f} Hz')
    print('tau [s]   ' + '  '.join(f'{a:>9}' for a in 'xyz'))
    res = {}
    for tau in TAUS:
        v = [adev(y[:, c], dt, tau) for c in range(3)]
        res[tau] = v
        print(f'{tau:>7}   ' + '  '.join(f'{s:9.1f}' for s in v) + '   micro-g')
    s60 = np.nanmax(res[60][:2])
    print()
    print(f'worst of x, y at 60 s: {s60:.1f} micro-g')
    if hours < 1:
        print('Too short: log at least 3 hours so the 300 s and 1000 s rows mean something.')
    if s60 <= 25:
        print('At or under 25 micro-g: the simulation expects goal 1 on a stand to pass in Thailand.')
    elif s60 >= 40:
        print('At or over 40 micro-g: the simulation expects goal 1 on a stand to fail (median > 100 m).')
    else:
        print('Between 25 and 40 micro-g: borderline; run T4 to decide.')
    return res


def selftest():
    """White noise of density N micro-g/sqrt(Hz) has adev = N/sqrt(tau)."""
    r = np.random.default_rng(1)
    fs, hours, N = 60.0, 3, 150.0
    n = int(hours * 3600 * fs)
    t = np.arange(n) / fs + r.uniform(0, 0.002, n)
    x = r.normal(0, N * np.sqrt(fs), (n, 3)) * G / 1e6     # back to m/s^2
    tt, xx = t, x / G * 1e6
    y, dt = resample(tt, xx)
    for tau in (1, 10, 60):
        got, want = adev(y[:, 0], dt, tau), N / np.sqrt(tau)
        print(f'tau {tau:>3}: {got:7.2f} vs theory {want:7.2f}')
        assert abs(got / want - 1) < 0.1, 'selftest failed'
    print('selftest passed')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    if sys.argv[1] == '--selftest':
        selftest()
    else:
        report(*load(sys.argv[1]))
