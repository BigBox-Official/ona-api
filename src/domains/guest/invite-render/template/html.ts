/**
 * A tiny HTML builder: every interpolated value is escaped unless it's already
 * `SafeHtml`. Guest pages render couple-entered text, so nothing is trusted.
 */
export class SafeHtml {
  constructor(readonly value: string) {}
  toString(): string {
    return this.value;
  }
}

type Value = SafeHtml | string | number | boolean | null | undefined | Value[];

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char]);
}

/** Markup written in this repo, never guest or couple input. */
export const raw = (value: string) => new SafeHtml(value);

function render(value: Value): string {
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  if (value === null || value === undefined || value === false) return '';
  return escapeHtml(String(value));
}

export function html(
  strings: TemplateStringsArray,
  ...values: Value[]
): SafeHtml {
  let out = strings[0];
  values.forEach((value, i) => {
    out += render(value) + strings[i + 1];
  });
  return new SafeHtml(out);
}

/** Text with line breaks kept, as paragraphs. */
export function paragraphs(
  text: string | undefined,
  className?: string,
): SafeHtml {
  if (!text?.trim()) return raw('');
  return html`${text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map(
      (block) =>
        html`<p${className ? raw(` class="${className}"`) : ''}>${block
          .split('\n')
          .map((line, i) => (i ? html`<br />${line}` : html`${line}`))}</p>`,
    )}`;
}

/** JSON for a `<script type="application/json">`, safe against `</script>` in values. */
export function jsonForScript(data: unknown): SafeHtml {
  return raw(
    JSON.stringify(data)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      // Line and paragraph separators, which end a line inside a script.
      .replace(/[\u2028\u2029]/g, (char) =>
        char === '\u2028' ? '\\u2028' : '\\u2029',
      ),
  );
}
