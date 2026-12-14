export interface ButtonConfig {
  name: string;
  command?: string;
  profile?: string;
  cwd?: string;
  execute?: boolean;
  icon?: string;
  statusBar?: boolean;
}

export type ButtonScope = 'user' | 'workspace';

/** A button together with the settings scope and array position it was read from. */
export interface ButtonEntry {
  button: ButtonConfig;
  scope: ButtonScope;
  index: number;
}
