import { FileExtension } from '../types.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const JS_TS_KEYWORDS = new Set([
  'import', 'export', 'from', 'const', 'let', 'var', 'function', 'class', 'extends',
  'implements', 'interface', 'type', 'return', 'if', 'else', 'for', 'of', 'in', 'await',
  'async', 'new', 'this', 'super', 'public', 'private', 'protected', 'readonly', 'true',
  'false', 'null', 'undefined', 'void', 'boolean', 'number', 'string', 'require', 'module',
]);

const PY_KEYWORDS = new Set([
  'import', 'from', 'def', 'class', 'return', 'if', 'elif', 'else', 'for', 'in', 'while',
  'async', 'await', 'with', 'as', 'try', 'except', 'True', 'False', 'None', 'not', 'and',
  'or', 'is', 'dict', 'list', 'str', 'int', 'float', 'bool', 'bytes',
]);

const CPP_KEYWORDS = new Set([
  'include', 'pragma', 'once', 'struct', 'class', 'enum', 'void', 'int', 'float', 'double',
  'bool', 'char', 'size_t', 'uint32_t', 'uint8_t', 'const', 'inline', 'template', 'typename',
  'for', 'if', 'return', 'alignas', 'auto', 'std', 'true', 'false', 'nullptr',
]);

function getKeywordSet(ext: FileExtension): Set<string> {
  if (ext === 'py') return PY_KEYWORDS;
  if (ext === 'cpp' || ext === 'h') return CPP_KEYWORDS;
  return JS_TS_KEYWORDS;
}

function highlightLine(line: string, ext: FileExtension): string {
  const keywords = getKeywordSet(ext);
  const commentPrefix = ext === 'py' ? '#' : '//';

  // Detect full or trailing single-line comment outside strings
  let inSingle = false;
  let inDouble = false;
  let inTick = false;
  let commentIndex = -1;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : '';
    if (prev === '\\') continue;

    if (!inDouble && !inTick && ch === "'") inSingle = !inSingle;
    else if (!inSingle && !inTick && ch === '"') inDouble = !inDouble;
    else if (!inSingle && !inDouble && ch === '`') inTick = !inTick;
    else if (!inSingle && !inDouble && !inTick) {
      if (commentPrefix === '#' && ch === '#') {
        // Ignore C++ preprocessor #include / #pragma
        commentIndex = i;
        break;
      }
      if (commentPrefix === '//' && ch === '/' && line[i + 1] === '/') {
        commentIndex = i;
        break;
      }
    }
  }

  const codePart = commentIndex >= 0 ? line.slice(0, commentIndex) : line;
  const commentPart = commentIndex >= 0 ? line.slice(commentIndex) : '';

  // Tokenize codePart safely
  const tokenRegex = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(codePart)) !== null) {
    if (match.index > lastIndex) {
      result += escapeHtml(codePart.slice(lastIndex, match.index));
    }
    const token = match[0];
    const escaped = escapeHtml(token);

    if (token.startsWith('"') || token.startsWith("'") || token.startsWith('`')) {
      result += `<span class="text-[#A5D6A7]">${escaped}</span>`;
    } else if (/^\d/.test(token)) {
      result += `<span class="text-[#F59E0B]">${escaped}</span>`;
    } else if (keywords.has(token)) {
      result += `<span class="text-[#7DD3FC]">${escaped}</span>`;
    } else {
      result += `<span class="text-[#E4E4E7]">${escaped}</span>`;
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < codePart.length) {
    result += escapeHtml(codePart.slice(lastIndex));
  }

  if (commentPart) {
    result += `<span class="text-[#71717A] italic">${escapeHtml(commentPart)}</span>`;
  }

  return result || '&nbsp;';
}

export function renderHighlightedCode(code: string, ext: FileExtension): string {
  const lines = code.split('\n');
  return lines
    .map((line, index) => {
      const lineNum = index + 1;
      return `<div class="flex leading-6 hover:bg-white/[0.03] px-3 rounded-sm">
        <span class="w-8 shrink-0 select-none text-right pr-3 text-[#52525B] tabular-nums">${lineNum}</span>
        <span class="whitespace-pre text-[#D4D4D8]">${highlightLine(line, ext)}</span>
      </div>`;
    })
    .join('');
}
