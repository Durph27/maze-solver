import random
import unittest
from unittest.mock import patch

from maze import MazeGenerator


class TestMazeGenerator(unittest.TestCase):
    def assertPerfectMaze(self, generator):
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
        self.assertEqual(edge_count // 2, len(passages) - 1, "Maze must have no cycles")

    def test_small_and_rectangular_mazes(self):
        for width, height in [(3, 3), (3, 15), (17, 3), (15, 25), (31, 31)]:
            with self.subTest(width=width, height=height):
                generator = MazeGenerator(width, height)
                with patch("maze.random.choice", random.Random(0).choice):
                    generator.generate()
                self.assertPerfectMaze(generator)

    def test_large_mazes_without_recursion_error(self):
        for size in (101, 151):
            with self.subTest(size=size):
                generator = MazeGenerator(size, size)
                with patch("maze.random.choice", random.Random(0).choice):
                    generator.generate()
                self.assertPerfectMaze(generator)

    def test_generate_again_resets_traversal(self):
        generator = MazeGenerator(15, 25)
        with patch("maze.random.choice", random.Random(0).choice):
            generator.generate()
            self.assertPerfectMaze(generator)
            generator.generate()
            self.assertPerfectMaze(generator)


if __name__ == "__main__":
    unittest.main(verbosity=2)
