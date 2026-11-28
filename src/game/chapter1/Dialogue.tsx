"use client";

import { Fragment, useEffect, useImperativeHandle, useMemo, useState, type Ref } from "react";
import type { Line } from "./scene";

export interface DialogueHandle {
  /** Shows the whole line at once. Returns false if it was already fully shown. */
  finish(): boolean;
}

export function Dialogue({ line, ref }: { line: Line | null; ref: Ref<DialogueHandle> }) {
  return (
    <>
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {line ? `${line.speaker}: ${line.text}` : ""}
      </span>
      {line ? <Spoken key={lineIdentity(line)} line={line} ref={ref} /> : <Silent ref={ref} />}
    </>
  );
}

/**
 * A line keeps its identity when only its language changes (same script key; the speaker label may be
 * translated too), so an
 * EN/ES switch swaps the text in place instead of restarting the typewriter.
 */
function lineIdentity(line: Line): string {
  return line.lineKey ? `${line.lineKey.who}:${line.lineKey.id}` : line.text;
}

function Silent({ ref }: { ref: Ref<DialogueHandle> }) {
  useImperativeHandle(ref, () => ({ finish: () => false }), []);
  return null;
}

interface Token {
  text: string;
  start: number;
  end: number;
  keyGlyph?: string;
  isCmd?: boolean;
}

const KEY_GLYPHS: Record<string, string> = {
  "Shift+Tab": "⇧⇥",
  Shift: "⇧",
  Tab: "⇥",
  Enter: "⏎",
  Esc: "⎋",
  Space: "␣",
  Espacio: "␣",
};

/**
 * Splits subtitle text into plain runs, glowing CLI/slash/file command pills
 * (`/model`, `/effort`, `agy --sandbox`, `agy -p`, `--sandbox`, `AGENTS.md`, `agy`, etc.),
 * and keyboard key tokens.
 */
function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  const regex =
    /(?<![\p{L}\p{N}\/._-])(\/(?:model|effort|grill-me|learn|plan|mcp|skills|btw|compact|diff|goal|schedule|swarm|usage))(?![\p{L}\p{N}_-]|(?:\.[\p{L}\p{N}]))|(?<![\p{L}\p{N}-])(agy[ \t]+--sandbox|agy[ \t]+-p|--sandbox)(?![\p{L}\p{N}-])|(?<![\p{L}\p{N}_.-])(AGENTS\.md|GEMINI\.md|SKILL\.md|hooks\.json|mcp_config\.json)(?![\p{L}\p{N}_-]|(?:\.[\p{L}\p{N}]))|(?<![\p{L}\p{N}])(Shift\+Tab|Shift|Tab|Enter|Esc|Space|Espacio|agy)(?![\p{L}\p{N}])/gu;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      tokens.push({ text: text.slice(last, match.index), start: last, end: match.index });
    }
    const word = match[1] ?? match[2] ?? match[3] ?? match[4];
    if (KEY_GLYPHS[word]) {
      tokens.push({
        text: word,
        start: match.index,
        end: match.index + word.length,
        keyGlyph: KEY_GLYPHS[word],
      });
    } else {
      tokens.push({ text: word, start: match.index, end: match.index + word.length, isCmd: true });
    }
    last = match.index + word.length;
  }
  if (last < text.length) {
    tokens.push({ text: text.slice(last), start: last, end: text.length });
  }
  return tokens;
}

/** Punctuation that must stay on a chip's line: closing after it ("/diff."), opening before it ("(/btw"). */
const CLOSING_PUNCT = /^[.,;:!?…)\]»”’"'%]+/u;
const OPENING_PUNCT = /[(\[¿¡«“‘"']+$/u;

type Piece = Token | { glue: Token[] };

/**
 * Joins each chip or key with the punctuation touching it, so a line never wraps between them
 * (a lone "." at the start of a line). A chip is an atomic inline, which browsers may break
 * after; the joined run is rendered in one no-wrap span.
 */
function glueChips(tokens: Token[]): Piece[] {
  const rest = tokens.map((tok) => ({ ...tok }));
  const pieces: Piece[] = [];
  for (let i = 0; i < rest.length; i += 1) {
    const tok = rest[i];
    if (!tok.isCmd && !tok.keyGlyph) {
      if (tok.text) pieces.push(tok);
      continue;
    }
    const group: Token[] = [];
    const prev = pieces[pieces.length - 1];
    const opening = prev && !("glue" in prev) && !prev.isCmd && !prev.keyGlyph ? OPENING_PUNCT.exec(prev.text) : null;
    if (prev && !("glue" in prev) && opening) {
      const cut = prev.text.length - opening[0].length;
      pieces.pop();
      if (cut > 0) pieces.push({ text: prev.text.slice(0, cut), start: prev.start, end: prev.start + cut });
      group.push({ text: opening[0], start: prev.start + cut, end: prev.end });
    }
    group.push(tok);
    const next = rest[i + 1];
    const closing = next && !next.isCmd && !next.keyGlyph ? CLOSING_PUNCT.exec(next.text) : null;
    if (next && closing) {
      const len = closing[0].length;
      group.push({ text: closing[0], start: next.start, end: next.start + len });
      next.text = next.text.slice(len);
      next.start += len;
    }
    pieces.push(group.length > 1 ? { glue: group } : tok);
  }
  return pieces;
}

function Spoken({ line, ref }: { line: Line; ref: Ref<DialogueHandle> }) {
  const [typed, setTyped] = useState(0);
  const [rushed, setRushed] = useState(false);
  // Same line, new language: the translation shows whole rather than retyping.
  const [firstText] = useState(line.text);
  const swapped = line.text !== firstText;
  const shown = rushed || swapped ? line.text.length : typed;
  const complete = shown >= line.text.length;
  const pieces = useMemo(() => glueChips(tokenize(line.text)), [line.text]);

  useEffect(() => {
    const started = performance.now();
    let raf = 0;
    const tick = () => {
      const count = Math.min(line.text.length, Math.floor((performance.now() - started) / 24));
      setTyped(count);
      if (count < line.text.length) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [line.text]);

  useImperativeHandle(
    ref,
    () => ({
      finish: () => {
        if (complete) return false;
        setRushed(true);
        return true;
      },
    }),
    [complete],
  );

  const renderToken = (tok: Token, i: number) => {
    if (tok.isCmd) {
      const visible = shown > tok.start;
      return (
        <code key={i} className={`sub-cmd ${visible ? "" : "rest"}`}>
          {tok.text}
        </code>
      );
    }
    if (tok.keyGlyph) {
      const visible = shown > tok.start;
      return (
        <kbd key={i} className={`sub-key ${visible ? "" : "rest"}`}>
          <span className="glyph" aria-hidden>
            {tok.keyGlyph}
          </span>
          {tok.text}
        </kbd>
      );
    }
    const split = Math.max(0, Math.min(tok.text.length, shown - tok.start));
    return (
      <Fragment key={i}>
        {split > 0 && tok.text.slice(0, split)}
        {split < tok.text.length && <span className="rest">{tok.text.slice(split)}</span>}
      </Fragment>
    );
  };

  return (
    <div
      className={`dialogue ${line.sticky ? "sticky" : ""}`}
      style={{ "--tone": line.color } as React.CSSProperties}
    >
      <div className="dialogue-inner">
        <span className="speaker">{line.speaker}</span>
        <p aria-hidden="true">
          {pieces.map((piece, i) =>
            "glue" in piece ? (
              <span key={i} className="sub-glue">
                {piece.glue.map((tok, j) => renderToken(tok, j))}
              </span>
            ) : (
              renderToken(piece, i)
            ),
          )}
          {complete && !line.sticky && <span className="next" aria-hidden />}
        </p>
      </div>
    </div>
  );
}
