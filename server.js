const childProcess = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const os = require("os");
const path = require("path");

const PORT = process.env.PORT || 8080;
const ROOT = __dirname;
const RUN_TIMEOUT_MS = 5000;
const MAX_BODY_BYTES = 1024 * 1024;

const mimeTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8"
};

const languageConfigs = {
  javascript: {
    file: "main.js",
    run: (dir) => ({
      command: process.execPath,
      args: [path.join(dir, "main.js")]
    })
  },
  python: {
    file: "main.py",
    run: (dir) => {
      if (process.platform === "win32") {
        return { command: "py", args: ["-3", path.join(dir, "main.py")] };
      }

      return { command: "python3", args: [path.join(dir, "main.py")] };
    }
  },
  cpp: {
    file: "main.cpp",
    compile: (dir) => ({
      command: "g++",
      args: [path.join(dir, "main.cpp"), "-std=c++17", "-O2", "-o", executablePath(dir, "main")]
    }),
    run: (dir) => ({
      command: executablePath(dir, "main"),
      args: []
    })
  },
  c: {
    file: "main.c",
    compile: (dir) => ({
      command: "gcc",
      args: [path.join(dir, "main.c"), "-O2", "-o", executablePath(dir, "main")]
    }),
    run: (dir) => ({
      command: executablePath(dir, "main"),
      args: []
    })
  },
  java: {
    file: "Main.java",
    compile: (dir) => ({
      command: "javac",
      args: [path.join(dir, "Main.java")]
    }),
    run: (dir) => ({
      command: "java",
      args: ["-cp", dir, "Main"]
    })
  }
};

function executablePath(dir, name) {
  return path.join(dir, process.platform === "win32" ? `${name}.exe` : name);
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";

    request.on("data", (chunk) => {
      body += chunk;
      if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
        reject(new Error("Request body is too large."));
        request.destroy();
      }
    });

    request.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(new Error("Invalid JSON body."));
      }
    });

    request.on("error", reject);
  });
}

function runProcess(command, args, input, cwd) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const child = childProcess.spawn(command, args, {
      cwd,
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, RUN_TIMEOUT_MS);

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({
        ok: false,
        stdout,
        stderr: `${error.message}\nMake sure the required runtime or compiler is installed and available in PATH.`,
        exitCode: null,
        durationMs: Date.now() - startedAt
      });
    });

    child.on("close", (exitCode) => {
      clearTimeout(timer);
      resolve({
        ok: exitCode === 0 && !timedOut,
        stdout,
        stderr: timedOut ? `${stderr}\nProcess timed out after ${RUN_TIMEOUT_MS / 1000} seconds.`.trim() : stderr,
        exitCode,
        durationMs: Date.now() - startedAt
      });
    });

    child.stdin.end(input || "");
  });
}

async function executeCode(payload) {
  const language = String(payload.language || "").toLowerCase();
  const config = languageConfigs[language];

  if (!config) {
    return {
      ok: false,
      stdout: "",
      stderr: "Unsupported language.",
      durationMs: 0
    };
  }

  const tempDir = path.join(os.tmpdir(), `online-code-editor-${crypto.randomUUID()}`);
  fs.mkdirSync(tempDir, { recursive: true });
  fs.writeFileSync(path.join(tempDir, config.file), String(payload.code || ""), "utf8");

  try {
    let compileResult = null;

    if (config.compile) {
      const compileCommand = config.compile(tempDir);
      compileResult = await runProcess(compileCommand.command, compileCommand.args, "", tempDir);
      if (!compileResult.ok) {
        return compileResult;
      }
    }

    const runCommand = config.run(tempDir);
    const runResult = await runProcess(runCommand.command, runCommand.args, String(payload.stdin || ""), tempDir);
    if (compileResult) {
      runResult.durationMs += compileResult.durationMs;
    }

    return runResult;
  } finally {
    fs.rm(tempDir, { recursive: true, force: true }, () => {});
  }
}

function serveStatic(request, response) {
  const requestUrl = new URL(request.url, `http://${request.headers.host}`);
  const decodedPath = decodeURIComponent(requestUrl.pathname);
  const relativePath = decodedPath === "/" ? "index.html" : decodedPath.replace(/^\/+/, "");
  const filePath = path.resolve(ROOT, relativePath);

  if (!filePath.startsWith(ROOT)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store"
    });
    response.end(content);
  });
}

const server = http.createServer(async (request, response) => {
  if (request.method === "POST" && request.url === "/api/run") {
    try {
      const payload = await readJsonBody(request);
      const result = await executeCode(payload);
      sendJson(response, 200, result);
    } catch (error) {
      sendJson(response, 400, {
        ok: false,
        stdout: "",
        stderr: error.message,
        durationMs: 0
      });
    }
    return;
  }

  if (request.method === "GET" || request.method === "HEAD") {
    serveStatic(request, response);
    return;
  }

  response.writeHead(405, { "Content-Type": "text/plain; charset=utf-8" });
  response.end("Method not allowed");
});

server.listen(PORT, () => {
  console.log(`Online Code Editor running at http://localhost:${PORT}`);
});
