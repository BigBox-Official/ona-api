/**
 * The links guests open. Guest pages sit outside the `/api` prefix (see
 * `app.setup.ts`). Personal and edit links carry a credential: keep their paths
 * in Observe's `UNTRACED_PATHS`.
 */

/** The open link: the bare invitation URL, or a specific link with `?l=`. */
export function openLinkUrl(
  base: string,
  weddingSlug: string,
  invitationSlug: string,
  code?: string,
): string {
  const url = `${base}/i/${weddingSlug}/${invitationSlug}`;
  return code ? `${url}?l=${code}` : url;
}

/** A party's personal link to one invitation. The token alone finds them. */
export function personalLinkUrl(
  base: string,
  weddingSlug: string,
  token: string,
): string {
  return `${base}/i/${weddingSlug}/p/${token}`;
}

/** Where an open-link guest changes their reply. */
export function editLinkUrl(base: string, editToken: string): string {
  return `${base}/r/${editToken}`;
}

/** A helper's invite: a preview page here, which forwards to the web app. */
export function helperInviteUrl(base: string, token: string): string {
  return `${base}/h/${token}`;
}
