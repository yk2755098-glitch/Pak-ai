type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'paren'; value: '(' | ')' }
  | { type: 'comma' };

const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: (x) => {
    if (x < 0) throw new Error('sqrt domain error: negative input');
    return Math.sqrt(x);
  },
  abs: (x) => Math.abs(x),
  round: (x, decimals = 0) => {
    const factor = 10 ** decimals;
    return Math.round(x * factor) / factor;
  },
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  log: (x) => {
    if (x <= 0) throw new Error('log domain error: input must be positive');
    return Math.log10(x);
  },
  ln: (x) => {
    if (x <= 0) throw new Error('ln domain error: input must be positive');
    return Math.log(x);
  },
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  pow: (a, b) => a ** b,
  min: (...args) => {
    if (args.length === 0) throw new Error('min requires at least 1 argument');
    return Math.min(...args);
  },
  max: (...args) => {
    if (args.length === 0) throw new Error('max requires at least 1 argument');
    return Math.max(...args);
  },
};

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let numStr = '';
      let dotCount = 0;
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        if (expr[i] === '.') dotCount += 1;
        if (dotCount > 1) throw new Error('Invalid numeric literal');
        numStr += expr[i];
        i += 1;
      }
      if (expr[i] === 'e' || expr[i] === 'E') {
        numStr += expr[i];
        i += 1;
        if (expr[i] === '+' || expr[i] === '-') {
          numStr += expr[i];
          i += 1;
        }
        let expDigits = 0;
        while (i < expr.length && /[0-9]/.test(expr[i])) {
          numStr += expr[i];
          i += 1;
          expDigits += 1;
        }
        if (expDigits === 0) throw new Error('Invalid scientific notation');
      }
      const value = Number(numStr);
      if (!Number.isFinite(value)) throw new Error(`Invalid number: ${numStr}`);
      tokens.push({ type: 'number', value });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let ident = '';
      while (i < expr.length && /[a-zA-Z0-9_]/.test(expr[i])) {
        ident += expr[i];
        i += 1;
      }
      tokens.push({ type: 'ident', value: ident.toLowerCase() });
      continue;
    }

    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i += 1;
      continue;
    }

    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i += 1;
      continue;
    }

    if ('+-*/^%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }

    throw new Error(`Unsupported character in expression: "${ch}"`);
  }

  return tokens;
}

export function evaluateMathExpression(expression: string): number {
  const trimmed = expression.trim();
  if (!trimmed || trimmed.length > 500) {
    throw new Error('Expression must be between 1 and 500 characters.');
  }

  const tokens = tokenize(trimmed);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === 'op' && (peek() as { value: string }).value === '+' || peek()?.type === 'op' && (peek() as { value: string }).value === '-') {
      const op = (consume() as { value: string }).value;
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (
      peek()?.type === 'op' &&
      ['*', '/', '%'].includes((peek() as { value: string }).value)
    ) {
      const op = (consume() as { value: string }).value;
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        left /= right;
      } else {
        if (right === 0) throw new Error('Modulo by zero');
        left %= right;
      }
    }
    return left;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && (peek() as { value: string }).value === '^') {
      consume();
      const exponent = parsePower();
      return base ** exponent;
    }
    return base;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && ((peek() as { value: string }).value === '-' || (peek() as { value: string }).value === '+')) {
      const op = (consume() as { value: string }).value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const token = peek();
    if (!token) throw new Error('Unexpected end of expression');

    if (token.type === 'number') {
      consume();
      return token.value;
    }

    if (token.type === 'paren' && token.value === '(') {
      consume();
      const val = parseExpression();
      const closing = consume();
      if (!closing || closing.type !== 'paren' || closing.value !== ')') {
        throw new Error('Expected closing parenthesis ")"');
      }
      return val;
    }

    if (token.type === 'ident') {
      consume();
      const next = peek();
      if (next && next.type === 'paren' && next.value === '(') {
        const fn = FUNCTIONS[token.value];
        if (!fn) throw new Error(`Unknown function: ${token.value}`);
        consume(); // '('
        const args: number[] = [];
        if (!(peek()?.type === 'paren' && (peek() as { value: string }).value === ')')) {
          args.push(parseExpression());
          while (peek()?.type === 'comma') {
            consume();
            args.push(parseExpression());
          }
        }
        const closing = consume();
        if (!closing || closing.type !== 'paren' || closing.value !== ')') {
          throw new Error(`Expected closing parenthesis for ${token.value}()`);
        }
        return fn(...args);
      }

      if (Object.prototype.hasOwnProperty.call(CONSTANTS, token.value)) {
        return CONSTANTS[token.value];
      }
      throw new Error(`Unknown identifier: ${token.value}`);
    }

    throw new Error('Unexpected token in expression');
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing tokens in expression');
  }
  if (!Number.isFinite(result)) {
    throw new Error('Expression evaluated to a non-finite number');
  }
  return result;
}