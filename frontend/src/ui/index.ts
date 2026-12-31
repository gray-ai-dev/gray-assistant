// Gray design system. Pages import components from here and pass data; they
// do not hand-roll buttons, inputs, tables, notices or code blocks. Rules and
// usage: DESIGN.md (Components) and src/ui/README.md.
import './ui.css';

export { Button, LinkButton, IconButton, buttonClass, type ButtonProps, type ButtonVariant, type ButtonSize } from './Button';
export { Field, TextInput, MoneyInput, NumberInput, SearchInput, Keycap, TextArea, type FieldProps, type MoneyInputProps, type SearchInputProps } from './Field';
export { PresetAmountField, type PresetAmountFieldProps } from './PresetAmountField';
export { FileInput } from './File';
export { Slider } from './Slider';
export { DateTimeField } from './DateTimeField';
export { When, type WhenProps } from './When';
export { useNow } from './useNow';
export { dayKey, formatDateTime, formatDeadline, formatTime, formatUtcDay, formatUtcDayStartLocal, formatUtcHour, isSameDay, type WhenKind } from './time';
export { formatCount, formatShort, formatMoneyShort, formatMoneyTick } from './number';
export { Checkbox, Switch } from './Choice';
export { SelectField } from './SelectField';
export { SegmentedControl, Tabs, TabPanel, opensHere, type SegmentMark, type SegmentOption, type SegmentReselect, type TabItem } from './Segmented';
export { OptionCards, type OptionCard } from './OptionCards';
export { OptionList, OptionMark, type OptionListGroup, type OptionListItem } from './OptionList';
export { Page, PageHeader, Section, SectionHeader, Panel, Stack, Inline, Grow, FormGrid, Split } from './Layout';
export { TraitBadge, type ModelTrait } from './TraitBadge';
export { Notice, EmptyState, Badge, Spinner, Skeleton, type Tone } from './Feedback';
export { DescriptionList, DescriptionItem, Stat, StatGroup, type StatDelta, Table, TableHead, TableBody, TableFoot, TableRow, rowLinkClick, TableHeaderCell, TableCell, Disclosure, List, Steps, Step, type StepState, Progress } from './Data';
export { Text, Facts, Measured, TextLink, InlineCode, Name, VisuallyHidden, useTruncated } from './Text';
export { CodeBlock, CodeExamples, CopyButton, type CodeLanguage, type CodeExample } from './Code';
export { copyText, setClipboardWriter } from './clipboard';
export { Fieldset } from './Fieldset';
export { SettingsGroup, SettingsList, SettingsRow } from './Settings';
export { StackedTable } from './StackedTable';
export { MultiSelectField, type MultiSelectOption } from './MultiSelectField';
export { Picker, type PickerChoice } from './Picker';
export { focusHeading } from './focus';
export { SortButton, SortableHeaderCell, RowHeaderCell, type SortDirection } from './TableHeaders';
export { Menu, MenuCheckboxItem, MenuGroup, MenuIconLink, MenuIconRow, MenuItem, MenuLinkItem, MenuSeparator } from './Menu';
export { ChoiceMenu, ChoiceMenuGroup, ChoiceMenuItem, ChoiceMenuLinkItem, ChoiceMenuRadioGroup, ChoiceMenuRadioItem, ChoiceMenuSeparator } from './ChoiceMenu';
export { SplitButton } from './SplitButton';
export { OverflowNav, type NavLink } from './OverflowNav';
export { SideNav, type SideNavItem } from './SideNav';
export { SectionsLayout } from './SectionsLayout';
export { Pager, type PageLink } from './LinkCards';
export { AutocompleteInput, type Suggestion } from './Autocomplete';
export { TimeChart, useSeriesPick, NO_PICK, type ChartSeries, type ChartPoint, type ChartCompare, type SeriesPick } from './Chart';
export { CategoryBars, type CategoryBarsProps, type CategoryBarItem, type CategoryBarSeries } from './ChartsLazy';
export { SpendBars, type SpendBarsProps, type SpendBarsLabels, type SpendBarPoint } from './ChartsLazy';
export { RunningArea, type RunningAreaProps, type RunningAreaLabels, type RunningPoint } from './ChartsLazy';
export { StatusDonut, type StatusDonutProps, type StatusDonutLabels, type StatusDonutPart, type StatusDonutTone } from './ChartsLazy';
export { TokensDonut, type TokensDonutProps, type TokensDonutLabels, type TokensDonutPart } from './ChartsLazy';
export {
  ScatterPlot,
  type ScatterLegendItem,
  type ScatterPlotProps,
  type ScatterPoint,
  type ScatterReferenceArea,
  type ScatterReferenceLine,
  type ScatterTone,
} from './ChartsLazy';
export { WaterfallTimeline, type WaterfallSpan, type WaterfallTimelineProps, type WaterfallTone } from './ChartsLazy';
export { Breakdown, type BreakdownItem } from './Breakdown';
export { Sparkline } from './Sparkline';
export { TrendStat } from './TrendStat';
export { Meter, UsageMeter, ShareBar, type UsageMeterProps, type ShareBarProps } from './Meter';
export { RangeBar, BulletCompare, CapacityBar, type RangeBarProps, type BulletCompareProps, type CapacityBarProps } from './MicroViz';
export { QrCode } from './QrCode';
export { Tape, type TapeCell, type TapeTone } from './Tape';
export { StatusStrip, StatusAxis, StripDetail, type StatusTone, type StatusStripCell, type StripFact } from './StatusStrip';
export { SlideGroup, Moves, ViewSwitch, ChartReveal, AnimatedNumber } from './motion';
export { Tooltip } from './Tooltip';
export { InfoTip } from './InfoTip';
export { FixedLayer, usePopupPositionMethod } from './popup';
export { UiProvider, useConfirm, useDirtyGuard, type ConfirmOptions, type DiscardWords } from './Confirm';
export { changedSince } from './draft';
export { toast } from './Toast';
export { Drawer } from './Drawer';
export { ExpandPanel } from './ExpandPanel';
export { Dialog } from './Dialog';
export { useWrite, type Write, type WriteOptions } from './useWrite';
export { Checklist, ChecklistItem, type ChecklistState } from './Checklist';
export { Article, type ArticleImage, type ArticleLang, type ArticleProps } from './Article';
export { AppShell, type AppShellLabels, type AppShellProps, type SidebarSlotContext } from './AppShell';
export { Sidebar, type SidebarLabels, type SidebarProps, type SidebarNavItem, type SidebarNavGroup, type SidebarSpace, type ShellJumpItem } from './Sidebar';
export { TopBar, type TopBarProps, type TopBarCrumb } from './TopBar';
export { ThemeSwitch, useThemePreference, type ThemeSwitchProps, type ThemePreference, type ResolvedTheme } from './ThemeSwitch';
export { LanguagePicker, type LanguageOption, type LanguagePickerProps } from './LanguagePicker';
export { retryFailedLoads } from './lazy';
