// Public clients run entirely in the extension. Keep the verifier in this
// invocation and accept only the callback for this exact sign-in attempt.
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
export const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function prepareCode(url) {
  const verifier = random();
  const state = random();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', base64url(new Uint8Array(hash)));
  url.searchParams.set('code_challenge_method', 'S256');
  return { verifier, state };
}

export async function requestCode(url, redirect, issuer, signal) {
  const { verifier, state } = await prepareCode(url);
  signal.throwIfAborted();
  const callback = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive: true });
  signal.throwIfAborted();
  const response = new URL(callback);
  const params = response.searchParams;
  const code = params.get('code');
  if (response.origin + response.pathname !== redirect || response.username || response.password ||
      params.getAll('state').length !== 1 || params.get('state') !== state || !code ||
      params.getAll('code').length !== 1 || params.has('error') ||
      (params.has('iss') && params.get('iss') !== issuer)) throw new Error('Sign-in was not completed.');
  return { code, code_verifier: verifier };
}
