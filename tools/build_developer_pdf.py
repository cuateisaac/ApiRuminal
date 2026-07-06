from __future__ import annotations

import html
import re
import textwrap
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    HRFlowable,
    Image,
    KeepTogether,
    ListFlowable,
    ListItem,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Preformatted,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.tableofcontents import TableOfContents


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs" / "documentacion-tecnica-desarrolladores.md"
OUTPUT = ROOT / "output" / "pdf" / "APIRuminal_Documentacion_Tecnica_Desarrolladores.pdf"

PAGE_WIDTH, PAGE_HEIGHT = letter
MARGIN_X = 0.68 * inch
MARGIN_TOP = 0.75 * inch
MARGIN_BOTTOM = 0.68 * inch
CONTENT_WIDTH = PAGE_WIDTH - (2 * MARGIN_X)

BRAND = colors.HexColor("#1b7f5a")
BRAND_DARK = colors.HexColor("#0d3b2b")
BRAND_SOFT = colors.HexColor("#e8f5ef")
INK = colors.HexColor("#1f2a24")
MUTED = colors.HexColor("#65746d")
LINE = colors.HexColor("#cddbd4")
CODE_BG = colors.HexColor("#f4f7f5")
WARN_BG = colors.HexColor("#fff7df")


def xml_escape(value: str) -> str:
    return html.escape(value, quote=False)


def inline_markup(value: str) -> str:
    text = xml_escape(value)
    text = re.sub(r"`([^`]+)`", r'<font name="Courier">\1</font>', text)
    text = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", text)
    return text


def slugify(value: str) -> str:
    slug = re.sub(r"[^A-Za-z0-9]+", "-", value).strip("-").lower()
    return slug or "section"


class DeveloperDocTemplate(BaseDocTemplate):
    def __init__(self, filename: str, **kwargs):
        super().__init__(filename, pagesize=letter, **kwargs)
        main_frame = Frame(
            MARGIN_X,
            MARGIN_BOTTOM,
            CONTENT_WIDTH,
            PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM,
            id="main",
            leftPadding=0,
            rightPadding=0,
            topPadding=0,
            bottomPadding=0,
        )
        cover_frame = Frame(
            MARGIN_X,
            MARGIN_BOTTOM,
            CONTENT_WIDTH,
            PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM,
            id="cover",
            leftPadding=0,
            rightPadding=0,
            topPadding=0,
            bottomPadding=0,
        )
        self.addPageTemplates([
            PageTemplate(id="cover", frames=[cover_frame], onPage=draw_cover_background),
            PageTemplate(id="normal", frames=[main_frame], onPage=draw_page_chrome),
        ])

    def afterFlowable(self, flowable):
        if hasattr(flowable, "_toc_level"):
            text = flowable.getPlainText()
            key = getattr(flowable, "_bookmark_key", slugify(text))
            self.canv.bookmarkPage(key)
            self.notify("TOCEntry", (flowable._toc_level, text, self.page, key))


def draw_cover_background(canvas, doc):
    canvas.saveState()
    canvas.setFillColor(BRAND_DARK)
    canvas.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT, fill=1, stroke=0)
    canvas.setFillColor(BRAND)
    canvas.rect(0, PAGE_HEIGHT - 1.5 * inch, PAGE_WIDTH, 1.5 * inch, fill=1, stroke=0)
    canvas.setFillColor(colors.HexColor("#ffffff"))
    canvas.setFont("Helvetica-Bold", 10)
    canvas.drawRightString(PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 0.42 * inch, "APIRuminal")
    canvas.restoreState()


def draw_page_chrome(canvas, doc):
    canvas.saveState()
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.5)
    canvas.line(MARGIN_X, PAGE_HEIGHT - 0.48 * inch, PAGE_WIDTH - MARGIN_X, PAGE_HEIGHT - 0.48 * inch)
    canvas.line(MARGIN_X, 0.45 * inch, PAGE_WIDTH - MARGIN_X, 0.45 * inch)
    canvas.setFillColor(MUTED)
    canvas.setFont("Helvetica", 8)
    canvas.drawString(MARGIN_X, PAGE_HEIGHT - 0.34 * inch, "APIRuminal - Documentacion tecnica")
    canvas.drawRightString(PAGE_WIDTH - MARGIN_X, 0.28 * inch, f"Pagina {doc.page}")
    canvas.restoreState()


def build_styles():
    base = getSampleStyleSheet()
    styles = {
        "cover_title": ParagraphStyle(
            "cover_title",
            parent=base["Title"],
            fontName="Helvetica-Bold",
            fontSize=31,
            leading=36,
            textColor=colors.white,
            alignment=TA_LEFT,
            spaceAfter=16,
        ),
        "cover_subtitle": ParagraphStyle(
            "cover_subtitle",
            parent=base["Normal"],
            fontName="Helvetica",
            fontSize=13,
            leading=19,
            textColor=colors.HexColor("#d8efe5"),
            alignment=TA_LEFT,
        ),
        "cover_meta": ParagraphStyle(
            "cover_meta",
            parent=base["Normal"],
            fontName="Helvetica-Bold",
            fontSize=10,
            leading=14,
            textColor=colors.HexColor("#bce8d4"),
            alignment=TA_LEFT,
        ),
        "h1": ParagraphStyle(
            "h1",
            parent=base["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=18,
            leading=23,
            textColor=BRAND_DARK,
            spaceBefore=16,
            spaceAfter=8,
            keepWithNext=True,
        ),
        "h2": ParagraphStyle(
            "h2",
            parent=base["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=14,
            leading=18,
            textColor=BRAND,
            spaceBefore=12,
            spaceAfter=6,
            keepWithNext=True,
        ),
        "h3": ParagraphStyle(
            "h3",
            parent=base["Heading3"],
            fontName="Helvetica-Bold",
            fontSize=11.5,
            leading=15,
            textColor=INK,
            spaceBefore=9,
            spaceAfter=5,
            keepWithNext=True,
        ),
        "body": ParagraphStyle(
            "body",
            parent=base["BodyText"],
            fontName="Helvetica",
            fontSize=9.3,
            leading=13.2,
            textColor=INK,
            spaceAfter=5,
        ),
        "small": ParagraphStyle(
            "small",
            parent=base["BodyText"],
            fontName="Helvetica",
            fontSize=8.3,
            leading=11.2,
            textColor=MUTED,
        ),
        "bullet": ParagraphStyle(
            "bullet",
            parent=base["BodyText"],
            fontName="Helvetica",
            fontSize=9.1,
            leading=12.6,
            textColor=INK,
        ),
        "code": ParagraphStyle(
            "code",
            parent=base["Code"],
            fontName="Courier",
            fontSize=7.4,
            leading=9.5,
            textColor=colors.HexColor("#26322c"),
        ),
        "toc_title": ParagraphStyle(
            "toc_title",
            parent=base["Heading1"],
            fontName="Helvetica-Bold",
            fontSize=20,
            leading=24,
            textColor=BRAND_DARK,
            spaceAfter=12,
        ),
        "table_cell": ParagraphStyle(
            "table_cell",
            parent=base["BodyText"],
            fontName="Helvetica",
            fontSize=7.9,
            leading=10.4,
            textColor=INK,
        ),
        "table_header": ParagraphStyle(
            "table_header",
            parent=base["BodyText"],
            fontName="Helvetica-Bold",
            fontSize=7.9,
            leading=10.4,
            textColor=colors.white,
            alignment=TA_CENTER,
        ),
    }
    return styles


def cover_page(styles):
    return [
        NextPageTemplate("cover"),
        Spacer(1, 1.25 * inch),
        Paragraph("APIRuminal", styles["cover_title"]),
        Paragraph("Documentacion tecnica para desarrolladores", styles["cover_title"]),
        Spacer(1, 0.18 * inch),
        Paragraph(
            "Arquitectura, modulos, flujos de datos, entrenamiento de IA, deteccion de anomalias, "
            "simulador de bolo virtual y cambios incorporados durante la etapa actual.",
            styles["cover_subtitle"],
        ),
        Spacer(1, 0.58 * inch),
        Table(
            [
                [Paragraph("Version del documento", styles["cover_meta"]), Paragraph("2026-07-05", styles["cover_meta"])],
                [Paragraph("Audiencia", styles["cover_meta"]), Paragraph("Desarrolladores y equipo tecnico", styles["cover_meta"])],
                [Paragraph("Proyecto", styles["cover_meta"]), Paragraph("APIRuminal - Monitoreo ruminal bovino", styles["cover_meta"])],
            ],
            colWidths=[1.8 * inch, 4.8 * inch],
            style=[
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#123f2e")),
                ("BOX", (0, 0), (-1, -1), 0.7, colors.HexColor("#5ac99a")),
                ("INNERGRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#5ac99a")),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
            ],
        ),
        NextPageTemplate("normal"),
        PageBreak(),
    ]


def toc_page(styles):
    toc = TableOfContents()
    toc.levelStyles = [
        ParagraphStyle(
            name="TOCHeading1",
            fontName="Helvetica-Bold",
            fontSize=9.8,
            leading=13,
            leftIndent=0,
            firstLineIndent=0,
            spaceBefore=4,
            textColor=INK,
        ),
        ParagraphStyle(
            name="TOCHeading2",
            fontName="Helvetica",
            fontSize=8.8,
            leading=11.5,
            leftIndent=14,
            firstLineIndent=0,
            textColor=MUTED,
        ),
    ]
    return [
        Paragraph("Contenido", styles["toc_title"]),
        Paragraph(
            "Indice automatico de las secciones principales de la documentacion.",
            styles["body"],
        ),
        Spacer(1, 0.1 * inch),
        toc,
        PageBreak(),
    ]


def styled_heading(text: str, level: int, styles):
    style = styles["h1"] if level == 1 else styles["h2"] if level == 2 else styles["h3"]
    paragraph = Paragraph(inline_markup(text), style)
    if level in (1, 2):
        paragraph._toc_level = 0 if level == 1 else 1
        paragraph._bookmark_key = slugify(text)
    return paragraph


def is_table_start(lines, index):
    if index + 1 >= len(lines):
        return False
    line = lines[index].strip()
    next_line = lines[index + 1].strip()
    return line.startswith("|") and line.endswith("|") and re.match(r"^\|[\s:\-\|]+\|$", next_line)


def parse_table(lines, start_index):
    rows = []
    index = start_index
    while index < len(lines):
        line = lines[index].strip()
        if not (line.startswith("|") and line.endswith("|")):
            break
        if not re.match(r"^\|[\s:\-\|]+\|$", line):
            rows.append([cell.strip() for cell in line.strip("|").split("|")])
        index += 1
    return rows, index


def make_table(rows, styles):
    if not rows:
        return []
    column_count = max(len(row) for row in rows)
    normalized = [row + [""] * (column_count - len(row)) for row in rows]
    col_width = CONTENT_WIDTH / column_count
    data = []
    for row_index, row in enumerate(normalized):
        row_style = styles["table_header"] if row_index == 0 else styles["table_cell"]
        data.append([Paragraph(inline_markup(cell), row_style) for cell in row])
    table = Table(data, colWidths=[col_width] * column_count, repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), BRAND),
        ("GRID", (0, 0), (-1, -1), 0.35, LINE),
        ("BACKGROUND", (0, 1), (-1, -1), colors.white),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ]))
    return [Spacer(1, 3), table, Spacer(1, 6)]


def make_code_block(code: str, styles):
    wrapped_lines = []
    for line in code.rstrip("\n").splitlines() or [""]:
        if len(line) <= 92:
            wrapped_lines.append(line)
        else:
            wrapped_lines.extend(textwrap.wrap(line, width=92, replace_whitespace=False, drop_whitespace=False))
    content = "\n".join(wrapped_lines)
    pre = Preformatted(content, styles["code"])
    table = Table([[pre]], colWidths=[CONTENT_WIDTH])
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), CODE_BG),
        ("BOX", (0, 0), (-1, -1), 0.4, colors.HexColor("#d9e5df")),
        ("LEFTPADDING", (0, 0), (-1, -1), 7),
        ("RIGHTPADDING", (0, 0), (-1, -1), 7),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
    ]))
    return [Spacer(1, 3), table, Spacer(1, 6)]


def make_paragraph(text: str, styles):
    if text == "---":
        return [Spacer(1, 5), HRFlowable(width="100%", thickness=0.7, color=LINE), Spacer(1, 8)]
    return [Paragraph(inline_markup(text), styles["body"])]


def flush_bullets(items, story, styles):
    if not items:
        return
    for item in items:
        story.append(Paragraph(f"- {inline_markup(item)}", styles["bullet"]))
    story.append(Spacer(1, 4))
    items.clear()


def parse_markdown(markdown: str, styles):
    story = []
    lines = markdown.splitlines()
    index = 0
    bullets = []

    while index < len(lines):
        raw = lines[index]
        line = raw.rstrip()

        if not line.strip():
            flush_bullets(bullets, story, styles)
            story.append(Spacer(1, 4))
            index += 1
            continue

        if line.startswith("```"):
            flush_bullets(bullets, story, styles)
            index += 1
            code_lines = []
            while index < len(lines) and not lines[index].startswith("```"):
                code_lines.append(lines[index])
                index += 1
            index += 1
            story.extend(make_code_block("\n".join(code_lines), styles))
            continue

        if is_table_start(lines, index):
            flush_bullets(bullets, story, styles)
            rows, index = parse_table(lines, index)
            story.extend(make_table(rows, styles))
            continue

        heading = re.match(r"^(#{1,4})\s+(.+)$", line)
        if heading:
            flush_bullets(bullets, story, styles)
            level = len(heading.group(1))
            text = heading.group(2).strip()
            if level == 1:
                index += 1
                continue
            story.append(styled_heading(text, max(1, level - 1), styles))
            index += 1
            continue

        bullet = re.match(r"^\s*-\s+(.+)$", line)
        if bullet:
            bullets.append(bullet.group(1).strip())
            index += 1
            continue

        numbered = re.match(r"^\s*\d+\.\s+(.+)$", line)
        if numbered:
            bullets.append(numbered.group(1).strip())
            index += 1
            continue

        flush_bullets(bullets, story, styles)
        story.extend(make_paragraph(line.strip(), styles))
        index += 1

    flush_bullets(bullets, story, styles)
    return story


def build_pdf():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    styles = build_styles()
    markdown = SOURCE.read_text(encoding="utf-8")

    story = []
    story.extend(cover_page(styles))
    story.extend(toc_page(styles))
    story.extend(parse_markdown(markdown, styles))

    doc = DeveloperDocTemplate(
        str(OUTPUT),
        title="APIRuminal - Documentacion tecnica para desarrolladores",
        author="APIRuminal",
        subject="Documentacion tecnica de arquitectura y modulos",
        keywords="APIRuminal, backend, frontend, IA, Isolation Forest, Firebase",
    )
    doc.multiBuild(story)


if __name__ == "__main__":
    build_pdf()
    print(OUTPUT)
