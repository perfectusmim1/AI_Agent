import { File } from './types';

export const MODELS = {
  TEXT_FAST: 'models/gemini-2.5-flash',
  TEXT_THINK: 'models/gemini-3-pro-preview'
};

export const INITIAL_FILES: Record<string, File> = {
  'index.html': {
    name: 'index.html',
    language: 'html',
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SpieM App</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <div class="app-container">
    <h1>Welcome to SpieM</h1>
    <p>AI-Powered HTML/CSS/JS Workspace</p>
    <div class="card">
      <p>Click the button to test interactions:</p>
      <button id="actionBtn">Click Me</button>
      <p id="output"></p>
    </div>
  </div>
  <script src="script.js"></script>
</body>
</html>`
  },
  'style.css': {
    name: 'style.css',
    language: 'css',
    content: `body {
  font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
  background-color: #0f172a;
  color: #e2e8f0;
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100vh;
  margin: 0;
}

.app-container {
  text-align: center;
  background: #1e293b;
  padding: 2rem;
  border-radius: 1rem;
  box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.1);
  border: 1px solid #334155;
}

h1 {
  color: #38bdf8;
  margin-bottom: 0.5rem;
}

.card {
  background: #0f172a;
  padding: 1.5rem;
  border-radius: 0.5rem;
  margin-top: 1.5rem;
}

button {
  background-color: #3b82f6;
  color: white;
  border: none;
  padding: 10px 24px;
  border-radius: 6px;
  cursor: pointer;
  font-weight: 600;
  transition: all 0.2s;
}

button:hover {
  background-color: #2563eb;
  transform: translateY(-1px);
}

button:active {
  transform: translateY(0);
}

#output {
  margin-top: 1rem;
  font-family: monospace;
  color: #4ade80;
  min-height: 1.5em;
}`
  },
  'script.js': {
    name: 'script.js',
    language: 'javascript',
    content: `const btn = document.getElementById('actionBtn');
const output = document.getElementById('output');

btn.addEventListener('click', () => {
  output.textContent = 'Interaction successful! ' + new Date().toLocaleTimeString();
  btn.textContent = 'Clicked!';
  
  // Reset after 2 seconds
  setTimeout(() => {
    btn.textContent = 'Click Me';
  }, 2000);
});`
  }
};