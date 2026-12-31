// Accounts: every account of the relay's source as an operator recognises it from Gray's panel: its id, what kind it is
// (a subscription signed in inside the VM, or a key), the proxy it leaves through, its group, quota limits, net earnings,
// official list-price spend, and state on Gray (`GET panel` + `GET earnings`; while Gray does not answer those show as
// unavailable and the page works the same). A row opens the account; several selected rows take one proxy. Keys are
// never shown: this list holds none.
import { useEffect, useMemo, useState } from 'react';
import {
  Badge, Button, Checkbox, EmptyState, Facts, Grow, InfoTip, Inline, LinkButton, Notice, Page, PageHeader, SegmentedControl, SelectField, Skeleton, Stack, StackedTable, Stat, StatGroup, TableBody, TableCell, TableHead, TableHeaderCell, TableRow,
  Text, VisuallyHidden,
} from '../../ui';
import type { Account, AccountEarningsView, AccountsView, EarningsRange, PanelView } from '../api';
import { BUSY_MS, LIVE_MS, useLocal, useNow } from '../data';
import { href } from '../router';
import { accountPath, bulkProxyPath } from '../screens';
import {
  connectionResetWords, EARNED_TIP, EARNINGS_RANGES, earningsRow, earningsSummary, exactMoney, failingOnGray, keptEarnings, kindPhrase, LIST_PRICE_SPEND_TIP, money, panelAccount, panelConnectionReset, panelState, panelWindows, parkReason, problemsFirst, proxyAddress, refusalText, requestsCountText, STACK_ENDPOINTS_SCOPE_NOTE, staleFiguresNote, unattributedEarningsNote, unpricedModelsNote, VENDOR_LABEL,
} from '../words';
import { editable, QuotaMeters, SourceNotice, StateCell } from './parts';

/** How often the panel view is asked again: gray-assistant keeps Gray's answer for 30 seconds. */
const PANEL_MS = 30_000;
/** How often per-account earnings are asked again: gray-assistant keeps each range for 60 seconds. */
const EARNINGS_MS = 60_000;
const ALL = '(all)', UNGROUPED = '(none)';

export function AccountsPage() {
  const accounts = useLocal<AccountsView>('accounts', { live: data => data?.accounts.some(account => account.sealed.state === 'waiting') ? BUSY_MS : LIVE_MS });
  const panel = useLocal<PanelView>('panel', { live: PANEL_MS });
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
  const [group, setGroup] = useState(ALL);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const view = accounts.data;
  const source = view?.source;
  const canEdit = editable(source);
  const list = view?.accounts ?? [];
  // `undefined` while the panel view is not read yet or Gray does not answer: the state column then says so.
  const gray = panel.data ?? undefined;
  const earningsState = keptEarnings(earnings.data, earnings.error, keptByRange[range] ?? null);
  const earningsData = earningsState.data ?? undefined;
  const groupOf = (account: Account) => panelAccount(gray, account)?.group ?? null;
  const groups = useMemo(() => [...new Set(list.map(groupOf).filter((name): name is string => name !== null))].sort((a, b) => a.localeCompare(b)), [list, gray]);
  // A group that no account names any more (it was renamed on Gray) falls back to every account.
  const active = group === ALL || group === UNGROUPED || groups.includes(group.slice(2)) ? group : ALL;
  // Problems first (Brief 23): what Gray holds or sees failing, then what waits or rests, then the rest.
  const grouped = list.filter(account => active === ALL || (active === UNGROUPED ? groupOf(account) === null : groupOf(account) === active.slice(2)));
  const shown = problemsFirst(gray, grouped, now);
  const failing = failingOnGray(gray, list, now);
  // Gray did not answer: the read failed, or gray-assistant has no answer from Gray to give.
  const grayDown = !panel.loading && (panel.error !== null || panel.data === null);
  const summary = useMemo(() => earningsSummary(earningsData, active === ALL ? null : grouped), [earningsData, active, grouped]);
  // In the source's order, whatever the list's: a bulk change names its accounts as accounts.json lists them.
  const picked = grouped.filter(account => selected.has(account.account_id));
  const allShown = shown.length > 0 && picked.length === shown.length;

  function toggle(id: string, on: boolean) {
    const next = new Set(selected);
    if (on) next.add(id); else next.delete(id);
    setSelected(next);
  }

  const netHint = summary
    ? [
      `${money(summary.paid_microusd)} paid (before holdback)`,
      `${money(summary.accrued_microusd)} accrued`,
      summary.withheld_microusd > 0 ? `${money(summary.withheld_microusd)} withheld` : null,
      summary.has_unattributed ? unattributedEarningsNote(summary.unattributed_net_microusd) : null,
    ].filter(Boolean).join(' · ')
    : (!earnings.loading ? 'Not available' : undefined);

  const spendHint = summary
    ? (summary.official_spend_complete
      ? requestsCountText(summary.request_count)
      : unpricedModelsNote(summary.unpriced_models))
    : (!earnings.loading ? 'Not available' : undefined);

  return <Page>
    <Stack gap={6}>
      <PageHeader title="Accounts"
        actions={source?.kind === 'file' && (canEdit
          ? <LinkButton variant="primary" href={href('/accounts/new')}>Add account</LinkButton>
          : <Button variant="primary" disabled title={source.problem ? 'Fix accounts.json first.' : 'accounts.json is read-only here.'}>Add account</Button>)} />
      {accounts.error && <Notice tone="danger" role="alert" actions={<Button size="sm" onClick={() => void accounts.reload()}>Try again</Button>}>Couldn’t read the accounts: {refusalText(accounts.error.code)}</Notice>}
      <SourceNotice source={source} />
      {list.length > 0 && grayDown && <Notice tone="warning" role="status" title="Gray isn’t answering">
        Account states, groups, and quota limits from Gray are unavailable until it answers again.{canEdit && ' You can still edit accounts and proxies locally in accounts.json.'}
      </Notice>}
      {failing.length > 0 && <Notice tone="danger" role="alert" title={failing.length === 1 ? `Gray holds ${failing[0]!.account_id} or sees it failing` : `Gray holds ${failing.length} accounts or sees them failing`}>
        {failing.length === 1 ? 'It is listed first.' : 'They are listed first.'} Open an account to see why and its next step.
      </Notice>}
      {accounts.loading && <Skeleton rows={4} label="Loading the accounts" />}
      {view && source?.kind === 'file' && !source.problem && list.length === 0 && <EmptyState title="No accounts yet"
        description="Add an account and sign it in, or paste API keys."
        actions={canEdit && <LinkButton variant="primary" href={href('/accounts/new')}>Add account</LinkButton>} />}
      {view && source && source.kind !== 'file' && list.length === 0 && <EmptyState title="Your software lists no account" />}

      {list.length > 0 && <Stack gap={4}>
        <Stack gap={3}>
          <Inline gap={3}>
            <SegmentedControl size="sm" aria-label="Earnings period" value={range} onValueChange={setRange} options={[...EARNINGS_RANGES]} />
            {active !== ALL && <Text as="span" size="meta" tone="muted">Showing selected group</Text>}
            {earningsState.stale && earningsData && <Text as="span" size="meta" tone="muted">{staleFiguresNote(earningsData.generated_at_ms, now)}</Text>}
            <Grow />
          </Inline>
          <StatGroup cards>
            <Stat
              label={<InfoTip term="Earned">{EARNED_TIP}</InfoTip>}
              value={summary ? <Text as="span" title={exactMoney(summary.net_earnings_microusd)}>{money(summary.net_earnings_microusd)}</Text> : '—'}
              hint={netHint}
              loading={earnings.loading && !summary}
            />
            <Stat
              label={<InfoTip term="List-price spend">{LIST_PRICE_SPEND_TIP}</InfoTip>}
              value={summary
                ? <Text as="span" title={exactMoney(summary.official_spend_microusd)}>
                    {summary.official_spend_complete ? money(summary.official_spend_microusd) : `${money(summary.official_spend_microusd)}*`}
                  </Text>
                : '—'}
              hint={spendHint}
              loading={earnings.loading && !summary}
            />
          </StatGroup>
          <Text size="meta" tone="muted">{STACK_ENDPOINTS_SCOPE_NOTE}</Text>
        </Stack>

        <Stack gap={3}>
          {(groups.length > 0 || picked.length > 0) && <Inline gap={3}>
            {groups.length > 0 && <SelectField aria-label="Group" className="relay-ui-group" value={active} onValueChange={setGroup}>
              <option value={ALL}>All groups</option>
              {groups.map(name => <option key={name} value={`g:${name}`}>{name}</option>)}
              <option value={UNGROUPED}>Ungrouped</option>
            </SelectField>}
            <Grow />
            {picked.length > 0 && <Inline gap={2} role="status">
              <Text as="span" size="support" tone="muted">{picked.length} selected</Text>
              <LinkButton variant="primary" href={href(bulkProxyPath(picked.map(account => account.account_id)))}>Change proxy</LinkButton>
              <Button variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
            </Inline>}
          </Inline>}
          {shown.length === 0
            ? <EmptyState size="compact" title="No account in this group" actions={<Button onClick={() => setGroup(ALL)}>Show all groups</Button>} />
            : <StackedTable label="Accounts" density="tight" className="relay-ui-accounts">
              <TableHead><TableRow>
                {canEdit && <TableHeaderCell className="relay-ui-select"><Checkbox label={<VisuallyHidden>Select all shown accounts</VisuallyHidden>} checked={allShown} indeterminate={!allShown && picked.length > 0}
                  onCheckedChange={on => setSelected(on ? new Set(shown.map(account => account.account_id)) : new Set())} /></TableHeaderCell>}
                <TableHeaderCell>Account</TableHeaderCell>
                <TableHeaderCell>Proxy</TableHeaderCell>
                <TableHeaderCell title="The account’s group on Gray’s panel. Groups are set there.">Group</TableHeaderCell>
                <TableHeaderCell title="Vendor quota usage reported by the VM.">Limits</TableHeaderCell>
                <TableHeaderCell kind="numeric" title={EARNED_TIP}>Earned</TableHeaderCell>
                <TableHeaderCell kind="numeric" title={LIST_PRICE_SPEND_TIP}>List-price spend</TableHeaderCell>
                <TableHeaderCell title="What Gray’s panel says of the account, from the VM’s own report.">State on Gray</TableHeaderCell>
              </TableRow></TableHead>
              <TableBody>{shown.map(account => {
                const to = href(accountPath(account.account_id));
                const accountGroup = groupOf(account);
                const reset = panelConnectionReset(gray, account);
                const windows = panelWindows(gray, account, now);
                const row = earningsRow(earningsData, account);
                const knownOnGray = !gray || panelAccount(gray, account) !== null;
                return <TableRow key={account.account_id} href={to} inactive={account.status !== 'active' && account.status !== 'limited'}>
                  {canEdit && <TableCell className="relay-ui-select"><Checkbox label={<VisuallyHidden>Select {account.account_id}</VisuallyHidden>} checked={selected.has(account.account_id)}
                    onCheckedChange={on => toggle(account.account_id, on)} /></TableCell>}
                  {/* One line under the name says what the account is; a row is two lines unless it needs a look. */}
                  <TableCell data-label="Account"><Stack gap={0}>
                    <Text as="span" weight="medium" truncate className="relay-ui-name"><a href={to}>{account.account_id}</a></Text>
                    <Facts size="meta">{VENDOR_LABEL[account.vendor]}{kindPhrase(account)}{account.status === 'active' ? null : account.status}</Facts>
                    {account.panel_id && account.panel_id !== account.account_id && <Text as="span" size="meta" tone="muted" truncate className="relay-ui-name">On Gray: {account.panel_id}</Text>}
                  </Stack></TableCell>
                  {/* The list's name for it (its address is the tooltip and the Proxies screen's); one written in the account has no name. */}
                  <TableCell data-label="Proxy">{account.proxy
                    ? account.proxy_id
                      ? <Text as="span" truncate className="relay-ui-proxy" title={proxyAddress(account.proxy)}>{account.proxy_id}</Text>
                      : <Text as="span" size="meta" mono truncate className="relay-ui-proxy">{proxyAddress(account.proxy)}</Text>
                    : <Text as="span" size="meta" tone="muted">None</Text>}</TableCell>
                  <TableCell data-label="Group">{accountGroup !== null
                    ? <Badge>{accountGroup}</Badge>
                    : <Text as="span" size="meta" tone="muted">{gray ? 'Ungrouped' : 'Not available'}</Text>}</TableCell>
                  <TableCell data-label="Limits">
                    <QuotaMeters windows={windows} now={now} compact />
                  </TableCell>
                  <TableCell data-label="Earned" kind="numeric">{earningsData
                    ? row
                      ? <Stack gap={0} className="relay-ui-money">
                          <Text as="span" mono title={exactMoney(row.net_earnings_microusd)}>{money(row.net_earnings_microusd)}</Text>
                          {row.withheld_microusd > 0 && <Text as="span" size="meta" tone="muted" title={exactMoney(row.withheld_microusd)}>{money(row.withheld_microusd)} withheld</Text>}
                        </Stack>
                      : <Text as="span" size="meta" mono tone="muted">{knownOnGray ? '$0.00' : '—'}</Text>
                    : <Text as="span" size="meta" tone="muted">—</Text>}</TableCell>
                  <TableCell data-label="List-price spend" kind="numeric">{earningsData
                    ? row
                      ? <Stack gap={0} className="relay-ui-money">
                          <Text as="span" mono title={row.official_spend_complete ? exactMoney(row.official_spend_microusd) : `${exactMoney(row.official_spend_microusd)} (${unpricedModelsNote(row.unpriced_models)})`}>
                            {row.official_spend_complete ? money(row.official_spend_microusd) : `${money(row.official_spend_microusd)}*`}
                          </Text>
                          {!row.official_spend_complete && <Text as="span" size="meta" tone="muted">Partial</Text>}
                        </Stack>
                      : <Text as="span" size="meta" mono tone="muted">{knownOnGray ? '$0.00' : '—'}</Text>
                    : <Text as="span" size="meta" tone="muted">—</Text>}</TableCell>
                  <TableCell data-label="State on Gray" wide>
                    <StateCell state={panelState(gray, account, now)} leftOut={account.sealed.state === 'parked' ? parkReason(account.sealed.reason) : null}
                      reset={reset && connectionResetWords(reset, now)} />
                  </TableCell>
                </TableRow>;
              })}</TableBody>
            </StackedTable>}
        </Stack>
      </Stack>}
    </Stack>
  </Page>;
}
