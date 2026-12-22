import { httpStatus } from "@automark/shared/constants";

const PAGE_PREVIEW_LENGTH = 300;

const FORM_PATTERN = /<form\b[^>]*\baction="([^"]*)"[^>]*>([\s\S]*?)<\/form>/g;
const HIDDEN_INPUT_PATTERN = /<input type="hidden" name="([^"]*)" value="([^"]*)"\/>/g;
const ACCOUNT_PATTERN = /<span class="user-login">([^<]*)<\/span>/;
const ENTITY_PATTERN = /&(?:amp|lt|gt|quot|#39);/g;

const HTML_ENTITIES: ReadonlyMap<string, string> = new Map([
  ["&amp;", "&"],
  ["&lt;", "<"],
  ["&gt;", ">"],
  ["&quot;", '"'],
  ["&#39;", "'"],
]);

interface PickerForm {
  account: string;
  action: string;
  fields: URLSearchParams;
}

function decodeHtml(text: string): string {
  return text.replace(ENTITY_PATTERN, (entity) => HTML_ENTITIES.get(entity) ?? entity);
}

function pickerForms(html: string): PickerForm[] {
  return [...html.matchAll(FORM_PATTERN)].map(([, action = "", inner = ""]) => ({
    account: decodeHtml(ACCOUNT_PATTERN.exec(inner)?.[1] ?? ""),
    action: decodeHtml(action),
    fields: new URLSearchParams(
      [...inner.matchAll(HIDDEN_INPUT_PATTERN)].map(([, name = "", value = ""]) => [
        decodeHtml(name),
        decodeHtml(value),
      ]),
    ),
  }));
}

export async function authorizeWithEmulator(authorizeUrl: string, account: string): Promise<URL> {
  const page = await fetch(authorizeUrl);
  const html = await page.text();

  if (!page.ok) {
    throw new Error(
      `The authorize page ${authorizeUrl} answered ${page.status}: ${html.slice(0, PAGE_PREVIEW_LENGTH)}`,
    );
  }

  const forms = pickerForms(html);
  const form = forms.find((candidate) => candidate.account === account);

  if (form === undefined) {
    throw new Error(
      `The authorize page lists no "${account}"; it lists: ${forms.map((it) => it.account).join(", ")}`,
    );
  }

  const response = await fetch(new URL(form.action, authorizeUrl), {
    method: "POST",
    body: form.fields,
    redirect: "manual",
  });
  const location = response.headers.get("Location");

  if (response.status !== httpStatus.FOUND || location === null) {
    throw new Error(`The user picker answered ${response.status} without a redirect`);
  }

  const redirect = new URL(location);
  const code = redirect.searchParams.get("code");

  if (code === null || code === "") {
    throw new Error(`The user picker redirected to ${location} without a code`);
  }

  return redirect;
}
