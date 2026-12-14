import * as assert from 'assert';
import * as vscode from 'vscode';
import { addButton, deleteButton, parseButtons, readButtons, updateButton } from '../src/config';
import { ButtonTreeProvider } from '../src/treeView';

suite('buttons configuration', () => {
  const config = () => vscode.workspace.getConfiguration('terminalSpawn');
  const find = (name: string) => readButtons().find((entry) => entry.button.name === name)!;

  teardown(async () => {
    await config().update('buttons', undefined, vscode.ConfigurationTarget.Global);
    await config().update('buttons', undefined, vscode.ConfigurationTarget.Workspace);
  });

  test('parseButtons skips invalid entries and keeps the original index', () => {
    const entries = parseButtons([{ name: 'A' }, { command: 'no name' }, 'text', { name: 'B', command: 5 }, { name: 'C', command: 'c' }], 'user');
    assert.deepStrictEqual(entries.map((entry) => [entry.button.name, entry.index]), [['A', 0], ['C', 4]]);
    assert.deepStrictEqual(parseButtons('not an array', 'user'), []);
  });

  test('add, update and delete write to the scope of the entry', async () => {
    await addButton('user', { name: 'One', command: 'one' });
    await addButton('user', { name: 'Two' });
    await addButton('workspace', { name: 'Ws' });
    assert.deepStrictEqual(readButtons().map((entry) => entry.scope + ':' + entry.button.name), ['workspace:Ws', 'user:One', 'user:Two']);

    await updateButton(find('Two'), { name: 'Two', profile: 'Command Prompt', statusBar: undefined });
    assert.deepStrictEqual(config().inspect('buttons')?.globalValue, [{ name: 'One', command: 'one' }, { name: 'Two', profile: 'Command Prompt' }]);

    await deleteButton(find('One'));
    await deleteButton(find('Ws'));
    assert.deepStrictEqual(readButtons().map((entry) => entry.button.name), ['Two']);
    assert.strictEqual(config().inspect('buttons')?.workspaceValue, undefined);
  });

  test('tree is flat for one scope and grouped for two', async () => {
    const tree = new ButtonTreeProvider();
    await addButton('user', { name: 'U', command: 'u', statusBar: true });
    const flat = tree.getChildren();
    assert.strictEqual(flat.length, 1);
    const item = tree.getTreeItem(flat[0]);
    assert.strictEqual(item.label, 'U');
    assert.strictEqual(item.description, 'u');
    assert.strictEqual(item.contextValue, 'button.pinned');
    assert.strictEqual(item.command?.command, 'terminalSpawn.run');

    await addButton('workspace', { name: 'W' });
    const groups = tree.getChildren();
    assert.deepStrictEqual(groups, [{ group: 'workspace' }, { group: 'user' }]);
    assert.deepStrictEqual(tree.getChildren(groups[0]).map((node) => 'button' in node && node.button.name), ['W']);
    assert.strictEqual(tree.getTreeItem(tree.getChildren(groups[0])[0]).contextValue, 'button');
  });

  test('the extension registers its commands and runs an entry', async () => {
    await vscode.extensions.all.find((extension) => extension.packageJSON.name === 'terminal-spawn')!.activate();
    const commands = await vscode.commands.getCommands(true);
    for (const id of ['run', 'addButton', 'editButton', 'deleteButton', 'pinToStatusBar', 'unpinFromStatusBar', 'openSettings']) {
      assert.ok(commands.includes('terminalSpawn.' + id), id);
    }

    await vscode.commands.executeCommand('terminalSpawn.run', { button: { name: 'FromCommand' }, scope: 'user', index: 0 });
    const terminal = vscode.window.terminals.find((candidate) => candidate.name === 'FromCommand');
    assert.ok(terminal, 'the command created the terminal');
    terminal.dispose();
  });

  test('pinning writes the statusBar flag and unpinning removes it', async () => {
    await addButton('user', { name: 'Pin' });
    await vscode.commands.executeCommand('terminalSpawn.pinToStatusBar', find('Pin'));
    assert.deepStrictEqual(config().inspect('buttons')?.globalValue, [{ name: 'Pin', statusBar: true }]);
    await vscode.commands.executeCommand('terminalSpawn.unpinFromStatusBar', find('Pin'));
    assert.deepStrictEqual(config().inspect('buttons')?.globalValue, [{ name: 'Pin' }]);
  });
});
