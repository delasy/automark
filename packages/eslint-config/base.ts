import js from "@eslint/js";
import type { Linter } from "eslint";
import { defineConfig } from "eslint/config";
import { join, resolve } from "node:path";
import tseslint from "typescript-eslint";

function constantAt(path: string): string[] {
  return [
    `[${path}.type='Literal']`,
    `[${path}.type='Identifier'][${path}.name='undefined']`,
    `[${path}.type='TemplateLiteral'][${path}.expressions.length=0]`,
    `[${path}.type='UnaryExpression'][${path}.argument.type='Literal']`,
    `[${path}.type='ArrayExpression'][${path}.elements.length=0]`,
  ];
}

const RETURN_ONLY =
  "[body.type='BlockStatement'][body.body.length=1][body.body.0.type='ReturnStatement']";

const SWALLOWING_HANDLER = `:matches(ArrowFunctionExpression, FunctionExpression):matches(${[
  "[body.type='BlockStatement'][body.body.length=0]",
  `${RETURN_ONLY}:not([body.body.0.argument])`,
  ...constantAt("body"),
  ...constantAt("body.body.0.argument").map((test) => `${RETURN_ONLY}${test}`),
].join(", ")})`;

const SWALLOWED_REJECTION = `:matches(${[
  `CallExpression[callee.property.name='catch'] > ${SWALLOWING_HANDLER}:nth-child(1)`,
  `CallExpression[callee.property.name='then'] > ${SWALLOWING_HANDLER}:nth-child(2)`,
].join(", ")})`;

const STATUS = "/^[1-5][0-9]{2}$/";
const STATUS_NAME = "/^status(Code)?$/";
const COMPARISON = "/^[!=]==?$|^[<>]=?$/";
const STATUS_SUBJECT = "/^(status|statusCode|[a-z][A-Za-z0-9]*Status)$/";
const STATUS_MATCHER =
  "/^(toBe|toEqual|toStrictEqual|toBeGreaterThan|toBeGreaterThanOrEqual|toBeLessThan|toBeLessThanOrEqual)$/";
const TIME_FACTOR = "/^(24|60|1_?000|3_?600|60_?000|86_?400|3_?600_?000|86_?400_?000)$/";

function statusSubjectAt(path: string): string {
  return `:matches(${[
    `[${path}.name=${STATUS_SUBJECT}]`,
    `[${path}.property.name=${STATUS_SUBJECT}]`,
    `[${path}.expression.property.name=${STATUS_SUBJECT}]`,
    `[${path}.callee.property.name=${STATUS_SUBJECT}]`,
  ].join(", ")})`;
}

function statusAssertion(expectPath: string): string {
  return `CallExpression[callee.property.name=${STATUS_MATCHER}][${expectPath}.callee.name='expect']${statusSubjectAt(`${expectPath}.arguments.0`)} > Literal[raw=${STATUS}]`;
}

interface RestrictedSyntax {
  message: string;
  selector: string;
}

const EVERYWHERE: RestrictedSyntax[] = [
  {
    selector:
      "ImportDeclaration[source.value=/^zod($|\\u002F)/] > :matches(ImportSpecifier[imported.name='z'], ImportDefaultSpecifier)",
    message:
      'Use `import * as z from "zod"`. A named or default `z` import keeps zod\'s whole namespace, every locale included, so the bundler cannot drop what the file does not use.',
  },
  {
    selector: SWALLOWED_REJECTION,
    message:
      "Don't discard a rejection with an empty handler or one that returns a constant. Ignore only the failure you expect, through a named helper, and report or rethrow the rest (.claude/guidance/shared-rule.md).",
  },
];

const DURATION: RestrictedSyntax[] = [
  {
    selector: `:matches(${[
      `BinaryExpression[operator='*'][left.type='Literal'][right.type='Literal']:matches([left.raw=${TIME_FACTOR}], [right.raw=${TIME_FACTOR}])`,
      "BinaryExpression[operator='*'][right.raw=/^1_?000$/][left.type='BinaryExpression'][left.operator='*'][left.right.raw='60']:not([left.left.type='Literal'])",
    ].join(", ")})`,
    message:
      "Write durations with `time.*` from `@automark/shared/constants`, never hand-multiplied units (.claude/guidance/shared-rule.md).",
  },
];

const HTTP_STATUS: RestrictedSyntax[] = [
  {
    selector: `:matches(${[
      `NewExpression[callee.name='HTTPException'] > Literal[raw=${STATUS}]`,
      `CallExpression[callee.property.name=/^(json|body|text|html|newResponse|redirect|status)$/] > Literal[raw=${STATUS}]`,
      `Property[key.name=${STATUS_NAME}][value.raw=${STATUS}]`,
      `Property[key.name='responses'] > ObjectExpression > Property:matches([key.raw=${STATUS}], [key.value=${STATUS}])`,
      `BinaryExpression[operator=${COMPARISON}]:matches([left.name=${STATUS_SUBJECT}], [left.property.name=${STATUS_SUBJECT}])[right.raw=${STATUS}]`,
      `BinaryExpression[operator=${COMPARISON}]:matches([right.name=${STATUS_SUBJECT}], [right.property.name=${STATUS_SUBJECT}])[left.raw=${STATUS}]`,
      `SwitchStatement:matches([discriminant.name=${STATUS_SUBJECT}], [discriminant.property.name=${STATUS_SUBJECT}]) > SwitchCase[test.raw=${STATUS}]`,
      `VariableDeclarator[id.name=/STATUS/][init.raw=${STATUS}]`,
      statusAssertion("callee.object"),
      statusAssertion("callee.object.object"),
      `CallExpression[callee.property.name='toHaveProperty'][arguments.0.value=${STATUS_SUBJECT}] > Literal[raw=${STATUS}]`,
    ].join(", ")})`,
    message:
      "Write HTTP statuses as `httpStatus.NAME` from `@automark/shared/constants`, never a bare number (.claude/guidance/shared-rule.md).",
  },
];

const CLASS_NAME: RestrictedSyntax[] = [
  {
    selector:
      "JSXAttribute[name.name='className'] > JSXExpressionContainer > :matches(ConditionalExpression, LogicalExpression, TemplateLiteral:not([expressions.length=0]), BinaryExpression[operator='+'], CallExpression[callee.property.name='join'])",
    message:
      "Compose a conditional or computed `className` with `cn` from `@automark/ui` (.claude/guidance/frontend-rule.md).",
  },
];

const TAB_PANEL_ROLE = `CallExpression:matches([callee.property.name='getByRole'], [callee.name='getByRole']):matches([arguments.0.value='tabpanel'], [arguments.0.expressions.length=0][arguments.0.quasis.0.value.cooked='tabpanel'])`;
const TAB_PANEL_SELECTOR_TEXT = "/role\\s*=\\s*[\"']?tabpanel/";

const TAB_PANEL: RestrictedSyntax[] = [
  {
    selector: `:matches(${[
      `${TAB_PANEL_ROLE}[arguments.length=1]`,
      `${TAB_PANEL_ROLE} > ObjectExpression:nth-child(2):not(:has(> Property:matches([key.name='name'], [key.value='name'])))`,
      `${TAB_PANEL_ROLE} > :not(ObjectExpression):nth-child(2)`,
      `Literal[value=${TAB_PANEL_SELECTOR_TEXT}]`,
      `TemplateElement[value.cooked=${TAB_PANEL_SELECTOR_TEXT}]`,
    ].join(", ")})`,
    message:
      "Reach a tab panel by its tab's name through `openTab` or `tabPanel` in `tests/support/tabs.ts`. An unnamed tabpanel locator also matches the panel a tab switch is leaving for a frame, since Playwright ignores `inert`.",
  },
];

const REPO_ROOT = resolve(import.meta.dirname, "../..");
const LITERAL_STATUS_WORKSPACES = ["apps/state-worker", "packages/db"];
const FRONTEND_WORKSPACES = ["apps/web", "packages/ui"];
const CODE_DIRS = ["src", "tests", "test", "e2e"];
const TEST_SUFFIXES = ["test", "spec"];
const CODE_FILES = [
  ...CODE_DIRS.map((dir) => `${dir}/**`),
  ...TEST_SUFFIXES.map((suffix) => `**/*.${suffix}.*`),
];
const CODE_TSX_FILES = [
  ...CODE_DIRS.map((dir) => `${dir}/**/*.tsx`),
  ...TEST_SUFFIXES.map((suffix) => `**/*.${suffix}.tsx`),
];

function restrictSyntax(...groups: RestrictedSyntax[][]): Linter.RulesRecord {
  return { "no-restricted-syntax": ["error", ...groups.flat()] };
}

export default defineConfig(
  {
    ignores: [
      ".next/**",
      ".open-next/**",
      ".turbo/**",
      ".wrangler/**",
      "build/**",
      "coverage/**",
      "dist/**",
      "node_modules/**",
      "out/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      ...restrictSyntax(EVERYWHERE),
    },
  },
  { files: CODE_FILES, rules: restrictSyntax(EVERYWHERE, DURATION, HTTP_STATUS) },
  LITERAL_STATUS_WORKSPACES.map((workspace) => ({
    basePath: join(REPO_ROOT, workspace),
    files: CODE_FILES,
    rules: restrictSyntax(EVERYWHERE, DURATION),
  })),
  FRONTEND_WORKSPACES.flatMap((workspace) => [
    {
      basePath: join(REPO_ROOT, workspace),
      files: ["**/*.tsx"],
      rules: restrictSyntax(EVERYWHERE, CLASS_NAME),
    },
    {
      basePath: join(REPO_ROOT, workspace),
      files: CODE_TSX_FILES,
      rules: restrictSyntax(EVERYWHERE, DURATION, HTTP_STATUS, CLASS_NAME),
    },
  ]),
  {
    basePath: join(REPO_ROOT, "apps/web"),
    files: ["tests/**/*.ts"],
    ignores: ["tests/support/tabs.ts"],
    rules: restrictSyntax(EVERYWHERE, DURATION, HTTP_STATUS, TAB_PANEL),
  },
);
