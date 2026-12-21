// Which fields of the page server's refusals (ApiError.field) a form shows under one of its inputs. A refusal naming
// any other field is said in the form's notice instead (useWrite's formError), so no refusal is lost.

/** Add account's proxy picker: the server refuses a subscription's proxy as `proxy` and a key's as `proxy_id`. */
export const ADD_ACCOUNT_PROXY_FIELDS: readonly string[] = ['proxy_id', 'proxy'];

/** The server fields the add-account form has an input for, as it stands: the inputs differ by kind and key count. */
export function addAccountFields(kind: 'subscription' | 'key', several: boolean): readonly string[] {
  const shown = ['vendor', ...ADD_ACCOUNT_PROXY_FIELDS, 'group'];
  if (several) shown.push('keys', 'id_prefix');
  else shown.push('account_id', ...(kind === 'key' ? ['credential'] : []));
  return shown;
}

/** The refusal under an input the server knows by more than one name. */
export function fieldErrorOf(fieldErrors: Readonly<Record<string, string>>, names: readonly string[]): string | undefined {
  for (const name of names) if (fieldErrors[name] !== undefined) return fieldErrors[name];
  return undefined;
}
