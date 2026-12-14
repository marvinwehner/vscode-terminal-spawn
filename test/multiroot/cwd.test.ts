import * as assert from 'assert';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';
import { resolveCwd } from '../../src/cwd';

function assertSamePath(actual: string | null | undefined, expected: string): void {
  assert.ok(actual, 'a path was resolved');
  assert.strictEqual(path.normalize(actual).toLowerCase(), path.normalize(expected).toLowerCase());
}

suite('resolveCwd in a multi-root workspace', () => {
  const root = path.dirname(vscode.workspace.workspaceFile!.fsPath);

  test('the fixture workspace has two folders', () => {
    assert.deepStrictEqual(vscode.workspace.workspaceFolders!.map((folder) => folder.name), ['alpha', 'beta']);
  });

  test('${workspaceFolder:Name} selects a folder by name', async () => {
    assertSamePath(await resolveCwd('${workspaceFolder:beta}'), path.join(root, 'beta'));
    assertSamePath(await resolveCwd('${workspaceFolder:alpha}/src'), path.join(root, 'alpha', 'src'));
  });

  test('a relative path resolves against the folder of the .code-workspace file', async () => {
    assertSamePath(await resolveCwd('beta/src'), path.join(root, 'beta', 'src'));
  });

  test('${userHome} and absolute paths are kept', async () => {
    assertSamePath(await resolveCwd('${userHome}'), os.homedir());
    assertSamePath(await resolveCwd(os.tmpdir()), os.tmpdir());
  });

  test('an unknown folder name is an error', async () => {
    await assert.rejects(() => resolveCwd('${workspaceFolder:gamma}'), /no folder named "gamma"/);
  });
});
