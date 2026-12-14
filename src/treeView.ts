import * as vscode from 'vscode';
import { readButtons, sameTarget } from './config';
import { buttonIcon, buttonTooltip, folderHint, targetLabel } from './labels';
import { ButtonEntry, ButtonTarget } from './types';

export type ButtonNode = ButtonEntry | { group: ButtonTarget };

export class ButtonTreeProvider implements vscode.TreeDataProvider<ButtonNode> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  refresh(): void {
    this.changed.fire();
  }

  getChildren(node?: ButtonNode): ButtonNode[] {
    const entries = readButtons();
    if (node) {
      return 'group' in node ? entries.filter((entry) => sameTarget(entry, node.group)) : [];
    }
    const groups: ButtonTarget[] = [];
    for (const entry of entries) {
      if (!groups.some((group) => sameTarget(group, entry))) {
        groups.push({ scope: entry.scope, folder: entry.folder });
      }
    }
    // Groups are only shown when buttons come from more than one place, to keep the common case flat.
    return groups.length > 1 ? groups.map((group) => ({ group })) : entries;
  }

  getTreeItem(node: ButtonNode): vscode.TreeItem {
    if ('group' in node) {
      const group = new vscode.TreeItem(targetLabel(node.group), vscode.TreeItemCollapsibleState.Expanded);
      group.id = node.group.scope + ':' + (node.group.folder?.uri.toString() ?? '');
      group.description = node.group.scope === 'folder' ? ['Folder', folderHint(node.group)].filter(Boolean).join(' ') : undefined;
      group.contextValue = 'group';
      return group;
    }
    const item = new vscode.TreeItem(node.button.name);
    item.description = node.button.command;
    item.iconPath = new vscode.ThemeIcon(buttonIcon(node.button));
    item.tooltip = buttonTooltip(node);
    item.contextValue = node.button.statusBar ? 'button.pinned' : 'button';
    item.command = { command: 'terminalSpawn.run', title: 'Run Button', arguments: [node] };
    return item;
  }
}
