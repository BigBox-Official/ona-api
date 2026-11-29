import { html, raw } from './html';
import { Constants } from '@utils/constants/constants';

// Ona's own woven strips: the page has no couple to borrow a look from.
const MARK = raw(
  '<span class="mark" aria-hidden="true"><i style="background:#B4532A"></i><i style="background:#1F1B16"></i><i style="background:#D9A441"></i><i style="background:#E9DFCC"></i><i style="background:#7A8B6F"></i></span>',
);
const BRAND = raw(
  `<span class="brand"><span class="mark small" aria-hidden="true"><i style="background:#B4532A"></i><i style="background:#1F1B16"></i><i style="background:#D9A441"></i></span>${Constants.APP_NAME}</span>`,
);

/**
 * A page for a link that doesn't lead anywhere (DESIGN §19.16), in Ona's own
 * look and always light. Fully static, with no third-party fonts: every dead
 * link gets the same bytes, so it never says whether the link once worked,
 * was removed or never existed.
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
        <meta name="color-scheme" content="light" />
        <title>${title} · ${Constants.APP_NAME}</title>
        <style>
          body {
            margin: 0;
            min-height: 100vh;
            display: grid;
            place-items: center;
            background: #faf6ee;
            color: #1f1b16;
            font:
              15px/1.55 Manrope,
              'Segoe UI',
              system-ui,
              -apple-system,
              sans-serif;
            padding: 24px 16px;
          }
          main {
            max-width: 340px;
            text-align: center;
            display: grid;
            justify-items: center;
            gap: 14px;
          }
          .mark {
            display: flex;
            gap: 4px;
            height: 34px;
          }
          .mark i {
            width: 9px;
            border-radius: 2px;
          }
          .mark.small {
            height: 18px;
            gap: 3px;
          }
          .mark.small i {
            width: 5px;
          }
          h1 {
            font:
              400 26px/1.2 Fraunces,
              'Iowan Old Style',
              'Palatino Linotype',
              Georgia,
              serif;
            margin: 6px 0 0;
            text-wrap: balance;
          }
          p {
            margin: 0;
            max-width: 280px;
            color: #6e6358;
          }
          .brand {
            font:
              400 18px Fraunces,
              'Iowan Old Style',
              Georgia,
              serif;
            display: flex;
            align-items: center;
            gap: 8px;
            margin-top: 22px;
          }
        </style>
      </head>
      <body>
        <main>
          ${MARK}
          <h1>${title}</h1>
          <p>${message}</p>
          ${BRAND}
        </main>
      </body>
    </html>`.value
  );
}

/**
 * Every dead link: mistyped, removed, unpublished, suspended, or a token that
 * matches nothing. Never names a reason; each would tell a stranger something.
 */
export const LINK_NOT_WORKING = statusPage(
  "This invitation isn't available",
  'The link may be mistyped, or it may have changed. Ask whoever sent it to you for a new one.',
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
        <meta property="og:site_name" content="${Constants.APP_NAME}" />
        <meta property="og:title" content="${title}" />
        <meta property="og:description" content="${description}" />
        <meta http-equiv="refresh" content="0;url=${appUrl}" />
      </head>
      <body>
        <p><a href="${appUrl}">Continue to ${Constants.APP_NAME}</a></p>
      </body>
    </html>`.value
  );
}
