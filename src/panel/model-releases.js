// Compare versions within one provider's catalog. Publisher prefixes,
// variants, parameter sizes and routing tags are part of the family.
function release(id) {
  const slash = id.lastIndexOf('/') + 1;
  const publisher = id.slice(0, slash);
  const [base, ...tags] = id.slice(slash).split(':');
  const date = base.match(/-(20\d\d-?\d\d-?\d\d)$/);
  const name = date ? base.slice(0, -date[0].length) : base;
  let family = name, version = '0';

  // Anthropic has used both claude-3-5-sonnet and claude-sonnet-4-6.
  const claude = name.match(/^claude-(opus|sonnet|haiku|fable)-(\d+(?:[.-]\d+)?)(-.*)?$/)
    ?? name.match(/^claude-(\d+(?:[.-]\d+)?)-(opus|sonnet|haiku|fable)(-.*)?$/);
  if (claude) {
    const [, a, b, variant = ''] = claude;
    const old = /^\d/.test(a);
    family = 'claude-' + (old ? b : a) + variant;
    version = old ? a : b;
  } else {
    // Avoid treating arbitrary server IDs, sizes like 70b, and quantization
    // tags as versions. Keep unknown models independently selectable.
    const match = name.match(/^(gpt-|gemini-|llama-?|qwen-?|gemma-?|o)(\d+(?:\.\d+){0,2})(o?(?:-.*)?)$/i)
      ?? name.match(/^(.+?-v)(\d+(?:\.\d+){0,2})(-.*|$)/i)
      ?? name.match(/^(.+?-)(\d+(?:\.\d+){1,2})(-.*|$)/);
    if (match) {
      family = match[1] + '#' + match[3];
      version = match[2];
    }
  }

  // Prefer the provider's undated alias over snapshots of that same release.
  const [major, minor = 0, patch = 0] = version.split(/[.-]/).map(Number);
  const snapshot = date ? Number(date[1].replaceAll('-', '')) : Infinity;
  return { id, key: JSON.stringify([publisher, family, tags]), rank: [major, minor, patch, snapshot] };
}

function newer(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

// Keep provider order and the full saved catalog, including any active older
// model. Filtering before search keeps previous releases out of results.
export function latestModels(ids) {
  const choices = new Map();
  for (const id of ids) {
    const model = release(id);
    const current = choices.get(model.key);
    if (!current || newer(model.rank, current.rank)) choices.set(model.key, model);
  }
  return [...choices.values()].map(model => model.id);
}
