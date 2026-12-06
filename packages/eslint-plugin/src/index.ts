import type { ESLint, Linter, Rule } from 'eslint';

interface AstNode {
  type: string;
  parent?: AstNode;
  [key: string]: unknown;
}

function isIdentifierNamed(node: unknown, name: string): boolean {
  return (
    typeof node === 'object' &&
    node !== null &&
    (node as AstNode).type === 'Identifier' &&
    (node as { name?: unknown }).name === name
  );
}

function collectStateSettersInFunctionScope(fnNode: AstNode): Set<string> {
  const setters = new Set<string>();

  const walk = (node: unknown, isRoot: boolean): void => {
    if (!node || typeof node !== 'object') return;
    const ast = node as AstNode;

    // Do not cross into nested function declarations/expressions (new hook scopes)
    if (
      !isRoot &&
      (ast.type === 'FunctionDeclaration' ||
        ast.type === 'FunctionExpression' ||
        ast.type === 'ArrowFunctionExpression')
    ) {
      return;
    }

    if (ast.type === 'VariableDeclarator') {
      const init = ast['init'] as AstNode | undefined;
      const id = ast['id'] as AstNode | undefined;
      if (
        init?.type === 'CallExpression' &&
        isIdentifierNamed(init['callee'], 'useState') &&
        id?.type === 'ArrayPattern' &&
        Array.isArray(id['elements'])
      ) {
        const second = id['elements'][1] as AstNode | undefined;
        if (second?.type === 'Identifier' && typeof second['name'] === 'string') {
          setters.add(second['name']);
        }
      }
    }

    for (const [key, val] of Object.entries(ast)) {
      if (key === 'parent') continue;
      if (Array.isArray(val)) {
        for (const item of val) walk(item, false);
      } else if (val && typeof val === 'object' && 'type' in val) {
        walk(val, false);
      }
    }
  };

  walk(fnNode, true);
  return setters;
}

function findEnclosingUseFrameComponent(node: AstNode): AstNode | undefined {
  let cursor: AstNode | undefined = node.parent;
  let insideUseFrame = false;

  while (cursor) {
    if (
      (cursor.type === 'ArrowFunctionExpression' || cursor.type === 'FunctionExpression') &&
      cursor.parent?.type === 'CallExpression' &&
      isIdentifierNamed(cursor.parent['callee'], 'useFrame')
    ) {
      insideUseFrame = true;
    } else if (
      insideUseFrame &&
      (cursor.type === 'FunctionDeclaration' ||
        cursor.type === 'FunctionExpression' ||
        cursor.type === 'ArrowFunctionExpression')
    ) {
      return cursor;
    }
    cursor = cursor.parent;
  }
  return undefined;
}

const noStructuralStateInFrame: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow invoking structural React/Mochi useState setters inside useFrame()',
    },
    schema: [],
    messages: {
      stateInFrame:
        'Calling structural state setter "{{setter}}" inside useFrame() causes frame stutters. Use useSignal() for per-frame updates.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const ast = node as unknown as AstNode;
        const callee = ast['callee'] as AstNode | undefined;
        if (!callee || callee.type !== 'Identifier' || typeof callee['name'] !== 'string') {
          return;
        }
        const componentFn = findEnclosingUseFrameComponent(ast);
        if (!componentFn) return;
        const setters = collectStateSettersInFunctionScope(componentFn);
        if (setters.has(callee['name'])) {
          context.report({
            node,
            messageId: 'stateInFrame',
            data: { setter: callee['name'] },
          });
        }
      },
    };
  },
};

const noRawThrowString: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: {
      description:
        'Enforce throwing structured Error / MochiError instances instead of raw strings',
    },
    schema: [],
    messages: {
      rawThrow: 'Throw MochiError or an Error subclass instead of a raw string literal.',
    },
  },
  create(context) {
    return {
      ThrowStatement(node) {
        if (
          (node.argument.type === 'Literal' && typeof node.argument.value === 'string') ||
          node.argument.type === 'TemplateLiteral'
        ) {
          context.report({ node, messageId: 'rawThrow' });
        }
      },
    };
  },
};

export interface MochiEslintPlugin extends ESLint.Plugin {
  readonly meta: { readonly name: string; readonly version: string };
  readonly rules: {
    readonly 'no-structural-state-in-frame': Rule.RuleModule;
    readonly 'no-raw-throw-string': Rule.RuleModule;
  };
  readonly configs: {
    readonly recommended: Linter.Config;
  };
}

const rules = {
  'no-structural-state-in-frame': noStructuralStateInFrame,
  'no-raw-throw-string': noRawThrowString,
};

/** ESLint v9 plugin enforcing MochiJS runtime invariants and coding standards. */
export const mochiEslintPlugin: MochiEslintPlugin = {
  meta: {
    name: '@mochi/eslint-plugin',
    version: '0.1.0',
  },
  rules,
  configs: {
    recommended: {
      plugins: {},
      rules: {
        'mochi/no-structural-state-in-frame': 'error',
        'mochi/no-raw-throw-string': 'error',
      },
    },
  },
};

mochiEslintPlugin.configs.recommended.plugins = { mochi: mochiEslintPlugin };

export default mochiEslintPlugin;
