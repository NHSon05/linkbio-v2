# Linktree Platform — Requirements Update, November 30, 2026

## 1. Objective

Refactor the Visual Editor from a fixed-template model into a dynamic component-based page builder. Users must be free to build landing pages without elements being locked by presets or styles. Prepare a Facebook demo so the mentor can experience the actual user journey.

## 2. Requirements confirmed by the mentor

| Concept | Role                                          | Examples                                 |
| ------- | --------------------------------------------- | ---------------------------------------- |
| Preset  | Initial layout and sample content arrangement | Classic, Video-led, Shop Grid, Bento     |
| Style   | Visual appearance                             | Background, colors, fonts, radius        |
| Element | Independent content component                 | Profile, Video, Banner, Button, Carousel |

- Allow users to start with a blank page or a sample layout.
- Do not lock elements to presets: users can select any element from the library, add, delete, and reorder elements.
- A preset is only an initial configuration, not a permanent constraint.
- Styles and presets are independent; changing a style must not remove content or reorder elements.
- Both style and preset selection screens must provide a realistic landing page preview rather than schematic thumbnails alone.
- Only a few simple styles are needed initially.

## 3. User flow

```mermaid
flowchart TD
 A[Enter page name and slug] --> B[Select Preset or Blank]
 B --> C[Select Style]
 C --> D[Visual Editor]
 D --> E[Mobile / Desktop Preview]
 E --> F[Save Draft]
 F --> G[Publish and invalidate cache]
```

**Confirmation required:** The mentor initially requested selecting Style before Preset. The developer proposed selecting Preset before Style. The diagram above represents the proposed flow, not a final decision. Both steps must remain independent and provide previews.

## 4. Visual Editor — proposed implementation

Use a block-based model similar to WordPress Gutenberg. A free-form canvas like Elementor is not required initially.

| Area             | Function                                              |
| ---------------- | ----------------------------------------------------- |
| Element Library  | Select or drag elements onto the page                 |
| Canvas           | Display the landing page, select and reorder elements |
| Properties Panel | Edit content, properties, and styles                  |
| Toolbar          | Switch mobile/desktop views, Save Draft, Publish      |

### Functional scope

| Feature                                          | Proposed priority |
| ------------------------------------------------ | ----------------- |
| Add / Delete / Edit Element                      | P0                |
| Reorder and drag elements from Library to Canvas | P0 (POC first)    |
| Global Style                                     | P0                |
| Mobile/Desktop Preview                           | P0                |
| Duplicate, Hide/Show                             | P1                |
| Per-element style overrides                      | P1                |
| Undo/Redo, nested containers, free resizing      | P2                |

Drag-and-drop is a proposed implementation approach, not an explicit mentor requirement. Provide alternative add and move buttons for keyboard and mobile accessibility.

### Proposed Element Library

Profile, Text, Image, Button, Video, Banner, Carousel, Product Grid, Social Links, Catalog, Divider, Spacer. Each instance has its own ID; element types are not restricted by presets. Reasonable technical limits (element count, data size) must be defined separately.

## 5. Data model and JSON Schema

Retain Supabase JSONB and the existing draft/published mechanism. Separate Preset, Style, and Elements configurations. The following is illustrative and must be checked against the actual schema before migration:

```json
{
  "schemaVersion": 2,
  "presetId": "video-led",
  "styleId": "dark-lime",
  "style": {
    "backgroundColor": "#222222",
    "primaryColor": "#C1D575",
    "fontFamily": "Inter",
    "borderRadius": 16
  },
  "elements": [
    {
      "id": "el-01",
      "type": "profile",
      "props": { "title": "Tech Review" },
      "styles": {},
      "visible": true
    },
    {
      "id": "el-02",
      "type": "video",
      "props": { "url": "" },
      "styles": { "borderRadius": 24 },
      "visible": true
    },
    {
      "id": "el-03",
      "type": "product-grid",
      "props": { "columns": 2 },
      "styles": {},
      "visible": true
    }
  ]
}
```

Slugs and ownership continue to be managed by the Linktree entity. Array order determines rendering order in the MVP. True multi-column layouts require an appropriate layout/container schema; do not assume a flat array can represent every layout.

| Action                               | Behavior                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------ |
| Select a preset during page creation | Copy the initial configuration with independent IDs                      |
| Change Style                         | Change appearance only; preserve elements and content                    |
| Add/Delete/Reorder                   | Update the elements array                                                |
| Edit                                 | Update props or styles                                                   |
| Save Draft                           | Save JSONB without changing the public page                              |
| Publish                              | Validate, update published configuration, and invalidate relevant caches |

Changing the preset of an existing page remains undecided. Do not automatically overwrite or lose data; require a preview and confirmation if the operation replaces content.

## 6. Technical architecture

```mermaid
flowchart TD
 P[Preset Library] --> E[Visual Editor]
 S[Style Library] --> E
 L[Element Library] --> E
 E --> J[Validated JSON Config]
 J --> D[Supabase JSONB: Draft / Published]
 E --> R[Shared Dynamic Renderer]
 D --> R
 R --> C[Next.js ISR / Vercel CDN]
 C --> W[Public Linktree / Catalog]
```

- The Element Registry maps types to React components; the Renderer reads configuration instead of hardcoding templates.
- Use the same Renderer for Preview and Public Pages.
- Use CSS variables for global styles; valid element style overrides take precedence over global defaults.
- Use Zod validation, allowlisted properties, and safe URLs; do not execute arbitrary HTML/JS/CSS.
- Propose dnd-kit for the POC; use Zustand only if state complexity warrants it. Do not finalize library choices before inspecting the existing code.
- Preserve the two-repository Eosoft/Linktree architecture, Shared Auth, Shared Supabase, URL routing, Catalog, ISR, and CDN cache. Do not revert to full-site SSG or scheduled full-site rebuilds.
- Preserve existing page configurations and content during migration; verify draft/published compatibility.

## 7. Facebook Demo

- [ ] Create a demo Fanpage or use a suitable profile.
- [ ] Seed sample data: Linktree, banners, products, categories/catalog.
- [ ] Publish the landing page in a publicly accessible environment.
- [ ] Add the landing page URL to the Facebook bio/website section.
- [ ] Test in an incognito browser, on mobile and desktop; verify Catalog navigation.
- [ ] Send the Facebook link to the mentor.

Demo flow: Facebook → Linktree → Catalog → Product/affiliate link. Linktree.com is not needed as an intermediary.

## 8. Development backlog

All statuses below are proposed TODO items; the repository has not been verified.

| ID  | Task                                           | Priority | Proposed agent      | Dependency                             |
| --- | ---------------------------------------------- | -------- | ------------------- | -------------------------------------- |
| T01 | Create Facebook demo and seed data             | P0       | frontend/database   | —                                      |
| T02 | Publish, attach link, and verify demo          | P0       | renderer/qa         | T01                                    |
| T03 | Separate Style and Preset                      | P0       | architect/ui-editor | —                                      |
| T04 | Remove element-locking constraints             | P0       | ui-editor           | T03,T05,T06                            |
| T05 | Refactor JSON Schema and migration plan        | P0       | architect/database  | T03                                    |
| T06 | Build Element Registry                         | P0       | ui-editor           | T05                                    |
| T07 | Refactor Shared Renderer                       | P0       | renderer            | T06                                    |
| T08 | Add/Delete/Edit/Reorder Elements               | P0       | ui-editor           | T04,T07                                |
| T09 | Drag-and-drop POC                              | P0       | ui-editor           | T08                                    |
| T10 | Preset Selection with realistic preview        | P0       | frontend            | T07                                    |
| T11 | Style Selection with realistic preview         | P0       | frontend            | T07                                    |
| T12 | Global Style and per-element style overrides   | P0/P1    | ui-editor           | T05,T07                                |
| T13 | Test editor, publishing, and cache             | P0       | qa/cache            | T08,T09,T10,T11                        |
| T14 | Synchronize architecture, data model, and plan | P0       | orchestrator        | T03; update again after implementation |

## 9. Acceptance criteria

- Two pages using the same preset retain independent content.
- Users can delete all sample elements and add any supported element type.
- Changing Style does not remove data, IDs, or element ordering.
- Drag-and-drop updates ordering correctly; saving and reloading preserves configuration.
- Preview and Public Pages share the same renderer and remain consistent on mobile and desktop.
- Draft changes do not affect public pages; publishing updates the correct content after revalidation.
- Test caching in a deployed environment, verify updated content and stable caching; do not assume the first request after invalidation is always a MISS.
- RLS and ownership checks remain functional; existing pages retain their data after migration.
- The mentor can access the Facebook demo and open the landing page without signing in to the Dashboard.

## 10. Proposed implementation order

1. Complete the Facebook demo using existing functionality.
2. Audit the current code/schema and synchronize documentation.
3. Separate Preset/Style, finalize the schema and migration.
4. Element Registry → Shared Renderer → Editor without locked elements.
5. Drag-and-drop POC and Preset/Style selection screens with previews.
6. Test, publish, and update project_summary.

## 11. Open decisions

- Order of Style/Preset selection.
- Specific list of styles and presets for the MVP.
- Behavior when changing a preset on an already customized page.
- Drag-and-drop library and scope of per-element style customization.
- Actual schema/migration, code status, and test results have not been inspected during this requirements review.

**Conclusion:** Preset defines the initial layout; Style defines visual appearance; Elements are independent, unlocked content components. Prioritize a simple, flexible editor with realistic previews while preserving the existing backend and caching architecture.
