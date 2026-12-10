"use client";
export { richTextToPlainText } from "../../domain/rich-text-plain.ts";

import { isLocalMediaUrl } from "@/domain/local-media";
import { formatSelection, insertEditorNode } from "./editor-commands";
import { MapPrintDialog } from "./map-print-dialog";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  BookOpenText,
  Bold as BoldIcon,
  Heading,
  Italic,
  List,
  ListOrdered,
  MessageSquareQuote,
  Printer,
  RemoveFormatting,
  Underline,
} from "lucide-react";
import {
  isSafeColor,
  parseRuleLink,
  type RuleLink,
  RICH_TEXT_TAGS,
  RULE_LINK_ATTRIBUTE,
} from "@/domain/rich-text-policy";
import { useReference } from "@/features/reference/reference-drawer";

const ALLOWED_TAGS = new Set(RICH_TEXT_TAGS.map((tag) => tag.toUpperCase()));

export function RichTextEditor({
  value,
  onChange,
  onPasteImage,
  placeholder,
  className = "min-h-28",
}: {
  value: string;
  onChange: (value: string) => void;
  onPasteImage?: (file: File) => Promise<string | void>;
  placeholder?: string;
  className?: string;
}) {
  const editor = useRef<HTMLDivElement | null>(null);
  const savedSelection = useRef<Range | null>(null);
  const [color, setColor] = useState("#fbbf24");
  // The stored image last clicked in the editor, offered for map printing.
  const [selectedImage, setSelectedImage] = useState<PrintTarget | null>(null);
  const [printing, setPrinting] = useState<PrintTarget | null>(null);
  // The rules lookup link last clicked in the editor, offered to open.
  const [selectedRule, setSelectedRule] = useState<RuleLink | null>(null);
  const reference = useReference();

  useEffect(() => {
    const element = editor.current;
    if (!element || document.activeElement === element) return;
    const html = sanitizeRichText(editableHtml(value));
    if (element.innerHTML !== html) element.innerHTML = html;
  }, [value]);

  function run(command: string, argument?: string) {
    editor.current?.focus();
    const selection = document.getSelection();
    if (selection && savedSelection.current) {
      selection.removeAllRanges();
      selection.addRange(savedSelection.current);
    }
    if (editor.current) formatSelection(editor.current, command, argument);
    if (editor.current) onChange(editor.current.innerHTML);
  }

  // Turns the current block into a heading or read-aloud box, or back into a
  // paragraph when it already is one.
  function toggleBlock(tag: "h3" | "blockquote") {
    const anchor = savedSelection.current?.startContainer;
    const element =
      anchor instanceof Element ? anchor : (anchor?.parentElement ?? null);
    const current = element?.closest(tag);
    if (!current || !editor.current?.contains(current)) {
      run("formatBlock", tag);
      return;
    }
    if (tag === "h3") {
      run("formatBlock", "p");
      return;
    }
    // formatBlock cannot remove a blockquote, so unwrap it by hand; loose
    // text goes back into a paragraph.
    const children = Array.from(current.childNodes);
    if (
      children.some(
        (node) =>
          node instanceof Element &&
          /^(P|DIV|UL|OL|H2|H3|FIGURE)$/.test(node.tagName),
      )
    )
      current.replaceWith(...children);
    else {
      const paragraph = document.createElement("p");
      paragraph.append(...children);
      current.replaceWith(paragraph);
    }
    savedSelection.current = null;
    onChange(editor.current.innerHTML);
  }

  function rememberSelection() {
    const selection = document.getSelection();
    if (selection?.rangeCount && editor.current?.contains(selection.anchorNode))
      savedSelection.current = selection.getRangeAt(0).cloneRange();
  }

  return (
    <div className="overflow-hidden rounded-md border border-white/10 bg-black/20">
      <div
        className="flex flex-wrap items-center gap-1 border-b border-white/10 bg-black/20 p-1.5"
        role="toolbar"
        aria-label="Text formatting"
      >
        <FormatButton label="Bold" onRun={() => run("bold")}>
          <BoldIcon />
        </FormatButton>
        <FormatButton label="Italic" onRun={() => run("italic")}>
          <Italic />
        </FormatButton>
        <FormatButton label="Underline" onRun={() => run("underline")}>
          <Underline />
        </FormatButton>
        <span className="mx-1 h-5 w-px bg-white/10" />
        <FormatButton label="Heading" onRun={() => toggleBlock("h3")}>
          <Heading />
        </FormatButton>
        <FormatButton
          label="Read-aloud box"
          onRun={() => toggleBlock("blockquote")}
        >
          <MessageSquareQuote />
        </FormatButton>
        <FormatButton
          label="Bulleted list"
          onRun={() => run("insertUnorderedList")}
        >
          <List />
        </FormatButton>
        <FormatButton
          label="Numbered list"
          onRun={() => run("insertOrderedList")}
        >
          <ListOrdered />
        </FormatButton>
        <span className="mx-1 h-5 w-px bg-white/10" />
        <label className="flex h-8 cursor-pointer items-center gap-1.5 rounded px-2 text-xs text-stone-400 hover:bg-white/5 hover:text-stone-200">
          <span>Color</span>
          <input
            type="color"
            value={color}
            className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0"
            aria-label="Text color"
            onChange={(event) => {
              setColor(event.target.value);
              run("foreColor", event.target.value);
            }}
          />
        </label>
        <FormatButton
          label="Clear formatting"
          onRun={() => run("removeFormat")}
        >
          <RemoveFormatting />
        </FormatButton>
        {selectedRule && reference && (
          <button
            type="button"
            className="ml-auto flex h-8 items-center gap-1.5 rounded px-2 text-xs text-stone-300 hover:bg-white/5 hover:text-amber-200"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => reference.open(selectedRule)}
          >
            <BookOpenText className="size-4" />
            Look up {selectedRule.name}
          </button>
        )}
        {selectedImage && (
          <button
            type="button"
            className="ml-auto flex h-8 items-center gap-1.5 rounded px-2 text-xs text-stone-300 hover:bg-white/5 hover:text-amber-200"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setPrinting(selectedImage)}
          >
            <Printer className="size-4" />
            Print map on A4…
          </button>
        )}
      </div>
      {printing && (
        <MapPrintDialog {...printing} onClose={() => setPrinting(null)} />
      )}
      <div
        ref={editor}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder ?? "Rich text"}
        data-placeholder={placeholder ?? ""}
        className={`rich-text ${className} overflow-y-auto px-3 py-2 text-sm leading-7 text-stone-200 outline-none empty:before:pointer-events-none empty:before:text-stone-600 empty:before:content-[attr(data-placeholder)] [&_ol]:ml-6 [&_ol]:list-decimal [&_ul]:ml-6 [&_ul]:list-disc`}
        onInput={(event) => onChange(event.currentTarget.innerHTML)}
        onClick={(event) => {
          setSelectedImage(
            event.target instanceof HTMLImageElement
              ? printTarget(event.target)
              : null,
          );
          const rule =
            event.target instanceof Element
              ? parseRuleLink(
                  event.target
                    .closest(`[${RULE_LINK_ATTRIBUTE}]`)
                    ?.getAttribute(RULE_LINK_ATTRIBUTE),
                )
              : null;
          setSelectedRule(rule);
          // Ctrl/⌘+click opens it straight away, as links do in editors.
          if (rule && (event.ctrlKey || event.metaKey)) reference?.open(rule);
        }}
        onKeyUp={rememberSelection}
        onMouseUp={rememberSelection}
        onSelect={rememberSelection}
        onPaste={(event) => {
          const image = Array.from(event.clipboardData.items).find(
            (item) => item.kind === "file" && item.type.startsWith("image/"),
          );
          const file = image?.getAsFile();
          if (!file || !onPasteImage) {
            const html = event.clipboardData.getData("text/html");
            if (html && editor.current) {
              event.preventDefault();
              const template = document.createElement("template");
              template.innerHTML = sanitizeRichText(html);
              insertEditorNode(editor.current, template.content);
              onChange(editor.current.innerHTML);
            }
            return;
          }
          event.preventDefault();
          rememberSelection();
          void (async () => {
            const insertion = await onPasteImage(file);
            if (!insertion || !editor.current) return;
            editor.current.focus();
            const selection = document.getSelection();
            if (selection && savedSelection.current) {
              selection.removeAllRanges();
              selection.addRange(savedSelection.current);
            }
            if (isLocalMediaUrl(insertion)) {
              const image = document.createElement("img");
              image.src = insertion;
              image.alt = "Screenshot";
              insertEditorNode(editor.current, image);
            } else
              insertEditorNode(
                editor.current,
                document.createTextNode(insertion),
              );
            onChange(editor.current.innerHTML);
            rememberSelection();
          })();
        }}
        onBlur={(event) => {
          const safe = sanitizeRichText(event.currentTarget.innerHTML);
          if (safe !== event.currentTarget.innerHTML)
            event.currentTarget.innerHTML = safe;
          // Compare in the browser's own HTML form: the server stores `<br />`
          // and `color:#abc` where the browser writes `<br>` and `color: …;`,
          // so a raw comparison marks untouched saved text as edited.
          if (safe !== sanitizeRichText(editableHtml(value))) onChange(safe);
        }}
      />
    </div>
  );
}

export function RichTextContent({
  value,
  className = "",
}: {
  value: string;
  className?: string;
}) {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const html = useMemo(
    () =>
      hydrated
        ? // Rules lookup links can be reached with Tab and Enter.
          sanitizeRichText(editableHtml(value)).replaceAll(
            `<span ${RULE_LINK_ATTRIBUTE}=`,
            `<span tabindex="0" role="link" ${RULE_LINK_ATTRIBUTE}=`,
          )
        : "",
    [hydrated, value],
  );
  const reference = useReference();
  const openRule = (target: EventTarget) => {
    if (!(target instanceof Element)) return false;
    const element = target.closest(`[${RULE_LINK_ATTRIBUTE}]`);
    const link = parseRuleLink(element?.getAttribute(RULE_LINK_ATTRIBUTE));
    if (!link || !reference) return false;
    reference.open(link);
    return true;
  };
  const [printing, setPrinting] = useState<PrintTarget | null>(null);
  if (!html) return null;
  // Expanding a stored image shows a "Print map" button right below it.
  const toggle = (image: HTMLImageElement) => {
    const expanded = image.classList.toggle("expanded");
    const next = image.nextElementSibling;
    if (next instanceof HTMLElement && next.dataset.printMap !== undefined)
      next.remove();
    const src = image.getAttribute("src") ?? "";
    if (!expanded || !isLocalMediaUrl(src)) return;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.printMap = "";
    button.className =
      "mb-2 flex items-center gap-1 rounded-md border border-white/15 px-2 py-0.5 text-xs text-stone-300 hover:bg-white/10 hover:text-amber-200";
    button.textContent = "Print map on A4…";
    image.after(button);
  };
  const openPrint = (button: HTMLElement) => {
    const image = button.previousElementSibling;
    const target =
      image instanceof HTMLImageElement ? printTarget(image) : null;
    if (target) setPrinting(target);
  };
  return (
    <>
      {printing && (
        <MapPrintDialog {...printing} onClose={() => setPrinting(null)} />
      )}
      <div
        className={`rich-text text-sm leading-7 text-stone-300 [&_img]:my-2 [&_img]:max-h-48 [&_img]:max-w-full [&_img]:cursor-zoom-in [&_img]:rounded-lg [&_img]:object-contain [&_img.expanded]:max-h-[70vh] [&_img.expanded]:cursor-zoom-out [&_ol]:ml-6 [&_ol]:list-decimal [&_p+p]:mt-2 [&_ul]:ml-6 [&_ul]:list-disc ${className}`}
        dangerouslySetInnerHTML={{ __html: html }}
        onClick={(event) => {
          const target = event.target;
          if (openRule(target)) return;
          if (target instanceof HTMLImageElement) toggle(target);
          else if (
            target instanceof HTMLElement &&
            target.dataset.printMap !== undefined
          )
            openPrint(target);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && openRule(event.target)) {
            event.preventDefault();
            return;
          }
          if (
            (event.key === "Enter" || event.key === " ") &&
            event.target instanceof HTMLImageElement
          ) {
            event.preventDefault();
            toggle(event.target);
          }
        }}
      />
    </>
  );
}

function emptySubscribe() {
  return () => undefined;
}

function FormatButton({
  label,
  onRun,
  children,
}: {
  label: string;
  onRun: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className="grid size-8 place-items-center rounded text-stone-400 hover:bg-white/5 hover:text-stone-100 [&_svg]:size-4"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onRun}
    >
      {children}
    </button>
  );
}

function editableHtml(value: string): string {
  if (!value) return "";
  if (
    /<\/?[a-z][^>]*>/i.test(value) ||
    /&(?:amp|gt|lt|nbsp|quot|#0?39|#\d+|#x[0-9a-f]+);/i.test(value)
  )
    return value;
  return escapeHtml(value).replace(/\n/g, "<br>");
}

function sanitizeRichText(value: string): string {
  const documentValue = new DOMParser().parseFromString(value, "text/html");
  for (const element of Array.from(documentValue.body.querySelectorAll("*"))) {
    if (!ALLOWED_TAGS.has(element.tagName)) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    const color =
      (element as HTMLElement).style.color ||
      element.getAttribute("color") ||
      "";
    const imageSource =
      element.tagName === "IMG" ? (element.getAttribute("src") ?? "") : "";
    const imageAlt =
      element.tagName === "IMG" ? (element.getAttribute("alt") ?? "") : "";
    const ruleLink =
      element.tagName === "SPAN"
        ? element.getAttribute(RULE_LINK_ATTRIBUTE)
        : null;
    for (const attribute of Array.from(element.attributes))
      element.removeAttribute(attribute.name);
    if (element.tagName === "IMG" && isLocalMediaUrl(imageSource)) {
      element.setAttribute("src", imageSource);
      element.setAttribute(
        "alt",
        imageAlt || "Screenshot; press Enter to enlarge",
      );
      element.setAttribute("tabindex", "0");
      element.setAttribute("role", "button");
    }
    if (ruleLink && parseRuleLink(ruleLink))
      element.setAttribute(RULE_LINK_ATTRIBUTE, ruleLink);
    if (color && isSafeColor(color))
      (element as HTMLElement).style.color = color;
  }
  return documentValue.body.innerHTML;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

type PrintTarget = { src: string; title: string };

/** A stored image to print as a map, titled by its caption or alt text. */
function printTarget(image: HTMLImageElement): PrintTarget | null {
  const src = image.getAttribute("src") ?? "";
  if (!isLocalMediaUrl(src)) return null;
  const caption = image.closest("figure")?.querySelector("figcaption");
  const alt = /^Screenshot\b/.test(image.alt) ? "" : image.alt;
  return { src, title: (caption?.textContent || alt || "").trim() };
}
