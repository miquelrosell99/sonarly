import {
  AlertCircle, ArrowLeft, Calendar, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  Clock, Command, Disc3, FolderOpen, GripVertical, HardDrive, Heart, Home, Info, ListEnd, ListMusic,
  ListPlus, Loader2, LogOut, Mic2, MoreHorizontal, Music, PanelLeft, Pause, Pencil, Play, Plus,
  Repeat, Repeat1, RotateCcw, Search, Settings, Shuffle, SkipBack, SkipForward, SlidersHorizontal,
  Star, Tag, Trash2, User, Users, Volume2, VolumeX, X, LayoutGrid, List, Sun, Moon, Monitor,
  type LucideIcon,
} from 'lucide-react';

const icons = {
  alertCircle: AlertCircle, arrowLeft: ArrowLeft, calendar: Calendar, check: Check,
  checkCircle: CheckCircle2, chevronDown: ChevronDown, chevronLeft: ChevronLeft,
  chevronRight: ChevronRight, clock: Clock, command: Command, disc: Disc3, folder: FolderOpen,
  grip: GripVertical, hardDrive: HardDrive, heart: Heart, home: Home, info: Info,
  listEnd: ListEnd, listMusic: ListMusic, listPlus: ListPlus, loader: Loader2, logOut: LogOut,
  mic: Mic2, more: MoreHorizontal, music: Music, panelLeft: PanelLeft, pause: Pause,
  pencil: Pencil, play: Play, plus: Plus, repeat: Repeat, repeatOne: Repeat1, reset: RotateCcw,
  search: Search, settings: Settings, shuffle: Shuffle, skipBack: SkipBack, skipForward: SkipForward,
  sliders: SlidersHorizontal, star: Star, tag: Tag, trash: Trash2, user: User, users: Users,
  volume: Volume2, volumeMuted: VolumeX, close: X, grid: LayoutGrid, list: List, sun: Sun, moon: Moon, monitor: Monitor,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

export type IconProps = {
  name: IconName;
  size?: number;
  label?: string;
  className?: string;
  filled?: boolean;
};

export function Icon({ name, size = 20, label, className, filled = false }: IconProps) {
  const Component = icons[name];
  return (
    <Component
      size={size}
      strokeWidth={filled ? 1.2 : 1.75}
      fill={filled ? 'currentColor' : 'none'}
      className={className}
      aria-hidden={label ? undefined : true}
      aria-label={label}
    />
  );
}
