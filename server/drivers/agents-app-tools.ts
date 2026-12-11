export const APP_TOOL_DEFINITIONS = [
  {
    name: "show_html",
    description:
      "Use for a private diagram, tool or report in this chat. Supply self-contained html, one React jsx file, or path to a folder with index.html (up to 5 MB). HTML/JSX up to 256 KB, a folder index up to 2 MB. For charts, forms and choices prefer show_widget. No network, popups, form posts or secrets. Use app_id to replace a page. Private app state may use mausbot.state; rooms are view-only.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        html: { type: "string" },
        jsx: { type: "string" },
        path: { type: "string", description: "A folder with index.html, or an .html file." },
        title: { type: "string", description: "One line, at most 80 characters; a new page needs one." },
        height: { type: "number", description: "Starting pixels, 80 to 720; give it for maps, canvases, games or a full window." },
        fallback_text: { type: "string", description: "Optional plain text for clients without pages." },
        frameless: { type: "boolean", description: "true drops the card frame; a replacement keeps its frame unless given." },
        live: { type: "boolean", description: "With path: true reloads it when its folder changes; keep its data in files beside index.html." },
        uses: { type: "array", items: { type: "string" } },
        app_id: { type: "string", description: "Only to replace a page you showed." },
      },
    },
  },
];
