// One account: its sign-in (a subscription), its key (a key account), its proxy, and removing it. Gray's panel links to
// each part (`/accounts/{id}/sign-in`, `/key`, `/proxy`); the screen opens scrolled to it. A key is typed here once and
// never shown again; the proxy is one of the relay's list (the Proxies screen holds addresses and passwords). When the
// accounts come from the relay's own software this screen changes nothing and still signs a subscription in.
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Badge, Button, DescriptionItem, DescriptionList, EmptyState, Field, InfoTip, Inline, LinkButton, Notice, Page, PageHeader, Panel, SegmentedControl, Skeleton, Stack, Stat, StatGroup, Text, TextInput, TextLink, toast, useConfirm, useWrite,
} from '../../ui';
import { ApiError, write, type Account, type AccountEarningsView, type AccountsView, type EarningsRange, type PanelView, type PastedCredentialType, type ProxiesView } from '../api';
import { useChanged, useLocal, useNow } from '../data';
import { href, navigate } from '../router';
import type { AccountPart } from '../screens';
import {
  connectionResetWords, EARNED_TIP, EARNINGS_RANGES, earningsRow, exactMoney, keptEarnings, LIST_PRICE_SPEND_TIP, money, panelConnectionReset, panelWindows,
  clockText, credentialLabel, keyFits, keyHint, kindPhrase, panelAccount, panelState, parkReason, proxyAddress, proxyChangedText, recognizeKey, refusalText, refusalWords, requestsCountText, signsIn, STACK_ENDPOINTS_SCOPE_NOTE, staleFiguresNote, unpricedModelsNote, VENDOR_LABEL,
} from '../words';
import { AccountSignIn } from './AccountSignIn';
import { editable, ProxyPicker, QuotaMeters, SourceNotice } from './parts';

const EARNINGS_MS = 60_000;

const refusal = (error: unknown): string => refusalWords(error instanceof ApiError ? error : null);

export function AccountPage({ id, part }: { id: string; part: AccountPart | null }) {
  const accounts = useLocal<AccountsView>('accounts');
  const panel = useLocal<PanelView>('panel', { live: 30_000 });
  const [range, setRange] = useState<EarningsRange>('7d');
  const earnings = useLocal<AccountEarningsView>(`earnings?range=${range}`, { live: EARNINGS_MS });
  const [keptByRange, setKeptByRange] = useState<Partial<Record<EarningsRange, NonNullable<AccountEarningsView>>>>({});
  useEffect(() => {
    const live = earnings.data;
    if (live !== null) {
      setKeptByRange(prev => (prev[live.range] === live ? prev : { ...prev, [live.range]: live }));
    }
  }, [earnings.data]);
  const now = useNow(30_000);
  const view = accounts.data;
  const source = view?.source;
  const canEdit = editable(source);
  // Gray's panel names an account by its panel id, which is the file's id unless the file's is no panel id.
  const account = view?.accounts.find(item => item.account_id === id) ?? view?.accounts.find(item => item.panel_id === id) ?? null;
  const proxies = useLocal<ProxiesView>('proxies', { enabled: canEdit });
  const headings: Record<AccountPart, RefObject<HTMLHeadingElement | null>> = { 'sign-in': useRef(null), key: useRef(null), proxy: useRef(null) };
  const found = account !== null;
  // A link to one part opens the screen at it, once the account is on screen.
  useEffect(() => {
    if (!part || !found) return;
    const heading = headings[part].current;
    if (!heading) return;
    // The part's panel, under the page's sticky bar (`relay-ui-part` keeps the bar's height free above it).
    (heading.closest('.relay-ui-part') ?? heading).scrollIntoView({ block: 'start' });
    heading.focus({ preventScroll: true });
  }, [part, found]);

  if (accounts.loading) return <Page size="narrow"><Skeleton lines={6} label="Loading the account" /></Page>;
  if (!account) return <Page size="narrow">
    <Stack gap={6}>
      <PageHeader back={{ href: href('/accounts'), label: 'Accounts' }} title={id} />
      {accounts.error
        ? <Notice tone="danger" role="alert" actions={<Button size="sm" onClick={() => void accounts.reload()}>Try again</Button>}>Couldn’t read the accounts: {refusalText(accounts.error.code)}</Notice>
        : <EmptyState title="No account with this ID here"
          description={source && source.kind !== 'file' ? 'Your software doesn’t list it. Add it there.' : 'accounts.json on your machine doesn’t name it.'}
          actions={<Inline gap={2}>
            {canEdit && <LinkButton variant="primary" href={href(`/accounts/new?id=${encodeURIComponent(id)}`)}>Add it</LinkButton>}
            <LinkButton href={href('/accounts')}>All accounts</LinkButton>
          </Inline>} />}
    </Stack>
  </Page>;

  const gray = panel.data ?? undefined;
  const earningsState = keptEarnings(earnings.data, earnings.error, keptByRange[range] ?? null);
  const earningsData = earningsState.data ?? undefined;
  const state = panelState(gray, account, now);
  const group = panelAccount(gray, account)?.group ?? null;
  const resetFound = panelConnectionReset(gray, account);
  const reset = resetFound && connectionResetWords(resetFound, now);
  const windows = panelWindows(gray, account, now);
  const accountEarnings = earningsRow(earningsData, account);
  const knownOnGray = !gray || panelAccount(gray, account) !== null;
  const subscription = signsIn(account.credential_type);
  return <Page size="narrow">
    <Stack gap={6}>
      <PageHeader back={{ href: href('/accounts'), label: 'Accounts' }} title={account.account_id}>
        <Inline gap={2}>
          <Badge>{VENDOR_LABEL[account.vendor]}</Badge>
          <Badge>{kindPhrase(account)}</Badge>
          {group !== null && <Badge title="Its group on Gray’s panel">{group}</Badge>}
          {state.known ? <Badge tone={state.tone} dot>{state.label}</Badge> : <Badge>{`State on Gray: ${state.label.toLowerCase()}`}</Badge>}
          {reset && <Badge tone="warning">{reset.badge}</Badge>}
        </Inline>
      </PageHeader>
      {/* A badge that says Serving or Paused needs no sentence under it, and one that waits for its sign-in has the
          sign-in itself right below. */}
      {(!state.known || state.tone === 'warning' || state.tone === 'danger') && account.sealed.state !== 'parked' && !(subscription && /sign-in/i.test(state.label))
        && <Text size="support" tone="muted">{state.reason}</Text>}
      {reset && <Text size="support" tone="muted">{reset.text}</Text>}
      {account.panel_id && account.panel_id !== account.account_id && <Text size="support" tone="muted">On Gray’s panel it is {account.panel_id}.</Text>}
      {account.sealed.state === 'parked' && <Notice tone="warning" title="Left out of the VM">{parkReason(account.sealed.reason)}</Notice>}
      <SourceNotice source={source} signIn={subscription} />

      <Panel title="Quota limits">
        {windows.length > 0
          ? <QuotaMeters windows={windows} now={now} />
          : <Text size="support" tone="muted">
              {!panel.loading && (panel.error !== null || panel.data === null)
                ? 'Quota limits aren’t available while Gray isn’t answering.'
                : 'No vendor quota windows reported for this account.'}
            </Text>}
      </Panel>

      <Panel title="Earnings & spend" actions={<SegmentedControl size="sm" aria-label="Earnings period" value={range} onValueChange={setRange} options={[...EARNINGS_RANGES]} />}>
        {earnings.loading && !earningsData
          ? <Skeleton lines={3} label="Loading earnings and spend" />
          : !earningsData
            ? <Text size="support" tone="muted">Earnings and list-price spend aren’t available right now.</Text>
            : !accountEarnings && !knownOnGray
              ? <Text size="support" tone="muted">This account isn’t on Gray yet.</Text>
              : <Stack gap={4}>
                  {earningsState.stale && <Text size="meta" tone="muted">{staleFiguresNote(earningsData.generated_at_ms, now)}</Text>}
                  <StatGroup>
                    <Stat
                      size="sm"
                      label={<InfoTip term="Earned">{EARNED_TIP}</InfoTip>}
                      value={<Text as="span" title={exactMoney(accountEarnings?.net_earnings_microusd ?? 0)}>{money(accountEarnings?.net_earnings_microusd ?? 0)}</Text>}
                    />
                    <Stat
                      size="sm"
                      label={<InfoTip term="List-price spend">{LIST_PRICE_SPEND_TIP}</InfoTip>}
                      value={<Text as="span" title={exactMoney(accountEarnings?.official_spend_microusd ?? 0)}>
                        {accountEarnings && !accountEarnings.official_spend_complete
                          ? `${money(accountEarnings.official_spend_microusd)}*`
                          : money(accountEarnings?.official_spend_microusd ?? 0)}
                      </Text>}
                    />
                  </StatGroup>
                  <DescriptionList compact>
                    <DescriptionItem label="Paid (before holdback)"><Text as="span" mono title={exactMoney(accountEarnings?.paid_microusd ?? 0)}>{money(accountEarnings?.paid_microusd ?? 0)}</Text></DescriptionItem>
                    <DescriptionItem label="Accrued"><Text as="span" mono title={exactMoney(accountEarnings?.accrued_microusd ?? 0)}>{money(accountEarnings?.accrued_microusd ?? 0)}</Text></DescriptionItem>
                    <DescriptionItem label="Withheld"><Text as="span" mono title={exactMoney(accountEarnings?.withheld_microusd ?? 0)}>{money(accountEarnings?.withheld_microusd ?? 0)}</Text></DescriptionItem>
                    <DescriptionItem label="Served traffic"><Text as="span" mono>{requestsCountText(accountEarnings?.request_count ?? 0)}</Text></DescriptionItem>
                  </DescriptionList>
                  {accountEarnings && !accountEarnings.official_spend_complete && (
                    <Text size="meta" tone="muted">{unpricedModelsNote(accountEarnings.unpriced_models)}</Text>
                  )}
                  <Text size="meta" tone="muted">{STACK_ENDPOINTS_SCOPE_NOTE}</Text>
                </Stack>}
      </Panel>

      {subscription && <Panel title="Sign-in" headingRef={headings['sign-in']} className="relay-ui-part">
        <AccountSignIn account={account} />
      </Panel>}
      {!subscription && canEdit && <Panel title="Key" headingRef={headings.key} className="relay-ui-part">
        <KeyPart account={account} />
      </Panel>}
      {canEdit && <Panel title="Proxy" headingRef={headings.proxy} className="relay-ui-part">
        <ProxyPart account={account} proxies={proxies} />
      </Panel>}
      {canEdit && <Panel title="Remove" className="relay-ui-part">
        <RemovePart account={account} />
      </Panel>}
      {!subscription && account.credential_expires_at_ms !== null && <Text size="meta" tone="muted">Its key expires {clockText(account.credential_expires_at_ms, now)}.</Text>}
    </Stack>
  </Page>;
}

/** Replace the account's key. The field is write-only: it starts empty, is cleared once saved, and no answer holds a key. */
function KeyPart({ account }: { account: Account }) {
  const changed = useChanged();
  const types: readonly PastedCredentialType[] = account.vendor === 'anthropic' ? ['api_key', 'oauth_access_token'] : account.vendor === 'chatgpt_codex' ? ['oauth_access_token'] : ['api_key'];
  const [type, setType] = useState<PastedCredentialType>(account.credential_type === 'oauth_access_token' ? 'oauth_access_token' : account.credential_type === 'api_key' ? 'api_key' : types[0]!);
  const [value, setValue] = useState('');
  const saving = useWrite({ errorMessage: refusal });
  const seen = recognizeKey(value);
  const fits = keyFits(account.vendor, type, seen);
  async function submit() {
    await saving.run(async () => {
      await write('PUT', `accounts/${encodeURIComponent(account.account_id)}/credential`, { credential: { type, value: value.trim() } });
      setValue('');
      await changed();
      toast.success(`Replaced ${account.account_id}’s key.`);
    });
  }
  const notice = saving.formError(['credential']);
  return <form onSubmit={event => { event.preventDefault(); void submit(); }}>
    <Stack gap={4}>
      {notice && <Notice tone="danger" role="alert">{notice}</Notice>}
      {types.length > 1 && <Field label="Kind of key"><div><SegmentedControl aria-label="Kind of key" value={type} onValueChange={next => setType(next)} options={types.map(item => ({ value: item, label: credentialLabel(account.vendor, item) }))} /></div></Field>}
      <Field label="New key" hint={seen ? `${seen.label}.${fits ? '' : ` This account needs: ${keyHint(account.vendor, type)}`}` : keyHint(account.vendor, type)} error={saving.fieldError('credential')}>
        <TextInput type="password" mono autoComplete="off" spellCheck={false} data-1p-ignore="" data-lpignore="true" value={value} onChange={event => setValue(event.target.value)} />
      </Field>
      <div><Button type="submit" variant="primary" loading={saving.busy} disabled={value.trim() === ''}>Replace key</Button></div>
    </Stack>
  </form>;
}

/** Which proxy of the list the account leaves through, or none. Addresses and passwords are on the Proxies screen. */
function ProxyPart({ account, proxies }: { account: Account; proxies: ReturnType<typeof useLocal<ProxiesView>> }) {
  const changed = useChanged();
  const current = account.proxy_id ?? null;
  // A proxy written inside the account, not in the list: any choice made here replaces it.
  const own = account.proxy !== null && current === null;
  const [choice, setChoice] = useState<string | null>(current);
  const saving = useWrite({ errorMessage: refusal });
  useEffect(() => { setChoice(current); }, [current]);
  const list = proxies.data?.proxies ?? [];
  async function save() {
    await saving.run(async () => {
      await write('PUT', 'accounts/proxy', { account_ids: [account.account_id], proxy_id: choice });
      await changed();
      toast.success(proxyChangedText([account.account_id], choice));
    });
  }
  const notice = saving.formError(['proxy_id']);
  if (proxies.loading) return <Skeleton lines={2} label="Loading the proxies" />;
  return <Stack gap={4}>
    {proxies.error && <Notice tone="danger" role="alert" actions={<Button size="sm" onClick={() => void proxies.reload()}>Try again</Button>}>Couldn’t read the proxies: {refusalText(proxies.error.code)}</Notice>}
    {notice && <Notice tone="danger" role="alert">{notice}</Notice>}
    {own && <Text size="support" tone="muted">Its proxy now ({proxyAddress(account.proxy!)}) isn’t from the list. A choice here replaces it.</Text>}
    <Field label="Leaves through" hint={list.length === 0 ? 'The list has no proxy yet.' : undefined} error={saving.fieldError('proxy_id')}>
      <ProxyPicker proxies={list} value={choice} onChange={setChoice} disabled={saving.busy} />
    </Field>
    <Inline gap={3}>
      <Button variant="primary" loading={saving.busy} disabled={choice === current && !own} onClick={() => void save()}>Save proxy</Button>
      <TextLink href={href('/proxies')}>Add a proxy</TextLink>
    </Inline>
  </Stack>;
}

function RemovePart({ account }: { account: Account }) {
  const changed = useChanged();
  const confirm = useConfirm();
  const removing = useWrite({ errorMessage: refusal });
  async function remove() {
    if (!await confirm({
      title: `Remove ${account.account_id}?`,
      // `sign_in` tokens live only in the VM (dropped on next bundle update); `password` credentials and pasted keys/tokens live in accounts.json and are never shown again.
      description: account.credential_type === 'sign_in'
        ? 'Removes this account from accounts.json. Once the update reaches the VM, it stops serving and its stored sign-in tokens are removed from the VM. To use it again, add it and sign in again. Gray’s panel keeps its record until you delete it there.'
        : account.credential_type === 'password'
          ? 'Removes this account and permanently deletes its saved login credentials from accounts.json (cannot be undone). Once the update reaches the VM, it stops serving and its stored tokens are removed from the VM. Gray’s panel keeps its record until you delete it there.'
          : 'Removes this account and permanently deletes its saved key or token from accounts.json (cannot be undone). It stops serving once the update reaches the VM. Gray’s panel keeps its record until you delete it there.',
      confirmLabel: 'Remove account',
      tone: 'danger',
    })) return;
    await removing.run(async () => {
      await write('DELETE', `accounts/${encodeURIComponent(account.account_id)}`);
      await changed();
      toast.success(`Removed ${account.account_id}.`);
      navigate('/accounts', { replace: true });
    });
  }
  return <Stack gap={4}>
    {removing.error && <Notice tone="danger" role="alert">{removing.error}</Notice>}
    <div><Button variant="danger" loading={removing.busy} onClick={() => void remove()}>Remove account</Button></div>
  </Stack>;
}
