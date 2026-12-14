import * as vscode from 'vscode';
import { SETTING, addButton, deleteButton, readButtons, scopeLabel, updateButton, workspaceScopeAvailable } from './config';
import { promptButton, promptScope } from './dialog';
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

function isEntry(arg: unknown): arg is ButtonEntry {
  return typeof arg === 'object' && arg !== null && 'button' in arg && 'scope' in arg;
}

// Commands get the entry from the tree view or status bar, and ask for it when run from the command palette.
async function entryFrom(arg: unknown, placeHolder: string): Promise<ButtonEntry | undefined> {
  if (isEntry(arg)) {
    return arg;
  }
  const entries = readButtons();
  if (!entries.length) {
    void vscode.window.showInformationMessage('Terminal Spawn: No buttons are configured yet.');
    return undefined;
  }
  const items = entries.map((entry) => ({ label: entry.button.name, description: scopeLabel(entry.scope), detail: entry.button.command, entry }));
  return (await vscode.window.showQuickPick(items, { placeHolder }))?.entry;
}

async function run(arg: unknown): Promise<void> {
  const entry = await entryFrom(arg, 'Select a button to run');
  if (!entry) {
    return;
  }
  try {
    await spawnButton(entry.button);
  } catch (error) {
    if (!(error instanceof ProfileNotFoundError)) {
      throw error;
    }
    // Workspace buttons are shared, and profile names differ between machines and operating systems.
    const choice = await vscode.window.showErrorMessage('Terminal Spawn: ' + error.message, 'Use Default Profile');
    if (choice) {
      await spawnButton({ ...entry.button, profile: undefined });
    }
  }
}

async function add(): Promise<void> {
  const button = await promptButton();
  const scope = button && (await promptScope());
  if (button && scope) {
    await addButton(scope, button);
  }
}

async function editEntry(arg: unknown): Promise<void> {
  const entry = await entryFrom(arg, 'Select a button to edit');
  const button = entry && (await promptButton(entry.button));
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
  if (isEntry(arg)) {
    await updateButton(arg, { ...arg.button, statusBar: pinned || undefined });
  }
}

async function openSettings(): Promise<void> {
  let command = 'workbench.action.openSettingsJson';
  if (workspaceScopeAvailable()) {
    const picked = await vscode.window.showQuickPick(['Workspace Settings', 'User Settings'], { placeHolder: 'Which settings file to open' });
    if (!picked) {
      return;
    }
    command = picked === 'Workspace Settings' ? 'workbench.action.openWorkspaceSettingsFile' : command;
  }
  await vscode.commands.executeCommand(command, { revealSetting: { key: SETTING, edit: true } });
}
