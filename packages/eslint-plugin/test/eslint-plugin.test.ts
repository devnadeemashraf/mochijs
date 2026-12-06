import { Linter } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import mochiEslintPlugin from '../src/index.js';

function lintCode(code: string) {
  const linter = new Linter();
  return linter.verify(
    code,
    [
      {
        files: ['**/*.ts', '**/*.tsx'],
        languageOptions: {
          parser: tseslint.parser,
          parserOptions: { ecmaFeatures: { jsx: true } },
        },
        plugins: { mochi: mochiEslintPlugin },
        rules: {
          'mochi/no-structural-state-in-frame': 'error',
          'mochi/no-raw-throw-string': 'error',
        },
      },
    ],
    'example.tsx',
  );
}

describe('@mochi/eslint-plugin seam', () => {
  it('flags useState setter invocation inside useFrame()', () => {
    const messages = lintCode(`
      function Player() {
        const [x, setX] = useState(0);
        useFrame((dt) => {
          setX(x + dt);
        });
        return null;
      }
    `);

    expect(messages).toHaveLength(1);
    expect(messages[0]?.ruleId).toBe('mochi/no-structural-state-in-frame');
    expect(messages[0]?.message).toContain('useSignal');
  });

  it('allows Signal updates inside useFrame()', () => {
    const messages = lintCode(`
      function Player() {
        const x = useSignal(0);
        useFrame((dt) => {
          x.value += dt;
        });
        return null;
      }
    `);

    expect(messages).toHaveLength(0);
  });

  it('flags throwing raw string literals', () => {
    const messages = lintCode(`throw 'boom';`);
    expect(messages).toHaveLength(1);
    expect(messages[0]?.ruleId).toBe('mochi/no-raw-throw-string');
  });
});
