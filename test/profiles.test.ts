import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { findOnPath, listProfileNames, parseShells, resolveProfile } from '../src/profiles';

const isWindows = process.platform === 'win32';
const key = isWindows ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
// Any existing file can stand in for a shell, because resolving does not start it.
const shell = process.execPath;

suite('terminal profile resolution', () => {
  const configure = (value: unknown) => vscode.workspace.getConfiguration('terminal.integrated.profiles').update(key, value, vscode.ConfigurationTarget.Global);

  const reset = async () => {
    await configure(undefined);
    delete process.env.TERMINAL_SPAWN_TEST_SHELL;
  };

  // An aborted run can leave settings behind in the persisted test profile, so both ends reset.
  setup(reset);
  teardown(reset);

  test('parseShells names duplicates the way VS Code does', () => {
    const map = parseShells('# List of shells\n/bin/sh\n/bin/bash\n\n/usr/bin/bash # second\n/usr/local/bin/bash\n/bin/zsh\n');
    assert.deepStrictEqual(Object.keys(map), ['sh', 'bash', 'bash (2)', 'zsh']);
    assert.strictEqual(map.bash?.path, '/bin/bash');
    assert.strictEqual(map['bash (2)']?.path, '/usr/local/bin/bash');
  });

  test('configured paths are substituted and checked', async () => {
    process.env.TERMINAL_SPAWN_TEST_SHELL = shell;
    await configure({
      Substituted: { path: '${env:TERMINAL_SPAWN_TEST_SHELL}', args: ['-x'], icon: 'rocket', color: 'terminal.ansiGreen', env: { A: 'b' } },
      EmptyFirst: { path: ['${env:TERMINAL_SPAWN_TEST_UNSET}', path.join(os.tmpdir(), 'no-such-shell'), shell] },
      Directory: { path: os.tmpdir() },
      Missing: { path: path.join(os.tmpdir(), 'no-such-shell') },
      OnlyEmpty: { path: '${env:TERMINAL_SPAWN_TEST_UNSET}' },
      Hidden: null,
      UnknownSource: { source: 'Nothing' },
    });

    assert.deepStrictEqual(await resolveProfile('Substituted'), { shellPath: shell, shellArgs: ['-x'], env: { A: 'b' }, icon: 'rocket', color: 'terminal.ansiGreen' });
    assert.strictEqual((await resolveProfile('EmptyFirst'))?.shellPath, shell);
    for (const name of ['Directory', 'Missing', 'OnlyEmpty', 'Hidden', 'UnknownSource', 'Not Configured']) {
      assert.strictEqual(await resolveProfile(name), undefined, name);
    }
    const names = await listProfileNames();
    assert.ok(names.includes('Substituted') && names.includes('EmptyFirst'));
    assert.ok(!names.includes('Directory') && !names.includes('Missing'));
  });

  test('a bare command name is found on PATH', async () => {
    await configure({ Bare: { path: isWindows ? 'cmd' : 'sh' } });
    const resolved = await resolveProfile('Bare');
    assert.ok(resolved && path.isAbsolute(resolved.shellPath), 'resolved to an absolute path');
    assert.match(path.basename(resolved.shellPath), /^(cmd\.exe|sh)$/i);
  });

  test('a string for the arguments is only kept on Windows', async () => {
    await configure({ StringArgs: { path: shell, args: '-x -y' } });
    assert.strictEqual((await resolveProfile('StringArgs'))?.shellArgs, isWindows ? '-x -y' : undefined);
  });

  test('a configured null hides a detected profile', async function () {
    if (!isWindows) {
      return this.skip();
    }
    // "Windows PowerShell" is not part of the default setting value, so it only comes from the detection.
    assert.match((await resolveProfile('Windows PowerShell'))?.shellPath ?? '', /powershell\.exe$/i);
    assert.ok((await listProfileNames()).includes('Windows PowerShell'));
    await configure({ 'Windows PowerShell': null });
    assert.strictEqual(await resolveProfile('Windows PowerShell'), undefined);
    assert.ok(!(await listProfileNames()).includes('Windows PowerShell'));
  });

  test('profiles in locations that other users can write to are left to VS Code', async function () {
    if (!isWindows) {
      return this.skip();
    }
    for (const name of ['Cygwin', 'bash (MSYS2)', 'Cmder']) {
      assert.strictEqual(await resolveProfile(name), undefined, name);
    }
  });

  test('the alias of a Store app counts as an executable', async function () {
    const dir = path.join(process.env.LOCALAPPDATA ?? '', 'Microsoft', 'WindowsApps');
    const alias = isWindows ? (await fs.readdir(dir).catch(() => [] as string[])).find((file) => file.endsWith('.exe')) : undefined;
    if (!alias) {
      return this.skip();
    }
    await configure({ Alias: { path: path.join(dir, alias) } });
    assert.strictEqual((await resolveProfile('Alias'))?.shellPath, path.join(dir, alias));
  });

  test('the PATH search uses PATHEXT and skips directories and relative entries', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'terminal-spawn-path-'));
    try {
      const file = path.join(dir, isWindows ? 'tool.cmd' : 'tool');
      await fs.writeFile(file, '');
      await fs.mkdir(path.join(dir, isWindows ? 'folder.cmd' : 'folder'));
      const env = (searchPath: string) => ({ PATH: searchPath, PATHEXT: '.EXE;.CMD' });

      assert.strictEqual((await findOnPath('tool', env(dir)))?.toLowerCase(), file.toLowerCase());
      assert.strictEqual(await findOnPath('folder', env(dir)), undefined);
      assert.strictEqual(await findOnPath('missing', env(dir)), undefined);

      const relative = path.relative(process.cwd(), dir);
      // Without the check, the relative entry would lead to the same file through the current directory.
      if (!path.isAbsolute(relative)) {
        assert.strictEqual(await findOnPath('tool', env(relative)), undefined);
      }
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
});
