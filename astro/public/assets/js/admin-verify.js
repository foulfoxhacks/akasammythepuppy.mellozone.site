// The passkey button on the admin sign-in's second step (/admin/verify, worker/src/admin-mfa.js).
// It asks the browser for a passkey only when Sammy presses the button, never on page load.
(() => {
  const button = document.querySelector('[data-passkey]');
  const status = document.getElementById('passkey-status');
  if (!button || !status) return;
  if (!window.PublicKeyCredential) {
    button.disabled = true;
    status.textContent = 'This browser can’t use passkeys. Use a code instead.';
    return;
  }
  const fromB64 = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
  const toB64 = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const post = (path, body) => fetch(path, {method: 'POST', credentials: 'same-origin', headers: {'content-type': 'application/json'}, body: body ? JSON.stringify(body) : '{}'});

  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = 'Waiting for your passkey…';
    try {
      const optionsResponse = await post('/admin/verify/passkey/options');
      const options = await optionsResponse.json();
      if (!optionsResponse.ok) throw new Error(options.error === 'expired' ? 'This sign-in expired. Start again.' : 'The passkey request couldn’t start.');
      const credential = await navigator.credentials.get({publicKey: {
        ...options,
        challenge: fromB64(options.challenge),
        allowCredentials: options.allowCredentials.map((item) => ({...item, id: fromB64(item.id)}))
      }});
      const answer = {
        rawId: toB64(credential.rawId),
        authenticatorData: toB64(credential.response.authenticatorData),
        clientDataJSON: toB64(credential.response.clientDataJSON),
        signature: toB64(credential.response.signature)
      };
      const result = await post('/admin/verify/passkey', answer);
      const body = await result.json();
      if (!result.ok) throw new Error(body.error || 'The passkey didn’t check out.');
      status.textContent = 'Signed in.';
      window.location.assign(body.next || '/admin/');
    } catch (error) {
      status.textContent = error?.name === 'NotAllowedError' ? 'The passkey was cancelled or timed out.' : (error?.message || 'The passkey didn’t work.');
      button.disabled = false;
    }
  });
})();
