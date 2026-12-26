// Neutralise text controlled by a page before the model reads it, so it cannot imitate
// harness markers or make attached-tab labels and addresses grow without bound.
import { clip } from '../lib.js';

export const MARKER_SPOOF = /\[(Page|Page brief|End of brief|Selection|End of selection|Memory|End of memory|Saved discussion|End of saved discussion|Routine|Use skill|Skill[^\]]*|End of skill|Earlier|Earlier chat|End of earlier chat|Earlier results|End of earlier results|Collected by the script|End of collected by the script|Its script|End of script|What went wrong|End of what went wrong|Earlier tests|End of earlier tests|Embedded frame[^\]]*|Attached tabs?[^\]]*|End of attached tabs|Browser console[^\]]*|Browser network[^\]]*)\]/gi;

export function tameTabText(text) {
  return String(text ?? '').replace(MARKER_SPOOF, '($1)');
}

export function tameTabTitle(title, maxLen = 80) {
  const cleaned = tameTabText(title).replace(/[[\]［］【】〔〕〘〙⟦⟧]/g, ' ').replace(/\s+/g, ' ').trim();
  return clip(cleaned, maxLen);
}

export function tameTabAddress(address) {
  return clip(tameTabText(address).replace(/\[/g, '%5B').replace(/\]/g, '%5D'), 200);
}
