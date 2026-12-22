// The worker and the page check the original tokens. Chrome can discard
// imports when it parses a detached sheet, so its check alone is insufficient.
import { tokenizer, TokenType as T } from '@csstools/css-tokenizer';

// These functions describe formats, gradients and colors without computing an address.
// Literal url() and src() have their own strict reader below.
const IMAGE_FUNCTIONS = new Set([
  'type', 'linear-gradient', 'radial-gradient', 'conic-gradient',
  'repeating-linear-gradient', 'repeating-radial-gradient', 'repeating-conic-gradient',
  'rgb', 'rgba', 'hsl', 'hsla',
]);

const invalid = () => { throw new Error('Could not check this CSS resource. Use a complete, literal address.'); };

export function cssAddresses(css) {
  const stream = tokenizer({ css: String(css) }, { onParseError: invalid });
  const out = new Set();
  const functions = [];
  let imageDepth = 0;

  function next() {
    let token;
    do { token = stream.nextToken(); } while (token[0] === T.Comment || token[0] === T.Whitespace);
    if (token[0] === T.BadURL || token[0] === T.BadString) invalid();
    return token;
  }

  // Quoted url() arrives as three tokens. An unquoted URL is a single token.
  function address(token) {
    if (token[0] === T.URL || token[0] === T.String) return token[4].value;
    if (token[0] !== T.Function || !['url', 'src'].includes(token[4].value.toLowerCase())) invalid();
    const value = next();
    if (value[0] !== T.String || next()[0] !== T.CloseParen) invalid();
    return value[4].value;
  }

  for (;;) {
    const token = next();
    const type = token[0];
    if (type === T.EOF) break;
    if (type === T.AtKeyword && token[4].value.toLowerCase() === 'import') {
      const value = address(next());
      // An embedded stylesheet may load resources of its own, even when
      // the declared media type says otherwise.
      out.add(/^data:/i.test(value.trim().replace(/[\n\r\t]/g, '')) ? 'data:text/css,' : value);
    } else if (type === T.Function || type === T.OpenParen) {
      const name = type === T.Function ? token[4].value.toLowerCase() : '';
      if (name === 'url' || name === 'src') {
        out.add(address(token));
        continue;
      }
      // A function can supply a string from outside this edit. Reject
      // unknown functions at any depth, including those defined by the page.
      if (imageDepth && type === T.Function && !IMAGE_FUNCTIONS.has(name)) {
        throw new Error('This function isn’t supported in image-set(). Try a simple gradient.');
      }
      const image = name === 'image-set' || name === '-webkit-image-set' || name === 'image';
      functions.push(image);
      if (image) imageDepth++;
    } else if (type === T.CloseParen) {
      if (functions.pop()) imageDepth--;
    } else if (type === T.URL || (type === T.String && imageDepth)) {
      out.add(token[4].value);
    }
  }
  if (imageDepth) invalid();
  return [...out];
}
