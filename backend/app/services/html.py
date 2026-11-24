"""Server-side HTML sanitization for Tiptap/rich-text content (defence in depth; the frontend sanitizes
again with DOMPurify at render time)."""

from __future__ import annotations

import html as html_lib
import math
import re

import nh3

ALLOWED_TAGS = {
    "p",
    "br",
    "hr",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "strong",
    "b",
    "em",
    "i",
    "u",
    "s",
    "del",
    "mark",
    "sub",
    "sup",
    "small",
    "code",
    "pre",
    "kbd",
    "blockquote",
    "ul",
    "ol",
    "li",
    "a",
    "img",
    "figure",
    "figcaption",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "th",
    "td",
    "caption",
    "span",
    "div",
}

ALLOWED_ATTRIBUTES: dict[str, set[str]] = {
    "*": {"id"},
    "a": {"href", "title", "target"},
    "img": {"src", "alt", "title", "width", "height", "loading"},
    "code": {"class"},
    "pre": {"class"},
    "th": {"colspan", "rowspan", "scope"},
    "td": {"colspan", "rowspan"},
    "ol": {"start"},
    "li": {"data-checked"},
    "ul": {"data-type"},
}

URL_SCHEMES = {"http", "https", "mailto"}

_CLASS_ALLOWED = re.compile(r"^(language-[\w+-]+|hljs[\w-]*)$")


def _attribute_filter(tag: str, attr: str, value: str) -> str | None:
    if attr == "class":
        kept = [c for c in value.split() if _CLASS_ALLOWED.fullmatch(c)]
        return " ".join(kept) or None
    if attr == "target":
        return "_blank" if value == "_blank" else None
    return value


def sanitize_html(raw: str | None) -> str:
    if not raw:
        return ""
    return nh3.clean(
        raw,
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        url_schemes=URL_SCHEMES,
        link_rel="noopener noreferrer nofollow",
        strip_comments=True,
        attribute_filter=_attribute_filter,
    )


def strip_tags(raw: str) -> str:
    text = nh3.clean(raw, tags=set(), attributes={})
    return html_lib.unescape(re.sub(r"\s+", " ", text)).strip()


def reading_time_minutes(raw: str, wpm: int = 220) -> int:
    words = len(strip_tags(raw).split()) if raw else 0
    return max(1, math.ceil(words / wpm))


def make_excerpt(raw: str, length: int = 200) -> str:
    text = strip_tags(raw)
    if len(text) <= length:
        return text
    return text[:length].rsplit(" ", 1)[0].rstrip(",.;:") + "…"
