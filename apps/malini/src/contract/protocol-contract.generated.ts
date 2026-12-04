// Generated from packages/agent-bridge/protocol/bridge-protocol.json. Do not edit.

export const BRIDGE_CONTRACT_NAME = 'malini.agent-bridge' as const;
export const BRIDGE_PROTOCOL_VERSION = 65 as const;
export const BRIDGE_READY_TIMEOUT_MS = 10000 as const;
export const BRIDGE_HEARTBEAT_INTERVAL_MS = 1000 as const;
export const BRIDGE_HEARTBEAT_TIMEOUT_MS = 5000 as const;
export const BRIDGE_COMMAND_ACK_TIMEOUT_MS = 5000 as const;
export const BRIDGE_MAX_FRAME_BYTES = 1048576 as const;
export const BRIDGE_MAX_DIAGNOSTIC_BYTES = 16384 as const;
export const BRIDGE_AGENT_ATTACHMENTS_PATH = '.malini/agent-attachments' as const;
export const BRIDGE_SANDBOX_SCRATCH_PATH = '.malini/sandbox' as const;
export const BRIDGE_AGENT_CONTEXT_PATH = '.context' as const;
export const BRIDGE_MODELS = ['opus', 'fable', 'sonnet', 'haiku'] as const;
export const BRIDGE_DEFAULT_MODEL = 'opus' as const;
export const BRIDGE_COMMAND_NAMES = [
	'start_session',
	'send_prompt',
	'cancel_run',
	'close_session',
	'approve',
	'answer_question',
	'refresh_capabilities',
	'refresh_session_status',
	'authorize_mcp_server',
	'reconnect_mcp_server',
	'watch_mcp_servers',
	'switch_mcp_server',
	'cancel_mcp_authorization',
	'stop_task',
	'suggest_title',
	'choose',
	'answer',
	'list_skills',
	'browser_result',
	'platform_result',
	'set_secrets',
	'history_result',
] as const;
export const BRIDGE_EVENT_TYPES = [
	'run.started',
	'user.message',
	'assistant.message',
	'assistant.delta',
	'thinking.message',
	'thinking.delta',
	'plan.updated',
	'tool.started',
	'tool.completed',
	'tool.failed',
	'tool.input.delta',
	'stream.discarded',
	'command.completed',
	'file.changed',
	'approval.requested',
	'question.requested',
	'approval.withdrawn',
	'question.withdrawn',
	'usage.updated',
	'mcp.status',
	'background.updated',
	'turn.answered',
	'turn.ended',
	'turn.resumed',
	'run.completed',
	'run.failed',
	'session.state',
	'sandbox.granted',
] as const;
export const BRIDGE_CONTROL_TYPES = [
	'bridge.ready',
	'bridge.capabilities',
	'bridge.heartbeat',
	'bridge.command_ack',
	'bridge.protocol_error',
	'bridge.title',
	'bridge.choice',
	'bridge.answer',
	'bridge.skills',
	'bridge.mcp_authorization',
	'bridge.mcp_servers',
	'bridge.mcp_server',
	'bridge.mcp_switched',
	'bridge.browser_request',
	'bridge.platform_request',
	'bridge.history_request',
] as const;
export const BRIDGE_PLATFORM_TOOLS = [
	'automations_list',
	'automations_save',
	'automations_run',
	'events_list',
	'repositories_list',
	'repositories_clone',
	'repositories_hide',
	'workstreams_list',
	'workstreams_create',
	'workstreams_send',
	'workstreams_archive',
	'files_open',
	'secrets_request',
	'widgets_save',
	'settings_set',
	'settings_list',
] as const;
