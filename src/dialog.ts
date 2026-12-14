import * as vscode from 'vscode';
import { workspaceTargets } from './config';
import { escapeIcons, folderHint, targetLabel } from './labels';
import { listProfileNames } from './profiles';
import { ButtonConfig, ButtonTarget } from './types';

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

/** Asks for the fields of a button that is stored in the given location. Returns undefined if the user cancelled. */
export async function promptButton(target: ButtonTarget, existing?: ButtonConfig): Promise<ButtonConfig | undefined> {
  const title = (step: number) => (existing ? 'Edit' : 'Add') + ' Button (' + step + '/4)';

  const name = await vscode.window.showInputBox({
    title: title(1),
    prompt: 'Name of the button',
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

  const cwd = await promptCwd(title(4), target, existing?.cwd);
  if (cwd === null) {
    return undefined;
  }

  // Fields that the dialog does not ask for are carried over from the existing button.
  return { name: name.trim(), command: command || undefined, profile, cwd, execute: existing?.execute, icon: existing?.icon, statusBar: existing?.statusBar, overrideName: existing?.overrideName };
}

/** Returns the profile name, undefined for the default profile, or null if the user cancelled. */
async function promptProfile(title: string, current: string | undefined): Promise<string | undefined | null> {
  const names = await listProfileNames();
  if (current && !names.includes(current)) {
    names.push(current);
  }
  const items: ValueItem<string>[] = [
    { label: 'Default profile', description: 'The default terminal profile of the machine' },
    ...names.map((name) => ({ label: escapeIcons(name), value: name })),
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

function defaultCwdDescription(target: ButtonTarget, multiRoot: boolean): string {
  if (target.scope === 'folder') {
    return 'The folder ' + targetLabel(target);
  }
  return multiRoot ? 'Asks for the workspace folder on every click' : 'The default terminal directory, normally the workspace folder';
}

/** Returns the working directory, undefined for the default, or null if the user cancelled. */
async function promptCwd(title: string, target: ButtonTarget, current: string | undefined): Promise<string | undefined | null> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const multiRoot = folders.length > 1;
  // A button in folder settings already belongs to one folder, so the other folders are not offered.
  const folderItems = multiRoot && target.scope !== 'folder' ? folders.map((folder) => ({ label: folder.name, description: 'Workspace folder', value: '${workspaceFolder:' + folder.name + '}' })) : [];
  const items: ValueItem<string>[] = [{ label: 'Default', description: defaultCwdDescription(target, multiRoot) }, ...folderItems];
  if (current && !items.some((item) => item.value === current)) {
    items.push({ label: escapeIcons(current), description: 'Current value', value: current });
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

/** Returns the settings location to save a new button to, or undefined if the user cancelled. */
export async function promptTarget(): Promise<ButtonTarget | undefined> {
  const user: ButtonTarget = { scope: 'user' };
  const targets = workspaceTargets();
  if (!targets.length) {
    return user;
  }
  const description = (target: ButtonTarget) =>
    target.scope === 'workspace' ? 'Only in this project' : ['Only in this folder, also when it is opened on its own', folderHint(target)].filter(Boolean).join(' - ');
  const items: ValueItem<ButtonTarget>[] = [
    ...targets.map((target) => ({ label: targetLabel(target), description: description(target), value: target })),
    { label: 'User', description: 'In all projects', value: user },
  ];
  return (await pick('Add Button', 'Where to save the button', items))?.value;
}
