# Skills catalog

Skills in this folder are generated/maintained by the monthly refresh routine
(`tools/skills-refresh.md`). They are auto-available to any Claude Code session
opened in this repo. To use them in every session on your machine, run
`tools/sync-skills.ps1` (or `.sh`) after merging a refresh PR.

| Skill | Last updated | Summary | Provider(s) | Source |
|-------|--------------|---------|-------------|--------|
| [claude-resumable-messages](claude-resumable-messages/SKILL.md) | 2027-01-02 | Continue a long response that stopped at max_tokens, the server timeout or pause_turn, using a token (beta) | Anthropic | [docs](https://platform.claude.com/docs/en/build-with-claude/resumption) |
| [claude-model-upgrade-checklist](claude-model-upgrade-checklist/SKILL.md) | 2027-01-02 | Steps for changing Claude models, with what breaks on Opus 5.6 and Sonnet 5.6 | Anthropic | [docs](https://platform.claude.com/docs/en/release-notes/overview) |
| [claude-async-tools](claude-async-tools/SKILL.md) | 2027-01-02 | Keep the agent working while a slow tool runs, and send the result later | Anthropic | [docs](https://platform.claude.com/docs/en/release-notes/overview) |
| [claude-strict-tool-use](claude-strict-tool-use/SKILL.md) | 2026-12-29 | Get schema-valid tool calls with `strict: true`, and replace forced `tool_choice` on the models that reject it | Anthropic | [docs](https://platform.claude.com/docs/en/agents-and-tools/tool-use/define-tools) |
| [claude-thinking-config-5x](claude-thinking-config-5x/SKILL.md) | 2026-12-29 | Per-model table and steps for configuring or turning off thinking on Claude 5.x models | Anthropic | [docs](https://platform.claude.com/docs/en/build-with-claude/thinking) |
| [claude-on-demand-compaction](claude-on-demand-compaction/SKILL.md) | 2026-12-29 | Summarize a Claude conversation when you choose, with the option to keep recent turns | Anthropic | [docs](https://platform.claude.com/docs/en/build-with-claude/compaction-on-demand) |
| [claude-inline-tool-definitions](claude-inline-tool-definitions/SKILL.md) | 2026-12-29 | Define or redefine a Claude tool mid-conversation without touching `tools` or the prompt cache | Anthropic | [docs](https://platform.claude.com/docs/en/build-with-claude/mid-conversation-system-messages) |
| [claude-mid-conversation-controls](claude-mid-conversation-controls/SKILL.md) | 2026-12-29 | Change effort, add one-turn instructions and show progress mid-conversation without breaking the prompt cache | Anthropic | [docs](https://platform.claude.com/docs/en/build-with-claude/mid-conversation-system-messages) |
| [preserve-thinking-prefix-claude-fable](preserve-thinking-prefix-claude-fable/SKILL.md) | 2026-12-29 | Avoid thinking-block 400s on Fable/Mythos 5.2, Opus 5.6 and Sonnet 5.6; computer-use, advisor and fast-mode changes | Anthropic | [docs](https://platform.claude.com/docs/en/models/fable-5-2/migration-guide) |
| [ant-apply-resources-as-code](ant-apply-resources-as-code/SKILL.md) | 2026-12-29 | Deploy Claude agents, skills and environments from repo files with `ant apply` | Anthropic | [docs](https://platform.claude.com/docs/en/cli-sdks-libraries/cli/apply) |
| [migrate-openai-assistants-api](migrate-openai-assistants-api/SKILL.md) | 2026-12-29 | Port an app off the shut-down Assistants API onto the Responses and Conversations APIs | OpenAI | [docs](https://developers.openai.com/api/docs/assistants/migration) |
| [openai-computer-use-browser-approvals](openai-computer-use-browser-approvals/SKILL.md) | 2026-12-29 | Gate an Agents API browser session behind a per-site approve/deny/cancel decision | OpenAI | [docs](https://developers.openai.com/api/docs/guides/agents-api/tools/computer-use) |
| [gemini-live-async-function-calling](gemini-live-async-function-calling/SKILL.md) | 2026-12-29 | Keep a Gemini Live voice agent responsive during tool calls and detect when it is really idle | Google | [docs](https://ai.google.dev/gemini-api/docs/live-tools) |
| [gemini-multimodal-file-search](gemini-multimodal-file-search/SKILL.md) | 2026-12-29 | Build a File Search store that retrieves images alongside text with gemini-embedding-2 | Google | [docs](https://ai.google.dev/gemini-api/docs/file-search) |
| [tune-agent-prompts-claude-fable-5-2](tune-agent-prompts-claude-fable-5-2/SKILL.md) | 2026-12-01 | Fix early stopping, silent turns, over-delegation, caution build-up and reports on Fable 5.2 agents | Anthropic | [docs](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) |

## Run log

- 2026-12: combined the 2026-09 to 2026-12 refresh runs into 12 skills, with corrections.
