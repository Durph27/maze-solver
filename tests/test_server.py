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

    def test_bad_requests_and_session_isolation(self):
        for width in [2, 10, 153, "15", True]:
            with self.subTest(width=width), self.assertRaises(HTTPError) as raised:
                self.post("/api/maze", {"width": width, "height": 15})
            self.assertEqual(raised.exception.code, 400)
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
