# Legacy todo archive

Completed work moved out of `product-todo.md`. Kept for context and history.

## Product backlog — completed

### Database and admin

- [x] Export DB as backup

### Characters, items, and combat

- [x] Buy item removes it from shop (limited shop stock)

### Game Admin

- [x] Easier to know where things are
- [x] Create items
- [x] Balance changes quickly
- [x] more elaborate boss creation

## Admin overhaul progress

Planned order agreed with the design owner. All phases below shipped.

### Phase 1 — Navigation + room editing

- [x] Persistent admin shell with sidebar navigation and breadcrumbs
- [x] Rooms list with search and section filter
- [x] Edit room name and section
- [x] Delete room (cascades exits/interactions)
- [x] Add/remove symmetric doorways between rooms
- [x] Room diagnostics: isolated rooms, one-way exits, duplicate names, unreachable rooms
- [x] "Edit Room" action from the Realm Map popup
- [x] Full-height admin shell with its own scroll pane (fixes clipped backgrounds)
- [x] Realm Map room dialog stays centered in the viewport
- [x] Edit enemies and interactions on an existing room
- [x] Create multiple exits while forging a new room
- [x] Explicit start-room flag (today the map uses the first room)
- [x] Improve create-room flow (inline dialogue picker/creator)

Room editing now covers the full contents of an existing room: pick reusable enemies from the library, or change the interaction type (NPC, chest, camp, transition, cutscene) and its fields in place. `saveRoomInteraction` updates child rows when the type is unchanged so quests and chest state survive, then cleans up stale children after a type change. The World Builder can also add several exits at once; each exit is mirrored on the destination and duplicate directions are rejected before the room is created.

### Phase 2 — Dialogue graph editor

- [x] Load and navigate the full tree, not just the root node
- [x] Add/delete nodes and link choices to next nodes
- [x] Edit speaker, endpoints, skill checks, and outcomes
- [x] Debounced autosave with pending-save merge, flush on leave, and save status
- [x] Quick dialogue builder inside room creation

Note: the runtime only applies outcomes attached to choices. Node-level outcomes are stored but not actionable, so the editor only exposes choice outcomes.

The room creator now lets you link an existing NPC/dialogue tree or build a quick linear conversation inline: ordered lines, optional player choices, and choice outcomes. Quick-built trees can be refined later in the full graph editor; branching, skill checks, and flags still live there.

### Phase 3 — Items and economy (DB-first)

- [x] Load items from Supabase and seed from current static data
- [x] Item CRUD with live preview (consumable/equipment fields)
- [x] Shop stock and quantities, including limited stock
- [x] Point the shop at the item data instead of hardcoded potions

Note: `003_items_shop.sql` is applied to the live project. Item descriptions reuse the existing `effect` column, so no item migration was required.

### Phase 4 — Enemies, bosses, and balance

- [x] Reusable enemy library instead of per-room duplication
- [x] Attach library enemies to rooms
- [x] Boss editor: phases, per-phase moves, spawns, rewards
- [x] Balance table with inline stat editing and computed estimates

Boss phases, moves, and spawns are edited with structured forms on the Enemies page. Each boss/enemy can carry a gold reward and a list of item rewards; both pay out once per kill at runtime (auto-attacks and spells). Rewards use full item snapshots in `reward_items`, the same approach as `spawns`, so combat never needs an extra item lookup.

Note: `006_enemy_rewards.sql` is applied to the live project, so `gold_reward` and `reward_items` exist on `enemies`. The balance tools still give a deterministic threat estimate rather than a full combat simulation.

### Phase 5 — Backup and ops

- [x] One-click JSON export of core tables
- [x] Import/restore with confirmation
- [x] Backup history / snapshots
- [x] Admin remains local/solo (no auth for now, per owner)

Notes: snapshots live in browser localStorage (last 8, 4 MB each). Downloads are the durable copy. Restore clears then reinserts the tables present in the backup, parents first, and requires typing `RESTORE`. Apply `supabase/migrations/004_backup_sequences.sql` so identity sequences are reset after a restore; it auto-discovers every serial `id` table, including `shop_stock`. Without it restore still works but new rows may collide with restored ids.

## Admin overhaul v2 — map-first editing, search, and image libraries

Agreed with the design owner. The map is now the primary room editor, the admin nav is a single rail, and enemies/dialogues have the image-first treatment items already had.

### Phase 1 — Admin shell and global search

- [x] Slim icon rail (with tooltips) replacing the full-width admin sidebar
- [x] Admin top bar with breadcrumbs and a global search trigger
- [x] `Cmd/Ctrl+K` search palette across rooms, items, enemies, and NPCs, with lazy loading and caching
- [x] URL-driven selection (`?room=`, `?item=`, `?enemy=`, `?npc=`) so search, map links, and browser back work
- [x] Replace the Overview card grid with a dashboard: counts, warnings, recent content, and shortcuts
- [x] Shared `AdminPageHeader` and layout primitives to stop hand-rolled duplicated inline styles

The admin shell now uses a 64px icon rail with hover tooltips, a breadcrumb/search top bar, and a dark command palette that lazy-loads content the first time it opens. Rooms, items, enemies, and NPCs all accept a URL selection parameter, and the Overview page reports counts, structural warnings, recently added rooms, and workspace shortcuts.

### Phase 2 — Realm Map as room cockpit

#### Data foundation

- [x] Migration `008_room_map_and_start_rooms.sql`: `rooms.map_x`, `rooms.map_y`, `sections.start_room_id`
- [x] Backfill each section's start room from its current lowest-id room
- [x] Carry the new fields through `Room`/`Section` types and `getAllRooms`/`getSections`
- [x] `updateRoomPosition`, `setSectionStartRoom`, and `createRoomWithExits` query helpers
- [x] Wire `startSection` in the runtime to `section.startRoomId` (falling back to the first room)

#### Map rendering

- [x] Replace recursive render-by-name with a flat graph builder and deduped edges keyed by room id
- [x] Compass auto-layout per section start, with saved `map_x`/`map_y` drag overrides
- [x] Show disconnected/unreachable rooms in an "Unplaced" lane instead of hiding them
- [x] One SVG edge per connection, direction labels preserved, curves for loops
- [x] Pan vs drag distinction, zoom controls, and wheel zoom
- [x] Room/section selection in the URL; map "Edit Room" selects the node instead of navigating away

#### Inspector drawer

- [x] Right-side inspector (full-screen sheet on mobile) with Basics, Contents, Exits, and Danger tabs
- [x] Basics: name, section, "Make section start", diagnostics warnings
- [x] Contents: reuse the room enemies/interaction editor
- [x] Exits: list/remove doorways, add existing doorway, add a new room in an empty N/S/E/W slot
- [x] Danger: delete room
- [x] Extract `RoomInspector` so the map drawer and Rooms page share one editor
- [x] Fold section create/rename/delete into a map dialog; keep the Sections page as secondary
- [x] Keep `/rooms` as an alternate list view and `/rooms/new` as a fallback create flow

The map is now a flat graph: `buildRoomGraph` collapses both sides of a doorway into one edge, `computeSectionLayout` places rooms by compass steps from the section start, and saved drag coordinates override the auto-layout. Disconnected rooms appear in an "Unplaced" lane. Panning, zooming, and room dragging are separate gestures; dropping a room persists its grid position, and "Reset layout" clears overrides.

`RoomInspector` is shared by the map drawer and `/rooms`, so Basics, Contents, Exits, and Danger behave identically. The inspector can promote a room to section start, add an existing doorway, or create a new room in any empty compass slot. Section create/rename/delete also moved into a map dialog; the Sections page stays as a secondary view.

Note: apply `supabase/migrations/008_room_map_and_start_rooms.sql` to the live project before using drag positions or section starts. Startup still works without it because sections and rooms are read with `select *`, but drag saves and start-room writes need the new columns.

### Phase 3 — Image-first enemies and dialogues

- [x] Generate `src/data/imageAssets.ts` from `public/images/**` and `src/assets/**` (`predev`/`prebuild` script)
- [x] Shared `AdminImageField` + preview: searchable picker, category tabs, manual path/URL fallback
- [x] Generalize `resolveItemImage` into `resolveEntityImage(img, category)`
- [x] Enemy library rows show sprite thumbnails (placeholder when empty)
- [x] Enemy editor uses the shared image field and preview card
- [x] Enemy portraits in the Realm Map inspector/popup
- [x] NPC list rows show portraits; dialogue editor gains an NPC details block with image editing
- [x] Persist NPC images from the room interaction editor and quick dialogue builder
- [x] Upload item images into `public/images/equipment` or `public/images/items` (with path/URL fallback)

Images now come from a generated index (`pnpm generate:images`, also run by `predev`/`prebuild`). Admin editors use `AdminImageField` to browse grouped assets or paste a path/URL, and `resolveEntityImage` keeps stored paths stable while mapping bundled assets to hashed Vite URLs. Enemy sprites appear in the library, editor preview, room roster, and combat data; NPC portraits appear in the dialogue list/details, room content editor, quick dialogue builder, and the room inspector.

Note: NPC `img` is stored as a path/key (for example `/images/characters/npc/Merchant.png` or `/src/assets/wizard.png`). Empty images fall back to the existing placeholder rendering.

Item images can be uploaded directly from the item editor. The local Vite upload endpoint saves equipment images into `public/images/equipment` and consumable images into `public/images/items`, then stores the public path on the item. Uploads require running the admin through `pnpm dev` (or `pnpm preview`); the existing asset picker and path/URL fallback still work.

Note: the live `equipment_slot` enum only accepted `weapon`, `armor`, and `accessory`. Apply `supabase/migrations/009_equipment_slot_values.sql` to add `helmet`, `shield`, and `boots` before saving those equipment slots from the admin.

### Phase 4 — Polish and verification

- [x] Consistent save/toast behavior and unsaved-change guard in the map inspector
- [x] Surface duplicate-name, isolated-room, one-way-exit, and missing-start-room warnings on map nodes
- [x] Unit tests: layout cycles/islands/overrides, per-section start rooms, image resolver, position/start-room queries
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm test:run`
- [x] Update the Admin overhaul progress section as Phase 1 items ship

The map inspector now reports unsaved edits in its header, confirms before closing or switching rooms, and installs a `beforeunload` guard while edits are pending. `computeRoomWarnings` powers a warning badge on each map node for duplicate names, rooms with no exits, one-way doorways, and sections relying on the implicit lowest-id start room. Unreachable rooms stay off the map, as before.

Tests cover the warning rules and the position/start-room mutations alongside the existing layout and image resolver suites. The verification pass is clean: `pnpm typecheck` and `pnpm test:run` pass, and `pnpm lint` reports only three pre-existing fast-refresh warnings unrelated to the admin.

### Decisions

- Dragging a room auto-saves its position on drop, with a "Reset layout" action in the map header.
- The section start room drives actual exploration, not just the map.
- Rooms page remains available as an alternate view; the map is the primary editor.
- No freeform placement for every room: auto-layout with drag overrides.
- Image uploads write into `public/images/...` through a local Vite endpoint, not Supabase Storage. Enemies and NPCs still use the asset picker plus path/URL fallback.
