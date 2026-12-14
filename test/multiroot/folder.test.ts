import * as assert from 'assert';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as vscode from 'vscode';
import { addButton, deleteButton, findEntry, readButtons } from '../../src/config';
import { resolveCwd } from '../../src/cwd';
import { spawnButton } from '../../src/spawn';
import { ButtonTreeProvider } from '../../src/treeView';
import { ButtonTarget } from '../../src/types';

function assertSamePath(actual: string | null | undefined, expected: string): void {
  assert.ok(actual, 'a path was resolved');
  assert.strictEqual(path.normalize(actual).toLowerCase(), path.normalize(expected).toLowerCase());
}

suite('buttons in folder settings of a multi-root workspace', () => {
  const [alpha, beta] = vscode.workspace.workspaceFolders!;
  const target: ButtonTarget = { scope: 'folder', folder: beta };
  const folderValue = () => vscode.workspace.getConfiguration('terminalSpawn', beta.uri).inspect('buttons')?.workspaceFolderValue;
  const reset = async () => {
    await vscode.workspace.getConfiguration('terminalSpawn', beta.uri).update('buttons', undefined, vscode.ConfigurationTarget.WorkspaceFolder);
    await vscode.workspace.getConfiguration('terminalSpawn', null).update('buttons', undefined, vscode.ConfigurationTarget.Global);
  };

  setup(reset);
  teardown(reset);

  test('a folder button is read with its folder, grouped in the tree, and deleted from its folder', async () => {
    await addButton(target, { name: 'Beta Dev', command: 'npm run dev' });
    await addButton({ scope: 'user' }, { name: 'Mine' });
    const entries = readButtons();
    assert.deepStrictEqual(entries.map((entry) => [entry.scope, entry.folder?.name, entry.button.name]), [['folder', 'beta', 'Beta Dev'], ['user', undefined, 'Mine']]);

    const tree = new ButtonTreeProvider();
    const groups = tree.getChildren();
    assert.deepStrictEqual(groups.map((group) => [tree.getTreeItem(group).label, tree.getTreeItem(group).description]), [['beta', 'Folder'], ['User', undefined]]);
    assert.deepStrictEqual(tree.getChildren(groups[0]).map((node) => 'button' in node && node.button.name), ['Beta Dev']);

    assert.strictEqual(findEntry(entries[0])?.button.name, 'Beta Dev');
    assert.strictEqual(findEntry({ ...entries[0], folder: alpha }), undefined);
    await deleteButton(entries[0]);
    assert.strictEqual(folderValue(), undefined);
  });

  test('the folder is the default and the base of the working directory', async () => {
    assertSamePath(await resolveCwd(undefined, beta), beta.uri.fsPath);
    assertSamePath(await resolveCwd('src', beta), path.join(beta.uri.fsPath, 'src'));
    assertSamePath(await resolveCwd('${workspaceFolder}/x', beta), path.join(beta.uri.fsPath, 'x'));
    assertSamePath(await resolveCwd('${workspaceFolder}'), alpha.uri.fsPath);
  });

  test('a folder button without cwd starts in its folder without asking', async () => {
    const marker = path.join(beta.uri.fsPath, 'marker.txt');
    await fs.rm(marker, { force: true });
    const terminal = await spawnButton({ name: 'In Beta', command: 'echo ok > marker.txt' }, beta);
    assert.ok(terminal);
    try {
      const end = Date.now() + 40000;
      while (Date.now() < end && !(await fs.access(marker).then(() => true, () => false))) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      assert.ok(await fs.access(marker).then(() => true, () => false), 'the command ran in the folder');
    } finally {
      terminal.dispose();
      await fs.rm(marker, { force: true, maxRetries: 20, retryDelay: 250 });
    }
  });
});
