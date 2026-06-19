export type { Connection, Runbook } from '../../shared/types'
import type { Connection, Runbook } from '../../shared/types'

/**
 * Seam between the terminal core (App/tabs/panes) and the library UI components.
 * The terminal core implements TerminalActions; library components consume it.
 */
export interface TerminalActions {
  /**
   * Type text into the focused terminal pane. No trailing newline is ever added —
   * the user presses Enter themselves, and multi-line text goes through the
   * paste-guard confirmation instead of running line-by-line (ADR 0002).
   * 'typed' = delivered to the pty; 'guarded' = confirmation dialog opened,
   * delivery pending; 'none' = no terminal to receive the text.
   */
  typeIntoActiveTerminal(text: string): 'typed' | 'guarded' | 'none'
  /** Open a new tab whose pty runs the system `ssh` command for this connection. */
  openConnectionTab(connection: Connection): void
}

export interface CommandPaletteProps {
  open: boolean
  onClose(): void
  actions: TerminalActions
  /** Picking a runbook docks the RunbookPanel; the palette closes itself first. */
  onStartRunbook(runbook: Runbook): void
}

export interface LibrarySidebarProps {
  actions: TerminalActions
  onStartRunbook(runbook: Runbook): void
  /**
   * A request from the app shell (a keyboard shortcut) to open a blank editor
   * for a given kind. The nonce changes on every press so repeated requests for
   * the same kind still fire.
   */
  newItemRequest?: { kind: 'snippet' | 'runbook' | 'connection'; nonce: number }
  /** Called once the request above has been acted on, so the shell can clear it. */
  onNewItemConsumed?(): void
}

export interface RunbookPanelProps {
  runbook: Runbook
  actions: TerminalActions
  /** Title of the terminal currently receiving typed commands; null when none. */
  target: string | null
  /** Name of the runbook's linked connection (step 0), if any. */
  connectionName?: string
  /** Open the linked connection in a new tab. */
  onOpenConnection?(): void
  onClose(): void
}
