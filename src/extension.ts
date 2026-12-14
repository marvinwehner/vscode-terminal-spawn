import * as vscode from 'vscode';
import { spawnButton } from './spawn';
import { ButtonConfig } from './types';

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('terminalSpawn.run', async (button?: ButtonConfig) => {
      const target = button ?? (await pickButton());
      if (!target) {
        return;
      }
      try {
        await spawnButton(target);
      } catch (error) {
        void vscode.window.showErrorMessage(`Terminal Spawn: ${error instanceof Error ? error.message : String(error)}`);
      }
    }),
  );
}

async function pickButton(): Promise<ButtonConfig | undefined> {
  const buttons = vscode.workspace.getConfiguration('terminalSpawn').get<ButtonConfig[]>('buttons', []);
  if (!buttons.length) {
    void vscode.window.showInformationMessage('Terminal Spawn: No buttons are configured yet.');
    return undefined;
  }
  const picked = await vscode.window.showQuickPick(
    buttons.map((button) => ({ label: button.name, description: button.command, button })),
    { placeHolder: 'Select a button to run' },
  );
  return picked?.button;
}
