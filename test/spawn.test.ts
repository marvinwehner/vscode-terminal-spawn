import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { resolveProfile } from '../src/profiles';
import { spawnButton, spawnWithProfileCommand } from '../src/spawn';

async function waitFor(check: () => Promise<boolean> | boolean, what: string, timeoutMs = 40000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.fail(`Timed out waiting for ${what}`);
}

const fileExists = (file: string) => fs.access(file).then(() => true, () => false);

suite('spawnButton', () => {
  let dir: string;
  const terminals: vscode.Terminal[] = [];
  const sub = path.join(vscode.workspace.workspaceFolders![0].uri.fsPath, 'sub');

  setup(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'terminal-spawn-'));
  });

  teardown(async () => {
    terminals.splice(0).forEach((terminal) => terminal.dispose());
    // The shell keeps its cwd locked for a moment after the terminal is disposed.
    await fs.rm(sub, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  });

  async function run(button: Parameters<typeof spawnButton>[0], marker: string): Promise<vscode.Terminal> {
    const terminal = await spawnButton(button);
    assert.ok(terminal, 'a terminal was created');
    terminals.push(terminal);
    await waitFor(() => fileExists(marker), marker);
    assert.strictEqual(vscode.window.activeTerminal, terminal);
    return terminal;
  }

  test('default profile runs the command in an absolute cwd', async () => {
    const terminal = await run({ name: 'Default', command: 'echo ok > marker.txt', cwd: dir }, path.join(dir, 'marker.txt'));
    assert.strictEqual(terminal.name, 'Default');
  });

  test('relative cwd resolves against the workspace folder', async () => {
    await fs.mkdir(sub);
    await run({ name: 'Relative', command: 'echo ok > marker.txt', cwd: 'sub' }, path.join(sub, 'marker.txt'));
  });

  test('PowerShell profile', async function () {
    if (process.platform !== 'win32') {
      return this.skip();
    }
    const terminal = await run({ name: 'PS', profile: 'PowerShell', command: 'Set-Content -Path marker.txt -Value $PSVersionTable.PSVersion', cwd: dir }, path.join(dir, 'marker.txt'));
    assert.strictEqual(terminal.name, 'PS');
    assert.match((terminal.creationOptions as vscode.TerminalOptions).shellPath ?? '', /(pwsh|powershell)\.exe$/i);
  });

  test('Command Prompt profile', async function () {
    if (process.platform !== 'win32') {
      return this.skip();
    }
    const terminal = await run({ name: 'CMD', profile: 'Command Prompt', command: 'echo %ComSpec%> marker.txt', cwd: dir }, path.join(dir, 'marker.txt'));
    assert.match((terminal.creationOptions as vscode.TerminalOptions).shellPath ?? '', /cmd\.exe$/i);
    assert.match(await fs.readFile(path.join(dir, 'marker.txt'), 'utf8'), /cmd\.exe/i);
  });

  test('Git Bash profile', async function () {
    if (!(await resolveProfile('Git Bash'))) {
      return this.skip();
    }
    await run({ name: 'Bash', profile: 'Git Bash', command: 'echo $BASH_VERSION > marker.txt', cwd: dir }, path.join(dir, 'marker.txt'));
  });

  test('execute false types the command without running it', async () => {
    const terminal = await spawnButton({ name: 'TypeOnly', command: 'echo ok > marker.txt', cwd: dir, execute: false });
    assert.ok(terminal);
    terminals.push(terminal);
    await new Promise((resolve) => setTimeout(resolve, 5000));
    assert.strictEqual(await fileExists(path.join(dir, 'marker.txt')), false);
  });

  test('profile command fallback returns the new terminal and renames it', async function () {
    if (process.platform !== 'win32') {
      return this.skip();
    }
    const marker = path.join(dir, 'marker.txt');
    const terminal = await spawnWithProfileCommand('Command Prompt', 'Fallback');
    assert.ok(terminal, 'a terminal was created');
    terminals.push(terminal);
    terminal.sendText(`echo ok> "${marker}"`);
    await waitFor(() => fileExists(marker), marker);
    await waitFor(() => terminal.name === 'Fallback', 'the terminal to be renamed', 5000);
  });

  test('unknown profile is reported as an error', async () => {
    await assert.rejects(() => spawnButton({ name: 'Missing', profile: 'No Such Profile' }), /No Such Profile/);
  });
});
