import * as vscode from 'vscode';
import { resolveCwd } from './cwd';
import { buttonIcon } from './labels';
import { resolveProfile } from './profiles';
import { ButtonConfig } from './types';

export class ProfileNotFoundError extends Error {
  constructor(readonly profileName: string) {
    super('The terminal profile "' + profileName + '" is not available on this machine.');
  }
}

/**
 * Opens a focused terminal for the button and sends its command. Returns undefined if the user cancelled.
 * The folder is given for buttons from folder settings and is their default working directory.
 */
export async function spawnButton(button: ButtonConfig, folder?: vscode.WorkspaceFolder): Promise<vscode.Terminal | undefined> {
  const execute = button.execute !== false;
  // The terminal treats every line break as Enter, so such a command cannot be typed without running it.
  if (!execute && button.command && /[\r\n]/.test(button.command)) {
    throw new Error('The command of "' + button.name + '" contains line breaks and would run although "execute" is false.');
  }

  const profileName = button.profile?.trim() || undefined;
  const configuredCwd = button.cwd?.trim() || undefined;
  const resolved = profileName ? await resolveProfile(profileName) : undefined;

  // A name given at creation is a static title, which hides every title that a program sets later.
  const staticName = button.overrideName ? button.name : undefined;

  let terminal: vscode.Terminal | undefined;
  if (profileName && !resolved) {
    // VS Code picks the directory for these profiles itself, and asks for the folder in a multi-root workspace.
    if (configuredCwd || folder) {
      vscode.window.setStatusBarMessage('Terminal Spawn: The profile "' + profileName + '" is started by VS Code, which chooses the working directory itself.', 8000);
    }
    terminal = await spawnWithProfileCommand(profileName, staticName);
  } else {
    const cwd = await resolveCwd(configuredCwd, folder);
    if (cwd === null) {
      return undefined;
    }
    const icon = button.icon ? buttonIcon(button) : resolved?.icon;
    terminal = vscode.window.createTerminal({
      name: staticName,
      cwd,
      shellPath: resolved?.shellPath,
      shellArgs: resolved?.shellArgs,
      env: resolved?.env,
      iconPath: icon ? new vscode.ThemeIcon(icon) : undefined,
      color: resolved?.color ? new vscode.ThemeColor(resolved.color) : undefined,
    });
    ownTerminals.add(terminal);
  }
  if (!terminal) {
    return undefined;
  }

  terminal.show();
  if (button.command) {
    terminal.sendText(button.command, execute);
  }
  return terminal;
}

// Terminals that spawnButton created directly. They are never the one that the profile command opens.
const ownTerminals = new WeakSet<vscode.Terminal>();

let profileCommandQueue: Promise<unknown> = Promise.resolve();

/**
 * Starts a detected profile without a known executable (WSL for example) through VS Code.
 * Calls run one after the other, so that a terminal opened during a call belongs to that call.
 * Without a name, the terminal keeps the title that VS Code and the running program give it.
 */
export function spawnWithProfileCommand(profileName: string, name: string | undefined): Promise<vscode.Terminal | undefined> {
  const result = profileCommandQueue.then(() => openWithProfileCommand(profileName, name));
  profileCommandQueue = result.catch(() => undefined);
  return result;
}

async function openWithProfileCommand(profileName: string, name: string | undefined): Promise<vscode.Terminal | undefined> {
  const opened: vscode.Terminal[] = [];
  const subscription = vscode.window.onDidOpenTerminal((terminal) => {
    if (!ownTerminals.has(terminal)) {
      opened.push(terminal);
    }
  });
  // The command activates the terminal it created, which tells it apart from one that a task opened at the same time.
  const created = () => opened.find((terminal) => terminal === vscode.window.activeTerminal);
  try {
    try {
      await vscode.commands.executeCommand('workbench.action.terminal.newWithProfile', { profileName });
    } catch {
      throw new ProfileNotFoundError(profileName);
    }
    // Both events normally arrive before the command returns. The short wait covers a late one and ends a cancelled folder pick.
    for (let attempt = 0; attempt < 5 && !created(); attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  } finally {
    subscription.dispose();
  }
  const terminal = created();
  if (terminal && name) {
    // The rename command acts on the active terminal, which was just confirmed to be this one.
    await vscode.commands.executeCommand('workbench.action.terminal.renameWithArg', { name });
  }
  return terminal;
}
