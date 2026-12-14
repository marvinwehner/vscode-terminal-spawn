import * as vscode from 'vscode';
import { readButtons } from './config';
import { buttonTooltip } from './treeView';

export class StatusBarButtons implements vscode.Disposable {
  private readonly items: vscode.StatusBarItem[] = [];

  refresh(): void {
    this.dispose();
    const pinned = readButtons().filter((entry) => entry.button.statusBar);
    pinned.forEach((entry, position) => {
      // A falling priority keeps the items in the order of the settings.
      const item = vscode.window.createStatusBarItem('terminalSpawn.' + entry.scope + '.' + entry.index, vscode.StatusBarAlignment.Left, -position);
      item.name = 'Terminal Spawn: ' + entry.button.name;
      item.text = '$(' + (entry.button.icon ?? 'terminal') + ') ' + entry.button.name;
      item.tooltip = buttonTooltip(entry);
      item.command = { command: 'terminalSpawn.run', title: 'Run Button', arguments: [entry] };
      item.show();
      this.items.push(item);
    });
  }

  dispose(): void {
    this.items.splice(0).forEach((item) => item.dispose());
  }
}
