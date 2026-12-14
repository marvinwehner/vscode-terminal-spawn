import * as vscode from 'vscode';
import { workspaceScopeAvailable } from './config';
import { listProfileNames } from './profiles';
import { ButtonConfig, ButtonScope } from './types';

interface ValueItem<T> extends vscode.QuickPickItem {
  value?: T;
  /** The item opens an input box instead of carrying a value. */
  custom?: boolean;
}

function pick<T extends vscode.QuickPickItem>(title: string, placeholder: string, items: T[], active?: T): Promise<T | undefined> {
  return new Promise((resolve) => {
    const quickPick = vscode.window.createQuickPick<T>();
    quickPick.title = title;
    quickPick.placeholder = placeholder;
    quickPick.items = items;
    quickPick.ignoreFocusOut = true;
    if (active) {
      quickPick.activeItems = [active];
    }
    quickPick.onDidAccept(() => {
      resolve(quickPick.selectedItems[0]);
      quickPick.hide();
    });
    quickPick.onDidHide(() => {
      resolve(undefined);
      quickPick.dispose();
    });
    quickPick.show();
  });
}

/** Asks for the fields of a button. Returns undefined if the user cancelled. */
export async function promptButton(existing?: ButtonConfig): Promise<ButtonConfig | undefined> {
  const title = (step: number) => (existing ? 'Edit' : 'Add') + ' Button (' + step + '/4)';

  const name = await vscode.window.showInputBox({
    title: title(1),
    prompt: 'Name of the button and of the terminal',
    value: existing?.name,
    placeHolder: 'Spawn Claude',
    ignoreFocusOut: true,
    validateInput: (value) => (value.trim() ? undefined : 'A name is required.'),
  });
  if (name === undefined) {
    return undefined;
  }

  const profile = await promptProfile(title(2), existing?.profile);
  if (profile === null) {
    return undefined;
  }

  const command = await vscode.window.showInputBox({
    title: title(3),
    prompt: 'Command to run in the new terminal. Leave empty to open a plain terminal.',
    value: existing?.command,
    placeHolder: 'claude',
    ignoreFocusOut: true,
  });
  if (command === undefined) {
    return undefined;
  }

  const cwd = await promptCwd(title(4), existing?.cwd);
  if (cwd === null) {
    return undefined;
  }

  // Fields that the dialog does not ask for are carried over from the existing button.
  return { name: name.trim(), command: command || undefined, profile, cwd, execute: existing?.execute, icon: existing?.icon, statusBar: existing?.statusBar };
}

/** Returns the profile name, undefined for the default profile, or null if the user cancelled. */
async function promptProfile(title: string, current: string | undefined): Promise<string | undefined | null> {
  const names = await listProfileNames();
  if (current && !names.includes(current)) {
    names.push(current);
  }
  const items: ValueItem<string>[] = [
    { label: 'Default profile', description: 'The default terminal profile of the machine' },
    ...names.map((name) => ({ label: name, value: name })),
    { label: 'Enter a profile name...', custom: true, alwaysShow: true },
  ];
  const picked = await pick(title, 'Shell that the terminal starts', items, items.find((item) => !item.custom && item.value === current));
  if (!picked) {
    return null;
  }
  if (!picked.custom) {
    return picked.value;
  }
  const typed = await vscode.window.showInputBox({
    title,
    prompt: 'Name of a terminal profile, as shown in the dropdown of the terminal panel',
    value: current,
    ignoreFocusOut: true,
  });
  return typed === undefined ? null : typed.trim() || undefined;
}

/** Returns the working directory, undefined for the default, or null if the user cancelled. */
async function promptCwd(title: string, current: string | undefined): Promise<string | undefined | null> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const multiRoot = folders.length > 1;
  const items: ValueItem<string>[] = [
    { label: 'Default', description: multiRoot ? 'Asks for the workspace folder on every click' : 'The workspace folder' },
    ...(multiRoot ? folders.map((folder) => ({ label: folder.name, description: 'Workspace folder', value: '${workspaceFolder:' + folder.name + '}' })) : []),
  ];
  if (current && !items.some((item) => item.value === current)) {
    items.push({ label: current, description: 'Current value', value: current });
  }
  items.push({ label: 'Enter a path...', custom: true, alwaysShow: true });

  const picked = await pick(title, 'Directory in which the terminal starts', items, items.find((item) => !item.custom && item.value === current));
  if (!picked) {
    return null;
  }
  if (!picked.custom) {
    return picked.value;
  }
  const typed = await vscode.window.showInputBox({
    title,
    prompt: 'Absolute path, or a path relative to the workspace. ${workspaceFolder:Name} selects a folder of a multi-root workspace.',
    value: current,
    ignoreFocusOut: true,
  });
  return typed === undefined ? null : typed.trim() || undefined;
}

/** Returns the scope to save a new button to, or undefined if the user cancelled. */
export async function promptScope(): Promise<ButtonScope | undefined> {
  if (!workspaceScopeAvailable()) {
    return 'user';
  }
  const items: ValueItem<ButtonScope>[] = [
    { label: 'Workspace', description: 'Only in this project', value: 'workspace' },
    { label: 'User', description: 'In all projects', value: 'user' },
  ];
  return (await pick('Add Button', 'Where to save the button', items))?.value;
}
