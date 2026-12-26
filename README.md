# Chat-GP-Teen Python Studio 🐍

An extensible, **Google Colab-style in-browser Python notebook playground** built for students to practice Python coding skills—from small single-notebook exercises to medium multi-file apps and large modular capstones—with **multi-student workspaces, versioned submissions, post-submit editing, and instructor review**.

---

## ✨ Key Features

- **Colab-Style In-Browser Python Runtime (Pyodide Web Worker)**
  - Runs real Python 3.12 via WebAssembly directly in the browser (no installs, no backend required).
  - Persistent session state across cells (`[1]`, `[2]`, …), `Shift + Enter` execution, AST last-expression rich display (`pandas` HTML tables, `matplotlib` inline PNG charts), and student-friendly error hints.
  - **Inline `input()` & Non-Destructive `Stop` (`KeyboardInterrupt`)** powered by `SharedArrayBuffer` (enabled on static hosts via `public/coi-serviceworker.js` and Vite COOP/COEP headers).
- **Scales Seamlessly: Small → Medium → Large Projects**
  - **Track A (Small Tasks)**: Clean single-`.ipynb` Colab experience (File Explorer tucked away by default).
  - **Track B (Medium Multi-File)**: Virtual filesystem (`/workspace`), collapsible File Explorer, tabbed `.py`/`.csv`/`.json` editing, automatic module reload on `.py` edits, and `pandas` + `matplotlib` support.
  - **Track C (Large Capstones)**: Nested Python package trees (`engine/`, `data/`, `tests/`), built-in `tests/` runner, live **Variables** inspector, named **Snapshots**, and `.ipynb` / `.zip` import & export.
- **Multi-Student Workspaces, Submit & Edit Anytime**
  - Switch or create student & instructor profiles (with optional PIN).
  - Every student gets isolated IndexedDB workspaces, immutable versioned submissions (`v1`, `v2`, …), post-submit edit tracking (`Edited after v1` → `Update Submission v2`), and one-click revision restore.
  - **Instructor Review Dashboard**: Students × Projects matrix, live runnable copies of student work, written feedback shown directly in the student's workspace, and portable Class JSON backup export/import.
- **Extensible Architecture**
  - Pluggable `KernelAdapter` (`src/core/kernel/KernelAdapter.ts`) for adding remote Jupyter/Docker kernels later.
  - Pluggable `PlatformDataProvider` (`src/core/storage/StorageProvider.ts`) for wiring in Firebase (Auth + Firestore) or FastAPI + SQLite cloud sync without changing UI code.
  - Manifest-driven curriculum (`public/curriculum/catalog.json`) + load external `.ipynb` files via `?ipynb=<raw-url>`.

---

## 🚀 Running Locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

### Production Build & GitHub Pages Deploy

```bash
npm run build
npm run preview
```

A GitHub Actions workflow is included in [.github/workflows/deploy.yml](.github/workflows/deploy.yml) to build and deploy automatically to **GitHub Pages** on push to `main`.

### Student Project Kickoff Deck

An interactive 12-slide presentation covering how to start in **Antigravity** with this shared GitHub repo, build a Gomoku `BaseStrategy`, debug with the Score Heatmap, validate & push without merge conflicts, and compete in the Class Tournament is available at [public/slides/student-guide-deck.html](public/slides/student-guide-deck.html) (live at `./slides/student-guide-deck.html` when served, and print-ready to PDF via `Print / PDF`).

### Submitting Student Code via Antigravity & GitHub (Zero Merge Conflicts)

- **Gomoku Strategies**: Save your own uniquely named file under `submissions/gomoku/<your_name>_strategy.py` (inheriting from `BaseStrategy` with `get_student_name()` and `score_board(board, player)`).
  - Validate before pushing: `python3 scripts/check_gomoku_submissions.py`
  - Every `.py` file committed under `submissions/gomoku/` is **automatically discovered** by the Gomoku Arena (`Human vs. AI`, `Strategy vs. Strategy`, and `Class Tournament`)!
- **Other Tasks (`01`–`11`)**: Save completed notebooks/files under `submissions/tasks/<your_name>/<project-id>/`.
- **Golden Git rule**: Always `git pull --rebase` before pushing and only commit your own submission file(s).

---

## 📚 Built-In Curriculum

| Track | Projects |
|---|---|
| **Track A — Small Tasks** | `01` Story Generator, `02` Snack & Bill Splitter, `03` Number Guessing Game, `04` Rock Paper Scissors, `05` Password Toolkit, `06` Flashcard Quiz, `07` Caesar Cipher, `08` Word Frequency Analyzer |
| **Track B — Medium Multi-File** | `09` Personal Expense Tracker (`tracker.py`, JSON, tests), `10` Sports Data Explorer (`analysis.py`, `data/stats.csv`, `pandas` + `matplotlib`, tests) |
| **Track C — Large Capstone** | `11` Modular Text RPG Engine (`engine/`, `data/rooms.json`, `play.ipynb`, `tests/`), `12` Gomoku Strategy Arena (`BaseStrategy`, Human vs. AI + Score Heatmap, Strategy Upload & Round-Robin Class Tournament) + Blank Project Templates |

---

## 🛠 Authoring a New Project

1. Create a folder under `public/curriculum/projects/<project-id>/` with your `.ipynb` notebook and any `.py`, `.csv`, `.json`, or `tests/test_*.py` files.
2. Add an entry to `public/curriculum/catalog.json` specifying `id`, `title`, `trackId`, `tier`, `packages`, `entryNotebook`, `files`, and `basePath`.
3. Refresh the app — the new project appears automatically in the catalog and Instructor Dashboard.
