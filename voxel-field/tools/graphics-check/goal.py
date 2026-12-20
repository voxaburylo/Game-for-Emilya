"""E2: arrows to the next letter door. python3 voxel-field/tools/graphics-check/goal.py /tmp/out --views goal-letters"""
import sys
import capture
import signs  # noqa: F401  (404 filter, sign views)

if '--no-job' not in sys.argv:
    # The «Разнести письма» job is taken: the first letter goes to door 2 (the shop).
    capture.SETUP += "\n    localStorage.setItem('riverside.walk.oddjobs.v1', JSON.stringify({left:[2,3,4,5,6,7,8]}));\n"
else:
    sys.argv.remove('--no-job')
L = signs.LEVEL
# On the square, the shop door is 14 m away, behind the resident.
capture.VIEWS['goal-letters'] = [56, 9, 1.3, .3, .62]
capture.VIEWS['goal-letters-high'] = [56, 9, 1.3, .3, .62, [64, L + 9, 14, 48, L, 4]]

if __name__ == '__main__':
    capture.main()
