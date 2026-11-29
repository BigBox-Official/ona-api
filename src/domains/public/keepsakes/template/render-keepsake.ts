import type { KeepsakeContent } from '../utils/keepsake-content';
import { heirloomPage } from './heirloom-page';
import { keepsakePage } from './keepsake-page';
import { signaturePage } from './signature-page';

/** The print HTML for the design asked for. */
export function renderKeepsake(content: KeepsakeContent): string {
  switch (content.design) {
    case 'heirloom':
      return heirloomPage(content);
    case 'signature':
      return signaturePage(content);
    default:
      return keepsakePage(content);
  }
}
