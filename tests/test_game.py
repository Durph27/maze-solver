import unittest

from game import GameSession
from maze import MazeGenerator


class TestGameSession(unittest.TestCase):
    def setUp(self):
        generator = MazeGenerator(5, 5)
        generator.maze = {(r, c): generator.WALL for r in range(5) for c in range(5)}
        for cell in [(1, 1), (1, 2), (1, 3), (2, 3), (3, 3), (3, 1)]:
            generator.maze[cell] = generator.EMPTY
        self.game = GameSession(generator)

    def test_move_blocked_by_wall_and_win(self):
        self.assertFalse(self.game.move("up"))
        self.assertEqual(self.game.state()["moves"], 0)
        self.assertEqual(self.game.position, (1, 1))
        for direction in ["right", "right", "down", "down"]:
            self.assertTrue(self.game.move(direction))
        self.assertTrue(self.game.state()["won"])
        self.assertEqual(self.game.moves, 4)
        self.assertFalse(self.game.move("up"))
        self.assertEqual(self.game.moves, 4)

    def test_reset_and_change_endpoints(self):
        self.game.move("right")
        self.game.reset()
        self.assertEqual(self.game.position, (1, 1))
        self.assertEqual(self.game.moves, 0)
        self.game.set_endpoints([1, 3], [1, 1])
        self.assertEqual(self.game.position, (1, 3))
        self.assertTrue(self.game.move("left"))
        self.assertTrue(self.game.move("left"))
        self.assertTrue(self.game.state()["won"])

    def test_invalid_endpoints_leave_game_unchanged(self):
        initial = self.game.state()
        for position in [None, [1], [True, 1], [1.0, 1], [0, 0], [-1, 1], [9, 9]]:
            with self.subTest(position=position), self.assertRaises(ValueError):
                self.game.set_endpoints([1, 3], position)
            self.assertEqual(self.game.state(), initial)

    def test_same_start_and_goal_is_already_won(self):
        self.game.set_endpoints([1, 1], [1, 1])
        self.assertTrue(self.game.state()["won"])
        self.assertEqual(self.game.moves, 0)

    def test_search_trace_and_unreachable_goal(self):
        for algorithm in ["bfs", "dfs", "astar", "greedy"]:
            with self.subTest(algorithm=algorithm):
                result = self.game.solver.search((1, 1), (3, 3), algorithm)
                self.assertTrue(result.found)
                self.assertEqual(result.path, [(1, 1), (1, 2), (1, 3), (2, 3), (3, 3)])
                self.assertEqual(result.visited_order[0], (1, 1))
                self.assertEqual(result.visited_order[-1], (3, 3))
                self.assertEqual(
                    len(result.visited_order), len(set(result.visited_order))
                )
                self.assertGreaterEqual(result.elapsed_ms, 0)
                result = self.game.solver.search((1, 1), (3, 1), algorithm)
                self.assertFalse(result.found)
                self.assertTrue(result.visited_order)

    def test_invalid_algorithm_and_wall_raise(self):
        with self.assertRaises(ValueError):
            self.game.solver.search((1, 1), (3, 3), "unknown")
        with self.assertRaises(ValueError):
            self.game.solver.search((0, 0), (3, 3))


if __name__ == "__main__":
    unittest.main(verbosity=2)
