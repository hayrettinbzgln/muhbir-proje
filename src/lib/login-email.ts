/** Giriş ekranında yazılan e-postayı "Şifremi unuttum"a taşır. Yalnızca bellekte; adrese parametre olarak yazılmaz. */
let typed = '';

export function rememberLoginEmail(email: string) {
  typed = email;
}

export function typedLoginEmail(): string {
  return typed;
}
