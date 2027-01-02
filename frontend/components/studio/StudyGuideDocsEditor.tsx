"use client";

import "katex/dist/katex.min.css";
import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type CSSProperties,
    type ReactNode,
} from "react";
import DOMPurify from "dompurify";
import { Marked, type marked } from "marked";
import type { Node as PMNode } from "@tiptap/pm/model";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { Markdown } from "@tiptap/markdown";
import {
    Bold,
    Code,
    Columns2,
    FileCode2,
    FileText,
    ImageIcon,
    Italic,
    List,
    ListOrdered,
    ListTree,
    Minus,
    Presentation,
    Quote,
    Redo2,
    Save,
    Sigma,
    Strikethrough,
    Table2,
    Undo2,
    X,
} from "lucide-react";
import { inferSourceType, type ChatCitation } from "@/lib/api-client";
import { useI18n } from "@/components/I18nProvider";
import type { TranslateFn } from "@/lib/i18n";
import { Button } from "@/components/ui/Button";
import {
    renderSafeKatex,
    sanitizeGuideMarkdown,
    slugifyHeading,
    type OutlineHeading,
} from "./guide-markdown";
import {
    BlockMath,
    HardenedLink,
    InlineMath,
    SafeCropImage,
    StudyGuideStarterKit,
} from "./tiptap-extensions";

export interface StudyGuideDocsEditorProps {
    initialMarkdown: string;
    readOnly?: boolean;
    hideToolbarOnMobile?: boolean;
    paperWidth: "standard" | "wide";
    onTogglePaperWidth: () => void;
    outlineOpen: boolean;
    onToggleOutline: () => void;
    isDirty: boolean;
    isSaving: boolean;
    onMarkdownChange: (markdown: string) => void;
    onRequestSave: () => void;
    paperHeader: ReactNode;
    citations: ChatCitation[];
    sourcesOpen: boolean;
    onCloseSources: () => void;
    onPreviewCitation: (citation: ChatCitation) => void;
}

function extractHeadingText(node: PMNode): string {
    let text = "";
    node.forEach((child) => {
        if (child.isText) {
            text += child.text ?? "";
        } else if (child.type.name === "inlineMath") {
            const latex = typeof child.attrs.latex === "string" ? child.attrs.latex : "";
            text += latex;
        } else {
            text += child.textContent;
        }
    });
    return text.replace(/\s+/g, " ").trim();
}

function extractOutlineHeadings(doc: PMNode): OutlineHeading[] {
    const headings: OutlineHeading[] = [];
    doc.descendants((node, pos) => {
        if (node.type.name === "heading") {
            const level = Number(node.attrs.level);
            if (level === 1 || level === 2 || level === 3) {
                const text = extractHeadingText(node);
                const index = headings.length;
                headings.push({
                    id: slugifyHeading(text, index),
                    level,
                    text,
                    pos,
                });
            }
            return false;
        }
        return true;
    });
    return headings;
}

function areHeadingsEqual(a: OutlineHeading[], b: OutlineHeading[] | null): boolean {
    if (!b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
        if (
            a[i].id !== b[i].id ||
            a[i].level !== b[i].level ||
            a[i].text !== b[i].text ||
            a[i].pos !== b[i].pos
        ) {
            return false;
        }
    }
    return true;
}

function getFriendlyCitationLabel(
    citation: ChatCitation,
    index: number,
    t: TranslateFn,
): string {
    const sourceType = citation.sourceType ?? inferSourceType(citation.fileName, null);
    if (sourceType !== "image") {
        return citation.pageNumber != null
            ? t("guide.citationWithPage", {
                  name: citation.fileName,
                  page: citation.pageNumber,
              })
            : citation.fileName;
    }
    return t("guide.sourcePhotoIndexed", { index: index + 1 });
}

function ToolbarIconButton({
    active = false,
    disabled = false,
    label,
    onClick,
    children,
}: {
    active?: boolean;
    disabled?: boolean;
    label: string;
    onClick: () => void;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            aria-pressed={active}
            title={label}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                active
                    ? "bg-primary-soft text-primary"
                    : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
            }`}
        >
            {children}
        </button>
    );
}

interface DocsFormattingToolbarProps {
    editor: Editor | null;
    readOnly: boolean;
    outlineOpen: boolean;
    onToggleOutline: () => void;
    paperWidth: "standard" | "wide";
    onTogglePaperWidth: () => void;
    isDirty: boolean;
    isSaving: boolean;
    onRequestSave: () => void;
}

function DocsFormattingToolbar({
    editor,
    readOnly,
    outlineOpen,
    onToggleOutline,
    paperWidth,
    onTogglePaperWidth,
    isDirty,
    isSaving,
    onRequestSave,
}: DocsFormattingToolbarProps) {
    const { t } = useI18n();
    const [mathOpen, setMathOpen] = useState(false);
    const [mathMode, setMathMode] = useState<"inline" | "block">("inline");
    const [mathInput, setMathInput] = useState("");

    const toolbarState = useEditorState({
        editor,
        selector: ({ editor: e }) => {
            const activeEditor = e ?? editor;
            if (!activeEditor) {
                return {
                    canUndo: false,
                    canRedo: false,
                    headingLevel: 0 as 0 | 1 | 2 | 3,
                    isBold: false,
                    isItalic: false,
                    isStrike: false,
                    isCode: false,
                    isBulletList: false,
                    isOrderedList: false,
                    isBlockquote: false,
                    isCodeBlock: false,
                };
            }
            const headingLevel = activeEditor.isActive("heading", { level: 1 })
                ? 1
                : activeEditor.isActive("heading", { level: 2 })
                  ? 2
                  : activeEditor.isActive("heading", { level: 3 })
                    ? 3
                    : 0;
            return {
                canUndo: activeEditor.can().undo(),
                canRedo: activeEditor.can().redo(),
                headingLevel: headingLevel as 0 | 1 | 2 | 3,
                isBold: activeEditor.isActive("bold"),
                isItalic: activeEditor.isActive("italic"),
                isStrike: activeEditor.isActive("strike"),
                isCode: activeEditor.isActive("code"),
                isBulletList: activeEditor.isActive("bulletList"),
                isOrderedList: activeEditor.isActive("orderedList"),
                isBlockquote: activeEditor.isActive("blockquote"),
                isCodeBlock: activeEditor.isActive("codeBlock"),
            };
        },
    });

    const handleInsertMath = () => {
        if (!editor || readOnly) return;
        const cleaned = mathInput.trim();
        if (!cleaned) return;
        if (mathMode === "inline") {
            editor
                .chain()
                .focus()
                .insertContent({
                    type: "inlineMath",
                    attrs: { latex: cleaned.replace(/[\r\n]+/g, " ") },
                })
                .run();
        } else {
            editor
                .chain()
                .focus()
                .insertContent({
                    type: "blockMath",
                    attrs: { latex: cleaned },
                })
                .run();
        }
        setMathInput("");
        setMathOpen(false);
    };

    const previewHtml = useMemo(
        () => renderSafeKatex(mathInput.trim() || "\\square", mathMode === "block"),
        [mathInput, mathMode],
    );

    const disabled = !editor || readOnly;

    const widthLabel =
        paperWidth === "wide" ? t("guide.paperWidthWide") : t("guide.paperWidthStandard");

    return (
        <div className="no-print relative shrink-0 border-b border-border bg-surface">
            <div
                role="toolbar"
                aria-label={t("guide.toolbarAria")}
                className="flex min-h-[44px] flex-nowrap items-center gap-1 overflow-x-auto px-3 py-1.5"
            >
                <ToolbarIconButton
                    active={outlineOpen}
                    label={t("guide.toggleOutline")}
                    onClick={onToggleOutline}
                >
                    <ListTree className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>

                <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />

                <ToolbarIconButton
                    disabled={disabled || !toolbarState?.canUndo}
                    label={t("guide.undo")}
                    onClick={() => editor?.chain().focus().undo().run()}
                >
                    <Undo2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    disabled={disabled || !toolbarState?.canRedo}
                    label={t("guide.redo")}
                    onClick={() => editor?.chain().focus().redo().run()}
                >
                    <Redo2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>

                <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />

                <select
                    aria-label={t("guide.textStyle")}
                    title={t("guide.textStyle")}
                    disabled={disabled}
                    value={toolbarState?.headingLevel ?? 0}
                    onChange={(e) => {
                        if (!editor) return;
                        const level = Number(e.target.value);
                        if (level === 0) {
                            editor.chain().focus().setParagraph().run();
                        } else if (level === 1 || level === 2 || level === 3) {
                            editor.chain().focus().toggleHeading({ level }).run();
                        }
                    }}
                    className="h-8 shrink-0 rounded-lg border border-border bg-canvas px-2 text-xs font-medium text-ink transition-colors hover:border-border-strong focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/15 disabled:opacity-40 cursor-pointer"
                >
                    <option value={0}>{t("guide.styleNormal")}</option>
                    <option value={1}>{t("guide.styleHeading1")}</option>
                    <option value={2}>{t("guide.styleHeading2")}</option>
                    <option value={3}>{t("guide.styleHeading3")}</option>
                </select>

                <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />

                <ToolbarIconButton
                    active={toolbarState?.isBold}
                    disabled={disabled}
                    label={t("guide.bold")}
                    onClick={() => editor?.chain().focus().toggleBold().run()}
                >
                    <Bold className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    active={toolbarState?.isItalic}
                    disabled={disabled}
                    label={t("guide.italic")}
                    onClick={() => editor?.chain().focus().toggleItalic().run()}
                >
                    <Italic className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    active={toolbarState?.isStrike}
                    disabled={disabled}
                    label={t("guide.strike")}
                    onClick={() => editor?.chain().focus().toggleStrike().run()}
                >
                    <Strikethrough className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    active={toolbarState?.isCode}
                    disabled={disabled}
                    label={t("guide.inlineCode")}
                    onClick={() => editor?.chain().focus().toggleCode().run()}
                >
                    <Code className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>

                <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />

                <ToolbarIconButton
                    active={toolbarState?.isBulletList}
                    disabled={disabled}
                    label={t("guide.bulletList")}
                    onClick={() => editor?.chain().focus().toggleBulletList().run()}
                >
                    <List className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    active={toolbarState?.isOrderedList}
                    disabled={disabled}
                    label={t("guide.numberedList")}
                    onClick={() => editor?.chain().focus().toggleOrderedList().run()}
                >
                    <ListOrdered className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    active={toolbarState?.isBlockquote}
                    disabled={disabled}
                    label={t("guide.blockquote")}
                    onClick={() => editor?.chain().focus().toggleBlockquote().run()}
                >
                    <Quote className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    active={toolbarState?.isCodeBlock}
                    disabled={disabled}
                    label={t("guide.codeBlock")}
                    onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
                >
                    <FileCode2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    disabled={disabled}
                    label={t("guide.horizontalRule")}
                    onClick={() => editor?.chain().focus().setHorizontalRule().run()}
                >
                    <Minus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>
                <ToolbarIconButton
                    disabled={disabled}
                    label={t("guide.insertTable")}
                    onClick={() =>
                        editor
                            ?.chain()
                            .focus()
                            .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                            .run()
                    }
                >
                    <Table2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </ToolbarIconButton>

                <span className="mx-1 h-5 w-px shrink-0 bg-border" aria-hidden="true" />

                <button
                    type="button"
                    disabled={disabled}
                    aria-label={t("guide.insertMath")}
                    aria-expanded={mathOpen}
                    title={t("guide.insertKatexTitle")}
                    onClick={() => setMathOpen((prev) => !prev)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        mathOpen
                            ? "bg-primary-soft text-primary"
                            : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                    }`}
                >
                    <Sigma className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    <span>{t("guide.mathButton")}</span>
                </button>

                <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-2">
                    <button
                        type="button"
                        onClick={onTogglePaperWidth}
                        aria-label={t("guide.paperWidthAria", { width: widthLabel })}
                        title={t("guide.togglePaperWidth")}
                        className="hidden md:inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-canvas px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                    >
                        <Columns2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>{widthLabel}</span>
                    </button>

                    <Button
                        type="button"
                        variant={isDirty ? "primary" : "outline"}
                        size="sm"
                        loading={isSaving}
                        disabled={!isDirty || isSaving || readOnly}
                        onClick={onRequestSave}
                        title={t("guide.saveShortcutTitle")}
                        className="shrink-0"
                    >
                        <Save className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        <span>{t("guide.saveChanges")}</span>
                    </Button>
                </div>
            </div>

            {mathOpen && !disabled && (
                <div
                    role="dialog"
                    aria-label={t("guide.insertMathDialogAria")}
                    className="absolute left-3 right-3 top-full z-30 mt-1.5 sm:left-auto sm:right-4 sm:w-96 rounded-xl border border-border-strong bg-surface p-3.5 shadow-md space-y-3"
                >
                    <div className="flex items-center justify-between gap-2">
                        <div className="inline-flex rounded-lg border border-border bg-canvas p-0.5">
                            <button
                                type="button"
                                onClick={() => setMathMode("inline")}
                                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                    mathMode === "inline"
                                        ? "bg-surface text-primary shadow-xs"
                                        : "text-ink-secondary hover:text-ink"
                                }`}
                            >
                                {t("guide.inlineMathMode")}
                            </button>
                            <button
                                type="button"
                                onClick={() => setMathMode("block")}
                                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                    mathMode === "block"
                                        ? "bg-surface text-primary shadow-xs"
                                        : "text-ink-secondary hover:text-ink"
                                }`}
                            >
                                {t("guide.blockMathMode")}
                            </button>
                        </div>
                        <button
                            type="button"
                            onClick={() => setMathOpen(false)}
                            aria-label={t("guide.closeMathDialogAria")}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
                        >
                            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </button>
                    </div>

                    <textarea
                        rows={mathMode === "block" ? 3 : 2}
                        value={mathInput}
                        autoFocus
                        aria-label={t("guide.latexExprAria")}
                        placeholder={
                            mathMode === "inline"
                                ? "f'(x) = 2x"
                                : "\\int_a^b f(x)\\,dx = F(b) - F(a)"
                        }
                        onChange={(e) => setMathInput(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === "Escape") {
                                e.preventDefault();
                                setMathOpen(false);
                            } else if (
                                e.key === "Enter" &&
                                (mathMode === "inline" || e.ctrlKey || e.metaKey)
                            ) {
                                e.preventDefault();
                                handleInsertMath();
                            }
                        }}
                        className="w-full rounded-lg border border-border-strong bg-canvas px-3 py-2 font-mono text-xs text-ink focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/15"
                    />

                    <div className="min-h-[36px] overflow-x-auto rounded-lg border border-border bg-canvas px-3 py-2 text-center text-sm text-ink">
                        <span dangerouslySetInnerHTML={{ __html: previewHtml }} />
                    </div>

                    <div className="flex items-center justify-end gap-2">
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setMathOpen(false)}
                        >
                            {t("common.cancel")}
                        </Button>
                        <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={!mathInput.trim()}
                            onClick={handleInsertMath}
                        >
                            {t("guide.insertMathAction")}
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}

export function StudyGuideDocsEditor({
    initialMarkdown,
    readOnly = false,
    hideToolbarOnMobile = false,
    paperWidth,
    onTogglePaperWidth,
    outlineOpen,
    onToggleOutline,
    isDirty,
    isSaving,
    onMarkdownChange,
    onRequestSave,
    paperHeader,
    citations,
    sourcesOpen,
    onCloseSources,
    onPreviewCitation,
}: StudyGuideDocsEditorProps) {
    const { t } = useI18n();
    const editorPlaceholder = t("guide.editorPlaceholder");
    const scrollContainerRef = useRef<HTMLDivElement | null>(null);
    const onMarkdownChangeRef = useRef(onMarkdownChange);
    const onRequestSaveRef = useRef(onRequestSave);
    const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);

    useEffect(() => {
        onMarkdownChangeRef.current = onMarkdownChange;
    }, [onMarkdownChange]);

    useEffect(() => {
        onRequestSaveRef.current = onRequestSave;
    }, [onRequestSave]);

    const safeMarked = useMemo(() => {
        const instance = new Marked({ gfm: true });
        instance.use({
            tokenizer: {
                html() {
                    return undefined;
                },
                tag() {
                    return undefined;
                },
            },
        });
        return instance;
    }, []);

    const extensions = useMemo(
        () => [
            StudyGuideStarterKit,
            HardenedLink,
            Table.configure({ resizable: false, renderWrapper: true }),
            TableRow,
            TableHeader,
            TableCell,
            Placeholder.configure({ placeholder: "" }),
            SafeCropImage,
            InlineMath,
            BlockMath,
            Markdown.configure({
                // @tiptap/markdown types `marked` as `typeof marked` even though runtime only uses Marked instance methods.
                marked: safeMarked as unknown as typeof marked,
                markedOptions: { gfm: true },
            }),
        ],
        [safeMarked],
    );

    const sanitizedInitial = useMemo(
        () => sanitizeGuideMarkdown(initialMarkdown),
        [initialMarkdown],
    );

    const editor = useEditor({
        immediatelyRender: false,
        editable: !readOnly,
        extensions,
        content: sanitizedInitial,
        contentType: "markdown",
        editorProps: {
            transformPastedHTML: (html) =>
                DOMPurify.sanitize(html, {
                    FORBID_TAGS: [
                        "img",
                        "script",
                        "iframe",
                        "object",
                        "embed",
                        "svg",
                        "style",
                    ],
                    ALLOWED_URI_REGEXP: /^(https?:|mailto:)/i,
                }),
            handleDrop: (_view, event) => {
                if (event.dataTransfer?.files?.length) {
                    return true;
                }
                return false;
            },
            handleKeyDown: (_view, event) => {
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
                    event.preventDefault();
                    onRequestSaveRef.current();
                    return true;
                }
                return false;
            },
        },
        onUpdate: ({ editor: currentEditor }) => {
            const rawMarkdown = currentEditor.getMarkdown();
            onMarkdownChangeRef.current(sanitizeGuideMarkdown(rawMarkdown));
        },
    });

    useEffect(() => {
        if (editor && editor.isEditable !== !readOnly) {
            editor.setEditable(!readOnly);
        }
    }, [editor, readOnly]);

    useEffect(() => {
        if (!editor) return;
        const dom = editor.view.dom;
        dom.querySelectorAll("[data-placeholder]").forEach((el) => {
            el.setAttribute("data-placeholder", editorPlaceholder);
        });
    }, [editor, editorPlaceholder]);

    const headings = useEditorState({
        editor,
        selector: ({ editor: currentEditor }) => {
            const activeEditor = currentEditor ?? editor;
            return activeEditor ? extractOutlineHeadings(activeEditor.state.doc) : [];
        },
        equalityFn: areHeadingsEqual,
    });

    const outlineItems = useMemo(() => headings ?? [], [headings]);

    const updateActiveHeadingFromScroll = useCallback(() => {
        const container = scrollContainerRef.current;
        if (!editor || !container || outlineItems.length === 0) return;
        const containerTop = container.getBoundingClientRect().top;
        let currentId = outlineItems[0].id;
        for (const item of outlineItems) {
            const dom = editor.view.nodeDOM(item.pos);
            if (dom instanceof HTMLElement) {
                const offsetTop = dom.getBoundingClientRect().top - containerTop;
                if (offsetTop <= 96) {
                    currentId = item.id;
                } else {
                    break;
                }
            }
        }
        setActiveHeadingId((prev) => (prev === currentId ? prev : currentId));
    }, [editor, outlineItems]);

    const handleJumpToHeading = (item: OutlineHeading) => {
        setActiveHeadingId(item.id);
        if (editor) {
            const dom = editor.view.nodeDOM(item.pos);
            if (dom instanceof HTMLElement) {
                dom.scrollIntoView({ behavior: "smooth", block: "start" });
            }
        }
        if (typeof window !== "undefined" && window.innerWidth < 1024 && outlineOpen) {
            onToggleOutline();
        }
    };

    const resolvedActiveId =
        activeHeadingId && outlineItems.some((item) => item.id === activeHeadingId)
            ? activeHeadingId
            : outlineItems[0]?.id ?? null;

    const renderOutlineList = () => (
        <div className="flex flex-1 flex-col overflow-y-auto px-3 py-3">
            <p className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                {t("guide.documentOutline")}
            </p>
            {outlineItems.length === 0 ? (
                <p className="px-2 py-2 text-xs leading-relaxed text-ink-muted">
                    {t("guide.addHeadingsHint")}
                </p>
            ) : (
                <nav aria-label={t("guide.documentOutline")} className="space-y-0.5">
                    {outlineItems.map((item) => {
                        const isActive = item.id === resolvedActiveId;
                        const indentClass =
                            item.level === 1
                                ? "pl-2 font-semibold"
                                : item.level === 2
                                  ? "pl-5 font-medium"
                                  : "pl-8 font-normal";
                        return (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => handleJumpToHeading(item)}
                                className={`block w-full truncate rounded-lg py-1.5 pr-2 text-left text-xs transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer ${indentClass} ${
                                    isActive
                                        ? "bg-primary-soft text-primary"
                                        : "text-ink-secondary hover:bg-surface-hover hover:text-ink"
                                }`}
                            >
                                {item.text || t("guide.untitledSection")}
                            </button>
                        );
                    })}
                </nav>
            )}
        </div>
    );

    const renderSourcesList = () => (
        <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    {t("guide.sourcesCount", { count: citations.length })}
                </p>
                <button
                    type="button"
                    onClick={onCloseSources}
                    aria-label={t("guide.closeSourcesAria")}
                    title={t("guide.closeSourcesTitle")}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {citations.length === 0 ? (
                    <p className="px-1 py-2 text-xs leading-relaxed text-ink-muted">
                        {t("guide.noCitations")}
                    </p>
                ) : (
                    citations.map((citation, idx) => {
                        const sourceType =
                            citation.sourceType ?? inferSourceType(citation.fileName, null);
                        const Icon =
                            sourceType === "pptx"
                                ? Presentation
                                : sourceType === "image"
                                  ? ImageIcon
                                  : FileText;
                        return (
                            <button
                                key={
                                    citation.chunkId ??
                                    citation.blockId ??
                                    `${citation.mediaId}-${idx}`
                                }
                                type="button"
                                onClick={() => onPreviewCitation(citation)}
                                className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-canvas p-2.5 text-left transition-colors duration-150 hover:border-primary hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 cursor-pointer"
                            >
                                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary">
                                    <Icon
                                        className="h-4 w-4"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                    />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-xs font-medium text-ink">
                                        {getFriendlyCitationLabel(citation, idx, t)}
                                    </span>
                                    <span className="block text-[11px] text-ink-muted">
                                        {t("guide.inspectSource")}
                                    </span>
                                </span>
                            </button>
                        );
                    })
                )}
            </div>
        </div>
    );

    return (
        <div className="flex flex-1 min-h-0 flex-col bg-canvas">
            <div className={hideToolbarOnMobile ? "hidden md:block" : undefined}>
                <DocsFormattingToolbar
                    editor={editor}
                    readOnly={readOnly}
                    outlineOpen={outlineOpen}
                    onToggleOutline={onToggleOutline}
                    paperWidth={paperWidth}
                    onTogglePaperWidth={onTogglePaperWidth}
                    isDirty={isDirty}
                    isSaving={isSaving}
                    onRequestSave={onRequestSave}
                />
            </div>

            <div className="docs-workspace relative flex flex-1 min-h-0 overflow-hidden">
                {/* Desktop Left Document Outline Rail */}
                {outlineOpen && (
                    <aside
                        aria-label={t("guide.documentOutlineSidebarAria")}
                        className="no-print hidden lg:flex lg:w-[228px] lg:shrink-0 flex-col border-r border-border bg-surface"
                    >
                        {renderOutlineList()}
                    </aside>
                )}

                {/* Mobile / Tablet Outline Drawer */}
                {outlineOpen && (
                    <div className="no-print lg:hidden">
                        <div
                            aria-hidden="true"
                            onClick={onToggleOutline}
                            className="fixed inset-0 z-30 bg-ink/30"
                        />
                        <aside
                            aria-label={t("guide.documentOutlineDrawerAria")}
                            className="fixed inset-y-0 left-0 z-40 flex w-[264px] max-w-[85vw] flex-col border-r border-border bg-surface shadow-xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
                        >
                            <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-4">
                                <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                    {t("guide.outline")}
                                </span>
                                <button
                                    type="button"
                                    onClick={onToggleOutline}
                                    aria-label={t("guide.closeOutlineAria")}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
                                >
                                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                            </div>
                            {renderOutlineList()}
                        </aside>
                    </div>
                )}

                {/* Center Scrollable Paper Canvas */}
                <div
                    ref={scrollContainerRef}
                    onScroll={updateActiveHeadingFromScroll}
                    className="docs-scroll-canvas flex-1 min-w-0 overflow-y-auto px-3 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 md:py-8"
                >
                    <article
                        className={`docs-paper-sheet mx-auto w-full bg-surface border-0 sm:border sm:border-border rounded-none sm:rounded-md px-4 py-5 sm:px-12 sm:py-12 min-h-[calc(100%-16px)] transition-[max-width] duration-200 ${
                            paperWidth === "wide" ? "max-w-[1024px]" : "max-w-[816px]"
                        }`}
                    >
                        {paperHeader}
                        <EditorContent
                            editor={editor}
                            style={
                                {
                                    "--docs-editor-placeholder": JSON.stringify(editorPlaceholder),
                                } as CSSProperties
                            }
                            className="docs-paper-editor prose prose-sm sm:prose-base max-w-none text-ink leading-relaxed prose-headings:font-semibold prose-headings:tracking-tight prose-headings:text-ink prose-headings:scroll-mt-6 prose-strong:text-ink prose-code:text-ink prose-a:text-primary prose-pre:border prose-pre:border-border prose-pre:bg-canvas prose-pre:text-ink"
                        />
                    </article>
                </div>

                {/* Desktop Right Sources Rail */}
                {sourcesOpen && (
                    <aside
                        aria-label={t("guide.sourcesSidebarAria")}
                        className="no-print hidden xl:flex xl:w-[280px] xl:shrink-0 flex-col border-l border-border bg-surface"
                    >
                        {renderSourcesList()}
                    </aside>
                )}

                {/* Mobile / Tablet Sources Drawer */}
                {sourcesOpen && (
                    <div className="no-print xl:hidden">
                        <div
                            aria-hidden="true"
                            onClick={onCloseSources}
                            className="fixed inset-0 z-30 bg-ink/30"
                        />
                        <aside
                            aria-label={t("guide.sourcesDrawerAria")}
                            className="fixed inset-y-0 right-0 z-40 flex w-[300px] max-w-[88vw] flex-col border-l border-border bg-surface shadow-xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
                        >
                            {renderSourcesList()}
                        </aside>
                    </div>
                )}
            </div>
        </div>
    );
}
