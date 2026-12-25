import {
  type TemplateVariable,
  templateVariables,
} from "../constants/template-variable.constant.js";

const BRACED = /\{([^{}]*)\}/g;
const MARKED = /[{[]+[^{}[\]]*[}\]]+/g;
const BRACE_OR_BRACKET = /[{}[\]]/;

const KNOWN_VARIABLES: ReadonlySet<string> = new Set(templateVariables);
const KNOWN_TOKENS: ReadonlySet<string> = new Set(templateVariables.map(templateToken));

function isTemplateVariable(name: string): name is TemplateVariable {
  return KNOWN_VARIABLES.has(name);
}

export function templateToken(variable: TemplateVariable): string {
  return `{${variable}}`;
}

export function fillTemplate(
  text: string,
  valueOf: (variable: TemplateVariable) => string,
): string {
  return text.replace(BRACED, (token, name: string) =>
    isTemplateVariable(name) ? valueOf(name) : token,
  );
}

export function templateVariablesIn(text: string): TemplateVariable[] {
  return templateVariables.filter((variable) => text.includes(templateToken(variable)));
}

export function templateProblem(text: string): string | null {
  const unknown = text.match(MARKED)?.find((token) => !KNOWN_TOKENS.has(token));

  if (unknown !== undefined) {
    return `${unknown} is not a variable. Choose one from the list.`;
  }

  return BRACE_OR_BRACKET.test(text.replace(MARKED, ""))
    ? "Use { } and [ ] only for variables from the list."
    : null;
}
