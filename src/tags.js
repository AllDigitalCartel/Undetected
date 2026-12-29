// Reads the plain-text tags inside a file and looks for ones that say "AI made this".
// Tags are easy to add, change or lose, so they are never treated as proof.
import { parseBlob } from 'music-metadata';

const MAKERS = [
  ['Suno', 'suno'], ['Udio', 'udio'], ['ElevenLabs', 'eleven ?labs'], ['Stable Audio', 'stable ?audio'],
  ['MusicGen', 'musicgen'], ['Riffusion', 'riffusion'], ['Mureka', 'mureka'], ['AIVA', 'aiva'],
  ['Sora', 'sora'], ['Veo', 'veo'], ['Runway', 'runway(?:ml)?'], ['Pika', 'pika'],
  ['Luma Dream Machine', 'luma ?(?:ai|dream machine)'], ['Kling', 'kling'], ['Hailuo', 'hailuo'],
  ['Higgsfield', 'higgsfield'],
];

// Tags that name the software. A maker's name alone means something here.
const TOOL_TAG = /(^|[:_])(tsse|tenc|©too|©swr|isft|encoder|encoded[_-]?by|encoding[_-]?tool|software|generator|creator[_-]?tool)$/i;
// Song, artist and album names. Someone can name a song "Suno Sunrise", so these are skipped.
const NAME_TAG = /(^|[:_])(tit[123]|tpe[1-4]|talb|tcom|text|©nam|©art|aart|©alb|©wrt|inam|iart|iprd|title|artist|album|albumartist|composer|lyrics|©lyr|uslt|sylt)$/i;

const AI_SOURCE = /digitalsourcetype\/(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia)\b/i;

const textOf = (v) => {
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map(textOf).join(' ');
  if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) return textOf(v.text ?? v.description ?? '');
  return '';
};

function aigcLabel(text) {
  const found = text.match(/"?Label"?\s*[:=]\s*"?([123])/i);
  return found ? { 1: 'is', 2: 'may be', 3: 'is suspected to be' }[found[1]] : null;
}

/** @param {{id: string, value: unknown}[]} tags */
export function findAiTags(tags) {
  const hits = new Map();
  for (const { id, value } of tags) {
    const text = textOf(value).slice(0, 5000);
    if (!text) continue;
    if (/(^|[:_])AIGC$/i.test(id) || /^\s*\{?\s*"?AIGC"?\s*[:=]/.test(text)) {
      const word = aigcLabel(text);
      if (word) hits.set('aigc', `An "AIGC" tag says this file ${word} AI-made. China requires this tag on AI content.`);
      continue;
    }
    if (AI_SOURCE.test(text)) {
      hits.set('source', 'A source tag says this file was made with AI.');
      continue;
    }
    if (NAME_TAG.test(id)) continue;
    for (const [name, pattern] of MAKERS) {
      const says = new RegExp(`\\b(?:made|created|generated|produced)\\s+(?:with|by|in|using|on)\\s+${pattern}\\b`, 'i');
      const named = TOOL_TAG.test(id) && new RegExp(`\\b${pattern}\\b`, 'i').test(text);
      if (says.test(text) || named) hits.set(name, `A text tag names ${name}, an AI tool, as the maker.`);
    }
    if (/\bAI[- ]generated\b/i.test(text) && !/\b(?:not|non|no)\b[- ]*AI[- ]generated/i.test(text)) {
      hits.set('says', 'A text tag says "AI-generated".');
    }
  }
  return [...hits.values()];
}

// XMP is a block of XML that some apps store in media files. It sits near the start or the end.
export async function readXmp(blob, span = 4 * 1024 * 1024) {
  const parts = blob.size <= span * 2 ? [blob] : [blob.slice(0, span), blob.slice(-span)];
  for (const part of parts) {
    const text = new TextDecoder('latin1').decode(await part.arrayBuffer());
    const start = text.indexOf('<x:xmpmeta');
    const end = start < 0 ? -1 : text.indexOf('</x:xmpmeta>', start);
    if (end > 0) return text.slice(start, end);
  }
  return '';
}

export async function checkTags(blob) {
  const [meta, xmp] = await Promise.all([
    parseBlob(blob, { skipCovers: true }).catch(() => null),
    readXmp(blob),
  ]);
  const tags = Object.values(meta?.native ?? {}).flat();
  if (xmp) {
    tags.push({ id: 'xmp:source', value: xmp.match(/digitalsourcetype\/\w+/i)?.[0] ?? '' });
    tags.push({ id: 'xmp:CreatorTool', value: xmp.match(/CreatorTool(?:="|>)([^"<]*)/)?.[1] ?? '' });
  }
  if (!meta && !xmp) {
    return { status: 'unknown', title: 'Could not read the tags', facts: ['This file type or its tags could not be opened.'] };
  }
  const facts = findAiTags(tags);
  return facts.length
    ? { status: 'hint', title: 'A tag says AI', facts: [...facts, 'Anyone can type a tag, so this is a hint and not proof.'] }
    : { status: 'clear', title: 'No AI tags', facts: ['Tags often get lost when a file is saved again or uploaded.'] };
}
