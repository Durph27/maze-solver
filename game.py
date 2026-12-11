"""Game rules shared by the HTTP interface and tests."""

from maze import MazeGenerator
from solver import MazeSolver


class GameSession:
    DIRECTIONS = {"up": (-1, 0), "down": (1, 0), "left": (0, -1), "right": (0, 1)}

    def __init__(self, generator: MazeGenerator):
        self.solver = MazeSolver(generator)
        self.generator = generator
        self.set_endpoints((1, 1), (generator.height - 2, generator.width - 2))

    def validate_position(self, value):
        if (
            not isinstance(value, (tuple, list))
            or len(value) != 2
            or any(type(coordinate) is not int for coordinate in value)
        ):
            raise ValueError("Tọa độ phải gồm hai số nguyên (hàng, cột).")
        position = tuple(value)
        if self.generator.maze.get(position) != MazeGenerator.EMPTY:
            raise ValueError("Hãy chọn một ô đường đi, không chọn tường.")
        return position

    def set_endpoints(self, start, goal):
        start = self.validate_position(start)
        goal = self.validate_position(goal)
        self.start, self.goal = start, goal
        return self.reset()

    def reset(self):
        self.position = self.start
        self.moves = 0
        self.trail = [self.start]
        return self.state()

    def move(self, direction):
        if direction not in self.DIRECTIONS:
            raise ValueError("Hướng di chuyển không hợp lệ.")
        if self.position == self.goal:
            return False
        dr, dc = self.DIRECTIONS[direction]
        target = (self.position[0] + dr, self.position[1] + dc)
        if self.generator.maze.get(target) != MazeGenerator.EMPTY:
            return False
        self.position = target
        self.moves += 1
        self.trail.append(target)
        return True

    def state(self):
        return {
            "start": self.start,
            "goal": self.goal,
            "position": self.position,
            "moves": self.moves,
            "won": self.position == self.goal,
        }
