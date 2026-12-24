// The button in each password field that shows what was typed, as in CometOTP.

/** Gives every password field on the page its button. Sending the form hides the password again. */
export function addPasswordButtons(): void {
  for (const input of document.querySelectorAll<HTMLInputElement>('.field input[type="password"]')) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-button eye';
    const icon = document.createElement('span');
    button.append(icon);
    const show = (shown: boolean) => {
      input.type = shown ? 'text' : 'password';
      icon.className = `icon ${shown ? 'icon-eye' : 'icon-eye-off'}`;
      button.setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
    };
    show(false);
    button.addEventListener('click', () => show(input.type === 'password'));
    input.form?.addEventListener('submit', () => show(false));
    input.parentElement?.append(button);
  }
}
