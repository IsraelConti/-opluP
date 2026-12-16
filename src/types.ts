export type GlobeStatus = 'idle' | 'waiting' | 'processing' | 'completed' | 'error';

export type ChatGptSessionStatus = 'pending_login' | 'awaiting_2fa' | 'connected';

export type MedusaStatus =
  | 'idle'
  | 'swimming'
  | 'waiting_delay'
  | 'waiting_dep'
  | 'collecting'
  | 'notifying_octopus'
  | 'completed'
  | 'paused'
  | 'stopped'
  | 'error';

export type MedusaRoleType = 'scheduler' | 'timer' | 'loop_auditor' | 'controller' | 'collector';

export type OctopusState = 'idle' | 'thinking_pencil' | 'dispatching' | 'listening_medusa' | 'completed' | 'error';

export type WorkflowRunStatus = 'planning' | 'running' | 'paused' | 'completed' | 'stopped' | 'error';

export type TimelineTaskStatus =
  | 'pending'
  | 'waiting_delay'
  | 'running'
  | 'completed'
  | 'looped'
  | 'paused'
  | 'stopped'
  | 'error';

export interface GlobalSettings {
  id: number;
  profile_name: string;
  provider: string;
  model: string;
  thinking_level: 'low' | 'medium' | 'high';
  default_delay_sec: number;
  max_loop_iterations: number;
  api_connected: boolean;
  updated_at: string;
}

export interface GlobeNode {
  id: string;
  name: string;
  role: string;
  system_prompt: string;
  accent_color: string;
  icon: string;
  status: GlobeStatus;
  pos_x: number;
  pos_y: number;
  last_interaction_id: string | null;
  session_status: ChatGptSessionStatus;
  session_email: string | null;
  session_profile_dir: string;
  session_last_verified_at: string | null;
  created_at: string;
}

export interface GlobeMessage {
  id: number;
  globe_id: string;
  run_id: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  created_at: string;
}

export interface MainChatMessage {
  id: number;
  sender: 'user' | 'octopus' | 'globe' | 'medusa' | 'system';
  sender_label: string;
  globe_id: string | null;
  medusa_id: string | null;
  run_id: string | null;
  content: string;
  plan_json: string | null;
  created_at: string;
}

export interface MedusaNode {
  id: string;
  run_id: string | null;
  name: string;
  role_type: MedusaRoleType;
  source_globe_id: string | null;
  target_globe_id: string | null;
  delay_seconds: number;
  depends_on_step_id: string | null;
  condition_type: 'always' | 'needs_revision' | 'approved';
  loop_target_globe_id: string | null;
  max_iterations: number;
  current_iteration: number;
  status: MedusaStatus;
  rule_description: string;
  instruction_template: string;
  pos_x: number;
  pos_y: number;
  created_at: string;
}

export interface TimelineTask {
  id: string;
  run_id: string;
  step_order: number;
  medusa_id: string;
  globe_id: string;
  title: string;
  status: TimelineTaskStatus;
  delay_seconds: number;
  start_offset_sec: number;
  duration_sec: number;
  depends_on_id: string | null;
  loop_to_globe_id: string | null;
  iteration: number;
  output_excerpt: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface WorkflowRun {
  id: string;
  title: string;
  goal: string;
  status: WorkflowRunStatus;
  plan_summary: string;
  created_at: string;
  completed_at: string | null;
}

export interface LocalFileArtifact {
  relativePath: string;
  globeId: string;
  fileName: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface TentaclePulseEvent {
  globeId: string;
  direction: 'octopus_to_globe' | 'globe_to_octopus';
  color: string;
  label: string;
  timestamp: number;
}

export interface MedusaPulseEvent {
  medusaId: string;
  from: 'octopus' | string;
  to: 'octopus' | string;
  message: string;
  color: string;
  timestamp: number;
}

export interface SystemSnapshot {
  settings: GlobalSettings;
  octopusState: OctopusState;
  octopusThought: string;
  globes: GlobeNode[];
  medusas: MedusaNode[];
  activeRun: WorkflowRun | null;
  timelineTasks: TimelineTask[];
  chatMessages: MainChatMessage[];
  activeRunId: string | null;
}
