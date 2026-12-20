"""Shop signs (E1): views of each town building from the street, sign in the middle.
python3 voxel-field/tools/graphics-check/signs.py /tmp/out --views sign-shop sign-cafe ... --prime"""
import capture

LEVEL = 10.5
# Door x/z and the outward direction (from city.doors on the default layout).
DOORS = {
    'shop': (46, 1, 0, 1), 'cafe': (82, 1, 0, 1), 'bakery': (37, 1, 0, 1), 'police': (27, 1.5, 0, 1),
    'hospital': (78, 13, 0, -1), 'office': (48, 13, 0, -1), 'fire': (29.5, 13.5, 0, -1),
    'school': (79.5, -13.25, -1, 0), 'post': (29.5, -13.55, 0, -1),
}
for key, (x, z, ox, oz) in DOORS.items():
    capture.VIEWS['sign-' + key] = [x + ox * 4, z + oz * 4, 0, .2, .5,
                                    [x + ox * 11 + oz * 2.5, LEVEL + 2.4, z + oz * 11 - ox * 2.5, x, LEVEL + 3.3, z]]

_validate = capture.validate


def validate(state, viewport, device, args, name):
    # Missing optional files (404) are not what this check is about; keep other errors.
    errors = state['errors']
    errors[:] = [e for e in errors if 'status of 404' not in e]
    _validate(state, viewport, device, args, name)


capture.validate = validate

# The school stands behind trees: a nearer camera too.
capture.VIEWS['sign-school-near'] = [75, -13.25, 0, .2, .5, [73.5, LEVEL + 2.2, -11, 79.5, LEVEL + 3.6, -13.25]]
# Along the shop row: the round blade signs are seen from the street.
capture.VIEWS['sign-street'] = [60, 6, 0, .2, .5, [62, LEVEL + 2.0, 6.5, 30, LEVEL + 3.0, 2.5]]
# The district map is not a world view; see the map screenshots in the report.

if __name__ == '__main__':
    capture.main()
