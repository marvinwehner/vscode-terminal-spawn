import * as assert from 'assert';
import * as vscode from 'vscode';
import { addButton, deleteButton, findEntry, parseButtons, readButtons, updateButton } from '../src/config';
import { buttonIcon, escapeIcons } from '../src/labels';
import { statusBarIds } from '../src/statusBar';
import { ButtonTreeProvider } from '../src/treeView';
import { ButtonTarget } from '../src/types';

const USER: ButtonTarget = { scope: 'user' };
const WORKSPACE: ButtonTarget = { scope: 'workspace' };

suite('buttons configuration', () => {
  const config = () => vscode.workspace.getConfiguration('terminalSpawn', null);
  const userValue = () => config().inspect('buttons')?.globalValue;
  const find = (name: string) => readButtons().find((entry) => entry.button.name === name)!;
  const reset = async () => {
    await config().update('buttons', undefined, vscode.ConfigurationTarget.Global);
    await config().update('buttons', undefined, vscode.ConfigurationTarget.Workspace);
  };

  // An aborted run can leave settings behind in the persisted test profile, so both ends reset.
  setup(reset);
  teardown(reset);

  test('parseButtons skips invalid entries and keeps the original index', () => {
    const raw = [{ name: 'A' }, { command: 'no name' }, 'text', { name: 'B', command: 5 }, { name: 'C', command: 'c' }, { name: 'D', execute: 'false' }, { name: 'E', statusBar: 'yes' }, { name: 'F', overrideName: 1 }, { name: '  ' }];
    assert.deepStrictEqual(parseButtons(raw, USER).map((entry) => [entry.button.name, entry.index]), [['A', 0], ['C', 4]]);
    assert.deepStrictEqual(parseButtons('not an array', USER), []);
  });

  test('add, update and delete write to the location of the entry', async () => {
    await addButton(USER, { name: 'One', command: 'one' });
    await addButton(USER, { name: 'Two' });
    await addButton(WORKSPACE, { name: 'Ws' });
    assert.deepStrictEqual(readButtons().map((entry) => entry.scope + ':' + entry.button.name), ['workspace:Ws', 'user:One', 'user:Two']);

    await updateButton(find('Two'), { name: 'Two', profile: 'Command Prompt', statusBar: undefined });
    assert.deepStrictEqual(userValue(), [{ name: 'One', command: 'one' }, { name: 'Two', profile: 'Command Prompt' }]);

    await deleteButton(find('One'));
    await deleteButton(find('Ws'));
    assert.deepStrictEqual(readButtons().map((entry) => entry.button.name), ['Two']);
    assert.strictEqual(config().inspect('buttons')?.workspaceValue, undefined);
  });

  test('a stale entry is written to its new position or refused', async () => {
    await addButton(USER, { name: 'A' });
    await addButton(USER, { name: 'B', command: 'b' });
    await addButton(USER, { name: 'C' });
    const staleB = find('B');
    await deleteButton(find('A'));

    await updateButton(staleB, { name: 'B', command: 'changed' });
    assert.deepStrictEqual(userValue(), [{ name: 'B', command: 'changed' }, { name: 'C' }]);

    await assert.rejects(() => deleteButton(staleB), /changed in the meantime/);
    await assert.rejects(() => updateButton(staleB, { name: 'X' }), /changed in the meantime/);
    assert.deepStrictEqual(userValue(), [{ name: 'B', command: 'changed' }, { name: 'C' }]);
  });

  test('a setting that is not a list is not overwritten', async () => {
    await config().update('buttons', { name: 'Oops' }, vscode.ConfigurationTarget.Global);
    assert.deepStrictEqual(readButtons(), []);
    await assert.rejects(() => addButton(USER, { name: 'New' }), /is not a list/);
    assert.deepStrictEqual(userValue(), { name: 'Oops' });
  });

  test('findEntry only returns configured buttons', async () => {
    await addButton(USER, { name: 'Real', command: 'real' });
    assert.deepStrictEqual(findEntry(find('Real'))?.button, { name: 'Real', command: 'real' });
    assert.deepStrictEqual(findEntry({ scope: 'user', index: 0, button: { name: 'Real', command: 'other' } })?.button, { name: 'Real', command: 'real' });
    assert.strictEqual(findEntry({ scope: 'user', index: 7, button: { name: 'Real' } })?.index, 0);
    assert.strictEqual(findEntry({ scope: 'user', index: 0, button: { name: 'Made up', command: 'calc' } }), undefined);
    assert.strictEqual(findEntry({ scope: 'workspace', index: 0, button: { name: 'Real' } }), undefined);
    assert.strictEqual(findEntry('Real'), undefined);
  });

  test('tree is flat for one location and grouped for two', async () => {
    const tree = new ButtonTreeProvider();
    await addButton(USER, { name: 'U', command: 'u', statusBar: true });
    const flat = tree.getChildren();
    assert.strictEqual(flat.length, 1);
    const item = tree.getTreeItem(flat[0]);
    assert.strictEqual(item.label, 'U');
    assert.strictEqual(item.description, 'u');
    assert.strictEqual(item.contextValue, 'button.pinned');
    assert.strictEqual(item.command?.command, 'terminalSpawn.run');

    await addButton(WORKSPACE, { name: 'W' });
    const groups = tree.getChildren();
    assert.deepStrictEqual(groups.map((group) => tree.getTreeItem(group).label), ['Workspace', 'User']);
    assert.deepStrictEqual(tree.getChildren(groups[0]).map((node) => 'button' in node && node.button.name), ['W']);
    assert.strictEqual(tree.getTreeItem(tree.getChildren(groups[0])[0]).contextValue, 'button');
  });

  test('commands act on configured buttons only', async () => {
    await vscode.extensions.all.find((extension) => extension.packageJSON.name === 'terminal-spawn')!.activate();
    const commands = await vscode.commands.getCommands(true);
    for (const id of ['run', 'addButton', 'editButton', 'deleteButton', 'pinToStatusBar', 'unpinFromStatusBar', 'openSettings']) {
      assert.ok(commands.includes('terminalSpawn.' + id), id);
    }

    await addButton(USER, { name: 'FromCommand', overrideName: true });
    await vscode.commands.executeCommand('terminalSpawn.run', { button: { name: 'Crafted', command: 'echo crafted' }, scope: 'user', index: 0 });
    assert.strictEqual(vscode.window.terminals.find((candidate) => candidate.name === 'Crafted'), undefined);
    await vscode.commands.executeCommand('terminalSpawn.pinToStatusBar', { button: { name: 'Crafted' }, scope: 'user', index: 0 });
    assert.deepStrictEqual(userValue(), [{ name: 'FromCommand', overrideName: true }]);

    await vscode.commands.executeCommand('terminalSpawn.run', find('FromCommand'));
    const terminal = vscode.window.terminals.find((candidate) => candidate.name === 'FromCommand');
    assert.ok(terminal, 'the command created the terminal');
    terminal.dispose();
  });

  test('pinning writes the statusBar flag and unpinning removes it', async () => {
    await addButton(USER, { name: 'Pin' });
    await vscode.commands.executeCommand('terminalSpawn.pinToStatusBar', find('Pin'));
    assert.deepStrictEqual(userValue(), [{ name: 'Pin', statusBar: true }]);
    await vscode.commands.executeCommand('terminalSpawn.unpinFromStatusBar', find('Pin'));
    assert.deepStrictEqual(userValue(), [{ name: 'Pin' }]);
  });

  test('status bar IDs stay distinct for repeated names and for folders with the same name', () => {
    const folder = (fsPath: string, index: number): vscode.WorkspaceFolder => ({ uri: vscode.Uri.file(fsPath), name: 'app', index });
    const ids = statusBarIds([
      { scope: 'user', index: 0, button: { name: 'Dev' } },
      { scope: 'user', index: 3, button: { name: 'Dev' } },
      { scope: 'folder', folder: folder('/client/app', 0), index: 0, button: { name: 'Dev' } },
      { scope: 'folder', folder: folder('/server/app', 1), index: 0, button: { name: 'Dev' } },
    ]);
    assert.strictEqual(new Set(ids).size, 4);
    // The ID does not contain the position in the list, so it survives a reorder.
    assert.deepStrictEqual(statusBarIds([{ scope: 'user', index: 9, button: { name: 'Dev' } }]), [ids[0]]);
  });

  test('labels keep text from the settings from being rendered as icons', () => {
    assert.strictEqual(escapeIcons('$(git-branch) main'), '\\$(git-branch) main');
    assert.strictEqual(buttonIcon({ name: 'x', icon: 'rocket' }), 'rocket');
    assert.strictEqual(buttonIcon({ name: 'x', icon: 'x) $(check' }), 'terminal');
    assert.strictEqual(buttonIcon({ name: 'x' }), 'terminal');
  });
});
