import argparse
import json
from pathlib import Path
from random import Random

LEGACY = [{"rows":4,"cols":4,"name":"Primii pași","grade":"Tutorial","clues":[[0,2,3],[1,0,3],[1,1,3],[1,3,2],[3,0,3],[3,3,2]]},{"rows":6,"cols":6,"name":"Colțuri și margini","grade":"3/10","clues":[[0,0,12],[2,0,2],[2,2,2],[2,4,2],[3,2,10],[3,5,3],[5,1,2],[5,4,3]]},{"rows":12,"cols":10,"name":"Linii lungi","grade":"6–7/10","clues":[[0,0,2],[0,4,3],[0,5,3],[0,9,11],[1,4,5],[1,5,3],[1,8,2],[2,0,3],[2,7,2],[2,8,2],[3,0,2],[3,4,6],[4,6,3],[4,8,3],[5,0,2],[5,4,9],[6,1,8],[6,6,2],[6,7,3],[7,0,2],[7,2,4],[7,7,3],[8,3,12],[10,4,3],[10,8,3],[11,2,12],[11,8,6],[11,9,1]]}]
# The first three boards shipped in v0.2.0. Their clue positions never change.
# Each tier specifies count, available (rows, cols), and minimum deduction rounds.
TIERS = (
    (2, [(4, 4)], 1),
    (3, [(5, 5), (6, 5)], 2),
    (5, [(6, 6), (7, 6)], 3),
    (8, [(7, 7), (8, 7)], 3),
    (10, [(8, 8), (9, 8)], 4),
    (12, [(9, 9), (10, 9)], 4),
    (14, [(10, 10), (11, 10)], 5),
    (15, [(11, 11), (12, 11)], 5),
    (15, [(12, 12), (13, 11)], 6),
    (16, [(13, 12), (14, 12)], 7),
)
LEGACY_TIERS = {1: 0, 3: 1, 7: 2}
CATALOG = Path(__file__).resolve().parents[1] / 'dist' / 'levels.js'


def options_by_cell(rows, cols, clues):
    result = [[] for _ in range(rows * cols)]
    for r, c, area in clues:
        for h in range(1, min(area, rows) + 1):
            if area % h or area // h > cols:
                continue
            w = area // h
            for y in range(max(0, r - h + 1), min(r, rows - h) + 1):
                for x in range(max(0, c - w + 1), min(c, cols - w) + 1):
                    if any((a, b) != (r, c) and y <= a < y + h and x <= b < x + w
                           for a, b, _ in clues):
                        continue
                    mask = sum(((1 << w) - 1) << (yy * cols + x) for yy in range(y, y + h))
                    remaining = mask
                    while remaining:
                        cell = remaining & -remaining
                        result[cell.bit_length() - 1].append(mask)
                        remaining ^= cell
    return result


def analyze(rows, cols, clues):
    """Count complete covers, stopping at two, and measure direct deductions."""
    by_cell = options_by_cell(rows, cols, clues)
    full = (1 << (rows * cols)) - 1
    used = 0
    rounds = 0
    while used != full:
        forced = set()
        for cell, options in enumerate(by_cell):
            if used >> cell & 1:
                continue
            valid = [option for option in options if not option & used]
            if not valid:
                return 0, rounds, 0
            if len(valid) == 1:
                forced.add(valid[0])
        if not forced:
            break
        for mask in forced:
            if used & mask:
                return 0, rounds, 0
            used |= mask
        rounds += 1

    def count(occupied):
        if occupied == full:
            return 1
        free = full ^ occupied
        best = None
        while free:
            bit = free & -free
            free ^= bit
            valid = [option for option in by_cell[bit.bit_length() - 1] if not option & occupied]
            if not valid:
                return 0
            if best is None or len(valid) < len(best):
                best = valid
            if len(best) == 1:
                break
        total = 0
        for mask in best:
            total += count(occupied | mask)
            if total >= 2:
                return 2
        return total

    return count(used), rounds, (full ^ used).bit_count()


def make_clues(rows, cols, rng, difficulty):
    clues = []

    def split(y, x, h, w):
        area = h * w
        splits = [(axis, k) for axis, n, m in [(0, h, w), (1, w, h)]
                  for k in range(1, n) if min(k, n - k) * m >= 2]
        stop = area <= 14 and (area < 4 or rng.random() < (.30 if difficulty >= 4 else .23))
        if not splits or stop:
            clues.append((y + rng.randrange(h), x + rng.randrange(w), area))
            return
        axis, k = rng.choice(splits)
        if axis == 0:
            split(y, x, k, w)
            split(y + k, x, h - k, w)
        else:
            split(y, x, h, k)
            split(y, x + k, h, w - k)

    split(0, 0, rows, cols)
    return sorted(clues)


def fingerprint(rows, cols, clues):
    """Treat rotations and reflections as the same board."""
    variants = []
    for transpose in (False, True):
        for flip_y in (False, True):
            for flip_x in (False, True):
                transformed = []
                for r, c, area in clues:
                    y = rows - 1 - r if flip_y else r
                    x = cols - 1 - c if flip_x else c
                    transformed.append((x, y, area) if transpose else (y, x, area))
                dimensions = (cols, rows) if transpose else (rows, cols)
                variants.append((*dimensions, tuple(sorted(transformed))))
    return min(variants)


def suitable(difficulty, rounds, remaining, area):
    minimum = TIERS[difficulty - 1][2]
    if difficulty <= 3:
        return not remaining and rounds >= minimum
    if difficulty <= 6:
        return rounds >= minimum or remaining >= area * .20
    if difficulty == 10:
        return rounds >= minimum or remaining >= area * .32
    return rounds >= minimum or remaining >= area * .25


def create_catalog():
    rng = Random(20261210)
    seen = {fingerprint(board['rows'], board['cols'], board['clues']) for board in LEGACY}
    catalog = []
    for difficulty, (quantity, dimensions, _) in enumerate(TIERS, 1):
        for index in range(quantity):
            if index == 0 and difficulty in LEGACY_TIERS:
                previous = LEGACY_TIERS[difficulty]
                board = {key: value for key, value in LEGACY[previous].items() if key != 'grade'}
                catalog.append(dict(board, difficulty=difficulty, legacy=previous))
                continue
            rows, cols = dimensions[min(index * len(dimensions) // quantity, len(dimensions) - 1)]
            for _ in range(20000):
                clues = make_clues(rows, cols, rng, difficulty)
                key = fingerprint(rows, cols, clues)
                if key in seen or len(clues) < 3 or len(clues) > rows * cols * .43:
                    continue
                count, rounds, remaining = analyze(rows, cols, clues)
                if count != 1 or not suitable(difficulty, rounds, remaining, rows * cols):
                    continue
                seen.add(key)
                catalog.append(dict(rows=rows, cols=cols, difficulty=difficulty, clues=clues))
                break
            else:
                raise RuntimeError(f'No puzzle found for difficulty {difficulty}, board {index + 1}')
    return catalog


def verify(catalog):
    assert len(catalog) == 100
    seen = set()
    for difficulty, (quantity, _, _) in enumerate(TIERS, 1):
        assert sum(board['difficulty'] == difficulty for board in catalog) == quantity
    assert [b['difficulty'] for b in catalog] == sorted(b['difficulty'] for b in catalog)
    packed_worst = []
    for number, board in enumerate(catalog, 1):
        rows, cols, clues = (board[key] for key in ('rows', 'cols', 'clues'))
        assert 4 <= rows <= 16 and 4 <= cols <= 16
        assert all(0 <= r < rows and 0 <= c < cols and n > 0 for r, c, n in clues)
        assert len({(r, c) for r, c, _ in clues}) == len(clues)
        assert sum(n for _, _, n in clues) == rows * cols
        key = fingerprint(rows, cols, clues)
        assert key not in seen
        seen.add(key)
        count, rounds, remaining = analyze(rows, cols, clues)
        assert count == 1, number
        if 'legacy' in board:
            assert clues == LEGACY[board['legacy']]['clues']
        else:
            assert suitable(board['difficulty'], rounds, remaining, rows * cols)
        packed_worst.append([65535] * len(clues))
    worst_case = len(json.dumps(dict(catalog=2, index=99, placed=packed_worst, solved=list(range(100)))))
    assert worst_case <= 32768, worst_case
    print(f'100 distinct boards, each uniquely solvable; maximum complete save {worst_case} bytes.')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--verify', action='store_true', help='Verify the checked-in catalogue.')
    args = parser.parse_args()
    prefix = 'const levels = '
    if args.verify:
        verify(json.loads(CATALOG.read_text().removeprefix(prefix).removesuffix(';\n')))
        return
    catalog = create_catalog()
    # Normalize tuples to match the JSON representation verified in CI.
    catalog = json.loads(json.dumps(catalog))
    verify(catalog)
    data = ',\n'.join(json.dumps(board, ensure_ascii=False, separators=(',', ':')) for board in catalog)
    CATALOG.write_text(prefix + '[\n' + data + '\n];\n')


if __name__ == '__main__':
    main()
