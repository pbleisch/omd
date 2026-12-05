import type { HostToEditor } from '../shared/messages';

/** The slice of `vscode.WorkspaceConfiguration` read here, so this stays testable without VS Code. */
export interface ConfigReader {
  get<T>(section: string, defaultValue: T): T;
}

/** The `zoomConfig` message for an opening editor, from the `omd.zoom` configuration section. */
export function zoomConfigMessage(cfg: ConfigReader): HostToEditor {
  return { type: 'zoomConfig', defaultZoom: cfg.get<number>('default', 100) };
}
