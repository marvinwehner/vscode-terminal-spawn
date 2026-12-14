# Terminal Spawn

Terminal Spawn adds a list of buttons to VS Code. Each button opens a new terminal with a shell of your choice, in a directory of your choice, and runs a command in it. Buttons can be defined per user, per workspace, or per folder of a multi-root workspace.

Example: a button named "Spawn Claude" that opens a PowerShell terminal in the project folder and runs `claude`.

## Features

- A **Terminal Spawn** view in the activity bar that lists all buttons. A click on a button opens a new, focused terminal.
- A terminal profile per button, for example PowerShell, Command Prompt or Git Bash.
- A working directory per button, including a specific folder of a multi-root workspace.
- Optional status bar items for the buttons you use most.
- User buttons for all projects, Workspace buttons for one project, and Folder buttons for one folder of a multi-root workspace. All lists are shown together.
- A guided dialog to add and edit buttons, and direct access to `settings.json`.

## Usage

1. Open the **Terminal Spawn** view in the activity bar.
2. Select **Add Button** (the plus icon) and choose where to save the button: Workspace, a folder of a multi-root workspace, or User.
3. Enter the name, the terminal profile, the command and the working directory.
4. Click the button in the list to open the terminal.

Each row has icons to edit and delete the button. The context menu of a row shows or hides the button in the status bar. The gear icon opens the settings file.

## Settings

Buttons are stored in the setting `terminalSpawn.buttons`.

```jsonc
"terminalSpawn.buttons": [
  {
    "name": "Spawn Claude",
    "command": "claude",
    "profile": "PowerShell",
    "icon": "sparkle"
  },
  {
    "name": "API Dev Server",
    "command": "npm run dev",
    "cwd": "${workspaceFolder:api}",
    "statusBar": true
  }
]
```

| Field | Required | Description |
|---|---|---|
| `name` | yes | Label of the button. |
| `command` | no | Command that is typed into the new terminal. Without it, a plain terminal opens. |
| `profile` | no | Name of a terminal profile. Without it, the default profile is used. |
| `cwd` | no | Working directory of the terminal. See below. |
| `execute` | no | Set to `false` to type the command without submitting it. This is not possible for a command with line breaks. |
| `icon` | no | ID of a [product icon](https://code.visualstudio.com/api/references/icons-in-labels#icon-listing). |
| `statusBar` | no | Set to `true` to also show the button in the status bar. |
| `overrideName` | no | Set to `true` to use the name of the button as a fixed terminal title. By default the title is set by VS Code and by the program that runs in the terminal, so tools such as Claude Code can name their terminal. |

### Where buttons are stored

| Location | File | Applies to |
|---|---|---|
| User | User `settings.json` | All projects. |
| Workspace | `.vscode/settings.json` of a single folder, or the `settings` section of a `.code-workspace` file | This project. |
| Folder | `.vscode/settings.json` of one folder in a workspace that is opened from a `.code-workspace` file | That folder. The buttons also appear when the folder is opened on its own, where they count as Workspace buttons. |

### Working directory

Without `cwd`:

- A Folder button starts in its folder. Profiles that are started through VS Code are an exception, see below.
- Other buttons in a multi-root workspace ask for the folder on every click.
- In all other cases the terminal starts in the default terminal directory of VS Code. That is normally the workspace folder, unless `terminal.integrated.cwd` is set.

With `cwd`:

- `${workspaceFolder:Name}` is a folder of a multi-root workspace, selected by its name.
- `${workspaceFolder}` is the folder of a Folder button. For other buttons it is the first workspace folder.
- `${userHome}` is your home directory.
- A relative path of a Folder button is resolved against its folder.
- A relative path of other buttons is resolved against the folder that contains the `.code-workspace` file. Without a saved workspace file it is resolved against the first workspace folder, and without an open folder against your home directory.

### Terminal profiles

`profile` takes the name of a terminal profile. Most names are shown in the dropdown of the terminal panel.

- The extension starts these profiles itself, with full support for `cwd`: profiles from `terminal.integrated.profiles.*` that have a `path`, the Windows profiles PowerShell, Windows PowerShell, Command Prompt and Git Bash, and the shells from `/etc/shells` on macOS and Linux. The detection follows the current VS Code release.
- In a configured `path`, the variables `${env:NAME}` and `${userHome}` are supported.
- Other profiles that VS Code detects, for example WSL distributions, Cygwin, MSYS2 and Cmder, are started through VS Code. They ignore `cwd` and the folder of a Folder button, and in a multi-root workspace VS Code asks for the folder.
- Profiles that other extensions contribute cannot be started by name.
- If a profile does not exist on a machine, the extension offers to use the default profile instead.

## Workspace Trust

Workspace and Folder buttons come from the settings of a project and run commands. They are ignored until you trust the workspace.

## License

[MIT](LICENSE)
