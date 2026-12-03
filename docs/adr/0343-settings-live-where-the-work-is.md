# 0343 - Settings live where the work is

Status: accepted

## Context

Settings had grown to 17 flat pages, one per code slice: Accounts, Providers, Models, Agent access, Secrets, Autofill, Skills, MCP servers, Extensions, Appearance, Storage, Power, Sounds, Automations, Brain, Profile and Privacy.
Six of them held one control.
Sign-ins sat on three pages (Accounts, Providers, Profile), and tools on three more (Skills, MCP servers, Extensions).
The Brain switch sat in Settings while the Brain had a page of its own, **Sign contributions** sat in Privacy, and **Plain English** sat in Models.
The person called it "so unreasonable" and "unusable", and asked for directions from domain-driven design.
Of four prototypes, they picked variant C, "Settings live where the work is": a setting moves to the page of the domain that owns it, and Settings keeps only what no page owns.
This supersedes where 0146 put Extensions and the Bestboy sign-in.

## Decision

- `SettingsModal` in `src/lib/app/presentation/settings/` has four sections, each an overlay on the current page as before (`settings-links.ts`):
  - **Accounts**, `/settings/accounts`: GitHub, Claude Code, ChatGPT, every key provider, and Bestboy through `BestboyAccountSettings` from the `stats` slice.
    It refreshes the provider list and runs `claude update` when it opens, as Providers did.
  - **Agents**, `/settings/agents`: model defaults, Context window, Plain English, compact output, default access and Always allowed.
  - **Look & sound**, `/settings/look-and-sound`: theme, sidebar density, sounds and the greys; the modal still narrows and clears its backdrop here.
  - **This Mac**, `/settings/this-mac`: checkouts folder, the lid, Share usage stats and Streamer mode.
- Under them, **On their own pages** links to Tools, Automations, Brain and Profile.
- **Tools** is a page: `/tools` (Skills), `/tools/mcp-servers`, `/tools/marketplace`, `/tools/secrets` and `/tools/autofill`, with `ToolsPage`, `ToolsSidebar` and a puzzle button in the top bar.
  `mcpServersHref(workstreamId)` keeps a chat's MCP scope as `?workstream=<id>`.
- **Automations** gets a Settings view, `/automations/settings`, in its own nav: the defaults, Limits, and Sign contributions under Pull requests.
  `AutomationsPage` passes it to `Automations` as a snippet, since the `automations` slice may not import `app`.
- **Brain** gets `/brain/settings`, a Settings row in `BrainNav`, rendering `BrainSettings`.
- **Profile** is a page, `/profile` (`ProfilePage`), opened from **Profile** in the menu on your name; it keeps Publish my stats, Projects on Bestboy, Milestone cards and Extensions you publish.
- Gone: the hrefs `PROVIDER_SETTINGS_HREF`, `MODEL_SETTINGS_HREF`, `SKILL_SETTINGS_HREF`, `MCP_SETTINGS_HREF`, `EXTENSION_SETTINGS_HREF`, `PROFILE_SETTINGS_HREF`, `SOUND_SETTINGS_HREF` and every `/settings/<page>` they named; an old Settings address opens Accounts.
- Still true from 0146: Extensions is one list beside the MCP servers and skills it adds, and the marketplace is read only while Tools, Marketplace or Profile is open or something is installed.

## Consequences

- Each setting has one place, beside the work it shapes, and Settings drops from 17 pages to 4.
- Every sign-in is on one page, so signing out of Bestboy no longer needs the Profile page.
- A setting no longer has one list to search; the **On their own pages** group tells you where the rest went.
- A new setting goes to the page of the domain that owns it; Settings takes only what no page owns.
  No lint rule enforces that placement; review does.
- Enforced by `tests/e2e/settings.spec.ts`, which checks the four sections and the links out, and by the Tools, Automations, Brain and Profile specs that change each moved setting where it now lives.
