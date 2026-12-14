import * as vscode from 'vscode';
import { readButtons } from './config';
import { buttonIcon, buttonTooltip, escapeIcons, targetLabel } from './labels';
import { ButtonEntry } from './types';

/**
 * VS Code keeps one status bar item per ID and remembers hidden items by ID. The ID therefore follows
 * the button and not its position in the list, and repeated buttons get a counter to stay distinct.
 */
export function statusBarIds(entries: ButtonEntry[]): string[] {
  const seen = new Map<string, number>();
  return entries.map((entry) => {
    const key = JSON.stringify([entry.scope, entry.folder?.uri.toString() ?? '', entry.button.name]);
    const repeat = seen.get(key) ?? 0;
    seen.set(key, repeat + 1);
    return 'terminalSpawn.' + key + (repeat ? '#' + repeat : '');
  });
}

export class StatusBarButtons implements vscode.Disposable {
  private readonly items: vscode.StatusBarItem[] = [];

  refresh(): void {
    this.dispose();
    const pinned = readButtons().filter((entry) => entry.button.statusBar);
    const ids = statusBarIds(pinned);
    pinned.forEach((entry, position) => {
      // A falling priority keeps the items in the order of the settings.
      const item = vscode.window.createStatusBarItem(ids[position], vscode.StatusBarAlignment.Left, -position);
      item.name = 'Terminal Spawn: ' + entry.button.name + ' (' + targetLabel(entry) + ')';
      item.text = '$(' + buttonIcon(entry.button) + ') ' + escapeIcons(entry.button.name);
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
