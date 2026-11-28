/**
 * Work around Google Antigravity's false "429 RESOURCE_EXHAUSTED" for antigravity-cli models.
 *
 * Google's backend rejects some third-party agent text when it arrives as the system
 * instruction, and the phrases it matches keep changing, so rewording lines does not
 * last. Sending the same instructions as the first message of the conversation works
 * (see oh-my-pi issues #19319, #19333 and #19688). For antigravity-cli only, this keeps
 * a one-line system prompt and puts omp's full prompt at the start of the conversation.
 * Other providers are untouched.
 */
import type { ExtensionAPI } from "@oh-my-pi/pi-coding-agent";

const PROVIDER = "antigravity-cli";
const SHORT_SYSTEM_PROMPT =
	"You are a coding assistant in the omp terminal app. Your operating instructions are in the first message of the conversation; follow them.";
const INSTRUCTIONS_HEADER = "[Operating instructions]";

export default function antigravityPromptRelocate(omp: ExtensionAPI) {
	let instructions = "";

	omp.on("before_agent_start", (event, ctx) => {
		if (ctx.model?.provider !== PROVIDER) return;
		instructions = event.systemPrompt.join("\n\n");
		return { systemPrompt: [SHORT_SYSTEM_PROMPT] };
	});

	omp.on("context", (event, ctx) => {
		if (ctx.model?.provider !== PROVIDER || !instructions) return;
		const message = {
			role: "user" as const,
			content: [{ type: "text" as const, text: `${INSTRUCTIONS_HEADER}\n\n${instructions}` }],
			timestamp: 0,
		};
		return { messages: [message, ...event.messages] };
	});
}
