/**
 * Link-preview fetchers and search bots. WhatsApp, iMessage, Slack and the rest
 * fetch a link to build its preview card the moment it's sent; none of that is
 * a guest opening their invitation. They don't run the page's script either,
 * so this is a second line of defence behind the client-side beacon.
 */
const CRAWLER =
  /whatsapp|facebookexternalhit|facebot|meta-externalagent|twitterbot|slackbot|slack-imgproxy|telegrambot|discordbot|linkedinbot|skypeuripreview|applebot|googlebot|google-inspectiontool|bingbot|yandex|baiduspider|duckduckbot|embedly|pinterest|redditbot|vkshare|viber|snapchat|iframely|preview|crawler|spider|\bbot\b|headlesschrome/i;

export function isLinkPreviewCrawler(userAgent?: string): boolean {
  return !userAgent || CRAWLER.test(userAgent);
}
