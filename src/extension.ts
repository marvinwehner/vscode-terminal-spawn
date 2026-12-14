import * as vscode from 'vscode';
import { SETTING, addButton, deleteButton, findEntry, readButtons, updateButton, workspaceTargets } from './config';
import { promptButton, promptTarget } from './dialog';
import { escapeIcons, targetLabel } from './labels';
import { ProfileNotFoundError, spawnButton } from './spawn';
import { StatusBarButtons } from './statusBar';
import { ButtonTreeProvider } from './treeView';
import { ButtonEntry } from './types';

export function activate(context: vscode.ExtensionContext): void {
  const tree = new ButtonTreeProvider();
  const statusBar = new StatusBarButtons();
  const refresh = () => {
    tree.refresh();
    statusBar.refresh();
  };
  statusBar.refresh();

  context.subscriptions.push(
    statusBar,
    vscode.window.registerTreeDataProvider('terminalSpawn.buttons', tree),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(SETTING)) {
        refresh();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    vscode.workspace.onDidGrantWorkspaceTrust(refresh),
    register('terminalSpawn.run', run),
    register('terminalSpawn.addButton', add),
    register('terminalSpawn.editButton', editEntry),
    register('terminalSpawn.deleteButton', remove),
    register('terminalSpawn.pinToStatusBar', (arg) => setPinned(arg, true)),
    register('terminalSpawn.unpinFromStatusBar', (arg) => setPinned(arg, false)),
    register('terminalSpawn.openSettings', openSettings),
  );
}

function register(id: string, handler: (arg: unknown) => Promise<void>): vscode.Disposable {
  return vscode.commands.registerCommand(id, async (arg: unknown) => {
    try {
      await handler(arg);
    } catch (error) {
      void vscode.window.showErrorMessage('Terminal Spawn: ' + (error instanceof Error ? error.message : String(error)));
    }
  });
}

// An argument from the tree view or status bar is looked up in the settings again, and without one the user picks.
async function entryFrom(arg: unknown, placeHolder: string): Promise<ButtonEntry | undefined> {
  if (arg !== undefined) {
    const entry = findEntry(arg);
    if (!entry) {
      throw new Error('This button no longer exists in the settings.');
    }
    return entry;
  }
  const entries = readButtons();
  if (!entries.length) {
    void vscode.window.showInformationMessage('Terminal Spawn: No buttons are configured yet.');
    return undefined;
  }
  const items = entries.map((entry) => ({ label: escapeIcons(entry.button.name), description: targetLabel(entry), detail: entry.button.command && escapeIcons(entry.button.command), entry }));
  return (await vscode.window.showQuickPick(items, { placeHolder }))?.entry;
}

async function run(arg: unknown): Promise<void> {
  const entry = await entryFrom(arg, 'Select a button to run');
  if (!entry) {
    return;
  }
  try {
    await spawnButton(entry.button, entry.folder);
  } catch (error) {
    if (!(error instanceof ProfileNotFoundError)) {
      throw error;
    }
    // Workspace buttons are shared, and profile names differ between machines and operating systems.
    const choice = await vscode.window.showErrorMessage('Terminal Spawn: ' + error.message, 'Use Default Profile');
    if (choice) {
      await spawnButton({ ...entry.button, profile: undefined }, entry.folder);
    }
  }
}

async function add(): Promise<void> {
  const target = await promptTarget();
  const button = target && (await promptButton(target));
  if (target && button) {
    await addButton(target, button);
  }
}

async function editEntry(arg: unknown): Promise<void> {
  const entry = await entryFrom(arg, 'Select a button to edit');
  const button = entry && (await promptButton(entry, entry.button));
  if (entry && button) {
    await updateButton(entry, button);
  }
}

async function remove(arg: unknown): Promise<void> {
  const entry = await entryFrom(arg, 'Select a button to delete');
  if (!entry) {
    return;
  }
  const confirmed = await vscode.window.showWarningMessage('Delete the button "' + entry.button.name + '"?', { modal: true }, 'Delete');
  if (confirmed) {
    await deleteButton(entry);
  }
}

async function setPinned(arg: unknown, pinned: boolean): Promise<void> {
  const entry = findEntry(arg);
  if (entry) {
    await updateButton(entry, { ...entry.button, statusBar: pinned || undefined });
  }
}

async function openSettings(): Promise<void> {
  const targets = workspaceTargets();
  const options = [
    ...(targets.length ? [{ label: 'Workspace Settings', command: 'workbench.action.openWorkspaceSettingsFile' }] : []),
    ...(targets.some((target) => target.scope === 'folder') ? [{ label: 'Folder Settings', command: 'workbench.action.openFolderSettingsFile' }] : []),
    { label: 'User Settings', command: 'workbench.action.openSettingsJson' },
  ];
  const picked = options.length > 1 ? await vscode.window.showQuickPick(options, { placeHolder: 'Which settings file to open' }) : options[0];
  if (picked) {
    await vscode.commands.executeCommand(picked.command, { revealSetting: { key: SETTING, edit: true } });
  }
}
