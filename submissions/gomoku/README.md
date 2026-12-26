# Student Gomoku Strategy Submissions (GitHub)

Students using **Antigravity** with this repository upload their Gomoku AI here!

## How to Submit (Zero Merge Conflicts!)

1. **Pull latest changes** first (`git pull --rebase`).
2. **Create your own uniquely named file** in this folder:
   `submissions/gomoku/<your_name>_strategy.py`
   *(Example: `submissions/gomoku/alice_strategy.py` — do NOT edit other students' files or `public/curriculum/...` starter templates!)*
3. **Inherit from `BaseStrategy`** and implement `get_student_name()` and `score_board(board, player)`:

```python
from gomoku.board import BLACK, EMPTY, WHITE, Board
from gomoku.strategy import BaseStrategy


class AliceStrategy(BaseStrategy):
    def get_student_name(self) -> str:
        return "Alice"

    def score_board(self, board: Board, player: int) -> float:
        if board.check_winner() == player:
            return 1_000_000.0
        return 0.0
```

4. **Validate before pushing**:
   ```bash
   python3 scripts/check_gomoku_submissions.py
   ```
5. **Commit & push only your file** (or ask Antigravity: *"commit and push my gomoku strategy"*):
   ```bash
   git pull --rebase
   git add submissions/gomoku/<your_name>_strategy.py
   git commit -m "Add <your_name> Gomoku strategy"
   git push
   ```

Every `.py` file committed in `submissions/gomoku/` is **automatically discovered** by the **Gomoku Arena** UI (`Human vs. AI`, `Strategy vs. Strategy`, and `Class Tournament`) when anyone runs `npm run dev` or visits the GitHub Pages site!
