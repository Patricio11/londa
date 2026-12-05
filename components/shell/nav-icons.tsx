import {
  Activity,
  Ban,
  Contact,
  LayoutDashboard,
  ShieldAlert,
  UsersRound,
  Building2,
  Inbox,
  KeyRound,
  BookOpen,
  FileText,
  ListChecks,
  MailCheck,
  Plug,
  ScrollText,
  Send,
  Settings,
  Shield,
  SlidersHorizontal,
  Upload,
  UserCheck,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  desk: BookOpen,
  keep: UserCheck,
  protect: Shield,
  lists: ListChecks,
  players: Users,
  consent: MailCheck,
  exclusions: Ban,
  sent: Send,
  evidence: FileText,
  audit: ScrollText,
  imports: Upload,
  rules: SlidersHorizontal,
  team: UserCog,
  settings: Settings,
  requests: Inbox,
  platform: KeyRound,
  operators: Building2,
  integrations: Plug,
  overview: LayoutDashboard,
  people: Contact,
  work: Activity,
  "platform-team": UsersRound,
  breaches: ShieldAlert,
};

/** Lucide at 1.5 stroke, 18px in the rail. No icon sits in a tinted circle. */
export function NavIcon({ id }: { id: string }) {
  const Icon = ICONS[id] ?? BookOpen;
  return <Icon size={18} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />;
}
