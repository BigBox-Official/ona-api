import { html } from './html';

/**
 * A plain page for a link that doesn't lead anywhere. It never says whether the
 * link once worked, was removed or never existed.
 */
export function statusPage(title: string, message: string): string {
  return (
    '<!doctype html>' +
    html`<html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
        <meta name="robots" content="noindex, nofollow" />
        <title>${title} · Ona</title>
        <style>
          body {
            margin: 0;
            min-height: 100vh;
            display: grid;
            place-items: center;
            background: #faf6ee;
            color: #1f1b16;
            font:
              16px/1.6 'Segoe UI',
              system-ui,
              -apple-system,
              sans-serif;
            padding: 24px;
          }
          main {
            max-width: 420px;
            text-align: center;
            display: grid;
            gap: 12px;
          }
          h1 {
            font:
              400 30px/1.2 'Iowan Old Style',
              'Palatino Linotype',
              Georgia,
              serif;
            margin: 0;
          }
          p {
            margin: 0;
            color: #6e6358;
          }
          b {
            color: #9a4421;
            font-weight: 700;
            letter-spacing: 0.18em;
            text-transform: uppercase;
            font-size: 12px;
          }
        </style>
      </head>
      <body>
        <main>
          <b>Ona</b>
          <h1>${title}</h1>
          <p>${message}</p>
        </main>
      </body>
    </html>`.value
  );
}

export const LINK_NOT_WORKING = statusPage(
  "This link isn't working",
  'Ask the couple to send you the invitation again.',
);

export const SERVER_TROUBLE = statusPage(
  "We're having trouble on our side",
  'Try again in a moment.',
);

/**
 * A helper's invite link: preview tags for WhatsApp ("Help with Tolu & Marco's
 * guest list"), then straight on to the web app, which runs the sign-in.
 */
export function helperInvitePage(options: {
  title: string;
  description: string;
  appUrl: string;
}): string {
  const { title, description, appUrl } = options;
  return (
    '<!doctype html>' +
    html`<html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="referrer" content="no-referrer" />
        <meta name="robots" content="noindex, nofollow" />
        <title>${title}</title>
        <meta name="description" content="${description}" />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Ona" />
        <meta property="og:title" content="${title}" />
        <meta property="og:description" content="${description}" />
        <meta http-equiv="refresh" content="0;url=${appUrl}" />
      </head>
      <body>
        <p><a href="${appUrl}">Continue to Ona</a></p>
      </body>
    </html>`.value
  );
}
