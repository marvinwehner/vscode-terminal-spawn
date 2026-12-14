import * as vscode from 'vscode';
import { readButtons, scopeLabel } from './config';
import { ButtonEntry, ButtonScope } from './types';

export type ButtonNode = ButtonEntry | { group: ButtonScope };

export function buttonTooltip({ button, scope }: ButtonEntry): vscode.MarkdownString {
  const tooltip = new vscode.MarkdownString();
  tooltip.appendText(button.name + ' (' + scopeLabel(scope) + ')\n');
  tooltip.appendText('Profile: ' + (button.profile ?? 'default') + '\n');
  if (button.cwd) {
    tooltip.appendText('Directory: ' + button.cwd + '\n');
  }
  if (button.command) {
    tooltip.appendCodeblock(button.command, 'shellscript');
  }
  return tooltip;
}

export class ButtonTreeProvider implements vscode.TreeDataProvider<ButtonNode> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;

  refresh(): void {
    this.changed.fire();
  }

  getChildren(node?: ButtonNode): ButtonNode[] {
    const entries = readButtons();
    if (node) {
      return 'group' in node ? entries.filter((entry) => entry.scope === node.group) : [];
    }
    // Groups are only shown when both scopes have buttons, to keep the common case flat.
    const scopes = new Set(entries.map((entry) => entry.scope));
    return scopes.size > 1 ? [{ group: 'workspace' }, { group: 'user' }] : entries;
  }

  getTreeItem(node: ButtonNode): vscode.TreeItem {
    if ('group' in node) {
      const group = new vscode.TreeItem(scopeLabel(node.group), vscode.TreeItemCollapsibleState.Expanded);
      group.contextValue = 'group';
      return group;
    }
    const item = new vscode.TreeItem(node.button.name);
    item.description = node.button.command;
    item.iconPath = new vscode.ThemeIcon(node.button.icon ?? 'terminal');
    item.tooltip = buttonTooltip(node);
    item.contextValue = node.button.statusBar ? 'button.pinned' : 'button';
    item.command = { command: 'terminalSpawn.run', title: 'Run Button', arguments: [node] };
    return item;
  }
}
