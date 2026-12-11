import random
import unittest
from math import ceil
from unittest.mock import patch

from maze import MazeGenerator


class TestMazeGenerator(unittest.TestCase):
    def assertMaze(self, generator, expected_cycles=0):
        maze = generator.maze
        width, height = generator.width, generator.height
        self.assertEqual(
            set(maze),
            {(row, col) for row in range(height) for col in range(width)},
        )
        self.assertLessEqual(set(maze.values()), {generator.EMPTY, generator.WALL})
        for row, col in maze:
            if row in (0, height - 1) or col in (0, width - 1):
                self.assertEqual(maze[(row, col)], generator.WALL)
            elif row % 2 == 1 and col % 2 == 1:
                self.assertEqual(maze[(row, col)], generator.EMPTY)
            elif row % 2 == 0 and col % 2 == 0:
                self.assertEqual(maze[(row, col)], generator.WALL)

        passages = {cell for cell, value in maze.items() if value == generator.EMPTY}
        reached = {(1, 1)}
        pending = [(1, 1)]
        edge_count = 0
        while pending:
            row, col = pending.pop()
            for dr, dc in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
                neighbor = (row + dr, col + dc)
                if neighbor in passages:
                    edge_count += 1
                    if neighbor not in reached:
                        reached.add(neighbor)
                        pending.append(neighbor)

        self.assertEqual(reached, passages, "Every passage must be reachable")
        self.assertEqual(edge_count // 2 - len(passages) + 1, expected_cycles)

    def test_small_and_rectangular_mazes(self):
        for width, height in [(3, 3), (3, 15), (17, 3), (15, 25), (31, 31)]:
            with self.subTest(width=width, height=height):
                generator = MazeGenerator(width, height)
                with patch("maze.random.choice", random.Random(0).choice):
                    generator.generate()
                self.assertMaze(generator)

    def test_large_mazes_without_recursion_error(self):
        for size in (101, 151):
            with self.subTest(size=size):
                generator = MazeGenerator(size, size)
                with patch("maze.random.choice", random.Random(0).choice):
                    generator.generate()
                self.assertMaze(generator)

    def test_generate_again_resets_traversal(self):
        generator = MazeGenerator(15, 25)
        with patch("maze.random.choice", random.Random(0).choice):
            generator.generate()
            self.assertMaze(generator)
            generator.generate()
            self.assertMaze(generator)

    def test_random_wall_openings_keep_maze_connected(self):
        for width, height in [(5, 5), (15, 25)]:
            generator = MazeGenerator(width, height)
            with patch("maze.random.choice", random.Random(0).choice):
                original = generator.generate().copy()
            room_rows, room_cols = (height - 1) // 2, (width - 1) // 2
            eligible_count = (room_rows - 1) * (room_cols - 1)
            for ratio in [0, 0.01, 0.15, 0.5, 1]:
                with self.subTest(width=width, height=height, ratio=ratio):
                    rng = random.Random(0)
                    with (
                        patch("maze.random.choice", rng.choice),
                        patch("maze.random.sample", rng.sample),
                    ):
                        maze = generator.generate(loop_ratio=ratio)
                    opened = {cell for cell in maze if maze[cell] != original[cell]}
                    self.assertEqual(len(opened), ceil(eligible_count * ratio))
                    for row, col in opened:
                        self.assertEqual(original[(row, col)], generator.WALL)
                        self.assertEqual(maze[(row, col)], generator.EMPTY)
                        adjacent = [
                            original[(row + dr, col + dc)]
                            for dr, dc in [(-1, 0), (1, 0), (0, -1), (0, 1)]
                        ]
                        self.assertIn(adjacent, [[0, 0, 1, 1], [1, 1, 0, 0]])
                    self.assertMaze(generator, expected_cycles=len(opened))

            generator.generate()
            self.assertMaze(generator)

    def test_narrow_mazes_have_no_extra_walls_to_open(self):
        for width, height in [(3, 3), (3, 15), (17, 3)]:
            with self.subTest(width=width, height=height):
                generator = MazeGenerator(width, height)
                generator.generate(loop_ratio=1)
                self.assertMaze(generator)

    def test_invalid_loop_ratio_preserves_existing_maze(self):
        generator = MazeGenerator(5, 5)
        original = generator.generate().copy()
        for ratio in [None, True, "0.15", -0.1, 1.1, float("nan"), float("inf")]:
            with self.subTest(ratio=ratio), self.assertRaises(ValueError):
                generator.generate(loop_ratio=ratio)
            self.assertEqual(generator.maze, original)


if __name__ == "__main__":
    unittest.main(verbosity=2)
