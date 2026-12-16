import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import Handlebars from 'handlebars';

// Copied beside the compiled code by the `assets` entry in nest-cli.json.
const TEMPLATES = join(__dirname, 'templates');
const PARTIALS = join(TEMPLATES, 'partials');

// Our own instance, so nothing else in the process shares helpers or partials.
const engine = Handlebars.create();
const compiled = new Map<string, Handlebars.TemplateDelegate>();
let partialsLoaded = false;

function loadPartials(): void {
  if (partialsLoaded) return;
  if (existsSync(PARTIALS)) {
    for (const file of readdirSync(PARTIALS).filter((f) =>
      f.endsWith('.hbs'),
    )) {
      engine.registerPartial(
        basename(file, '.hbs'),
        readFileSync(join(PARTIALS, file), 'utf8'),
      );
    }
  }
  partialsLoaded = true;
}

/**
 * An email's HTML from `templates/<name>.hbs`. `{{value}}` is escaped. Strict:
 * a name the data doesn't have throws, so an email never goes out with a hole
 * in it; pass every field the template uses, `null` for the ones left empty.
 */
export function renderEmail(
  name: string,
  data: Record<string, unknown>,
): string {
  let template = compiled.get(name);
  if (!template) {
    loadPartials();
    template = engine.compile(
      readFileSync(join(TEMPLATES, `${name}.hbs`), 'utf8'),
      { strict: true },
    );
    compiled.set(name, template);
  }
  return template(data);
}

const textCompiled = new Map<string, Handlebars.TemplateDelegate>();

/**
 * The plain-text part of an email from `templates/<name>.text.hbs`: the same
 * strict data, but nothing is HTML-escaped (an apostrophe stays an apostrophe).
 */
export function renderEmailText(
  name: string,
  data: Record<string, unknown>,
): string {
  let template = textCompiled.get(name);
  if (!template) {
    template = engine.compile(
      readFileSync(join(TEMPLATES, `${name}.text.hbs`), 'utf8'),
      { strict: true, noEscape: true },
    );
    textCompiled.set(name, template);
  }
  return template(data).trim();
}
