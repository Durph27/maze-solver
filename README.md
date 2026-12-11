# Maze Lab

Game mê cung với giao diện web tiếng Việt và logic Python. Không cần cài thêm thư viện.

## Chạy game

Yêu cầu Python 3.10 trở lên. Trong thư mục `maze-solver`, chạy:

```powershell
python server.py
```

Mở [http://127.0.0.1:8765](http://127.0.0.1:8765). Dùng `Ctrl+C` để dừng.
Nếu cổng đang được sử dụng, chạy `python server.py --port 8001` và mở cổng tương ứng.

## Cách chơi

- Bấm kích thước trên thanh công cụ để chọn chiều rộng/cao lẻ từ 3 đến 151, tính cả tường bao. Nút mũi tên xoay tạo mê cung mới.
- Trong menu kích thước, chỉnh **Phá tường** rồi bấm **Tạo**. Tỷ lệ này cũng được giữ khi chọn kích thước nhanh hoặc tạo màn mới.
- Bấm biểu tượng chấm tròn (xuất phát) hoặc lá cờ (đích), rồi chọn ô đường đi. Di chuột lên nút để xem tọa độ `(hàng, cột)`, bắt đầu từ 0.
- **Tự chơi:** dùng phím mũi tên, WASD hoặc nút điều hướng để đưa chấm vàng đến lá cờ. **Chơi lại** giữ nguyên mê cung và hai điểm đã chọn.
- **Máy giải:** chọn BFS, DFS, A* hoặc Greedy; chạy, tạm dừng, duyệt từng ô và thay đổi tốc độ minh họa.
- Theo dõi số bước, số ô đã duyệt và thời gian. Thời gian tìm kiếm không bao gồm animation.

Mê cung được tạo bằng DFS dùng stack. Mặc định **Phá tường = 0%**, giữa hai ô đường
chỉ có một đường đi đơn nên các thuật toán tìm cùng đường đi.
Khi tỷ lệ lớn hơn 0, game mở ngẫu nhiên một phần tường hợp lệ bên trong để tạo vòng lặp,
giữ nguyên tường bao và các trụ ở góc ô. BFS/A* vẫn tìm đường ngắn nhất;
DFS/Greedy có thể tìm đường dài hơn, tùy hai điểm được chọn.
Số tường mở được làm tròn lên; nếu không có tường phù hợp (như mê cung 3×N), không mở thêm tường.
Nếu xuất phát trùng đích (bao gồm mê cung 3×3), màn chơi được tính là đã hoàn thành với 0 bước.

Server chỉ lắng nghe trên máy cục bộ. Mỗi tab có một phiên riêng trong bộ nhớ;
khởi động lại server sẽ xóa các phiên. Server giữ tối đa 32 mê cung gần nhất.

## Các file chính

| File | Vai trò |
| --- | --- |
| `maze.py` | Sinh mê cung bằng DFS dùng stack và set |
| `solver.py` | BFS, DFS, A*, Greedy và kết quả có thứ tự duyệt |
| `game.py` | Chọn hai điểm, kiểm tra di chuyển, đếm bước, thắng và reset |
| `server.py` | Chạy web server và các API bằng thư viện chuẩn Python |
| `static/` | Giao diện HTML/CSS/JavaScript, không có bước build |
| `tests/` | Kiểm thử bộ tạo, thuật toán, luật chơi và API |

## API logic tìm đường

`MazeGenerator(width, height).generate(loop_ratio=0.15)` mở ngẫu nhiên 15% số tường
hợp lệ sau khi tạo mê cung. `loop_ratio` nhận số từ 0 đến 1, mặc định là 0.
API `POST /api/maze` nhận cùng trường `loop_ratio` và trả lại tỷ lệ đã áp dụng.

Các hàm `solve_bfs()`, `solve_dfs()`, `solve_astar()` và `solve_greedy_bfs()`
vẫn nhận `start`, `goal` và trả về danh sách tọa độ. Hàm
`search(start, goal, algorithm)` trả thêm `visited_order`, `elapsed_ms` và `found`.
`algorithm` nhận `bfs`, `dfs`, `astar` hoặc `greedy`.

## Cấu trúc dữ liệu

### Mê cung

Mê cung được lưu trong dictionary:

```python
maze: dict[tuple[int, int], int]
```

- Key là tọa độ `(row, column)`, ví dụ `(1, 2)`.
- Value là trạng thái của ô:
  - `MazeGenerator.EMPTY` (`0`): có thể đi qua.
  - `MazeGenerator.WALL` (`1`): tường, không được đi qua.

Kích thước mê cung được lấy từ `self.height` và `self.width`.

### Vị trí và đường đi

Một vị trí có dạng:

```python
tuple[int, int]  # (row, column)
```

Đường đi có dạng:

```python
list[tuple[int, int]]
```

Ví dụ:

```python
[(1, 1), (1, 2), (2, 2)]
```

### Các cấu trúc hỗ trợ

- `get_neighbors(pos)`: trả về các ô trống kề với `pos` theo bốn hướng
  Bắc, Nam, Tây, Đông. Khi thêm hàng xóm, phải dùng
  `neighbors.append((nx, ny))`.
- `visited`: `set` lưu các ô đã duyệt, giúp tránh duyệt lặp.
- `came_from`: `dict` lưu ô trước đó của mỗi ô, dùng để dựng lại đường đi
  bằng `reconstruct_path()`.
- BFS dùng `queue` (`collections.deque`).
- DFS dùng `stack` (`list`).
- A* dùng `heapq`, cùng với `g_score` và khoảng cách Manhattan từ
  `heuristic()`.

## Quy ước

- Nếu `start` hoặc `goal` là tường/không tồn tại, trả về `[]`.
- Riêng `search()` báo `ValueError` nếu hai điểm hoặc thuật toán không hợp lệ;
  không tìm được đường trên đầu vào hợp lệ thì `found=False` và `path=[]`.
- Tái sử dụng `get_neighbors()`, `heuristic()` và `reconstruct_path()`.

## Kiểm tra

Chạy từ thư mục `maze-solver`:

```powershell
python -m unittest discover -s tests -t . -v
```

Lint và định dạng Python/notebook bằng Ruff:

```powershell
python -m venv .venv
.venv/Scripts/python.exe -m pip install ruff==0.17.7
.venv/Scripts/python.exe -m ruff check --select E4,E7,E9,F,I,UP --target-version py310 .
.venv/Scripts/python.exe -m ruff format --check --target-version py310 --line-length 88 .
```

Để tự định dạng lại, chạy `.venv/Scripts/python.exe -m ruff format --target-version py310 --line-length 88 .`.

## References
[Must-read: Maze data structure](https://l.facebook.com/l.php?u=https%3A%2F%2Finventwithpython.com%2Frecursion%2Fchapter11.html%3Ffbclid%3DIwZXh0bgNhZW0CMTAAcGRvZgVicmlkETFrbU16akhhRVlQS1RJUjEyc3J0YwZhcHBfaWQQMjIyMDM5MTc4ODIwMDg5MgABHpHhc5lKgT_33UNkUeIQsuew9uXBSXhnFbJ-PADMJG0bIJ2trLEjCsCuv7Wb_aem_5iYhF09vq4SJc2Ij3icYrQ&h=AUDtJliyq3t0VevRarivAYTT5BZPEtlqe1Z-H4N4nEcd6cFCFor9UzNilkMkaFSnpYs9G4KKQlSFYvOCsuzTnqeAQ3CsYqkUnjBFX6ml9-SYpQnJS7h6WdMPapKQRJeThoj9EA)

[Wikipedia](https://l.facebook.com/l.php?u=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FMaze_generation_algorithm%3Ffbclid%3DIwZXh0bgNhZW0CMTAAcGRvZgVicmlkETFrbU16akhhRVlQS1RJUjEyc3J0YwZhcHBfaWQQMjIyMDM5MTc4ODIwMDg5MgABHiiHh-XzgUsWkwJaAW3o7MxTtGKCy9hcMtmd1RJopyKl8lbrtOdC9EzHTNS2_aem__O29BXxQ1uL8GrjZgsw88A%23Recursive_backtracker&h=AUDtJliyq3t0VevRarivAYTT5BZPEtlqe1Z-H4N4nEcd6cFCFor9UzNilkMkaFSnpYs9G4KKQlSFYvOCsuzTnqeAQ3CsYqkUnjBFX6ml9-SYpQnJS7h6WdMPapKQRJeThoj9EA)

[LMS](https://lms.hust.edu.vn/pluginfile.php/87772/mod_resource/content/1/L4-Tim%20kiem%20voi%20tri%20thu%20bo%20sung.pdf)
