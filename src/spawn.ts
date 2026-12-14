import * as vscode from 'vscode';
import { resolveCwd } from './cwd';
import { resolveProfile } from './profiles';
import { ButtonConfig } from './types';

export class ProfileNotFoundError extends Error {
  constructor(readonly profileName: string) {
    super('The terminal profile "' + profileName + '" is not available on this machine.');
  }
}

/** Opens a focused terminal for the button and sends its command. Returns undefined if the user cancelled. */
export async function spawnButton(button: ButtonConfig): Promise<vscode.Terminal | undefined> {
  const cwd = await resolveCwd(button.cwd);
  if (cwd === null) {
    return undefined;
  }

  const resolved = button.profile ? await resolveProfile(button.profile) : undefined;
  let terminal: vscode.Terminal | undefined;
  if (button.profile && !resolved) {
    terminal = await spawnWithProfileCommand(button.profile, button.name);
  } else {
    const icon = button.icon ?? resolved?.icon;
    terminal = vscode.window.createTerminal({
      name: button.name,
      cwd,
      shellPath: resolved?.shellPath,
      shellArgs: resolved?.shellArgs,
      env: resolved?.env,
      iconPath: icon ? new vscode.ThemeIcon(icon) : undefined,
      color: resolved?.color ? new vscode.ThemeColor(resolved.color) : undefined,
    });
  }
  if (!terminal) {
    return undefined;
  }

  terminal.show();
  if (button.command) {
    terminal.sendText(button.command, button.execute !== false);
  }
  return terminal;
}

// Detected profiles without a known executable (WSL, Cygwin) can only be started by VS Code, which ignores cwd.
export async function spawnWithProfileCommand(profileName: string, name: string): Promise<vscode.Terminal | undefined> {
  let opened: vscode.Terminal | undefined;
  const subscription = vscode.window.onDidOpenTerminal((terminal) => {
    opened ??= terminal;
  });
  try {
    try {
      await vscode.commands.executeCommand('workbench.action.terminal.newWithProfile', { profileName });
    } catch {
      throw new ProfileNotFoundError(profileName);
    }
    for (let i = 0; i < 20 && !opened; i++) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  } finally {
    subscription.dispose();
  }
  if (opened) {
    await vscode.commands.executeCommand('workbench.action.terminal.renameWithArg', { name });
  }
  return opened;
}
