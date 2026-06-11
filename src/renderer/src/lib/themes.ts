import type { ITheme } from '@xterm/xterm'

export interface AppTheme {
  id: string
  name: string
  xterm: ITheme
  /** Values for the chrome CSS variables defined in styles.css. */
  chrome: Record<string, string>
}

export const THEMES: AppTheme[] = [
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    xterm: {
      background: '#1e1e22',
      foreground: '#d6d6dd',
      cursor: '#7aa2f7',
      cursorAccent: '#1e1e22',
      selectionBackground: '#3a3f58',
      black: '#1b1b1f',
      red: '#f7768e',
      green: '#9ece6a',
      yellow: '#e0af68',
      blue: '#7aa2f7',
      magenta: '#bb9af7',
      cyan: '#7dcfff',
      white: '#c0caf5',
      brightBlack: '#55555f',
      brightRed: '#ff899d',
      brightGreen: '#b9f27c',
      brightYellow: '#ffcf86',
      brightBlue: '#8cb3ff',
      brightMagenta: '#d0aaff',
      brightCyan: '#a4daff',
      brightWhite: '#e6e6ee'
    },
    chrome: {
      '--bg': '#1e1e22',
      '--bg-panel': '#26262b',
      '--fg': '#d6d6dd',
      '--fg-dim': '#9595a2',
      '--accent': '#7aa2f7',
      '--border': '#36363e'
    }
  },
  {
    id: 'one-dark',
    name: 'One Dark',
    xterm: {
      background: '#282c34',
      foreground: '#abb2bf',
      cursor: '#61afef',
      cursorAccent: '#282c34',
      selectionBackground: '#3e4451',
      black: '#21252b',
      red: '#e06c75',
      green: '#98c379',
      yellow: '#e5c07b',
      blue: '#61afef',
      magenta: '#c678dd',
      cyan: '#56b6c2',
      white: '#abb2bf',
      brightBlack: '#5c6370',
      brightRed: '#ef7682',
      brightGreen: '#a7d189',
      brightYellow: '#f2ce8d',
      brightBlue: '#74bcff',
      brightMagenta: '#d48ae8',
      brightCyan: '#67c8d4',
      brightWhite: '#cfd6e0'
    },
    chrome: {
      '--bg': '#282c34',
      '--bg-panel': '#21252b',
      '--fg': '#abb2bf',
      '--fg-dim': '#7f848e',
      '--accent': '#61afef',
      '--border': '#3a3f4b'
    }
  },
  {
    id: 'dracula',
    name: 'Dracula',
    xterm: {
      background: '#282a36',
      foreground: '#f8f8f2',
      cursor: '#bd93f9',
      cursorAccent: '#282a36',
      selectionBackground: '#44475a',
      black: '#21222c',
      red: '#ff5555',
      green: '#50fa7b',
      yellow: '#f1fa8c',
      blue: '#bd93f9',
      magenta: '#ff79c6',
      cyan: '#8be9fd',
      white: '#f8f8f2',
      brightBlack: '#6272a4',
      brightRed: '#ff6e6e',
      brightGreen: '#69ff94',
      brightYellow: '#ffffa5',
      brightBlue: '#d6acff',
      brightMagenta: '#ff92df',
      brightCyan: '#a4ffff',
      brightWhite: '#ffffff'
    },
    chrome: {
      '--bg': '#282a36',
      '--bg-panel': '#21222c',
      '--fg': '#f8f8f2',
      '--fg-dim': '#9ea1b0',
      '--accent': '#bd93f9',
      '--border': '#3b3d4d'
    }
  },
  {
    id: 'solarized-dark',
    name: 'Solarized Dark',
    xterm: {
      background: '#002b36',
      foreground: '#839496',
      cursor: '#268bd2',
      cursorAccent: '#002b36',
      selectionBackground: '#073642',
      black: '#073642',
      red: '#dc322f',
      green: '#859900',
      yellow: '#b58900',
      blue: '#268bd2',
      magenta: '#d33682',
      cyan: '#2aa198',
      white: '#eee8d5',
      brightBlack: '#586e75',
      brightRed: '#e4504e',
      brightGreen: '#9cb300',
      brightYellow: '#cda109',
      brightBlue: '#4ba2dd',
      brightMagenta: '#dd5093',
      brightCyan: '#3cb8ae',
      brightWhite: '#fdf6e3'
    },
    chrome: {
      '--bg': '#002b36',
      '--bg-panel': '#073642',
      '--fg': '#9fb2b5',
      '--fg-dim': '#657b83',
      '--accent': '#268bd2',
      '--border': '#0e4a59'
    }
  }
]

export function themeById(id: string): AppTheme {
  return THEMES.find((t) => t.id === id) ?? THEMES[0]
}
