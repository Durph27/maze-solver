import random
from math import ceil


class MazeGenerator:
    EMPTY = 0
    WALL = 1
    NORTH, SOUTH, EAST, WEST = "n", "s", "e", "w"

    def __init__(self, width: int, height: int):
        if width < 3 or height < 3 or width % 2 == 0 or height % 2 == 0:
            raise ValueError("width and height must be odd numbers of at least 3")

        self.width = width
        self.height = height
        self.maze: dict[tuple[int, int], int] = {}
        self.has_visited: set[tuple[int, int]] = set()

    def generate(self, loop_ratio: float = 0.0) -> dict[tuple[int, int], int]:
        """Create a maze, then open a fraction of eligible internal walls."""
        if type(loop_ratio) not in (int, float) or not 0 <= loop_ratio <= 1:
            raise ValueError("Tỷ lệ phá tường phải là số từ 0 đến 1.")
        self.maze.clear()
        self.has_visited = {(1, 1)}
        self._initial_maze()
        self._visit(1, 1)
        if loop_ratio:
            self._open_random_walls(loop_ratio)
        return self.maze

    def _open_random_walls(self, loop_ratio: float) -> None:
        """Connect adjacent rooms, keeping border walls and corner posts intact."""
        candidates = []
        for row in range(1, self.height - 1):
            for col in range(1, self.width - 1):
                if self.maze[(row, col)] != self.WALL or row % 2 == col % 2:
                    continue
                vertical = (
                    self.maze[(row - 1, col)] == self.EMPTY
                    and self.maze[(row + 1, col)] == self.EMPTY
                )
                horizontal = (
                    self.maze[(row, col - 1)] == self.EMPTY
                    and self.maze[(row, col + 1)] == self.EMPTY
                )
                if vertical or horizontal:
                    candidates.append((row, col))

        count = ceil(len(candidates) * loop_ratio)
        for cell in random.sample(candidates, count):
            self.maze[cell] = self.EMPTY

    def _initial_maze(self) -> None:
        for x in range(self.height):
            for y in range(self.width):
                self.maze[(x, y)] = self.WALL

    def _visit(self, x: int, y: int) -> None:
        """Carve passages using iterative DFS with backtracking."""
        self.maze[(x, y)] = self.EMPTY
        stack = [(x, y)]
        while stack:
            x, y = stack[-1]
            unvisited_neighbors = []
            # NORTH: row decreases
            if x > 1 and (x - 2, y) not in self.has_visited:
                unvisited_neighbors.append(self.NORTH)

            # SOUTH: row increases
            if x < self.height - 2 and (x + 2, y) not in self.has_visited:
                unvisited_neighbors.append(self.SOUTH)

            # WEST: column decreases
            if y > 1 and (x, y - 2) not in self.has_visited:
                unvisited_neighbors.append(self.WEST)

            # EAST: column increases
            if y < self.width - 2 and (x, y + 2) not in self.has_visited:
                unvisited_neighbors.append(self.EAST)

            if not unvisited_neighbors:
                stack.pop()
                continue

            next_intersection = random.choice(unvisited_neighbors)
            if next_intersection == self.NORTH:
                next_x, next_y = x - 2, y
                self.maze[(x - 1, y)] = self.EMPTY
            elif next_intersection == self.SOUTH:
                next_x, next_y = x + 2, y
                self.maze[(x + 1, y)] = self.EMPTY
            elif next_intersection == self.WEST:
                next_x, next_y = x, y - 2
                self.maze[(x, y - 1)] = self.EMPTY
            else:
                next_x, next_y = x, y + 2
                self.maze[(x, y + 1)] = self.EMPTY

            self.has_visited.add((next_x, next_y))
            self.maze[(next_x, next_y)] = self.EMPTY
            stack.append((next_x, next_y))


if __name__ == "__main__":
    WIDTH, HEIGHT = 31, 31
    generator = MazeGenerator(31, 31)
    maze = generator.generate()
    for x in range(HEIGHT):
        for y in range(WIDTH):
            if maze[(x, y)] == MazeGenerator.EMPTY:
                print("  ", end="")
            else:
                print("██", end="")
        print()
