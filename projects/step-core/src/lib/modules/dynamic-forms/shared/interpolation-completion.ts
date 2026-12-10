import { TextCompletionRange } from '../../rich-editor/types/text-completion';

const IDENTIFIER_START = '[$_\\p{ID_Start}\\p{Sc}\\p{Pc}]';
const IDENTIFIER_PART = '[$_\\p{ID_Continue}\\p{Sc}\\p{Pc}]';
const IDENTIFIER = `${IDENTIFIER_START}${IDENTIFIER_PART}*`;
const IDENTIFIER_FIRST_CHARACTER = new RegExp(`^${IDENTIFIER_START}$`, 'u');
const IDENTIFIER_CHARACTER = new RegExp(`^${IDENTIFIER_PART}$`, 'u');
const IDENTIFIER_TOKEN = new RegExp(IDENTIFIER, 'uy');
const NUMBER_TOKEN = /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?[\d_]+)?[gGdDfFlLiI]?)/y;

interface GroovyContext {
  delimiter?: string;
  interpolated?: boolean;
  braces: number;
}

function isGroovyCodeAt(value: string, position: number): boolean {
  const contexts: GroovyContext[] = [{ braces: 0 }];
  let canStartValue = true;
  let index = 0;
  while (index < position) {
    const context = contexts[contexts.length - 1];
    const character = value[index];
    if (context.delimiter) {
      const dollarSlashy = context.delimiter === '/$';
      if (
        (dollarSlashy && character === '$' && /[$/]/.test(value[index + 1] ?? '')) ||
        (!dollarSlashy && character === '\\')
      ) {
        index += 2;
      } else if (value.startsWith(context.delimiter, index)) {
        index += context.delimiter.length;
        contexts.pop();
        canStartValue = false;
      } else if (context.interpolated && value.startsWith('${', index)) {
        index += 2;
        contexts.push({ braces: 1 });
        canStartValue = true;
      } else if (context.interpolated && character === '$') {
        IDENTIFIER_TOKEN.lastIndex = index + 1;
        const variable = IDENTIFIER_TOKEN.exec(value);
        if (variable && position <= IDENTIFIER_TOKEN.lastIndex) {
          return true;
        }
        index++;
      } else {
        index++;
      }
      continue;
    }
    if (value.startsWith('//', index) || value.startsWith('/*', index)) {
      const line = value[index + 1] === '/';
      const closing = value.indexOf(line ? '\n' : '*/', index + 2);
      const end = closing < 0 ? value.length : closing + (line ? 0 : 2);
      if (position < end) {
        return false;
      }
      index = end;
      continue;
    }
    if (
      character === "'" ||
      character === '"' ||
      value.startsWith('$/', index) ||
      (character === '/' && canStartValue && value[index + 1] !== '=')
    ) {
      const dollarSlashy = value.startsWith('$/', index);
      const delimiter = dollarSlashy
        ? '/$'
        : value.startsWith(character.repeat(3), index) && character !== '/'
          ? character.repeat(3)
          : character;
      contexts.push({ delimiter, interpolated: character !== "'", braces: 0 });
      index += dollarSlashy ? 2 : delimiter.length;
      continue;
    }
    IDENTIFIER_TOKEN.lastIndex = index;
    const identifier = IDENTIFIER_TOKEN.exec(value);
    if (identifier) {
      canStartValue = /^(return|throw|case|assert|in|instanceof|new)$/.test(identifier[0]);
      index = IDENTIFIER_TOKEN.lastIndex;
      continue;
    }
    NUMBER_TOKEN.lastIndex = index;
    if (NUMBER_TOKEN.exec(value)) {
      index = NUMBER_TOKEN.lastIndex;
      canStartValue = false;
      continue;
    }
    if (character === '{' && context.braces) {
      context.braces++;
    } else if (character === '}' && context.braces && --context.braces === 0) {
      contexts.pop();
    }
    if (!/\s/.test(character)) {
      canStartValue = !/[)\]}]/.test(character);
    }
    index++;
  }
  return !contexts[contexts.length - 1].delimiter;
}

function previousCharacter(value: string, position: number): string {
  const length = position > 1 && value.codePointAt(position - 2)! > 0xffff ? 2 : 1;
  return value.slice(position - length, position);
}

function skipCharactersBackwards(value: string, position: number, characters: RegExp): number {
  while (position > 0) {
    const character = previousCharacter(value, position);
    if (!characters.test(character)) {
      break;
    }
    position -= character.length;
  }
  return position;
}

function pathSegmentStart(value: string, end: number): number | undefined {
  let position = end;
  while (value[position - 1] === ']') {
    position = skipCharactersBackwards(value, position - 1, /\s/);
    const digitsEnd = position;
    position = skipCharactersBackwards(value, position, /\d/);
    if (position === digitsEnd) {
      return undefined;
    }
    if (value[position - 1] === '-') {
      position--;
    }
    position = skipCharactersBackwards(value, position, /\s/);
    if (value[position - 1] !== '[') {
      return undefined;
    }
    position = skipCharactersBackwards(value, position - 1, /\s/);
  }
  const start = skipCharactersBackwards(value, position, IDENTIFIER_CHARACTER);
  if (start === position || !IDENTIFIER_FIRST_CHARACTER.test(String.fromCodePoint(value.codePointAt(start)!))) {
    return undefined;
  }
  return start;
}

function propertySeparatorStart(value: string, end: number): number | undefined {
  let position = skipCharactersBackwards(value, end, /\s/);
  if (value[position - 1] !== '.') {
    return undefined;
  }
  position--;
  if (value[position - 1] === '?' || value[position - 1] === '*') {
    position--;
  }
  return skipCharactersBackwards(value, position, /\s/);
}

function pathStart(value: string, end: number): number | undefined {
  let start = pathSegmentStart(value, end);
  if (start === undefined) {
    const separator = propertySeparatorStart(value, end);
    start = separator === undefined ? undefined : pathSegmentStart(value, separator);
  }
  while (start !== undefined) {
    const separator = propertySeparatorStart(value, start);
    const parent = separator === undefined ? undefined : pathSegmentStart(value, separator);
    if (parent === undefined) {
      break;
    }
    start = parent;
  }
  return start;
}

function pathRange(value: string, start: number, end: number): TextCompletionRange | undefined {
  const tokenStart = pathStart(value, start);
  if (tokenStart === undefined) {
    return undefined;
  }
  const preceding = tokenStart > 0 ? previousCharacter(value, tokenStart) : undefined;
  if (preceding && IDENTIFIER_CHARACTER.test(preceding)) {
    return undefined;
  }
  const beforeToken = value.slice(0, tokenStart).trimEnd();
  if (beforeToken.endsWith('.') && !beforeToken.endsWith('..')) {
    return undefined;
  }
  let tokenEnd = start;
  for (const character of value.slice(start)) {
    if (!IDENTIFIER_CHARACTER.test(character)) {
      break;
    }
    tokenEnd += character.length;
  }
  if (end > tokenEnd) {
    return undefined;
  }
  const raw = value.slice(tokenStart, start);
  const separator = /\s*(?:\?\.|\*\.|\.)\s*/g;
  const index = /\s*\[\s*(-?\d+)\s*\]/g;
  const prefix = raw.replace(separator, '.').replace(index, '[$1]');
  const lastDot = raw.lastIndexOf('.');
  const qualifier = lastDot < 0 ? '' : raw.slice(0, lastDot + 1);
  const normalizedQualifier = qualifier.replace(separator, '.').replace(index, '[$1]');
  return {
    start: tokenStart,
    end: tokenEnd,
    prefix,
    insertText: (expression) => qualifier + expression.slice(normalizedQualifier.length),
  };
}

export function getExpressionRange(value: string, start: number, end: number): TextCompletionRange | undefined {
  const range = pathRange(value, start, end);
  if (!range) {
    return undefined;
  }
  if (isGroovyCodeAt(value, range.start)) {
    return range;
  }
  if (value[range.start] === '$' && isGroovyCodeAt(value, range.start + 1)) {
    return { ...range, prefix: range.prefix.slice(1), insertText: (expression) => range.insertText(`$${expression}`) };
  }
  return undefined;
}

export function getInterpolationRange(value: string, start: number, end: number): TextCompletionRange | undefined {
  const opening = value.lastIndexOf('${', start);
  if (opening < 0 || value[opening - 1] === '$') {
    return undefined;
  }
  const contentStart = opening + 2;
  if (start < contentStart) {
    return undefined;
  }
  const fragment = value.slice(contentStart);
  const range =
    start === contentStart && start === end
      ? { start: 0, end: 0, prefix: '', insertText: (expression: string): string => expression }
      : pathRange(fragment, start - contentStart, end - contentStart);
  if (!range || range.start !== 0) {
    return undefined;
  }
  const tokenEnd = contentStart + range.end;
  const closing = value.indexOf('}', tokenEnd);
  const nextOpening = value.indexOf('${', tokenEnd);
  if (closing > tokenEnd && (nextOpening < 0 || closing < nextOpening)) {
    return { ...range, start: contentStart, end: tokenEnd };
  }
  return {
    start: opening,
    end: tokenEnd + (value[tokenEnd] === '}' ? 1 : 0),
    prefix: range.prefix,
    allowFollowingSeparator: value[tokenEnd] !== '}',
    insertText: (expression, options) =>
      `\${${range.insertText(expression)}${!options?.continuePath || value[tokenEnd] === '}' ? '}' : ''}`,
  };
}
