import json
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from server import GameServer


class TestGameAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.logging = patch("server.GameHandler.log_message")
        cls.logging.start()
        cls.server = GameServer(("127.0.0.1", 0))
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()
        cls.logging.stop()

    def post(self, route, data):
        request = Request(
            self.url + route,
            data=json.dumps(data).encode(),
            headers={"Content-Type": "application/json"},
        )
        try:
            with urlopen(request, timeout=5) as response:
                return json.load(response)
        except HTTPError as error:
            error.close()
            raise

    def test_static_ui_and_complete_game(self):
        with urlopen(self.url, timeout=5) as response:
            self.assertIn(b"Maze Lab", response.read())
        game = self.post("/api/maze", {"width": 15, "height": 9})
        self.assertEqual((len(game["grid"]), len(game["grid"][0])), (9, 15))
        self.assertEqual(game["loop_ratio"], 0)
        result = self.post("/api/solve", {"id": game["id"], "algorithm": "bfs"})
        self.assertTrue(result["found"])
        self.assertEqual(result["expanded_count"], len(result["visited_order"]))
        directions = {(-1, 0): "up", (1, 0): "down", (0, -1): "left", (0, 1): "right"}
        for a, b in zip(result["path"], result["path"][1:]):
            moved = self.post(
                "/api/move",
                {"id": game["id"], "direction": directions[(b[0] - a[0], b[1] - a[1])]},
            )
            self.assertTrue(moved["moved"])
        self.assertTrue(moved["state"]["won"])
        self.assertEqual(moved["state"]["moves"], len(result["path"]) - 1)
        reset = self.post("/api/reset", {"id": game["id"]})
        self.assertFalse(reset["state"]["won"])
        self.assertEqual(reset["state"]["moves"], 0)
        endpoints = self.post(
            "/api/endpoints",
            {"id": game["id"], "start": result["path"][-1], "goal": result["path"][0]},
        )
        self.assertEqual(endpoints["state"]["position"], result["path"][-1])

    def test_invalid_dimensions(self):
        for width in [2, 10, 153, "15", True]:
            with self.subTest(width=width), self.assertRaises(HTTPError) as raised:
                self.post("/api/maze", {"width": width, "height": 15})
            self.assertEqual(raised.exception.code, 400)

    def test_loops_allow_dfs_to_take_a_longer_path(self):
        game = self.post("/api/maze", {"width": 5, "height": 5, "loop_ratio": 1})
        self.assertEqual(game["loop_ratio"], 1)
        self.post("/api/endpoints", {"id": game["id"], "start": [1, 1], "goal": [3, 1]})
        lengths = {}
        for algorithm in ["bfs", "dfs", "astar", "greedy"]:
            result = self.post("/api/solve", {"id": game["id"], "algorithm": algorithm})
            self.assertTrue(result["found"])
            self.assertEqual(result["path"][0], [1, 1])
            self.assertEqual(result["path"][-1], [3, 1])
            self.assertEqual(
                len(result["path"]), len({tuple(p) for p in result["path"]})
            )
            for row, col in result["path"]:
                self.assertEqual(game["grid"][row][col], 0)
            for a, b in zip(result["path"], result["path"][1:]):
                self.assertEqual(abs(a[0] - b[0]) + abs(a[1] - b[1]), 1)
            lengths[algorithm] = len(result["path"]) - 1
        self.assertEqual(lengths["bfs"], 2)
        self.assertEqual(lengths["astar"], lengths["bfs"])
        self.assertGreater(lengths["dfs"], lengths["bfs"])

    def test_invalid_loop_ratio_is_rejected(self):
        for ratio in [None, True, "0.15", -1, 1.1]:
            with self.subTest(ratio=ratio), self.assertRaises(HTTPError) as raised:
                self.post("/api/maze", {"width": 5, "height": 5, "loop_ratio": ratio})
            self.assertEqual(raised.exception.code, 400)

    def test_bad_requests_and_session_isolation(self):
        first = self.post("/api/maze", {"width": 5, "height": 5})
        second = self.post("/api/maze", {"width": 3, "height": 3})
        self.assertNotEqual(first["id"], second["id"])
        self.assertTrue(second["state"]["won"])
        reset = self.post("/api/reset", {"id": first["id"]})
        self.assertFalse(reset["state"]["won"])
        for route, data in [
            ("/api/reset", {"id": "expired"}),
            ("/api/endpoints", {"id": first["id"], "start": [0, 0], "goal": [1, 1]}),
            ("/api/solve", {"id": first["id"], "algorithm": "invalid"}),
            ("/api/move", {"id": first["id"], "direction": "teleport"}),
        ]:
            with self.subTest(route=route), self.assertRaises(HTTPError) as raised:
                self.post(route, data)
            self.assertEqual(raised.exception.code, 400)


if __name__ == "__main__":
    unittest.main(verbosity=2)
