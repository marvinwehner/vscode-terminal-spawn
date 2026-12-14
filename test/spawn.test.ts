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
  assert.fail('Timed out waiting for ' + what);
}

const fileExists = (file: string) => fs.access(file).then(() => true, () => false);
// Windows PowerShell 5.1 writes redirected output as UTF-16, so the NUL bytes are dropped before matching.
const fileContains = (file: string, pattern: RegExp) => fs.readFile(file, 'utf8').then((text) => pattern.test(text.replace(/\0/g, '')), () => false);
// The shell keeps its working directory locked for a moment after the terminal is disposed.
const remove = (target: string) => fs.rm(target, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });

suite('spawnButton', () => {
  let dir: string;
  const terminals: vscode.Terminal[] = [];
  const sub = path.join(vscode.workspace.workspaceFolders![0].uri.fsPath, 'sub');

  setup(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'terminal-spawn-'));
  });

  teardown(async () => {
    terminals.splice(0).forEach((terminal) => terminal.dispose());
    await remove(sub);
    await remove(dir);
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
    const terminal = await run({ name: 'Default', command: 'echo ok > marker.txt', cwd: dir, overrideName: true }, path.join(dir, 'marker.txt'));
    assert.strictEqual(terminal.name, 'Default');
  });

  test('a profile or cwd of only spaces counts as not set', async () => {
    const marker = path.join(dir, 'marker.txt');
    const terminal = await run({ name: 'Blank', profile: '  ', cwd: ' ', command: 'echo ok > "' + marker + '"' }, marker);
    assert.strictEqual((terminal.creationOptions as vscode.TerminalOptions).shellPath, undefined);
    assert.strictEqual((terminal.creationOptions as vscode.TerminalOptions).cwd, undefined);
  });

  test('relative cwd resolves against the workspace folder', async () => {
    await fs.mkdir(sub);
    await run({ name: 'Relative', command: 'echo ok > marker.txt', cwd: 'sub' }, path.join(sub, 'marker.txt'));
  });

  test('PowerShell profile', async function () {
    if (process.platform !== 'win32') {
      return this.skip();
    }
    const terminal = await run({ name: 'PS', profile: 'PowerShell', command: 'Set-Content -Path marker.txt -Value $PSVersionTable.PSVersion', cwd: dir, overrideName: true }, path.join(dir, 'marker.txt'));
    assert.strictEqual(terminal.name, 'PS');
    assert.match((terminal.creationOptions as vscode.TerminalOptions).shellPath ?? '', /(pwsh|powershell)\.exe$/i);
  });

  test('Command Prompt profile', async function () {
    if (process.platform !== 'win32') {
      return this.skip();
    }
    const marker = path.join(dir, 'marker.txt');
    const terminal = await run({ name: 'CMD', profile: 'Command Prompt', command: 'echo %ComSpec%> marker.txt', cwd: dir }, marker);
    assert.match((terminal.creationOptions as vscode.TerminalOptions).shellPath ?? '', /cmd\.exe$/i);
    // The file exists before its content is written, so the content is waited for as well.
    await waitFor(() => fileContains(marker, /cmd\.exe/i), 'the content of ' + marker, 10000);
  });

  test('a program can set the terminal title unless overrideName is set', async function () {
    if (process.platform !== 'win32') {
      return this.skip();
    }
    // VS Code shows a title from the program for agent tools such as Claude Code, or when the template asks for it.
    const tabs = vscode.workspace.getConfiguration('terminal.integrated.tabs');
    await tabs.update('title', '${sequence}', vscode.ConfigurationTarget.Global);
    try {
      const command = 'title FromProgram & echo ok> marker.txt';
      const free = await run({ name: 'Free', profile: 'Command Prompt', command, cwd: dir }, path.join(dir, 'marker.txt'));
      await waitFor(() => /FromProgram/.test(free.name), 'the program to set the title', 10000);

      await fs.rm(path.join(dir, 'marker.txt'));
      const fixed = await run({ name: 'Fixed', profile: 'Command Prompt', command, cwd: dir, overrideName: true }, path.join(dir, 'marker.txt'));
      await new Promise((resolve) => setTimeout(resolve, 2000));
      assert.strictEqual(fixed.name, 'Fixed');
    } finally {
      await tabs.update('title', undefined, vscode.ConfigurationTarget.Global);
    }
  });

  test('Git Bash profile', async function () {
    if (!(await resolveProfile('Git Bash'))) {
      return this.skip();
    }
    await run({ name: 'Bash', profile: 'Git Bash', command: 'echo $BASH_VERSION > marker.txt', cwd: dir }, path.join(dir, 'marker.txt'));
  });

  test('execute false types the command without running it', async () => {
    const marker = path.join(dir, 'marker.txt');
    const terminal = await spawnButton({ name: 'TypeOnly', command: 'echo typed > ', cwd: dir, execute: false });
    assert.ok(terminal);
    terminals.push(terminal);
    // The button types an unfinished command. Only if it was not submitted can the rest complete it into one command.
    terminal.sendText('marker.txt');
    await waitFor(() => fileContains(marker, /typed/), 'the completed command to write ' + marker);
  });

  test('execute false refuses a command with line breaks', async () => {
    const before = vscode.window.terminals.length;
    await assert.rejects(() => spawnButton({ name: 'Lines', command: 'echo one\necho two', execute: false }), /line breaks/);
    assert.strictEqual(vscode.window.terminals.length, before);
  });

  test('profile command fallback returns the new terminal and renames it', async function () {
    if (process.platform !== 'win32') {
      return this.skip();
    }
    const marker = path.join(dir, 'marker.txt');
    const other = vscode.window.createTerminal('Bystander');
    terminals.push(other);
    // Each terminal is registered for cleanup as soon as it exists, also if the other call fails.
    const track = (terminal: vscode.Terminal | undefined) => (terminal && terminals.push(terminal), terminal);
    const [first, second] = await Promise.all([spawnWithProfileCommand('Command Prompt', 'Fallback 1').then(track), spawnWithProfileCommand('Command Prompt', 'Fallback 2').then(track)]);
    assert.ok(first && second, 'both terminals were created');
    assert.notStrictEqual(first, second);
    assert.ok(first !== other && second !== other);
    second.sendText('echo ok> "' + marker + '"');
    await waitFor(() => fileExists(marker), marker);
    await waitFor(() => first.name === 'Fallback 1' && second.name === 'Fallback 2', 'the terminals to be renamed', 5000);
    assert.strictEqual(other.name, 'Bystander');

    const unnamed = await spawnWithProfileCommand('Command Prompt', undefined).then(track);
    assert.ok(unnamed, 'a terminal without a fixed name was created');
    assert.ok(!/^Fallback/.test(unnamed.name));
  });

  test('unknown profile is reported as an error', async () => {
    await assert.rejects(() => spawnButton({ name: 'Missing', profile: 'No Such Profile' }), /No Such Profile/);
  });
});
