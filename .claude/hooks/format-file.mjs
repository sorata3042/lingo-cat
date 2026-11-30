// PostToolUse (Edit|Write) hook: format only the file Claude just edited, through Prettier's API (no npm/npx spawn,
// no whole-repo `prettier --write .` that could rewrite files a parallel Task is editing). Never fails the tool call.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

try {
    let raw = '';
    for await (const chunk of process.stdin) raw += chunk;
    const filePath = JSON.parse(raw)?.tool_input?.file_path;
    const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
    if (typeof filePath === 'string') {
        const file = path.resolve(root, filePath);
        const rel = path.relative(root, file);
        // Only files inside the project; skip anything Prettier ignores or has no parser for.
        if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
            const prettier = await import('prettier');
            const info = await prettier.getFileInfo(file, { ignorePath: path.join(root, '.prettierignore') });
            if (!info.ignored && info.inferredParser) {
                const source = await readFile(file, 'utf8');
                const options = (await prettier.resolveConfig(file)) ?? {};
                const formatted = await prettier.format(source, { ...options, filepath: file });
                if (formatted !== source) await writeFile(file, formatted);
            }
        }
    }
} catch {
    // A syntax error mid-edit or a missing node_modules must not block Claude; format:check in CI still gates.
}
