import {
  Activity,
  Brain,
  Calendar,
  Cpu,
  Database,
  Dumbbell,
  Folder,
  HeartPulse,
  Layers,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';

interface WorkspaceIconProps {
  name?: string;
  className?: string;
}

export function WorkspaceIcon({ name, className = 'h-4 w-4' }: WorkspaceIconProps) {
  switch (name) {
    case 'activity':
      return <Activity className={className} aria-hidden="true" />;
    case 'dumbbell':
      return <Dumbbell className={className} aria-hidden="true" />;
    case 'chart':
      return <TrendingUp className={className} aria-hidden="true" />;
    case 'cpu':
      return <Cpu className={className} aria-hidden="true" />;
    case 'heart':
      return <HeartPulse className={className} aria-hidden="true" />;
    case 'calendar':
      return <Calendar className={className} aria-hidden="true" />;
    case 'target':
      return <Target className={className} aria-hidden="true" />;
    case 'brain':
      return <Brain className={className} aria-hidden="true" />;
    case 'shield':
      return <Shield className={className} aria-hidden="true" />;
    case 'layers':
      return <Layers className={className} aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className={className} aria-hidden="true" />;
    case 'sliders':
      return <SlidersHorizontal className={className} aria-hidden="true" />;
    case 'database':
      return <Database className={className} aria-hidden="true" />;
    case 'folder':
    default:
      return <Folder className={className} aria-hidden="true" />;
  }
}
