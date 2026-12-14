# Terminal Spawn

Terminal Spawn adds a list of buttons to VS Code. Each button opens a new terminal with a shell of your choice, in a directory of your choice, and runs a command in it. Buttons can be defined per user or per workspace.

Example: a button named "Spawn Claude" that opens a PowerShell terminal in the project folder and runs `claude`.

## Features

- A **Terminal Spawn** view in the activity bar that lists all buttons. A click on a button opens a new, focused terminal that is named after the button.
- A terminal profile per button, for example PowerShell, Command Prompt or Git Bash.
- A working directory per button, including a specific folder of a multi-root workspace.
- Optional status bar items for the buttons you use most.
- User buttons for all projects and Workspace buttons for one project. Both lists are shown together.
- A guided dialog to add and edit buttons, and direct access to `settings.json`.

## Usage

1. Open the **Terminal Spawn** view in the activity bar.
2. Select **Add Button** (the plus icon) and enter the name, the terminal profile, the command and the working directory.
3. Choose whether to save the button to the Workspace or User settings.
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
| `name` | yes | Label of the button and name of the terminal. |
| `command` | no | Command that is typed into the new terminal. Without it, a plain terminal opens. |
| `profile` | no | Name of a terminal profile. Without it, the default profile is used. |
| `cwd` | no | Working directory of the terminal. See below. |
| `execute` | no | Set to `false` to type the command without submitting it. |
| `icon` | no | ID of a [product icon](https://code.visualstudio.com/api/references/icons-in-labels#icon-listing). |
| `statusBar` | no | Set to `true` to also show the button in the status bar. |

### Working directory

- `${workspaceFolder:Name}` is a folder of a multi-root workspace, selected by its name.
- `${workspaceFolder}` is the first workspace folder. `${userHome}` is your home directory.
- A relative path is resolved against the workspace folder. In a multi-root workspace it is resolved against the folder that contains the `.code-workspace` file.
- Without `cwd`, the terminal starts in the workspace folder. In a multi-root workspace, the extension asks for the folder on every click.

### Terminal profiles

`profile` takes the name that the profile has in the dropdown of the terminal panel. The built-in profiles of VS Code and the profiles from `terminal.integrated.profiles.*` are supported.

- Profiles that only VS Code can detect, for example WSL distributions, open in the default directory and ignore `cwd`.
- Profiles that other extensions contribute cannot be started by name.
- If a profile does not exist on a machine, the extension offers to use the default profile instead.

## Workspace Trust

Workspace buttons come from the settings of a project and run commands. They are ignored until you trust the workspace.

## License

[MIT](LICENSE)
