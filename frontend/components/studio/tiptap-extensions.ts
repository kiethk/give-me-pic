"use client";

import {
    createElement,
    useState,
    type KeyboardEvent as ReactKeyboardEvent,
    type MouseEvent as ReactMouseEvent,
} from "react";
import { mergeAttributes, Node, type NodeViewProps } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import StarterKit from "@tiptap/starter-kit";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { Check, ImageIcon, Sigma, X } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import {
    isCurrencyLikeDollarSpan,
    isSafeCropImageUrl,
    renderSafeKatex,
} from "./guide-markdown";

const ALLOWED_LINK_URI_REGEX = /^(https?:|mailto:)/i;

function isEscapedAt(src: string, idx: number): boolean {
    let backslashes = 0;
    for (let i = idx - 1; i >= 0 && src[i] === "\\"; i -= 1) {
        backslashes += 1;
    }
    return backslashes % 2 === 1;
}

function matchInlineMathAtStart(src: string): { raw: string; latex: string } | null {
    if (!src.startsWith("$") || src.startsWith("$$")) return null;
    if (src.length < 3 || /\s/.test(src[1])) return null;

    for (let i = 1; i < src.length; i += 1) {
        const ch = src[i];
        if (ch === "\n" || ch === "\r") return null;
        if (ch === "\\") {
            i += 1;
            continue;
        }
        if (ch === "$") {
            if (src[i + 1] === "$") return null;
            const inner = src.slice(1, i);
            if (!inner || /^\s|\s$/.test(inner)) return null;
            if (isCurrencyLikeDollarSpan(inner)) return null;
            return {
                raw: src.slice(0, i + 1),
                latex: inner,
            };
        }
    }

    return null;
}

function SafeCropImageNodeView(props: NodeViewProps) {
    const { t } = useI18n();
    const src = typeof props.node.attrs.src === "string" ? props.node.attrs.src : "";
    const alt = typeof props.node.attrs.alt === "string" ? props.node.attrs.alt : "";
    const title = typeof props.node.attrs.title === "string" ? props.node.attrs.title : undefined;
    const [failedSrc, setFailedSrc] = useState<string | null>(null);

    if (!isSafeCropImageUrl(src)) {
        return createElement(
            NodeViewWrapper,
            {
                as: "span",
                contentEditable: false,
                className:
                    "my-4 flex items-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-3 text-xs text-ink-muted select-none",
            },
            createElement(ImageIcon, {
                className: "h-4 w-4 shrink-0",
                strokeWidth: 1.75,
                "aria-hidden": true,
            }),
            createElement("span", null, t("guide.figureUnavailableUnsupported")),
        );
    }

    if (failedSrc === src) {
        return createElement(
            NodeViewWrapper,
            {
                as: "span",
                contentEditable: false,
                className:
                    "my-4 flex items-center gap-2 rounded-xl border border-border bg-surface-subtle px-4 py-3 text-xs text-ink-muted select-none",
            },
            createElement(ImageIcon, {
                className: "h-4 w-4 shrink-0",
                strokeWidth: 1.75,
                "aria-hidden": true,
            }),
            createElement(
                "span",
                null,
                t("guide.figureUnavailableReprocessed"),
            ),
        );
    }

    return createElement(
        NodeViewWrapper,
        {
            as: "span",
            contentEditable: false,
            className: `my-4 block overflow-hidden rounded-xl border bg-surface p-2 transition-colors ${
                props.selected ? "border-primary ring-2 ring-primary/20" : "border-border"
            }`,
        },
        createElement("img", {
            src,
            alt: alt || t("guide.figureAlt"),
            title: title || undefined,
            onError: () => setFailedSrc(src),
            className: "mx-auto max-h-96 w-auto rounded-lg object-contain",
        }),
    );
}

export const SafeCropImage = Node.create({
    name: "safeCropImage",
    inline: true,
    group: "inline",
    atom: true,
    selectable: true,

    addAttributes() {
        return {
            src: { default: null },
            alt: { default: null },
            title: { default: null },
        };
    },

    parseHTML() {
        return [
            {
                tag: "img[src]",
                getAttrs: (element) => {
                    if (!(element instanceof HTMLElement)) return false;
                    const src = element.getAttribute("src");
                    if (!isSafeCropImageUrl(src)) {
                        return false;
                    }
                    return {
                        src,
                        alt: element.getAttribute("alt") ?? null,
                        title: element.getAttribute("title") ?? null,
                    };
                },
            },
        ];
    },

    renderHTML({ HTMLAttributes }) {
        const src = HTMLAttributes.src;
        if (!isSafeCropImageUrl(src)) {
            return ["span", { "data-unsafe-figure": "true" }, "Figure unavailable"];
        }
        return [
            "img",
            {
                src,
                alt: typeof HTMLAttributes.alt === "string" ? HTMLAttributes.alt : "",
                ...(typeof HTMLAttributes.title === "string" && HTMLAttributes.title
                    ? { title: HTMLAttributes.title }
                    : {}),
            },
        ];
    },

    markdownTokenName: "image",

    parseMarkdown(token) {
        const href = typeof token.href === "string" ? token.href.trim() : "";
        const alt = typeof token.text === "string" ? token.text : "";
        if (!isSafeCropImageUrl(href)) {
            return {
                type: "safeCropImage",
                attrs: {
                    src: "",
                    alt,
                    title: null,
                },
            };
        }
        return {
            type: "safeCropImage",
            attrs: {
                src: href,
                alt,
                title: typeof token.title === "string" ? token.title : null,
            },
        };
    },

    renderMarkdown(node) {
        const src = node.attrs?.src;
        if (!isSafeCropImageUrl(src)) {
            return "";
        }
        const alt =
            typeof node.attrs?.alt === "string"
                ? node.attrs.alt.replace(/[\[\]]/g, "")
                : "";
        const title =
            typeof node.attrs?.title === "string" && node.attrs.title.trim()
                ? ` "${node.attrs.title.replace(/"/g, '\\"')}"`
                : "";
        return `![${alt}](${src}${title})`;
    },

    addNodeView() {
        return ReactNodeViewRenderer(SafeCropImageNodeView);
    },
});

function InlineMathNodeView(props: NodeViewProps) {
    const { t } = useI18n();
    const latex = typeof props.node.attrs.latex === "string" ? props.node.attrs.latex : "";
    const editable = props.editor.isEditable;
    const [isEditing, setIsEditing] = useState(false);
    const [draft, setDraft] = useState(latex);

    const openEditor = (e: ReactMouseEvent | ReactKeyboardEvent) => {
        if (!editable) return;
        e.preventDefault();
        e.stopPropagation();
        setDraft(latex);
        setIsEditing(true);
    };

    const commitEdit = () => {
        const cleaned = draft.replace(/[\r\n]+/g, " ").trim();
        if (cleaned) {
            props.updateAttributes({ latex: cleaned });
        }
        setIsEditing(false);
        props.editor.commands.focus();
    };

    const cancelEdit = () => {
        setDraft(latex);
        setIsEditing(false);
        props.editor.commands.focus();
    };

    const renderedHtml = renderSafeKatex(latex || "\\square", false);
    const previewHtml = renderSafeKatex(draft.trim() || "\\square", false);

    return createElement(
        NodeViewWrapper,
        {
            as: "span",
            contentEditable: false,
            className: "relative inline-block align-baseline",
        },
        createElement("span", {
            role: editable ? "button" : undefined,
            tabIndex: editable ? 0 : undefined,
            "aria-label": editable ? t("guide.editInlineMathAria", { latex }) : undefined,
            title: editable ? t("guide.editInlineMathTitle") : undefined,
            onClick: editable ? openEditor : undefined,
            onKeyDown: editable
                ? (e: ReactKeyboardEvent<HTMLSpanElement>) => {
                      if (e.key === "Enter" || e.key === " ") {
                          openEditor(e);
                      }
                  }
                : undefined,
            className: `inline-flex items-center rounded px-1 py-0.5 transition-colors ${
                editable
                    ? "cursor-pointer hover:bg-primary-soft/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                    : ""
            } ${props.selected ? "bg-primary-soft/70 ring-1 ring-primary/40" : ""}`,
            dangerouslySetInnerHTML: { __html: renderedHtml },
        }),
        isEditing && editable
            ? createElement(
                  "span",
                  {
                      className:
                          "no-print absolute left-0 top-full z-30 mt-1.5 block w-72 sm:w-80 rounded-xl border border-border-strong bg-surface p-3 shadow-md text-left",
                      onMouseDown: (e: ReactMouseEvent<HTMLSpanElement>) => e.stopPropagation(),
                      onClick: (e: ReactMouseEvent<HTMLSpanElement>) => e.stopPropagation(),
                      onKeyDown: (e: ReactKeyboardEvent<HTMLSpanElement>) => e.stopPropagation(),
                  },
                  createElement(
                      "span",
                      {
                          className:
                              "mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-ink-muted",
                      },
                      createElement(Sigma, {
                          className: "h-3.5 w-3.5 text-primary",
                          strokeWidth: 1.75,
                          "aria-hidden": true,
                      }),
                      t("guide.inlineLatexLabel"),
                  ),
                  createElement("input", {
                      type: "text",
                      value: draft,
                      autoFocus: true,
                      "aria-label": t("guide.inlineLatexAria"),
                      placeholder: "x^2 + y^2 = z^2",
                      onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft(e.target.value),
                      onKeyDown: (e: ReactKeyboardEvent<HTMLInputElement>) => {
                          e.stopPropagation();
                          if (e.key === "Enter") {
                              e.preventDefault();
                              commitEdit();
                          } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelEdit();
                          }
                      },
                      className:
                          "w-full rounded-lg border border-border-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-ink focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/15",
                  }),
                  createElement("span", {
                      className:
                          "mt-2 block min-h-[28px] overflow-x-auto rounded-lg border border-border bg-canvas px-2.5 py-1.5 text-sm text-ink",
                      dangerouslySetInnerHTML: { __html: previewHtml },
                  }),
                  createElement(
                      "span",
                      { className: "mt-2 flex items-center justify-end gap-1.5" },
                      createElement(
                          "button",
                          {
                              type: "button",
                              onClick: cancelEdit,
                              className:
                                  "inline-flex h-7 items-center gap-1 rounded-lg border border-border px-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover cursor-pointer",
                          },
                          createElement(X, {
                              className: "h-3.5 w-3.5",
                              strokeWidth: 1.75,
                              "aria-hidden": true,
                          }),
                          t("common.cancel"),
                      ),
                      createElement(
                          "button",
                          {
                              type: "button",
                              onClick: commitEdit,
                              className:
                                  "inline-flex h-7 items-center gap-1 rounded-lg bg-primary px-2.5 text-xs font-medium text-white hover:bg-primary-hover cursor-pointer",
                          },
                          createElement(Check, {
                              className: "h-3.5 w-3.5",
                              strokeWidth: 1.75,
                              "aria-hidden": true,
                          }),
                          t("guide.applyMath"),
                      ),
                  ),
              )
            : null,
    );
}

export const InlineMath = Node.create({
    name: "inlineMath",
    inline: true,
    group: "inline",
    atom: true,
    selectable: true,

    addAttributes() {
        return {
            latex: {
                default: "",
                parseHTML: (element) => element.getAttribute("data-latex") ?? "",
                renderHTML: (attrs) => ({ "data-latex": attrs.latex ?? "" }),
            },
        };
    },

    parseHTML() {
        return [{ tag: 'span[data-type="inline-math"]' }];
    },

    renderHTML({ HTMLAttributes }) {
        return [
            "span",
            mergeAttributes(HTMLAttributes, { "data-type": "inline-math" }),
            `$${typeof HTMLAttributes["data-latex"] === "string" ? HTMLAttributes["data-latex"] : ""}$`,
        ];
    },

    markdownTokenName: "inlineMath",

    markdownTokenizer: {
        name: "inlineMath",
        level: "inline",
        start(src: string) {
            let idx = src.indexOf("$");
            while (idx !== -1) {
                if (
                    !isEscapedAt(src, idx) &&
                    src[idx + 1] !== "$" &&
                    (idx === 0 || src[idx - 1] !== "$")
                ) {
                    if (matchInlineMathAtStart(src.slice(idx))) {
                        return idx;
                    }
                }
                idx = src.indexOf("$", idx + 1);
            }
            return -1;
        },
        tokenize(src: string) {
            const match = matchInlineMathAtStart(src);
            if (!match) return undefined;
            return {
                type: "inlineMath",
                raw: match.raw,
                latex: match.latex,
            };
        },
    },

    parseMarkdown(token) {
        return {
            type: "inlineMath",
            attrs: {
                latex: typeof token.latex === "string" ? token.latex : "",
            },
        };
    },

    renderMarkdown(node) {
        const latex =
            typeof node.attrs?.latex === "string"
                ? node.attrs.latex.replace(/[\r\n]+/g, " ").trim()
                : "";
        return `$${latex}$`;
    },

    addNodeView() {
        return ReactNodeViewRenderer(InlineMathNodeView);
    },
});

function BlockMathNodeView(props: NodeViewProps) {
    const { t } = useI18n();
    const latex = typeof props.node.attrs.latex === "string" ? props.node.attrs.latex : "";
    const editable = props.editor.isEditable;
    const [isEditing, setIsEditing] = useState(false);
    const [draft, setDraft] = useState(latex);

    const openEditor = (e: ReactMouseEvent | ReactKeyboardEvent) => {
        if (!editable) return;
        e.preventDefault();
        e.stopPropagation();
        setDraft(latex);
        setIsEditing(true);
    };

    const commitEdit = () => {
        const cleaned = draft.trim();
        if (cleaned) {
            props.updateAttributes({ latex: cleaned });
        }
        setIsEditing(false);
        props.editor.commands.focus();
    };

    const cancelEdit = () => {
        setDraft(latex);
        setIsEditing(false);
        props.editor.commands.focus();
    };

    const renderedHtml = renderSafeKatex(latex || "\\square", true);
    const previewHtml = renderSafeKatex(draft.trim() || "\\square", true);

    return createElement(
        NodeViewWrapper,
        {
            as: "div",
            contentEditable: false,
            className: `docs-math-block my-4 rounded-xl border bg-surface-subtle/40 px-4 py-3 transition-colors ${
                props.selected
                    ? "border-primary ring-2 ring-primary/15"
                    : "border-border hover:border-border-strong"
            }`,
        },
        isEditing && editable
            ? createElement(
                  "div",
                  {
                      className: "no-print space-y-2.5 text-left",
                      onMouseDown: (e: ReactMouseEvent<HTMLDivElement>) => e.stopPropagation(),
                      onClick: (e: ReactMouseEvent<HTMLDivElement>) => e.stopPropagation(),
                      onKeyDown: (e: ReactKeyboardEvent<HTMLDivElement>) => e.stopPropagation(),
                  },
                  createElement(
                      "div",
                      {
                          className:
                              "flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-ink-muted",
                      },
                      createElement(
                          "span",
                          { className: "flex items-center gap-1.5" },
                          createElement(Sigma, {
                              className: "h-3.5 w-3.5 text-primary",
                              strokeWidth: 1.75,
                              "aria-hidden": true,
                          }),
                          t("guide.blockLatexLabel"),
                      ),
                      createElement("span", { className: "font-mono normal-case" }, t("guide.blockLatexSaveHint")),
                  ),
                  createElement("textarea", {
                      rows: 3,
                      value: draft,
                      autoFocus: true,
                      "aria-label": t("guide.blockLatexAria"),
                      placeholder: "\\int_a^b f(x)\\,dx = F(b) - F(a)",
                      onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) =>
                          setDraft(e.target.value),
                      onKeyDown: (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
                          e.stopPropagation();
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                              e.preventDefault();
                              commitEdit();
                          } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelEdit();
                          }
                      },
                      className:
                          "w-full rounded-lg border border-border-strong bg-surface px-3 py-2 font-mono text-xs text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15",
                  }),
                  createElement("div", {
                      className:
                          "min-h-[40px] overflow-x-auto rounded-lg border border-border bg-surface px-3 py-2 text-center text-ink",
                      dangerouslySetInnerHTML: { __html: previewHtml },
                  }),
                  createElement(
                      "div",
                      { className: "flex items-center justify-end gap-2" },
                      createElement(
                          "button",
                          {
                              type: "button",
                              onClick: cancelEdit,
                              className:
                                  "inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-surface px-3 text-xs font-medium text-ink-secondary hover:bg-surface-hover cursor-pointer",
                          },
                          t("common.cancel"),
                      ),
                      createElement(
                          "button",
                          {
                              type: "button",
                              onClick: commitEdit,
                              className:
                                  "inline-flex h-8 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-medium text-white hover:bg-primary-hover cursor-pointer",
                          },
                          t("common.done"),
                      ),
                  ),
              )
            : createElement("div", {
                  role: editable ? "button" : undefined,
                  tabIndex: editable ? 0 : undefined,
                  "aria-label": editable ? t("guide.editBlockMathAria", { latex }) : undefined,
                  title: editable ? t("guide.editBlockMathTitle") : undefined,
                  onClick: editable ? openEditor : undefined,
                  onKeyDown: editable
                      ? (e: ReactKeyboardEvent<HTMLDivElement>) => {
                            if (e.key === "Enter" || e.key === " ") {
                                openEditor(e);
                            }
                        }
                      : undefined,
                  className: `overflow-x-auto text-center text-ink ${
                      editable
                          ? "cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                          : ""
                  }`,
                  dangerouslySetInnerHTML: { __html: renderedHtml },
              }),
    );
}

export const BlockMath = Node.create({
    name: "blockMath",
    group: "block",
    atom: true,
    selectable: true,

    addAttributes() {
        return {
            latex: {
                default: "",
                parseHTML: (element) => element.getAttribute("data-latex") ?? "",
                renderHTML: (attrs) => ({ "data-latex": attrs.latex ?? "" }),
            },
        };
    },

    parseHTML() {
        return [{ tag: 'div[data-type="block-math"]' }];
    },

    renderHTML({ HTMLAttributes }) {
        return [
            "div",
            mergeAttributes(HTMLAttributes, { "data-type": "block-math" }),
            `$$\n${typeof HTMLAttributes["data-latex"] === "string" ? HTMLAttributes["data-latex"] : ""}\n$$`,
        ];
    },

    markdownTokenName: "blockMath",

    markdownTokenizer: {
        name: "blockMath",
        level: "block",
        start(src: string) {
            const match = src.match(/^[ \t]{0,3}\$\$/m);
            return match && match.index !== undefined ? match.index : -1;
        },
        tokenize(src: string) {
            const multi = src.match(
                /^[ \t]{0,3}\$\$[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]{0,3}\$\$[ \t]*(?:\r?\n|$)/,
            );
            if (multi) {
                return {
                    type: "blockMath",
                    raw: multi[0],
                    latex: multi[1].trim(),
                };
            }
            const single = src.match(/^[ \t]{0,3}\$\$([^\r\n]+?)\$\$[ \t]*(?:\r?\n|$)/);
            if (single) {
                return {
                    type: "blockMath",
                    raw: single[0],
                    latex: single[1].trim(),
                };
            }
            return undefined;
        },
    },

    parseMarkdown(token) {
        return {
            type: "blockMath",
            attrs: {
                latex: typeof token.latex === "string" ? token.latex : "",
            },
        };
    },

    renderMarkdown(node) {
        const latex = typeof node.attrs?.latex === "string" ? node.attrs.latex.trim() : "";
        return `$$\n${latex}\n$$`;
    },

    addNodeView() {
        return ReactNodeViewRenderer(BlockMathNodeView);
    },
});

/**
 * StarterKit configured without `underline` (avoids raw `<u>` HTML) or default `link`,
 * and keeping standalone Markdown images inside paragraphs so inline `SafeCropImage`
 * always respects ProseMirror's `doc: block+` schema constraint.
 */
export const StudyGuideStarterKit = StarterKit.extend({
    addExtensions() {
        const parentExts = this.parent?.() ?? [];
        return parentExts.map((ext) =>
            ext.name === "paragraph"
                ? (
                      ext as typeof ext & {
                          extend: (config: {
                              parseMarkdown: (
                                  token: {
                                      tokens?: Array<{
                                          type?: string;
                                          raw?: string;
                                          text?: string;
                                      }>;
                                  },
                                  helpers: {
                                      parseInline: (
                                          tokens: unknown[],
                                      ) => Array<{ type?: string; text?: string }>;
                                      createNode: (
                                          type: string,
                                          attrs?: unknown,
                                          content?: unknown,
                                      ) => unknown;
                                  },
                              ) => unknown;
                          }) => typeof ext;
                      }
                  ).extend({
                      parseMarkdown(token, helpers) {
                          const tokens = token.tokens || [];
                          const content = helpers.parseInline(tokens);
                          if (
                              tokens.length === 1 &&
                              tokens[0].type === "text" &&
                              (tokens[0].raw === "&nbsp;" ||
                                  tokens[0].text === "&nbsp;" ||
                                  tokens[0].raw === "\xA0" ||
                                  tokens[0].text === "\xA0") &&
                              content.length === 1 &&
                              content[0].type === "text" &&
                              (content[0].text === "&nbsp;" || content[0].text === "\xA0")
                          ) {
                              return helpers.createNode("paragraph", undefined, []);
                          }
                          return helpers.createNode("paragraph", undefined, content);
                      },
                  })
                : ext,
        );
    },
}).configure({
    underline: false,
    link: false,
});

export const HardenedLink = Link.extend({
    parseMarkdown(token, helpers) {
        const href = typeof token.href === "string" ? token.href.trim() : "";
        const children = helpers.parseInline(token.tokens || []);
        if (!ALLOWED_LINK_URI_REGEX.test(href)) {
            return children;
        }
        return helpers.applyMark("link", children, {
            href,
            title: token.title || null,
        });
    },
}).configure({
    openOnClick: false,
    autolink: false,
    linkOnPaste: false,
    HTMLAttributes: {
        rel: "noopener noreferrer nofollow",
    },
    isAllowedUri: (url) => ALLOWED_LINK_URI_REGEX.test(url.trim()),
});
