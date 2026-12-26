// The console's icon set: Lucide (ISC), drawn with a consistent 1.75px stroke
// (2.25px for `weight="bold"`). Pages import icons from here by the names
// below; each comes from its own Lucide module, so the dev server never loads
// the whole library.
import type { LucideIcon, LucideProps } from 'lucide-react';

import ActivityGlyph from 'lucide-react/dist/esm/icons/activity.mjs';
import ArrowClockwiseGlyph from 'lucide-react/dist/esm/icons/rotate-cw.mjs';
import ArrowCounterClockwiseGlyph from 'lucide-react/dist/esm/icons/rotate-ccw.mjs';
import ArrowDownGlyph from 'lucide-react/dist/esm/icons/arrow-down.mjs';
import ArrowLeftGlyph from 'lucide-react/dist/esm/icons/arrow-left.mjs';
import ArrowRightGlyph from 'lucide-react/dist/esm/icons/arrow-right.mjs';
import ArrowSquareOutGlyph from 'lucide-react/dist/esm/icons/external-link.mjs';
import ArrowUpGlyph from 'lucide-react/dist/esm/icons/arrow-up.mjs';
import ArrowsDownUpGlyph from 'lucide-react/dist/esm/icons/arrow-up-down.mjs';
import BookOpenGlyph from 'lucide-react/dist/esm/icons/book-open.mjs';
import BuildingGlyph from 'lucide-react/dist/esm/icons/building-2.mjs';
import CaretDownGlyph from 'lucide-react/dist/esm/icons/chevron-down.mjs';
import CaretLeftGlyph from 'lucide-react/dist/esm/icons/chevron-left.mjs';
import CaretRightGlyph from 'lucide-react/dist/esm/icons/chevron-right.mjs';
import CalendarBlankGlyph from 'lucide-react/dist/esm/icons/calendar.mjs';
import CaretUpGlyph from 'lucide-react/dist/esm/icons/chevron-up.mjs';
import CheckGlyph from 'lucide-react/dist/esm/icons/check.mjs';
import CheckCircleGlyph from 'lucide-react/dist/esm/icons/circle-check.mjs';
import ClockGlyph from 'lucide-react/dist/esm/icons/clock.mjs';
import ClockCounterClockwiseGlyph from 'lucide-react/dist/esm/icons/history.mjs';
import CodeGlyph from 'lucide-react/dist/esm/icons/code.mjs';
import CoinsGlyph from 'lucide-react/dist/esm/icons/coins.mjs';
import CreditCardGlyph from 'lucide-react/dist/esm/icons/credit-card.mjs';
import SmartphoneGlyph from 'lucide-react/dist/esm/icons/smartphone.mjs';
import CompassGlyph from 'lucide-react/dist/esm/icons/compass.mjs';
import CopyGlyph from 'lucide-react/dist/esm/icons/copy.mjs';
import DotsThreeGlyph from 'lucide-react/dist/esm/icons/ellipsis.mjs';
import DownloadSimpleGlyph from 'lucide-react/dist/esm/icons/download.mjs';
import EyeGlyph from 'lucide-react/dist/esm/icons/eye.mjs';
import EyeOffGlyph from 'lucide-react/dist/esm/icons/eye-off.mjs';
import FileTextGlyph from 'lucide-react/dist/esm/icons/file-text.mjs';
import FlaskGlyph from 'lucide-react/dist/esm/icons/flask-conical.mjs';
import FunnelGlyph from 'lucide-react/dist/esm/icons/funnel.mjs';
import GavelGlyph from 'lucide-react/dist/esm/icons/gavel.mjs';
import GitCompareGlyph from 'lucide-react/dist/esm/icons/git-compare.mjs';
import GlobeGlyph from 'lucide-react/dist/esm/icons/globe.mjs';
import GridFourGlyph from 'lucide-react/dist/esm/icons/layout-grid.mjs';
import HeartPulseGlyph from 'lucide-react/dist/esm/icons/heart-pulse.mjs';
import InfoGlyph from 'lucide-react/dist/esm/icons/info.mjs';
import KeyRoundGlyph from 'lucide-react/dist/esm/icons/key-round.mjs';
import LayersGlyph from 'lucide-react/dist/esm/icons/layers.mjs';
import LayoutDashboardGlyph from 'lucide-react/dist/esm/icons/layout-dashboard.mjs';
import ListGlyph from 'lucide-react/dist/esm/icons/list.mjs';
import MenuGlyph from 'lucide-react/dist/esm/icons/menu.mjs';
import MagnifyingGlassGlyph from 'lucide-react/dist/esm/icons/search.mjs';
import MailGlyph from 'lucide-react/dist/esm/icons/mail.mjs';
import MessageSquareGlyph from 'lucide-react/dist/esm/icons/message-square.mjs';
import MinusGlyph from 'lucide-react/dist/esm/icons/minus.mjs';
import MonitorGlyph from 'lucide-react/dist/esm/icons/monitor.mjs';
import MoonGlyph from 'lucide-react/dist/esm/icons/moon.mjs';
import PanelLeftCloseGlyph from 'lucide-react/dist/esm/icons/panel-left-close.mjs';
import PanelLeftOpenGlyph from 'lucide-react/dist/esm/icons/panel-left-open.mjs';
import PauseGlyph from 'lucide-react/dist/esm/icons/pause.mjs';
import PlayGlyph from 'lucide-react/dist/esm/icons/play.mjs';
import PlugGlyph from 'lucide-react/dist/esm/icons/plug.mjs';
import PlusGlyph from 'lucide-react/dist/esm/icons/plus.mjs';
import CubeGlyph from 'lucide-react/dist/esm/icons/box.mjs';
import RouteGlyph from 'lucide-react/dist/esm/icons/route.mjs';
import ServerGlyph from 'lucide-react/dist/esm/icons/server.mjs';
import SettingsGlyph from 'lucide-react/dist/esm/icons/settings.mjs';
import ShieldCheckGlyph from 'lucide-react/dist/esm/icons/shield-check.mjs';
import SunGlyph from 'lucide-react/dist/esm/icons/sun.mjs';
import TagGlyph from 'lucide-react/dist/esm/icons/tag.mjs';
import TerminalGlyph from 'lucide-react/dist/esm/icons/terminal.mjs';
import UploadSimpleGlyph from 'lucide-react/dist/esm/icons/upload.mjs';
import TrashGlyph from 'lucide-react/dist/esm/icons/trash-2.mjs';
import UserGlyph from 'lucide-react/dist/esm/icons/user.mjs';
import UsersGlyph from 'lucide-react/dist/esm/icons/users.mjs';
import VaultGlyph from 'lucide-react/dist/esm/icons/vault.mjs';
import WalletGlyph from 'lucide-react/dist/esm/icons/wallet.mjs';
import WarningGlyph from 'lucide-react/dist/esm/icons/triangle-alert.mjs';
import WarningCircleGlyph from 'lucide-react/dist/esm/icons/circle-alert.mjs';
import XGlyph from 'lucide-react/dist/esm/icons/x.mjs';
import XCircleGlyph from 'lucide-react/dist/esm/icons/circle-x.mjs';

export type IconProps = Omit<LucideProps, 'ref'> & { weight?: 'regular' | 'bold' };

function icon(Glyph: LucideIcon, name: string) {
  function Icon({ weight, size = '1em', strokeWidth, ...rest }: IconProps) {
    return <Glyph size={size} strokeWidth={strokeWidth ?? (weight === 'bold' ? 2.25 : 1.75)} {...rest} />;
  }
  Icon.displayName = name;
  return Icon;
}

export const ArrowClockwise = icon(ArrowClockwiseGlyph, 'ArrowClockwise');
export const ArrowCounterClockwise = /* @__PURE__ */ icon(ArrowCounterClockwiseGlyph, 'ArrowCounterClockwise');
export const ArrowDown = icon(ArrowDownGlyph, 'ArrowDown');
export const ArrowLeft = icon(ArrowLeftGlyph, 'ArrowLeft');
export const ArrowRight = icon(ArrowRightGlyph, 'ArrowRight');
export const ArrowSquareOut = icon(ArrowSquareOutGlyph, 'ArrowSquareOut');
export const ArrowUp = icon(ArrowUpGlyph, 'ArrowUp');
export const ArrowsDownUp = icon(ArrowsDownUpGlyph, 'ArrowsDownUp');
export const CaretDown = icon(CaretDownGlyph, 'CaretDown');
export const CaretLeft = icon(CaretLeftGlyph, 'CaretLeft');
export const CaretRight = icon(CaretRightGlyph, 'CaretRight');
export const CalendarBlank = icon(CalendarBlankGlyph, 'CalendarBlank');
export const CaretUp = icon(CaretUpGlyph, 'CaretUp');
export const Check = icon(CheckGlyph, 'Check');
export const CheckCircle = icon(CheckCircleGlyph, 'CheckCircle');
export const Clock = icon(ClockGlyph, 'Clock');
// Pure, so a bundle that never draws it leaves it and its glyph out: the relay's committed page (src/relay-ui) is
// built from these icons too, and stays the build it is.
export const ClockCounterClockwise = /* @__PURE__ */ icon(ClockCounterClockwiseGlyph, 'ClockCounterClockwise');
export const Code = icon(CodeGlyph, 'Code');
export const Copy = icon(CopyGlyph, 'Copy');
// Pure, as ClockCounterClockwise is: only the console's Set up chooser draws these.
export const Cube = /* @__PURE__ */ icon(CubeGlyph, 'Cube');
export const DotsThree = icon(DotsThreeGlyph, 'DotsThree');
export const DownloadSimple = icon(DownloadSimpleGlyph, 'DownloadSimple');
export const Eye = /* @__PURE__ */ icon(EyeGlyph, 'Eye');
export const EyeOff = /* @__PURE__ */ icon(EyeOffGlyph, 'EyeOff');
export const Funnel = icon(FunnelGlyph, 'Funnel');
export const GridFour = icon(GridFourGlyph, 'GridFour');
export const Info = icon(InfoGlyph, 'Info');
export const List = icon(ListGlyph, 'List');
export const Menu = icon(MenuGlyph, 'Menu');
export const MagnifyingGlass = icon(MagnifyingGlassGlyph, 'MagnifyingGlass');
export const Mail = /* @__PURE__ */ icon(MailGlyph, 'Mail');
export const MessageSquare = /* @__PURE__ */ icon(MessageSquareGlyph, 'MessageSquare');
export const Minus = icon(MinusGlyph, 'Minus');
export const Moon = icon(MoonGlyph, 'Moon');
export const Pause = icon(PauseGlyph, 'Pause');
export const Play = icon(PlayGlyph, 'Play');
export const Plug = /* @__PURE__ */ icon(PlugGlyph, 'Plug');
export const Plus = /* @__PURE__ */ icon(PlusGlyph, 'Plus');
export const ShieldCheck = icon(ShieldCheckGlyph, 'ShieldCheck');
export const Sun = icon(SunGlyph, 'Sun');
export const Trash = icon(TrashGlyph, 'Trash');
export const User = icon(UserGlyph, 'User');
export const Warning = icon(WarningGlyph, 'Warning');
export const WarningCircle = icon(WarningCircleGlyph, 'WarningCircle');
export const UploadSimple = icon(UploadSimpleGlyph, 'UploadSimple');
export const X = icon(XGlyph, 'X');
export const XCircle = icon(XCircleGlyph, 'XCircle');
// Pure console-shell navigation icons so relay-ui tree-shakes them out completely.
export const Activity = /* @__PURE__ */ icon(ActivityGlyph, 'Activity');
export const BookOpen = /* @__PURE__ */ icon(BookOpenGlyph, 'BookOpen');
export const Building = /* @__PURE__ */ icon(BuildingGlyph, 'Building');
export const Coins = /* @__PURE__ */ icon(CoinsGlyph, 'Coins');
export const CreditCard = /* @__PURE__ */ icon(CreditCardGlyph, 'CreditCard');
export const Smartphone = /* @__PURE__ */ icon(SmartphoneGlyph, 'Smartphone');
export const Compass = /* @__PURE__ */ icon(CompassGlyph, 'Compass');
export const FileText = /* @__PURE__ */ icon(FileTextGlyph, 'FileText');
export const Flask = /* @__PURE__ */ icon(FlaskGlyph, 'Flask');
export const Gavel = /* @__PURE__ */ icon(GavelGlyph, 'Gavel');
export const GitCompare = /* @__PURE__ */ icon(GitCompareGlyph, 'GitCompare');
export const Globe = /* @__PURE__ */ icon(GlobeGlyph, 'Globe');
export const HeartPulse = /* @__PURE__ */ icon(HeartPulseGlyph, 'HeartPulse');
export const KeyRound = /* @__PURE__ */ icon(KeyRoundGlyph, 'KeyRound');
export const Layers = /* @__PURE__ */ icon(LayersGlyph, 'Layers');
export const LayoutDashboard = /* @__PURE__ */ icon(LayoutDashboardGlyph, 'LayoutDashboard');
export const Monitor = /* @__PURE__ */ icon(MonitorGlyph, 'Monitor');
export const PanelLeftClose = /* @__PURE__ */ icon(PanelLeftCloseGlyph, 'PanelLeftClose');
export const PanelLeftOpen = /* @__PURE__ */ icon(PanelLeftOpenGlyph, 'PanelLeftOpen');
export const Route = /* @__PURE__ */ icon(RouteGlyph, 'Route');
export const Server = /* @__PURE__ */ icon(ServerGlyph, 'Server');
export const Settings = /* @__PURE__ */ icon(SettingsGlyph, 'Settings');
export const Tag = /* @__PURE__ */ icon(TagGlyph, 'Tag');
export const Terminal = /* @__PURE__ */ icon(TerminalGlyph, 'Terminal');
export const Users = /* @__PURE__ */ icon(UsersGlyph, 'Users');
export const Vault = /* @__PURE__ */ icon(VaultGlyph, 'Vault');
export const Wallet = /* @__PURE__ */ icon(WalletGlyph, 'Wallet');
