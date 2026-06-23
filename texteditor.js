const languageSelect = document.querySelector("#language");
const runButton = document.querySelector("#runButton");
const stdin = document.querySelector("#stdin");
const output = document.querySelector("#output");
const statusText = document.querySelector("#statusText");
const durationText = document.querySelector("#durationText");

const samples = {
  javascript: {
    mode: "javascript",
    code: `const input = require("fs").readFileSync(0, "utf8").trim();
const name = input || "World";

console.log(\`Hello, \${name}!\`);`
  },
  python: {
    mode: "python",
    code: `import sys

name = sys.stdin.read().strip() or "World"
print(f"Hello, {name}!")`
  },
  cpp: {
    mode: "c_cpp",
    code: `#include <iostream>
#include <string>
using namespace std;

int main() {
    string name;
    getline(cin, name);
    if (name.empty()) name = "World";
    cout << "Hello, " << name << "!" << endl;
    return 0;
}`
  },
  c: {
    mode: "c_cpp",
    code: `#include <stdio.h>
#include <string.h>

int main(void) {
    char name[128] = "World";
    if (fgets(name, sizeof(name), stdin)) {
        name[strcspn(name, "\\n")] = 0;
        if (name[0] == '\\0') {
            strcpy(name, "World");
        }
    }
    printf("Hello, %s!\\n", name);
    return 0;
}`
  },
  java: {
    mode: "java",
    code: `import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner scanner = new Scanner(System.in);
        String name = scanner.hasNextLine() ? scanner.nextLine() : "World";
        if (name.trim().isEmpty()) name = "World";
        System.out.println("Hello, " + name + "!");
    }
}`
  }
};

const editor = ace.edit("editor");
editor.setTheme("ace/theme/tomorrow_night");
editor.session.setMode("ace/mode/javascript");
editor.setOptions({
  enableBasicAutocompletion: true,
  enableLiveAutocompletion: true,
  fontSize: "15px",
  showPrintMargin: false,
  tabSize: 2,
  useSoftTabs: true
});

function setStatus(text, className) {
  statusText.textContent = text;
  statusText.className = className || "";
}

function setLanguage(language, shouldReplaceCode) {
  const sample = samples[language];
  editor.session.setMode(`ace/mode/${sample.mode}`);

  if (shouldReplaceCode) {
    editor.setValue(sample.code, -1);
  }
}

async function runCode() {
  const startedAt = performance.now();
  runButton.disabled = true;
  output.textContent = "Running...";
  durationText.textContent = "0 ms";
  setStatus("Running", "running");

  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        language: languageSelect.value,
        code: editor.getValue(),
        stdin: stdin.value
      })
    });

    const result = await response.json();
    const combinedOutput = [result.stdout, result.stderr].filter(Boolean).join("\n");
    output.textContent = combinedOutput || "(no output)";
    durationText.textContent = `${result.durationMs || Math.round(performance.now() - startedAt)} ms`;
    setStatus(result.ok ? "Completed" : "Failed", result.ok ? "success" : "error");
  } catch (error) {
    output.textContent = error.message || "Unable to run code.";
    durationText.textContent = `${Math.round(performance.now() - startedAt)} ms`;
    setStatus("Failed", "error");
  } finally {
    runButton.disabled = false;
  }
}

languageSelect.addEventListener("change", () => {
  setLanguage(languageSelect.value, true);
  setStatus("Ready");
  output.textContent = "Run code to see results here.";
  durationText.textContent = "0 ms";
});

runButton.addEventListener("click", runCode);

setLanguage(languageSelect.value, true);
