# Chat-GP-Teen Coding 🐍

Welcome to **Chat-GP-Teen Coding**! This repository is a hands-on workspace for students to practice and grow their Python programming skills by building small, fun, and practical projects.

---

## 🎯 Goals

- Practice core Python concepts by writing real, runnable code
- Build problem-solving and debugging confidence step by step
- Learn good coding habits: readable code, clear comments, and organizing projects
- Get comfortable using Git and GitHub to save and share work

---

## 🛠 Getting Started

### 1. Check Your Python Installation
Make sure Python 3 is installed on your computer:

```bash
python3 --version
```

> If Python is not installed, download the latest Python 3 release from [python.org](https://www.python.org/downloads/).

### 2. Clone the Repository
```bash
git clone https://github.com/xiaodongf/chat-gp-teen-coding.git
cd chat-gp-teen-coding
```

### 3. Run a Python Script
To run any project script:

```bash
python3 path/to/your_script.py
```

*(Optional)* If a project uses extra packages, create a virtual environment first:

```bash
python3 -m venv .venv
source .venv/bin/activate   # macOS / Linux
# .venv\Scripts\activate    # Windows
pip install -r requirements.txt
```

---

## 📁 Suggested Project Structure

Keep each small project in its own folder so things stay tidy and easy to find:

```text
chat-gp-teen-coding/
├── README.md
└── projects/
    ├── 01-number-guessing-game/
    │   ├── main.py
    │   └── README.md
    ├── 02-todo-cli/
    │   ├── main.py
    │   └── README.md
    └── ...
```

*(If multiple students are sharing the repo, you can also organize by student name, e.g. `students/<your-name>/<project-name>/`.)*

---

## 💡 Small Project Ideas

### Starter (Variables, Conditionals, Loops)
- **Number Guessing Game** — Computer picks a random number; give hints (`too high` / `too low`) and track attempts.
- **Rock, Paper, Scissors** — Play best-of-5 against the computer and keep score.
- **Tip & Split Calculator** — Calculate tip percentages and split bills among friends.
- **Mad Libs Generator** — Prompt the user for words and print a funny story.

### Intermediate (Functions, Lists, Dictionaries, Files)
- **Quiz App** — Store questions and answers in a dictionary or JSON file and calculate final scores.
- **To-Do List Manager** — Add, complete, and remove tasks saved to a local `.txt` or `.json` file.
- **Password Generator & Strength Checker** — Generate random passwords and check length/character variety.
- **Word Counter / Text Analyzer** — Read a text file and count words, lines, and most common words.

### Challenge (APIs, Games, Automation)
- **Hangman / Wordle Clone** — Terminal word game with ASCII art and letter tracking.
- **Weather or Trivia CLI** — Fetch live data from a public API using `requests` or `urllib`.
- **Simple Expense Tracker** — Log daily spending by category and summarize totals.
- **Mini Text Adventure** — Interactive story with rooms, inventory, and choices.

---

## 📝 Student Coding & Git Notes

- **Start small:** Get a basic version working first, then add features one at a time.
- **Test often:** Run your program after every small change so bugs are easy to spot.
- **Write clear code:** Use descriptive variable names (like `player_score` instead of `x`) and short comments explaining *why* something is done.
- **Save your progress with Git:**
  ```bash
  git status
  git add .
  git commit -m "Add number guessing game"
  git push
  ```
- **Avoid committing temporary files:** Don't commit `__pycache__/`, `.venv/`, or API keys/passwords.
