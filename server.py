"""Run with `python server.py`, then open http://127.0.0.1:8765."""

import argparse
import json
import threading
import uuid
from dataclasses import asdict
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from game import GameSession
from maze import MazeGenerator

STATIC_DIR = Path(__file__).parent / "static"


class GameServer(ThreadingHTTPServer):
    def __init__(self, address):
        super().__init__(address, partial(GameHandler, directory=str(STATIC_DIR)))
        self.sessions = {}
        self.game_lock = threading.Lock()


class GameHandler(SimpleHTTPRequestHandler):
    def reply(self, data, status=HTTPStatus.OK):
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self):
        # Mutations are only available to the local UI, with JSON requests.
        origin = self.headers.get("Origin")
        if origin and origin != f"http://{self.headers.get('Host')}":
            self.reply({"error": "Nguồn yêu cầu không hợp lệ."}, HTTPStatus.FORBIDDEN)
            return
        if self.headers.get_content_type() != "application/json":
            self.reply(
                {"error": "Yêu cầu phải ở định dạng JSON."}, HTTPStatus.BAD_REQUEST
            )
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16384:
                raise ValueError("Kích thước yêu cầu không hợp lệ.")
            data = json.loads(self.rfile.read(length))
            if not isinstance(data, dict):
                raise TypeError("Dữ liệu yêu cầu không hợp lệ.")
            with self.server.game_lock:
                result = self.dispatch(data)
            self.reply(result)
        except (ValueError, TypeError, KeyError) as error:
            self.reply({"error": str(error)}, HTTPStatus.BAD_REQUEST)

    def dispatch(self, data):
        if self.path == "/api/maze":
            width, height = data.get("width", 25), data.get("height", 25)
            if any(
                type(size) is not int or size < 3 or size > 151 or size % 2 == 0
                for size in (width, height)
            ):
                raise ValueError("Chiều rộng và chiều cao phải là số lẻ từ 3 đến 151.")
            generator = MazeGenerator(width, height)
            loop_ratio = data.get("loop_ratio", 0.0)
            generator.generate(loop_ratio=loop_ratio)
            game = GameSession(generator)
            game_id = uuid.uuid4().hex
            if len(self.server.sessions) >= 32:
                del self.server.sessions[next(iter(self.server.sessions))]
            self.server.sessions[game_id] = game
            return {
                "id": game_id,
                "grid": [
                    [generator.maze[(r, c)] for c in range(width)]
                    for r in range(height)
                ],
                "state": game.state(),
                "loop_ratio": loop_ratio,
            }

        routes = {"/api/endpoints", "/api/move", "/api/reset", "/api/solve"}
        if self.path not in routes:
            raise ValueError("Không tìm thấy chức năng này.")
        game = self.server.sessions.get(data.get("id"))
        if game is None:
            raise ValueError("Màn chơi đã hết hạn. Hãy tạo mê cung mới.")
        if self.path == "/api/endpoints":
            return {"state": game.set_endpoints(data.get("start"), data.get("goal"))}
        if self.path == "/api/move":
            moved = game.move(data.get("direction"))
            return {"moved": moved, "state": game.state()}
        if self.path == "/api/reset":
            return {"state": game.reset()}
        result = game.solver.search(game.start, game.goal, data.get("algorithm", "bfs"))
        return {
            **asdict(result),
            "found": result.found,
            "expanded_count": len(result.visited_order),
        }


def main():
    parser = argparse.ArgumentParser(description="Local Maze Lab game")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    with GameServer(("127.0.0.1", args.port)) as server:
        print(f"Maze Lab: http://127.0.0.1:{server.server_port}", flush=True)
        print("Press Ctrl+C to stop.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
