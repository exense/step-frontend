import { RichEditorComponent } from './components/rich-editor/rich-editor.component';
import { RichEditorDialogComponent } from './components/rich-editor-dialog/rich-editor-dialog.component';
import { RichEditorSettingsBarComponent } from './components/rich-editor-settings-bar/rich-editor-settings-bar.component';
import { RichEditorChangeStatusComponent } from './components/rich-editor-change-status/rich-editor-change-status.component';

export * from './components/rich-editor/rich-editor.component';
export * from './components/rich-editor-dialog/rich-editor-dialog.component';
export * from './components/rich-editor-settings-bar/rich-editor-settings-bar.component';
export * from './components/rich-editor-change-status/rich-editor-change-status.component';
export * from './injectables/rich-editor-dialog.service';
export * from './types/ace-mode.enum';
export * from './types/rich-editor-change-status.enum';
export * from './types/text-completion';
export * from './directives/text-completion.directive';
export * from './components/text-completions/text-completions.component';

export const RICH_EDITOR_EXPORTS = [
  RichEditorComponent,
  RichEditorDialogComponent,
  RichEditorSettingsBarComponent,
  RichEditorChangeStatusComponent,
];
