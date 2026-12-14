import { defineConfig } from '@vscode/test-cli';

const mocha = { ui: 'tdd', timeout: 60000 };

export default defineConfig([
  { label: 'single-folder', files: 'out/test/*.test.js', workspaceFolder: './test/fixtures/workspace', mocha },
  { label: 'multi-root', files: 'out/test/multiroot/*.test.js', workspaceFolder: './test/fixtures/multiroot/multi.code-workspace', mocha },
]);
