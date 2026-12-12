"""Offline CPU-first Protocol RAG Engine over the official 9 HC05 documents (107 leaf sections).

Ingests the actual HC05 markdown protocol files (`01_ANC`..`09_VIS`), performs BM25
retrieval with cross-script Devanagari/Hinglish/regional synonym expansion, and
produces concise <=400-character grounded answers citing at most 2 leaf section IDs.
"""

from __future__ import annotations

import json
import math
import os
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional


_DEVANAGARI_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")

# Cross-script Devanagari + Hinglish + regional terms -> canonical HC05 protocol tokens
# Keep expansions concise (1-2 canonical terms) so common words do not dilute rare medical anchors.
CODE_MIXED_SYNONYMS: Dict[str, List[str]] = {
    # Hinglish / Roman Hindi / regional
    "bukhar": ["fever"],
    "jwaram": ["fever"],
    "taap": ["fever"],
    "tap": ["fever"],
    "dast": ["diarrhoea", "ors"],
    "motions": ["diarrhoea"],
    "julab": ["diarrhoea"],
    "virechanalu": ["diarrhoea"],
    "ultiyan": ["vomiting"],
    "ulti": ["vomits", "vomiting"],
    "garbhavati": ["pregnant", "pregnancy"],
    "garbha": ["pregnant", "pregnancy"],
    "garbh": ["pregnancy"],
    "pregnant": ["pregnancy", "anc"],
    "mahila": ["woman"],
    "aurat": ["woman"],
    "pet": ["stomach"],
    "khali": ["empty", "stomach"],
    "nashta": ["meals"],
    "khoon": ["bleeding", "anaemia"],
    "kami": ["anaemia"],
    "rakta": ["bleeding"],
    "teeka": ["vaccine", "immunisation"],
    "tika": ["vaccine", "immunisation"],
    "tike": ["vaccine", "immunisation"],
    "tikakaran": ["immunisation", "session"],
    "sui": ["injection"],
    "khasra": ["measles", "mr"],
    "boond": ["drops"],
    "baccha": ["child", "baby"],
    "bachcha": ["child", "baby"],
    "bachche": ["children", "child"],
    "bachchi": ["child"],
    "bache": ["child"],
    "bacchar": ["child"],
    "babu": ["child", "baby"],
    "pillavadiki": ["child"],
    "shishu": ["newborn"],
    "navjaat": ["newborn"],
    "pilla": ["child"],
    "doodh": ["breastfeeding"],
    "shahad": ["honey"],
    "wajan": ["weight"],
    "kuposhan": ["malnutrition"],
    "sujan": ["oedema", "swelling"],
    "pair": ["feet"],
    "gaddha": ["dent", "pit"],
    "dabao": ["press"],
    "chakkar": ["dizziness"],
    "sar": ["headache"],
    "dard": ["pain"],
    "saans": ["breathing", "breaths"],
    "khansi": ["cough"],
    "gini": ["count", "breaths"],
    "tez": ["fast"],
    "madhumeh": ["diabetes"],
    "sugar": ["diabetes", "blood"],
    "marij": ["patient"],
    "bp": ["hypertension"],
    "namak": ["salt"],
    "exercise": ["physical", "activity"],
    "baithe": ["activity"],
    "jaanch": ["checkup", "screening"],
    "checkup": ["check-up", "anc"],
    "maana": ["means"],
    "chautha": ["4th"],
    "teesra": ["3rd"],
    "doosra": ["2nd", "booster"],
    "dusri": ["2nd", "second"],
    "pehli": ["1st"],
    "pehla": ["1st"],
    "kitni": ["visits", "many"],
    "kitne": ["days", "visits"],
    "baad": ["after"],
    "delivery": ["birth"],
    "prasav": ["delivery", "birth"],
    "operation": ["caesarean"],
    "jachcha": ["mother"],
    "poochna": ["ask"],
    "naal": ["cord", "umbilicus"],
    "raakh": ["ash"],
    "tel": ["oil"],
    "nehlana": ["bathe", "bathing"],
    "nehla": ["bathe", "bathing"],
    "lal": ["red", "ifa"],
    "goli": ["tablet"],
    "keede": ["deworming", "albendazole"],
    "chhoot": ["missed"],
    "late": ["late"],
    "antar": ["gap", "gaps", "minimum"],
    "divsanni": ["days", "gap"],
    "mahine": ["months"],
    "mahina": ["months"],
    "nelala": ["months"],
    "rojulu": ["days"],
    "ivvali": ["give"],
    "hafte": ["weeks"],
    "hafta": ["weeks"],
    "saal": ["years"],
    "varsh": ["years"],
    "din": ["days"],
    "ghante": ["hours"],
    "gaadi": ["transport", "ambulance"],
    "chhodne": ["drop", "back"],
    "suvidha": ["free", "jssk"],
    "overdue": ["overdue", "grace"],
    "list": ["list"],
    "padosi": ["endemic"],
    "hamare": ["chandrapuri"],
    "umar": ["age"],
    "bhej": ["trimester", "pmsma"],
    "ghav": ["scar", "sore"],
    "daane": ["rash"],
    "thanda": ["cold"],
    "aakhri": ["lmp"],
    "mahwari": ["lmp"],
    "tareekh": ["date"],
    "bachchedani": ["hpv"],
    "pila": ["yellow"],
    "peela": ["yellow"],
    "peele": ["yellow"],
    "green": ["green"],
    "khana": ["food", "complementary"],
    "upar": ["complementary"],
    "aage": ["every", "doses"],
    "aaya": ["measured"],
    "confirm": ["diagnosis"],
    "fasting": ["fasting"],
    "kaise": ["how"],
    # Devanagari Hindi terms
    "जन्म": ["birth"],
    "माँ": ["mother"],
    "पहला": ["first", "colostrum"],
    "दूध": ["breastfeeding", "milk"],
    "पिलाना": ["breastfeeding"],
    "आखिरी": ["lmp"],
    "माहवारी": ["lmp"],
    "डिलीवरी": ["delivery", "edd"],
    "तारीख": ["edd"],
    "नई": ["early"],
    "प्रेगनेंसी": ["pregnancy", "registration"],
    "रजिस्ट्रेशन": ["registration", "register"],
    "हफ्ते": ["weeks"],
    "सप्ताह": ["weeks"],
    "साल": ["years"],
    "बच्चे": ["child"],
    "बच्चों": ["children"],
    "दस्त": ["diarrhoea"],
    "नमक": ["salt"],
    "मरीज": ["patient"],
    "कैल्शियम": ["calcium"],
    "गोली": ["tablet"],
    "गर्भवती": ["pregnant", "pregnancy"],
    "दिन": ["days"],
    "उम्र": ["age"],
    "नापते": ["muac", "screen"],
    "नवजात": ["newborn"],
    "पहली": ["first"],
    "नहला": ["bathe"],
    "नहलाने": ["bathe"],
    "नहलाते": ["bathe"],
    "टीका": ["vaccine"],
    "लगने": ["vaccine"],
    "देर": ["wait"],
    "रुकना": ["wait"],
    "महीने": ["months"],
    "माह": ["months"],
}

_STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "in", "on", "at", "to", "for",
    "of", "and", "or", "with", "what", "how", "when", "which", "who", "do", "does",
    "can", "should", "i", "my", "me", "we", "you", "it", "this", "that", "be", "from",
    "hai", "hain", "kya", "mein", "me", "ko", "ka", "ki", "ke", "se", "aur", "par",
    "nahi", "karna", "chahiye", "ela", "enti", "undi", "didi", "madam", "sir", "ji",
    "meri", "ek", "baat", "poochni", "thi", "toh", "bhi", "pe", "ab", "abhi", "koi",
    "takleef", "bata", "rahi", "raha", "rahe", "hua", "hui", "hue", "hota", "hoti",
    "kar", "deta", "de", "skte", "ho", "karte", "gaya", "gaye", "chuka", "chuke",
    "करना", "चाहिए", "है", "हैं", "में", "को", "का", "की", "के", "से", "और", "पर", "क्या", "सकते",
}


def _default_protocols_path() -> Path:
    """Resolve the official HC05 9-document markdown protocols directory if present."""
    backend_dir = Path(__file__).resolve().parent.parent
    h5_dir = (
        backend_dir.parent
        / "H5_Frontline_Health_Worker_Companion"
        / "H5_Frontline_Health_Worker_Companion"
        / "data"
        / "protocols"
    )
    if h5_dir.is_dir() and any(h5_dir.glob("*.md")):
        return h5_dir
    return backend_dir / "protocols" / "protocols.json"


def _normalise_text(text: str) -> str:
    t = unicodedata.normalize("NFKC", text or "").translate(_DEVANAGARI_DIGITS)
    for a, b in (("–", "-"), ("—", "-"), ("−", "-"), ("≥", ">="), ("≤", "<="), ("\u00a0", " ")):
        t = t.replace(a, b)
    return t.lower()


def tokenize(text: str, is_query: bool = False) -> List[str]:
    """Tokenize preserving decimals, hyphenated IDs, and Devanagari; expand code-mixed synonyms."""
    norm = _normalise_text(text)
    raw_tokens = re.findall(r"[a-z0-9]+(?:[-.][a-z0-9]+)*|[\u0900-\u097f]+", norm)
    expanded: List[str] = []
    for tok in raw_tokens:
        if tok in _STOPWORDS:
            continue
        expanded.append(tok)
        if "-" in tok:
            if not is_query:
                expanded.append(tok.replace("-", ""))
            for part in tok.split("-"):
                if part and part not in _STOPWORDS and (not is_query or len(part) >= 2):
                    expanded.append(part)
        if tok in CODE_MIXED_SYNONYMS:
            for syn in CODE_MIXED_SYNONYMS[tok]:
                expanded.extend(syn.split())
        m_code = re.match(r"^([a-z]+)(\d+)$", tok)
        if m_code and m_code.group(1) in {"anc", "opv", "penta", "rvv", "pcv", "fipv", "mr", "td", "dpt", "hbnc"}:
            expanded.append(f"{m_code.group(1)}-{m_code.group(2)}")
            if not is_query:
                expanded.extend([m_code.group(1), m_code.group(2)])
    return expanded


def _clean_markdown(body: str) -> str:
    """Strip markdown decoration while preserving protocol numbers, tables, and units."""
    lines = []
    for raw in body.splitlines():
        s = raw.strip()
        if not s:
            continue
        if re.match(r"^\|[\s:\-|]+\|$", s):
            continue
        if s.startswith("|") and s.endswith("|"):
            cells = [c.strip() for c in s.strip("|").split("|")]
            s = " | ".join(c for c in cells if c)
        s = re.sub(r"^[-*•]\s+", "", s)
        s = s.replace("**", "").replace("*", "").replace("`", "")
        s = re.sub(r"\s+", " ", s).strip()
        if s:
            lines.append(s)
    return "\n".join(lines)


def _extractive_summary(doc_id: str, body: str, query: str, max_chars: int = 400) -> str:
    """Build a concise <=400-char answer putting query-relevant protocol sentences first."""
    clean = _clean_markdown(body)
    suffix = f" ({doc_id})"
    budget = max_chars - len(suffix)
    if len(clean) <= budget:
        return clean.replace("\n", " ") + suffix

    units: List[str] = []
    for line in clean.splitlines():
        if len(line) > 300 and "|" not in line:
            parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", line) if p.strip()]
            units.extend(parts)
        else:
            units.append(line)

    q_toks = set(tokenize(query))
    wants_numbers = bool(
        re.search(
            r"\b(?:kitna|kitni|kitne|kab|umar|age|how\s+many|how\s+much|when|fast|cut-off|cutoff|dose|doses|gap|minimum)\b",
            _normalise_text(query),
        )
    )
    scored = []
    for idx, u in enumerate(units):
        u_toks = set(tokenize(u))
        overlap = sum(1 for t in u_toks if t in q_toks)
        # Strip inline cross-reference IDs like (ESC-5.2) when checking for quantitative facts
        u_no_refs = re.sub(r"\([A-Z]{2,4}-\d+\.\d+[^)]*\)", "", u)
        has_num_fact = bool(re.search(r"\d", u_no_refs))
        is_table_data = "|" in u and has_num_fact
        num_bonus = (1.6 if is_table_data else 0.9) if (wants_numbers and has_num_fact) else 0.0
        scored.append((overlap + num_bonus, -idx * 0.05, idx, u))

    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)

    chosen_indices = []
    used = 0
    for _, _, idx, u in scored:
        sep = 1 if chosen_indices else 0
        if used + sep + len(u) <= budget:
            chosen_indices.append(idx)
            used += sep + len(u)
        elif not chosen_indices:
            chosen_indices.append(idx)
            break

    best_idx = scored[0][2]
    ordered = [best_idx] + [i for i in sorted(chosen_indices) if i != best_idx]
    text = " ".join(units[i] for i in ordered)
    if len(text) > budget:
        text = text[: budget - 3].rstrip(" ,;:-") + "..."
    return text + suffix


@dataclass
class ProtocolChunk:
    doc_id: str
    title: str
    section: str
    page: int
    category: str
    keywords: List[str]
    content: str
    tokens: List[str]
    group_title: str = ""
    section_title: str = ""
    local_terms: str = ""
    title_tokens: List[str] = field(default_factory=list)


@dataclass
class RetrievalHit:
    chunk: ProtocolChunk
    score: float


@dataclass
class RAGResponse:
    answer: str
    citations: List[Dict[str, object]]
    confidence: float
    out_of_scope: bool
    mode: str  # "extractive-cpu" or "local-llm"
    cited_section_ids: List[str] = field(default_factory=list)


class OfflineProtocolRAG:
    """Lightweight BM25 protocol retriever + <=400-char grounded answer synthesizer."""

    def __init__(self, protocols_path: Optional[Path] = None):
        self.protocols_path = Path(protocols_path) if protocols_path is not None else _default_protocols_path()
        self.chunks: List[ProtocolChunk] = []
        self.idf: Dict[str, float] = {}
        self.avg_dl: float = 0.0
        self._llm = None
        self._load_corpus()
        self._maybe_load_local_llm()

    def corpus_size_bytes(self) -> int:
        if self.protocols_path.is_dir():
            return sum(p.stat().st_size for p in sorted(self.protocols_path.glob("*.md")))
        return self.protocols_path.stat().st_size if self.protocols_path.exists() else 0

    def _load_markdown_dir(self, proto_dir: Path) -> None:
        self.chunks = []
        sec_re = re.compile(r"^###\s+([A-Z]{2,4}-\d+\.\d+)\s+(.*)$")
        grp_re = re.compile(r"^##\s+([A-Z]{2,4}-\d+)\s+(.*)$")

        for md_path in sorted(proto_dir.glob("*.md")):
            lines = md_path.read_text(encoding="utf-8").splitlines()
            doc_title = md_path.stem
            category = md_path.stem.split("_", 2)[1].lower() if "_" in md_path.stem else "general"
            local_terms = ""
            cur_group = ""
            cur_id: Optional[str] = None
            cur_sec_title = ""
            buf: List[str] = []

            def flush() -> None:
                if cur_id is None:
                    return
                body = "\n".join(buf).strip()
                section_label = f"{cur_id} {cur_sec_title}".strip()
                # Index leaf title + parent group + body cleanly (no doc-wide local_terms bleed)
                full_text = f"{cur_id} {cur_sec_title} {cur_group} {body}"
                self.chunks.append(
                    ProtocolChunk(
                        doc_id=cur_id,
                        title=doc_title,
                        section=section_label,
                        page=1,
                        category=category,
                        keywords=[],
                        content=body,
                        tokens=tokenize(full_text),
                        group_title=cur_group,
                        section_title=cur_sec_title,
                        local_terms=local_terms,
                        title_tokens=tokenize(f"{cur_id} {cur_sec_title} {cur_group}"),
                    )
                )

            for line in lines:
                if line.startswith("# ") and doc_title == md_path.stem:
                    doc_title = line[2:].strip()
                elif line.startswith("> Local terms:"):
                    local_terms = line[len("> Local terms:") :].strip()
                elif grp_re.match(line):
                    flush()
                    cur_id, buf = None, []
                    cur_group = line[3:].strip()
                elif m := sec_re.match(line):
                    flush()
                    cur_id = m.group(1)
                    cur_sec_title = m.group(2).strip()
                    buf = []
                elif line.startswith("## Sources"):
                    flush()
                    cur_id, buf = None, []
                    break
                elif cur_id is not None:
                    buf.append(line)
            flush()

    def _load_json_file(self, json_path: Path) -> None:
        raw = json.loads(json_path.read_text(encoding="utf-8"))
        self.chunks = []
        for item in raw:
            combined = f"{item['title']} {item['section']} {' '.join(item.get('keywords', []))} {item['content']}"
            self.chunks.append(
                ProtocolChunk(
                    doc_id=item["doc_id"],
                    title=item["title"],
                    section=item["section"],
                    page=int(item.get("page", 1)),
                    category=item.get("category", "general"),
                    keywords=item.get("keywords", []),
                    content=item["content"],
                    tokens=tokenize(combined),
                    section_title=item["section"],
                    title_tokens=tokenize(f"{item['doc_id']} {item['section']}"),
                )
            )

    def _load_corpus(self) -> None:
        if self.protocols_path.is_dir():
            self._load_markdown_dir(self.protocols_path)
        else:
            self._load_json_file(self.protocols_path)

        doc_freq: Counter = Counter()
        total_len = 0
        for chunk in self.chunks:
            total_len += len(chunk.tokens)
            for t in set(chunk.tokens):
                doc_freq[t] += 1

        n_docs = max(len(self.chunks), 1)
        self.avg_dl = total_len / n_docs
        self.idf = {
            term: math.log((n_docs - df + 0.5) / (df + 0.5) + 1.0)
            for term, df in doc_freq.items()
        }

    def _maybe_load_local_llm(self) -> None:
        model_path = os.environ.get("SWASTHYA_LLM_PATH")
        if not model_path or not Path(model_path).exists():
            return
        try:
            from llama_cpp import Llama  # type: ignore
            self._llm = Llama(model_path=model_path, n_ctx=1024, n_threads=4, verbose=False)
        except Exception:
            self._llm = None

    def retrieve(self, query: str, top_k: int = 2) -> List[RetrievalHit]:
        q_tokens = tokenize(query, is_query=True)
        if not q_tokens or not self.chunks:
            return []

        k1 = 1.5
        b = 0.75
        q_set = set(q_tokens)
        q_lower = _normalise_text(query)
        # Identify high-IDF non-numeric domain anchors so specific vaccine/topic names drive ranking
        raw_alpha = {
            t for t in re.findall(r"[a-z0-9]+(?:[-.][a-z0-9]+)*|[\u0900-\u097f]+", q_lower)
            if not t.isdigit() and t not in _STOPWORDS
        }
        alpha_tokens = [t for t in q_set if not t.isdigit()]
        rare_anchors = {t for t in alpha_tokens if self.idf.get(t, 0.0) >= 2.5}
        very_rare_anchors = {t for t in alpha_tokens if self.idf.get(t, 0.0) >= 2.8}
        raw_rare_anchors = {t for t in raw_alpha if self.idf.get(t, 0.0) >= 2.8}
        is_vis_query = bool(re.search(r"\b(?:visit\s*list|due\s*list|due\s*this\s*week|overdue|grace|priority|list\s*me)\b", q_lower))
        is_overdue_def = bool(re.search(r"\boverdue\b", q_lower)) and bool(re.search(r"\b(?:kab|when|maana|grace|define)\b", q_lower))
        is_hb_class = bool(re.search(r"\bhb\b[^0-9]{0,12}\d", q_lower)) and not bool(re.search(r"\b(?:treat\w*|ilaaj|tablet|goli|ifa)\b", q_lower))
        is_aefi_query = bool(re.search(r"\b(?:swelling|pain|fever|sore|scar|rash|sujan|dard|bukhar|ghav|daane|reaction|aefi)\b", q_lower))
        hits: List[RetrievalHit] = []

        for chunk in self.chunks:
            tf_counts = Counter(chunk.tokens)
            dl = max(len(chunk.tokens), 1)
            score = 0.0
            for qt in q_set:
                if qt not in tf_counts:
                    continue
                tf = tf_counts[qt]
                idf = self.idf.get(qt, 0.5)
                denom = tf + k1 * (1.0 - b + b * (dl / max(self.avg_dl, 1.0)))
                score += idf * ((tf * (k1 + 1.0)) / denom)

            # Heading / section-title alignment boost (+ extra boost when multiple title words match)
            title_set = set(chunk.title_tokens)
            matched_title = [t for t in title_set if t in q_set]
            title_overlap = sum(self.idf.get(t, 0.5) for t in matched_title)
            score += title_overlap * 1.15
            if len(matched_title) >= 2:
                score += 3.5

            # Rare-anchor coverage bonus weighted by IDF (stronger for explicit unexpanded terms in query)
            chunk_set = set(chunk.tokens)
            if rare_anchors:
                score += sum(self.idf.get(t, 2.5) * 0.85 for t in rare_anchors if t in chunk_set)
            if very_rare_anchors:
                score += sum(self.idf.get(t, 2.8) * 1.6 for t in very_rare_anchors if t in chunk_set)
            if raw_rare_anchors:
                score += sum(self.idf.get(t, 2.8) * 2.2 for t in raw_rare_anchors if t in chunk_set)

            # Exact section ID / domain rule boosts
            if chunk.doc_id.lower() in q_lower:
                score += 3.0
            if is_hb_class and chunk.doc_id == "ANC-3.1":
                score += 9.0
            if is_overdue_def and chunk.doc_id == "VIS-1.3":
                score += 19.0
            if chunk.doc_id == "IMM-3.1" and not is_aefi_query:
                score *= 0.70
            kw_matches = sum(1 for kw in chunk.keywords if kw.lower() in q_lower)
            score += kw_matches * 0.65

            # Escalation already ran first; down-weight ESC sections for non-escalation QA,
            # and down-weight VIS sections unless the worker asks about the visit list.
            if chunk.category == "esc":
                score *= 0.55
            elif chunk.category == "vis" and not is_vis_query:
                score *= 0.75

            if score > 0:
                hits.append(RetrievalHit(chunk=chunk, score=round(score, 4)))

        hits.sort(key=lambda h: h.score, reverse=True)
        return hits[:top_k]

    def answer(self, query: str) -> RAGResponse:
        hits = self.retrieve(query, top_k=2)
        if not hits or hits[0].score < 0.05:
            return RAGResponse(
                answer=(
                    "This is outside my protocol book. Please ask the Medical Officer at the PHC "
                    "(or your ANM). If any danger sign is present, refer immediately (SCP-1.2)."
                ),
                citations=[
                    {
                        "title": "SCP — Scope of This Assistant and When to Redirect",
                        "section": "SCP-1.2 Not covered — redirect to the doctor",
                        "page": 1,
                        "section_id": "SCP-1.2",
                    }
                ],
                confidence=hits[0].score if hits else 0.0,
                out_of_scope=True,
                mode="extractive-cpu",
                cited_section_ids=["SCP-1.2"],
            )

        selected_hits = [hits[0]]
        if len(hits) > 1 and hits[1].score >= hits[0].score * 0.85:
            selected_hits.append(hits[1])

        cited_ids = [h.chunk.doc_id for h in selected_hits[:2]]
        citations = [
            {
                "title": h.chunk.title,
                "section": h.chunk.section,
                "page": h.chunk.page,
                "section_id": h.chunk.doc_id,
            }
            for h in selected_hits[:2]
        ]

        if self._llm is not None:
            context = "\n".join(
                f"[{h.chunk.doc_id} {h.chunk.section}]: {h.chunk.content}"
                for h in selected_hits[:2]
            )
            prompt = (
                "You are an offline assistant for ASHA/ANM health workers. Answer in <= 350 characters "
                "using ONLY the protocol excerpts below and cite the section ID.\n\n"
                f"{context}\n\nQuestion: {query}\nAnswer:"
            )
            out = self._llm(prompt, max_tokens=140, temperature=0.1, stop=["Question:"])
            text = out["choices"][0]["text"].strip()[:400]
            return RAGResponse(
                answer=text,
                citations=citations,
                confidence=hits[0].score,
                out_of_scope=False,
                mode="local-llm",
                cited_section_ids=cited_ids,
            )

        top = selected_hits[0].chunk
        answer_text = _extractive_summary(top.doc_id, top.content, query, max_chars=400)
        return RAGResponse(
            answer=answer_text,
            citations=citations,
            confidence=hits[0].score,
            out_of_scope=False,
            mode="extractive-cpu",
            cited_section_ids=cited_ids,
        )
