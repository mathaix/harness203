// The receiving tab has no model SDK. Reuse the bounds in the tool schema
// for this small closed set of data types at both ends of the channel.
export function check(value, rule, path) {
  const invalid = () => { throw new Error('Check ' + path + ' in the scene.'); };
  if (!rule) invalid();
  if (rule.type === 'array') {
    if (!Array.isArray(value) || value.length < rule.minItems || value.length > rule.maxItems) invalid();
    if (rule.uniqueItems && new Set(value).size !== value.length) invalid();
    for (const item of value) check(item, rule.items, path + ' item');
  } else if (rule.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
    for (const key of rule.required ?? []) if (!Object.hasOwn(value, key)) invalid();
    for (const [key, item] of Object.entries(value)) {
      if (!Object.hasOwn(rule.properties, key)) invalid();
      check(item, rule.properties[key], path + '.' + key);
    }
  } else if (rule.type === 'boolean') {
    if (typeof value !== 'boolean') invalid();
  } else if (rule.type === 'string') {
    if (typeof value !== 'string' || /[\p{Cc}\p{Bidi_Control}]/u.test(value) ||
        (rule.enum ? !rule.enum.includes(value) : value.trim().length < (rule.minLength ?? 0) || value.length > rule.maxLength)) invalid();
  } else if (!Number.isFinite(value) || (rule.type === 'integer' && !Number.isInteger(value)) ||
      value < rule.minimum || value > rule.maximum) invalid();
}
