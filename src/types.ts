import type * as vscode from 'vscode';

export interface ButtonConfig {
  name: string;
  command?: string;
  profile?: string;
  cwd?: string;
  execute?: boolean;
  icon?: string;
  statusBar?: boolean;
  overrideName?: boolean;
}

export type ButtonScope = 'user' | 'workspace' | 'folder';

/** A settings location that holds a list of buttons. The folder is set for the folder scope only. */
export interface ButtonTarget {
  scope: ButtonScope;
  folder?: vscode.WorkspaceFolder;
}

/** A button together with the settings location and array position it was read from. */
export interface ButtonEntry extends ButtonTarget {
  button: ButtonConfig;
  index: number;
}
