# Online Code Editor

A browser-based IDE with an Ace editor frontend and a Node.js backend API that runs posted code with optional stdin.

## Features

- Language selector for JavaScript, Python, C, C++, and Java
- Code editor with syntax highlighting
- Stdin input panel
- Output panel with stdout, stderr, status, and execution time
- Local `/api/run` endpoint for code execution

## Run Locally

```bash
npm start
```

Then open:

```text
http://localhost:8080
```

JavaScript runs through the same Node.js runtime that starts the server. Python, C, C++, and Java require `py`/`python3`, `gcc`, `g++`, and `javac`/`java` to be installed and available in `PATH`.
