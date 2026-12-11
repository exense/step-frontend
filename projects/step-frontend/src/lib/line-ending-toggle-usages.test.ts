import { readFileSync } from 'fs';
import { resolve } from 'path';

/*
 * AC-8 of SED-5081: usages of `step-rich-editor` that edit text enable the line ending toggle,
 * read-only usages do not.
 *
 * Rendering every host component (script artefact, keyword script editor, plan create dialog and the two automation
 * package dialogs) needs large provider graphs, so this suite inspects the `<step-rich-editor>` tags of the host
 * templates instead. The text editor dialog (RichEditorDialogService.editText) is covered by a rendered test in
 * step-core: rich-editor-line-ending.scenario.test.ts.
 */

const FRONTEND_LIB = resolve(__dirname);
const CORE_LIB = resolve(__dirname, '../../../step-core/src/lib');

const RICH_EDITOR_TAG = /<step-rich-editor(?=[\s/>])((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const TOGGLE_ENABLED = /(\[lineEndingToggle\]\s*=\s*"\s*true\s*")|(\slineEndingToggle(\s|=|$))/;
const TOGGLE_ANY = /lineEndingToggle/;

const richEditorTags = (templatePath: string): string[] =>
  Array.from(readFileSync(templatePath, 'utf8').matchAll(RICH_EDITOR_TAG)).map((match) => match[1]);

const EDITABLE_USAGES: Array<[string, string, number]> = [
  ['script artefact', `${FRONTEND_LIB}/modules/artefacts/component/script/script.component.html`, 1],
  [
    'keyword script editor',
    `${FRONTEND_LIB}/os-plugins/modules/script-editor/components/script-editor/script-editor.component.html`,
    1,
  ],
  [
    'YAML plan create dialog',
    `${CORE_LIB}/modules/plan-common/components/plan-create-dialog/plan-create-dialog.component.html`,
    1,
  ],
  [
    'automation package upload dialog (two maven snippet editors)',
    `${FRONTEND_LIB}/modules/automation-packages/components/automation-package-upload-dialog/automation-package-upload-dialog.component.html`,
    2,
  ],
  [
    'automation package library upload dialog',
    `${FRONTEND_LIB}/modules/automation-packages/components/automation-package-library-upload-dialog/automation-package-library-upload-dialog.component.html`,
    1,
  ],
];

const READ_ONLY_USAGES: Array<[string, string]> = [
  [
    'plan source dialog',
    `${FRONTEND_LIB}/modules/plan-editor/components/plan-source-dialog/plan-source-dialog.component.html`,
  ],
  [
    'attachment dialog',
    `${CORE_LIB}/modules/attachments/components/attachment-dialog/attachment-dialog.component.html`,
  ],
  ['streaming text', `${CORE_LIB}/modules/attachments/components/streaming-text/streaming-text.component.html`],
];

describe('AC-8: line ending toggle in step-rich-editor usages', () => {
  it.each(EDITABLE_USAGES)('AC-8: %s enables the toggle on every editor', (_, templatePath, expectedEditors) => {
    const tags = richEditorTags(templatePath);

    expect(tags).toHaveLength(expectedEditors);
    tags.forEach((attributes) => expect(attributes).toMatch(TOGGLE_ENABLED));
  });

  it.each(READ_ONLY_USAGES)('AC-8: %s does not enable the toggle', (_, templatePath) => {
    const tags = richEditorTags(templatePath);

    expect(tags.length).toBeGreaterThan(0);
    tags.forEach((attributes) => expect(attributes).not.toMatch(TOGGLE_ANY));
  });
});
