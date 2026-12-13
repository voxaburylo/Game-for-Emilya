"""Unit checks for the calculation of intervals, independent of GPU performance."""
import unittest
from route import analyse, summary


def row(ms=16, width=390, phase='walk'):
    return dict(ms=ms, width=width, height=844, phase=phase, mode='auto', economy=True,
                end=0, yaw=0, calls=1, triangles=10, geometries=2, textures=3)


class Timing(unittest.TestCase):
    def test_boundaries_and_switches(self):
        rows = [row() for _ in range(95)] + [row(50), row(51), row(100), row(101, 380), row(401)]
        s = summary(rows)
        self.assertEqual([s['p50'], s['p95'], s['p99']], [16, 16, 101])
        self.assertEqual((s['over50Fraction'], s['over100Fraction']), (.04, .02))
        self.assertEqual([item['width'] for item in s['quality']], [390, 380, 390])

    def test_motion_excludes_loading_and_fishing(self):
        frames = [row(phase='warmup'), row(), row(), row(phase='bike'),
                  row(phase='fishing'), row(phase='fishing'), row(phase='return')]
        for i, r in enumerate(frames):
            r.update(end=i*30000, yaw=i)
        frames[-2]['state'] = 'casting'
        data = dict(start=0, end=90000, returnMs=30000, frames=frames, errors=[])
        analyse(data, False)
        self.assertEqual([r['frames'] for r in data['windows']], [1, 1, 1])
        self.assertEqual((data['motion']['frames'], data['fishing']['frames']), (3, 1))
        self.assertFalse(data['errors'])
